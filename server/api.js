const express = require('express');
const fs = require('fs');
const path = require('path');
const { runMigrations } = require('./db-setup');

const router = express.Router();

// Helper to write config files safely
function saveConfig(data) {
  const configPath = path.join(__dirname, '..', 'config.json');
  fs.writeFileSync(configPath, JSON.stringify(data, null, 2), 'utf8');
}

// 1. Connect Account: Validate PAT and list organizations
router.post('/setup/connect', async (req, res) => {
  const { personalAccessToken } = req.body;
  if (!personalAccessToken) {
    return res.status(400).json({ error: 'Personal Access Token is required.' });
  }

  try {
    const response = await fetch('https://api.supabase.com/v1/organizations', {
      headers: {
        'Authorization': `Bearer ${personalAccessToken}`,
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) {
      const errText = await response.text();
      return res.status(response.status).json({ error: `Supabase API error: ${errText}` });
    }

    const orgs = await response.json();
    return res.json({ organizations: orgs });
  } catch (err) {
    return res.status(500).json({ error: `Internal connection failure: ${err.message}` });
  }
});

// 2. Create Project: Triggers database instance creation
router.post('/setup/create-project', async (req, res) => {
  const { personalAccessToken, orgId, name, dbPassword, region } = req.body;
  
  if (!personalAccessToken || !orgId || !name || !dbPassword || !region) {
    return res.status(400).json({ error: 'All configuration inputs are required.' });
  }

  try {
    const response = await fetch('https://api.supabase.com/v1/projects', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${personalAccessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        organization_id: orgId,
        name: name,
        db_pass: dbPassword,
        region: region,
        plan: 'free'
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      return res.status(response.status).json({ error: `Supabase project creation error: ${errText}` });
    }

    const project = await response.json();
    
    // Write temporary state variables to save database password for migrations
    saveConfig({
      supabaseUrl: `https://${project.ref}.supabase.co`,
      projectRef: project.ref,
      dbPassword: dbPassword,
      dbHost: `db.${project.ref}.supabase.co`,
      region: region,
      configured: false
    });

    return res.json({ ref: project.ref, name: project.name });
  } catch (err) {
    return res.status(500).json({ error: `Failed to create project: ${err.message}` });
  }
});

// 3. Status Poll: Tracks provisioning and triggers migrations on completion
router.get('/setup/status', async (req, res) => {
  const { personalAccessToken, ref } = req.query;

  if (!personalAccessToken || !ref) {
    return res.status(400).json({ error: 'PAT and project reference are required.' });
  }

  try {
    // 3.1 Check project health status
    const response = await fetch(`https://api.supabase.com/v1/projects/${ref}`, {
      headers: {
        'Authorization': `Bearer ${personalAccessToken}`,
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) {
      const errText = await response.text();
      return res.status(response.status).json({ error: `Supabase status check error: ${errText}` });
    }

    const project = await response.json();

    if (project.status !== 'ACTIVE_HEALTHY') {
      return res.json({ status: 'provisioning', details: project.status });
    }

    // 3.2 Fetch Project API keys
    const keysResponse = await fetch(`https://api.supabase.com/v1/projects/${ref}/api-keys`, {
      headers: {
        'Authorization': `Bearer ${personalAccessToken}`,
        'Content-Type': 'application/json'
      }
    });

    if (!keysResponse.ok) {
      const errText = await keysResponse.text();
      return res.status(keysResponse.status).json({ error: `Failed to fetch API keys: ${errText}` });
    }

    const keys = await keysResponse.json();
    
    // Find keys matching standard client profiles
    const anonObj = keys.find(k => k.name === 'anon' || k.name === 'publishable');
    const serviceObj = keys.find(k => k.name === 'service_role' || k.name === 'secret');

    const anonKey = anonObj ? anonObj.api_key : '';
    const serviceRoleKey = serviceObj ? serviceObj.api_key : '';

    // 3.3 Read active config to recover db password
    const configPath = path.join(__dirname, '..', 'config.json');
    if (!fs.existsSync(configPath)) {
      return res.status(500).json({ error: 'Temporary config file was lost.' });
    }

    const activeConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

    // 3.4 Build finalized config schema
    const finalConfig = {
      supabaseUrl: `https://${ref}.supabase.co`,
      supabaseAnonKey: anonKey,
      supabaseServiceRoleKey: serviceRoleKey,
      dbHost: `db.${ref}.supabase.co`,
      dbPassword: activeConfig.dbPassword,
      projectRef: ref,
      configured: true
    };

    // Save finalized credentials config
    saveConfig(finalConfig);

    // 3.5 Run database SQL migrations using pg client
    console.log(`Configuring database for project ref ${ref}... Running migrations.`);
    await runMigrations({
      host: finalConfig.dbHost,
      password: finalConfig.dbPassword,
    });

    return res.json({ status: 'ready' });
  } catch (err) {
    return res.status(500).json({ error: `Setup compilation failure: ${err.message}` });
  }
});

// 4. List Organizations (Public Endpoint for registration lookup)
router.get('/organizations', async (req, res) => {
  try {
    const configPath = path.join(__dirname, '..', 'config.json');
    if (!fs.existsSync(configPath)) {
      return res.status(500).json({ error: 'Config file not found.' });
    }
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const { createClient } = require('@supabase/supabase-js');
    const supabase = createClient(config.supabaseUrl, config.supabaseAnonKey);
    
    // Select public organizations list
    const { data, error } = await supabase
      .from('organizations')
      .select('id, name, slug')
      .order('name');
      
    if (error) throw error;
    return res.json({ organizations: data || [] });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 5. Admin Create User (Service Role authenticated endpoint)
router.post('/admin/create-user', async (req, res) => {
  const { email, password, role, orgId } = req.body;
  if (!email || !password || !role || !orgId) {
    return res.status(400).json({ error: 'Email, password, role, and organization ID are required.' });
  }

  try {
    const configPath = path.join(__dirname, '..', 'config.json');
    if (!fs.existsSync(configPath)) {
      return res.status(500).json({ error: 'Config file not found.' });
    }
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const { createClient } = require('@supabase/supabase-js');
    
    // Create admin client with service role key to bypass RLS and perform auth creation
    const supabase = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    });

    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { role, org_id: orgId }
    });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.json({ user: data.user });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;

