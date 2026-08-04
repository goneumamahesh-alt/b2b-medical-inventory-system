import React, { useState, useEffect, useContext } from 'react';
import { Boxes, Key, ArrowRight, Server, Database, Loader2, CheckCircle2 } from 'lucide-react';
import { AppContext } from '../App';
import { initSupabase } from '../services/supabase';

export default function Onboarding() {
  const { showToast, checkConfig } = useContext(AppContext);
  const [step, setStep] = useState(1); // 1: PAT, 2: Config, 3: Provisioning
  const [pat, setPat] = useState('');
  const [orgs, setOrgs] = useState([]);
  const [selectedOrg, setSelectedOrg] = useState('');
  const [projectName, setProjectName] = useState('Medical Inventory Management');
  const [region, setRegion] = useState('us-east-1');
  const [projectRef, setProjectRef] = useState('');
  
  const [statusText, setStatusText] = useState('Initiating project provisioning...');
  const [loading, setLoading] = useState(false);

  // Region configurations for Supabase projects
  const regions = [
    { code: 'us-east-1', name: 'US East (N. Virginia)' },
    { code: 'us-west-1', name: 'US West (N. California)' },
    { code: 'eu-west-1', name: 'EU (Ireland)' },
    { code: 'ap-southeast-1', name: 'Asia Pacific (Singapore)' },
    { code: 'ap-northeast-1', name: 'Asia Pacific (Tokyo)' }
  ];

  // 1. Connect Account: Validate PAT and list organizations
  const handleConnect = async (e) => {
    e.preventDefault();
    if (!pat.trim()) return;

    // Validate that the user didn't copy the masked bullet points (unicode 8226)
    if (pat.includes('•') || pat.includes('·') || pat.includes('.')) {
      showToast('Error: You pasted a masked preview token containing bullet characters. Please generate a fresh token on Supabase and copy its full value.', 'danger');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/setup/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ personalAccessToken: pat })
      });
      const data = await res.json();
      
      if (res.ok && data.organizations) {
        setOrgs(data.organizations);
        if (data.organizations.length > 0) {
          setSelectedOrg(data.organizations[0].id);
        }
        setStep(2);
        showToast('Successfully connected to Supabase account.', 'success');
      } else {
        showToast(data.error || 'Failed to authenticate access token.', 'danger');
      }
    } catch (err) {
      showToast('Network failure. Make sure backend API is running.', 'danger');
    } finally {
      setLoading(false);
    }
  };

  // 2. Generate Random Secure Password (meets Supabase requirements)
  const generatePassword = () => {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$';
    let pass = '';
    for (let i = 0; i < 18; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return pass;
  };

  // 3. Initiate Setup: Generate credentials and request project creation
  const handleStartSetup = async (e) => {
    e.preventDefault();
    if (!selectedOrg) {
      showToast('Please select a Supabase organization.', 'warning');
      return;
    }

    setLoading(true);
    const dbPassword = generatePassword();
    
    try {
      const res = await fetch('/api/setup/create-project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          personalAccessToken: pat,
          orgId: selectedOrg,
          name: projectName,
          dbPassword,
          region
        })
      });
      const data = await res.json();

      if (res.ok && data.ref) {
        setProjectRef(data.ref);
        setStep(3);
        startPolling(data.ref);
      } else {
        showToast(data.error || 'Failed to create project.', 'danger');
      }
    } catch (err) {
      showToast('API network request failed.', 'danger');
    } finally {
      setLoading(false);
    }
  };

  // 4. Poll database provisioning and migration runner statuses
  const startPolling = (ref) => {
    let pollInterval = setInterval(async () => {
      try {
        const res = await fetch(`/api/setup/status?ref=${ref}&personalAccessToken=${pat}`);
        const data = await res.json();
        
        if (res.ok) {
          if (data.status === 'ready') {
            clearInterval(pollInterval);
            setStatusText('Database migrations finished! Initializing Client...');
            
            // Re-fetch backend config parameters and trigger setup load
            setTimeout(async () => {
              await checkConfig();
            }, 1500);
          } else if (data.status === 'provisioning') {
            // Translate platform states into readable logs
            const detail = data.details || 'COMING_UP';
            if (detail === 'COMING_UP') {
              setStatusText('Creating cloud database hardware containers... (~1-2 minutes)');
            } else if (detail === 'RESTORING' || detail === 'PAUSED') {
              setStatusText('Reconfiguring instance storage configurations...');
            } else {
              setStatusText(`Project status: ${detail}. Spinning up instances...`);
            }
          }
        } else {
          clearInterval(pollInterval);
          showToast(data.error || 'Error polling status.', 'danger');
          setStep(2);
        }
      } catch (err) {
        console.error('Polling connection failed:', err);
      }
    }, 6000);
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#f9fafb',
      padding: '24px'
    }}>
      <div className="card" style={{ width: '100%', maxWidth: '480px', padding: '40px', boxShadow: 'var(--shadow-lg)' }}>
        
        {/* Step 1: Input Personal Access Token */}
        {step === 1 && (
          <form onSubmit={handleConnect}>
            <div style={{ textAlign: 'center', marginBottom: '32px' }}>
              <div style={{
                display: 'inline-flex',
                padding: '12px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--bg-tertiary)',
                marginBottom: '16px'
              }}>
                <Boxes size={32} color="var(--text-primary)" />
              </div>
              <h2 style={{ fontSize: '22px', fontWeight: '700', marginBottom: '8px' }}>Setup MedAgency Database</h2>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                MedAgency automates the complete Supabase project setup, table migrations, and indices. Provide a Personal Access Token to connect.
              </p>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="pat">Personal Access Token</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="password"
                  id="pat"
                  className="form-input"
                  placeholder="sbp_xxxxxxxxxxxx"
                  style={{ paddingLeft: '40px' }}
                  value={pat}
                  onChange={(e) => setPat(e.target.value)}
                  required
                />
                <Key size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '14px', top: '14px' }} />
              </div>
              <small style={{ display: 'block', marginTop: '6px', fontSize: '11px', color: 'var(--text-muted)' }}>
                You can create a token under <a href="https://supabase.com/dashboard/account/tokens" target="_blank" rel="noreferrer" style={{ color: 'var(--text-primary)', fontWeight: '600' }}>Account Settings &gt; Access Tokens</a>.
              </small>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%', height: '46px' }} disabled={loading}>
              {loading ? (
                <Loader2 size={16} className="spin" />
              ) : (
                <>
                  Connect Account
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>
        )}

        {/* Step 2: Configure Project Parameters */}
        {step === 2 && (
          <form onSubmit={handleStartSetup}>
            <div style={{ textAlign: 'center', marginBottom: '28px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: '700', marginBottom: '6px' }}>Project Configurations</h2>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                Specify organization scope and deployment region.
              </p>
            </div>

            <div className="form-group">
              <label className="form-label">Supabase Organization</label>
              <select 
                className="form-input"
                value={selectedOrg}
                onChange={(e) => setSelectedOrg(e.target.value)}
                required
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Project Name</label>
              <input
                type="text"
                className="form-input"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Region Location</label>
              <select
                className="form-input"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                required
              >
                {regions.map((r) => (
                  <option key={r.code} value={r.code}>{r.name}</option>
                ))}
              </select>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%', height: '46px' }} disabled={loading}>
              {loading ? (
                <Loader2 size={16} className="spin" />
              ) : (
                <>
                  Provision & Initialize Database
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>
        )}

        {/* Step 3: Wait for Cloud Database provisioning */}
        {step === 3 && (
          <div style={{ textAlign: 'center', padding: '16px 0' }}>
            <div style={{ position: 'relative', display: 'inline-flex', marginBottom: '24px' }}>
              <div style={{
                position: 'absolute',
                top: '-4px',
                left: '-4px',
                right: '-4px',
                bottom: '-4px',
                borderRadius: '50%',
                border: '2px solid var(--border-color)',
                borderTopColor: 'var(--text-primary)',
                animation: 'spin 1s linear infinite'
              }}></div>
              <div style={{
                padding: '16px',
                borderRadius: '50%',
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)'
              }}>
                <Server size={32} color="var(--text-primary)" />
              </div>
            </div>

            <h3 style={{ fontSize: '18px', fontWeight: '600', marginBottom: '8px' }}>Provisioning Supabase Project</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
              Project Reference: <span style={{ fontFamily: 'monospace', background: 'var(--bg-tertiary)', padding: '2px 6px', borderRadius: '4px' }}>{projectRef}</span>
            </p>
            
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              padding: '14px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-md)',
              fontSize: '13px',
              color: 'var(--text-primary)',
              fontWeight: '500'
            }}>
              <Database size={16} />
              {statusText}
            </div>
            
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '24px' }}>
              This takes about 1-2 minutes. The page will reload automatically once ready.
            </p>
          </div>
        )}

      </div>
    </div>
  );
}
