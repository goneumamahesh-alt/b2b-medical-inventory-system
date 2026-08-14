const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

async function runTests() {
  console.log('----------------------------------------------------');
  console.log('STARTING AUTOMATED INTEGRATION TESTS: MEDITRACK AI');
  console.log('----------------------------------------------------');

  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8'));
  const client = new Client({
    connectionString: `postgres://postgres:${config.dbPassword}@${config.dbHost}:5432/postgres`,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    console.log('✅ Postgres DB Connection established.');

    // 0. Setup mock data
    const orgId = 'd0000000-0000-0000-0000-000000000000';
    
    // Get a valid warehouse ID
    const whRes = await client.query('SELECT id FROM warehouses LIMIT 2');
    if (whRes.rows.length < 2) {
      throw new Error('Please ensure at least two warehouses are seeded.');
    }
    const whId1 = whRes.rows[0].id;
    const whId2 = whRes.rows[1].id;
    console.log(`Using Warehouse 1: ${whId1}, Warehouse 2: ${whId2}`);

    // Create a unique test product SKU
    const testSku = `TEST-SKU-${Date.now().toString().slice(-6)}`;
    const prodInsert = await client.query(`
      INSERT INTO products (product_name, sku, product_code, category, purchase_price, unit_price, organization_id, qr_identifier)
      VALUES ('Test AI Vaccine', $1, $1, 'Vaccines', 10.00, 15.00, $2, $1)
      RETURNING id
    `, [testSku, orgId]);
    const productId = prodInsert.rows[0].id;
    console.log(`✅ Test Product Registered with ID: ${productId}`);

    // Update safety thresholds on the auto-initialized inventory row
    await client.query(`
      UPDATE inventory
      SET minimum_stock = 10, reorder_level = 15, warehouse_location = 'Test Hub A'
      WHERE product_id = $1
    `, [productId]);

    // 1. TEST STOCK IN
    console.log('\n--- 1. Testing Stock In Inwards Batches ---');
    // Check in 100 units to TEST-BATCH-001 (expires in 12 months)
    const futureExpiry = new Date();
    futureExpiry.setMonth(futureExpiry.getMonth() + 12);
    const expDate1Str = futureExpiry.toISOString().slice(0, 10);

    await client.query(`
      SELECT stock_in($1, $2, $3, $4, $5, 10.00, 100, 'Test batch in notes', $6)
    `, [productId, 'TEST-BATCH-001', null, expDate1Str, whId1, orgId]);

    // Check batch quantity
    const batch1Check = await client.query(`
      SELECT quantity FROM product_batches WHERE product_id = $1 AND batch_number = 'TEST-BATCH-001'
    `, [productId]);
    const batch1Qty = batch1Check.rows[0].quantity;
    console.log(`TEST-BATCH-001 quantity: ${batch1Qty} (Expected: 100)`);
    if (batch1Qty !== 100) throw new Error('Stock in quantity mismatch.');

    // Check global inventory quantity
    const globalCheck1 = await client.query(`
      SELECT current_stock FROM inventory WHERE product_id = $1
    `, [productId]);
    const globalQty1 = globalCheck1.rows[0].current_stock;
    console.log(`Global inventory current stock: ${globalQty1} (Expected: 100)`);
    if (globalQty1 !== 100) throw new Error('Global stock counts not updated on stock in.');

    // 2. TEST FEFO ROUTING
    console.log('\n--- 2. Testing Sequential FEFO Stock Outward routing ---');
    // Check in another batch TEST-BATCH-002 that expires SOONER (in 6 months) with 50 units
    const soonerExpiry = new Date();
    soonerExpiry.setMonth(soonerExpiry.getMonth() + 6);
    const expDate2Str = soonerExpiry.toISOString().slice(0, 10);

    await client.query(`
      SELECT stock_in($1, $2, $3, $4, $5, 10.00, 50, 'Test batch sooner notes', $6)
    `, [productId, 'TEST-BATCH-002', null, expDate2Str, whId1, orgId]);

    // Issue stock out of 60 units (FEFO logic should deduct 50 from TEST-BATCH-002 first, then 10 from TEST-BATCH-001)
    await client.query(`
      SELECT fefo_stock_out($1, 60, 'FEFO test stock out', $2, false, null)
    `, [productId, orgId]);

    // Check TEST-BATCH-002 (should be completely depleted = 0)
    const batch2Check = await client.query(`
      SELECT quantity FROM product_batches WHERE product_id = $1 AND batch_number = 'TEST-BATCH-002'
    `, [productId]);
    const batch2Qty = batch2Check.rows[0].quantity;
    console.log(`TEST-BATCH-002 remaining quantity: ${batch2Qty} (Expected: 0)`);
    if (batch2Qty !== 0) throw new Error('FEFO did not deduct from earlier expiry batch first.');

    // Check TEST-BATCH-001 (should have 100 - 10 = 90 left)
    const batch1Check2 = await client.query(`
      SELECT quantity FROM product_batches WHERE product_id = $1 AND batch_number = 'TEST-BATCH-001'
    `, [productId]);
    const batch1Qty2 = batch1Check2.rows[0].quantity;
    console.log(`TEST-BATCH-001 remaining quantity: ${batch1Qty2} (Expected: 90)`);
    if (batch1Qty2 !== 90) throw new Error('FEFO did not deduct remaining quantity from second batch.');

    // Check global stock (should be 90)
    const globalCheck2 = await client.query(`
      SELECT current_stock FROM inventory WHERE product_id = $1
    `, [productId]);
    const globalQty2 = globalCheck2.rows[0].current_stock;
    console.log(`Global inventory remaining stock: ${globalQty2} (Expected: 90)`);
    if (globalQty2 !== 90) throw new Error('Global stock counts mismatch after FEFO stock out.');

    // 3. TEST EXPIRED STOCK BLOCKED & OVERRIDES
    console.log('\n--- 3. Testing Expired Stock Blocks & Overrides ---');
    // Check in expired batch TEST-BATCH-EXPIRED (expired 10 days ago) with 10 units
    const pastExpiry = new Date();
    pastExpiry.setDate(pastExpiry.getDate() - 10);
    const expDatePastStr = pastExpiry.toISOString().slice(0, 10);

    await client.query(`
      SELECT stock_in($1, $2, $3, $4, $5, 10.00, 10, 'Expired batch check-in', $6)
    `, [productId, 'TEST-BATCH-EXPIRED', null, expDatePastStr, whId1, orgId]);

    // Try standard FEFO stock out of 95 units (only 90 non-expired units exist, so it should fail due to expired stock block)
    let blockPassed = false;
    try {
      await client.query(`
        SELECT fefo_stock_out($1, 95, 'FEFO attempt exceeding non-expired', $2, false, null)
      `, [productId, orgId]);
      blockPassed = true;
    } catch (e) {
      console.log('✅ Blocked successfully! Standard FEFO rejected expired stock deduction.');
    }
    if (blockPassed) throw new Error('Expired stock block failed; allowed stock-out without override.');

    // Try FEFO stock out of 95 units WITH admin override (allow_expired = true)
    await client.query(`
      SELECT fefo_stock_out($1, 95, 'FEFO with admin override', $2, true, null)
    `, [productId, orgId]);
    console.log('✅ Override successfully passed! Deducted including expired batch.');

    // Verify global remaining stock (should be 90 + 10 - 95 = 5 units)
    const globalCheck3 = await client.query(`
      SELECT current_stock FROM inventory WHERE product_id = $1
    `, [productId]);
    const globalQty3 = globalCheck3.rows[0].current_stock;
    console.log(`Remaining stock after override: ${globalQty3} (Expected: 5)`);
    if (globalQty3 !== 5) throw new Error('Remaining stock counts mismatch after override.');

    // 4. TEST WAREHOUSE TRANSFER
    console.log('\n--- 4. Testing Multi-Warehouse Transfers ---');
    // Currently batch TEST-BATCH-001 has 5 units in whId1. Let's transfer 4 units to whId2.
    await client.query(`
      SELECT transfer_warehouse_stock($1, $2, $3, $4, 4, 'Relocating vaccines', $5)
    `, [productId, 'TEST-BATCH-001', whId1, whId2, orgId]);

    // Check source warehouse batch (should be 5 - 4 = 1)
    const sourceBatch = await client.query(`
      SELECT quantity FROM product_batches WHERE product_id = $1 AND batch_number = 'TEST-BATCH-001' AND warehouse_id = $2
    `, [productId, whId1]);
    console.log(`Source Warehouse quantity remaining: ${sourceBatch.rows[0].quantity} (Expected: 1)`);
    if (sourceBatch.rows[0].quantity !== 1) throw new Error('Transfer source quantity decrement failed.');

    // Check target warehouse batch (should be 4)
    const targetBatch = await client.query(`
      SELECT quantity FROM product_batches WHERE product_id = $1 AND batch_number = 'TEST-BATCH-001' AND warehouse_id = $2
    `, [productId, whId2]);
    console.log(`Destination Warehouse quantity added: ${targetBatch.rows[0].quantity} (Expected: 4)`);
    if (targetBatch.rows[0].quantity !== 4) throw new Error('Transfer target quantity increment failed.');

    console.log('\n----------------------------------------------------');
    console.log('✅ ALL INTEGRATION TESTS PASSED SUCCESSFULLY!');
    console.log('----------------------------------------------------');

  } catch (err) {
    console.error('\n❌ INTEGRATION TEST SUITE FAILED:', err.message);
  } finally {
    await client.end();
  }
}

runTests();
