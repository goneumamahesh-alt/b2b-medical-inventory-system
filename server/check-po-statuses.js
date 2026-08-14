const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

async function checkPOStatuses() {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8'));
  const client = new Client({
    connectionString: `postgres://postgres:${config.dbPassword}@${config.dbHost}:5432/postgres`,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    const res = await client.query('SELECT id, status FROM purchase_orders');
    console.log('Current POs:', res.rows);
  } catch (err) {
    console.error('Error querying POs:', err);
  } finally {
    await client.end();
  }
}

checkPOStatuses();
