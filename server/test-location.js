const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

async function testLocationTracking() {
  console.log('----------------------------------------------------');
  console.log('STARTING INTEGRATION TESTS: GEOLOCATION MODULE');
  console.log('----------------------------------------------------');

  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8'));
  const client = new Client({
    connectionString: `postgres://postgres:${config.dbPassword}@${config.dbHost}:5432/postgres`,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    console.log('✅ Postgres DB Connection established.');

    const orgId = 'd0000000-0000-0000-0000-000000000000';

    // Fetch seed warehouses
    const whRes = await client.query('SELECT id, warehouse_name FROM warehouses LIMIT 2');
    if (whRes.rows.length < 2) {
      throw new Error('Seed data missing: Please make sure at least 2 warehouses exist.');
    }
    const wh1 = whRes.rows[0];
    const wh2 = whRes.rows[1];
    console.log(`Using Warehouses for test: [${wh1.warehouse_name}] and [${wh2.warehouse_name}]`);

    // Create a temporary test product
    const testSku = `GEO-SKU-${Date.now().toString().slice(-6)}`;
    const prodRes = await client.query(`
      INSERT INTO products (product_name, sku, product_code, category, purchase_price, unit_price, organization_id, qr_identifier)
      VALUES ('Geo-Audited Product', $1, $1, 'Diagnostics', 45.00, 60.00, $2, $1)
      RETURNING id
    `, [testSku, orgId]);
    const productId = prodRes.rows[0].id;
    console.log(`✅ Temporary product registered: SKU ${testSku}`);

    // 1. TEST STOCK IN WITH GEOLOCATION
    console.log('\n--- Test 1: Stock Inward Geolocation ---');
    const latIn = 17.385044;
    const lngIn = 78.486671;
    const accIn = 15.25;
    
    const expiry = new Date();
    expiry.setMonth(expiry.getMonth() + 10);
    const expiryStr = expiry.toISOString().slice(0, 10);

    await client.query(`
      SELECT stock_in($1, 'GEO-BATCH-01', null, $2, $3, 45.00, 50, 'Geo Inward Log', $4, $5, $6, $7)
    `, [productId, expiryStr, wh1.id, orgId, latIn, lngIn, accIn]);

    // Check transaction coordinates
    const tx1Res = await client.query(`
      SELECT latitude, longitude, location_accuracy, location_timestamp 
      FROM inventory_transactions 
      WHERE product_id = $1 AND transaction_type = 'STOCK IN'
      ORDER BY timestamp DESC LIMIT 1
    `, [productId]);

    const tx1 = tx1Res.rows[0];
    console.log('Stock In Transaction coordinates check:');
    console.log(`- Latitude: ${tx1.latitude} (Expected: ${latIn})`);
    console.log(`- Longitude: ${tx1.longitude} (Expected: ${lngIn})`);
    console.log(`- Accuracy: ${tx1.location_accuracy}m (Expected: ${accIn}m)`);
    console.log(`- Timestamp: ${tx1.location_timestamp}`);

    if (parseFloat(tx1.latitude) !== latIn || parseFloat(tx1.longitude) !== lngIn) {
      throw new Error('Stock in coordinates mismatch!');
    }
    console.log('✅ Test 1 Passed!');

    // 2. TEST FEFO STOCK OUT WITH GEOLOCATION
    console.log('\n--- Test 2: Stock Outward Geolocation ---');
    const latOut = 17.247253;
    const lngOut = 80.151355;
    const accOut = 8.50;

    await client.query(`
      SELECT fefo_stock_out($1, 10, 'Geo Outward Log', $2, false, null, $3, $4, $5)
    `, [productId, orgId, latOut, lngOut, accOut]);

    const tx2Res = await client.query(`
      SELECT latitude, longitude, location_accuracy, location_timestamp 
      FROM inventory_transactions 
      WHERE product_id = $1 AND transaction_type = 'STOCK OUT'
      ORDER BY timestamp DESC LIMIT 1
    `, [productId]);

    const tx2 = tx2Res.rows[0];
    console.log('Stock Out Transaction coordinates check:');
    console.log(`- Latitude: ${tx2.latitude} (Expected: ${latOut})`);
    console.log(`- Longitude: ${tx2.longitude} (Expected: ${lngOut})`);
    console.log(`- Accuracy: ${tx2.location_accuracy}m (Expected: ${accOut}m)`);
    
    if (parseFloat(tx2.latitude) !== latOut || parseFloat(tx2.longitude) !== lngOut) {
      throw new Error('Stock out coordinates mismatch!');
    }
    console.log('✅ Test 2 Passed!');

    // 3. TEST RELOCATION / TRANSFER WITH GEOLOCATION
    console.log('\n--- Test 3: Relocation (Transfer) Geolocation ---');
    const latTrans = 17.968901;
    const lngTrans = 79.594055;
    const accTrans = 11.20;

    await client.query(`
      SELECT transfer_warehouse_stock($1, 'GEO-BATCH-01', $2, $3, 15, 'Internal Geo Move', $4, $5, $6, $7)
    `, [productId, wh1.id, wh2.id, orgId, latTrans, lngTrans, accTrans]);

    // Relocation should log TWO inventory transaction lines (STOCK OUT exit + STOCK IN entry) with location stamps
    const txTransRes = await client.query(`
      SELECT transaction_type, latitude, longitude, location_accuracy, notes 
      FROM inventory_transactions 
      WHERE product_id = $1 AND notes LIKE '%Transfer%'
      ORDER BY timestamp DESC LIMIT 2
    `, [productId]);

    console.log(`Relocation records found: ${txTransRes.rows.length} lines`);
    txTransRes.rows.forEach(tx => {
      console.log(`- Type: ${tx.transaction_type}, Lat: ${tx.latitude}, Lng: ${tx.longitude}, Accuracy: ${tx.location_accuracy}m, Notes: "${tx.notes}"`);
      if (parseFloat(tx.latitude) !== latTrans || parseFloat(tx.longitude) !== lngTrans) {
        throw new Error('Relocation coordinate audit mismatch!');
      }
    });

    if (txTransRes.rows.length !== 2) {
      throw new Error('Relocation failed to audit coordinates in double entry ledger lines.');
    }
    console.log('✅ Test 3 Passed!');

    // CLEANUP
    console.log('\nCleaning up temporary test records...');
    await client.query('DELETE FROM inventory_transactions WHERE product_id = $1', [productId]);
    await client.query('DELETE FROM warehouse_transfers WHERE product_id = $1', [productId]);
    await client.query('DELETE FROM product_batches WHERE product_id = $1', [productId]);
    await client.query('DELETE FROM inventory WHERE product_id = $1', [productId]);
    await client.query('DELETE FROM products WHERE id = $1', [productId]);
    console.log('✅ Cleanup completed.');

    console.log('----------------------------------------------------');
    console.log('✅ ALL GEOLOCATION CODE VERIFICATION CHECKS PASSED!');
    console.log('----------------------------------------------------');

  } catch (err) {
    console.error('\n❌ VERIFICATION TEST FAILURE:', err.message);
  } finally {
    await client.end();
  }
}

testLocationTracking();
