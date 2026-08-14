const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

async function seedWarehouses() {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8'));
  const client = new Client({
    connectionString: `postgres://postgres:${config.dbPassword}@${config.dbHost}:5432/postgres`,
    ssl: { rejectUnauthorized: false }
  });

  const sql = `
    INSERT INTO warehouses (warehouse_name, location_code, description)
    VALUES 
    ('Hyderabad Warehouse', 'WH-HYD', 'Central Distribution Hub for South India region'),
    ('Khammam Warehouse', 'WH-KHM', 'Regional Cold & Ambient Fulfillment Facility'),
    ('Warangal Warehouse', 'WH-WGL', 'Secondary Stockpile & Emergency Transit Point')
    ON CONFLICT (warehouse_name) DO UPDATE
    SET description = EXCLUDED.description, location_code = EXCLUDED.location_code;
  `;

  try {
    await client.connect();
    console.log('Postgres connection established. Seeding B2B warehouses...');
    await client.query(sql);
    console.log('B2B warehouses seeded successfully.');
  } catch (err) {
    console.error('Seeding failure:', err);
  } finally {
    await client.end();
  }
}

seedWarehouses();
