const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

async function runLocationMigrations() {
  console.log('----------------------------------------------------');
  console.log('STARTING GEOLOCATION DATABASE MIGRATIONS');
  console.log('----------------------------------------------------');

  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8'));
  const client = new Client({
    connectionString: `postgres://postgres:${config.dbPassword}@${config.dbHost}:5432/postgres`,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    console.log('✅ Postgres DB Connection established.');

    // 1. ALTER WAREHOUSES TABLE
    console.log('Adding geolocation columns to warehouses table...');
    await client.query(`
      ALTER TABLE warehouses 
      ADD COLUMN IF NOT EXISTS latitude NUMERIC(10, 6) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS longitude NUMERIC(10, 6) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS location_status TEXT DEFAULT 'ACTIVE',
      ADD COLUMN IF NOT EXISTS address TEXT DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS city TEXT DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS state TEXT DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS country TEXT DEFAULT NULL;
    `);

    // 2. ALTER INVENTORY_TRANSACTIONS TABLE
    console.log('Adding geolocation columns to inventory_transactions table...');
    await client.query(`
      ALTER TABLE inventory_transactions
      ADD COLUMN IF NOT EXISTS latitude NUMERIC(10, 6) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS longitude NUMERIC(10, 6) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS location_accuracy NUMERIC(8, 2) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS location_timestamp TIMESTAMP WITH TIME ZONE DEFAULT NULL;
    `);

    // 3. RECREATE PROCEDURE: stock_in
    console.log('Recreating procedure: stock_in...');
    await client.query(`
      DROP FUNCTION IF EXISTS stock_in(UUID, TEXT, DATE, DATE, UUID, NUMERIC, INTEGER, TEXT, UUID);
      DROP FUNCTION IF EXISTS stock_in(UUID, TEXT, DATE, DATE, UUID, NUMERIC, INTEGER, TEXT, UUID, NUMERIC, NUMERIC, NUMERIC);

      CREATE OR REPLACE FUNCTION stock_in(
          p_product_id UUID,
          p_batch_number TEXT,
          p_mfg_date DATE,
          p_expiry_date DATE,
          p_warehouse_id UUID,
          p_purchase_price NUMERIC,
          p_quantity INTEGER,
          p_notes TEXT,
          p_org_id UUID DEFAULT 'd0000000-0000-0000-0000-000000000000',
          p_latitude NUMERIC DEFAULT NULL,
          p_longitude NUMERIC DEFAULT NULL,
          p_location_accuracy NUMERIC DEFAULT NULL
      ) RETURNS VOID AS $$
      DECLARE
          v_org_id UUID;
      BEGIN
          -- Resolve the authenticated user's organization dynamically, fallback to p_org_id
          v_org_id := COALESCE(public.get_auth_user_org_id(), p_org_id, 'd0000000-0000-0000-0000-000000000000');

          -- 1. Insert or update batch
          INSERT INTO product_batches (
              product_id,
              batch_number,
              manufacturing_date,
              expiry_date,
              warehouse_id,
              purchase_price,
              quantity,
              organization_id
          ) VALUES (
              p_product_id,
              p_batch_number,
              p_mfg_date,
              p_expiry_date,
              p_warehouse_id,
              p_purchase_price,
              p_quantity,
              v_org_id
          )
          ON CONFLICT (product_id, batch_number, warehouse_id) DO UPDATE
          SET quantity = product_batches.quantity + EXCLUDED.quantity,
              expiry_date = EXCLUDED.expiry_date,
              manufacturing_date = COALESCE(EXCLUDED.manufacturing_date, product_batches.manufacturing_date),
              purchase_price = EXCLUDED.purchase_price,
              updated_at = NOW();

          -- 2. Insert transaction with location data
          INSERT INTO inventory_transactions (
              product_id,
              transaction_type,
              quantity,
              batch_number,
              warehouse_id,
              notes,
              organization_id,
              latitude,
              longitude,
              location_accuracy,
              location_timestamp
          ) VALUES (
              p_product_id,
              'STOCK IN',
              p_quantity,
              p_batch_number,
              p_warehouse_id,
              p_notes || ' (Batch: ' || p_batch_number || ')',
              v_org_id,
              p_latitude,
              p_longitude,
              p_location_accuracy,
              CASE WHEN p_latitude IS NOT NULL THEN NOW() ELSE NULL END
          );
      END;
      $$ LANGUAGE plpgsql;
    `);

    // 4. RECREATE PROCEDURE: fefo_stock_out
    console.log('Recreating procedure: fefo_stock_out...');
    await client.query(`
      CREATE OR REPLACE FUNCTION fefo_stock_out(
          p_product_id UUID,
          p_quantity INTEGER,
          p_notes TEXT,
          p_org_id UUID DEFAULT 'd0000000-0000-0000-0000-000000000000',
          p_allow_expired BOOLEAN DEFAULT FALSE,
          p_batch_number TEXT DEFAULT NULL,
          p_latitude NUMERIC DEFAULT NULL,
          p_longitude NUMERIC DEFAULT NULL,
          p_location_accuracy NUMERIC DEFAULT NULL
      ) RETURNS VOID AS $$
      DECLARE
          r_batch RECORD;
          v_remaining_qty INT := p_quantity;
          v_deduct INT;
          v_total_available INT;
      BEGIN
          IF p_batch_number IS NOT NULL AND p_batch_number <> '' THEN
              -- 1. Specific batch deduction
              SELECT id, quantity, expiry_date, warehouse_id
              INTO r_batch
              FROM product_batches
              WHERE product_id = p_product_id 
                AND batch_number = p_batch_number 
                AND (p_allow_expired OR expiry_date > CURRENT_DATE);
                
              IF r_batch.id IS NULL THEN
                  RAISE EXCEPTION 'Batch % not found, is expired, or is blocked.', p_batch_number;
              END IF;
              
              IF r_batch.quantity < p_quantity THEN
                  RAISE EXCEPTION 'Insufficient stock in batch %. Available: %, requested: %', p_batch_number, r_batch.quantity, p_quantity;
              END IF;
              
              -- Deduct from batch
              UPDATE product_batches
              SET quantity = quantity - p_quantity,
                  updated_at = NOW()
              WHERE id = r_batch.id;
              
              -- Log transaction with location details
              INSERT INTO inventory_transactions (
                  product_id,
                  transaction_type,
                  quantity,
                  batch_number,
                  warehouse_id,
                  notes,
                  organization_id,
                  latitude,
                  longitude,
                  location_accuracy,
                  location_timestamp
              ) VALUES (
                  p_product_id,
                  'STOCK OUT',
                  p_quantity,
                  p_batch_number,
                  r_batch.warehouse_id,
                  p_notes || ' (Specific Batch: ' || p_batch_number || ')',
                  p_org_id,
                  p_latitude,
                  p_longitude,
                  p_location_accuracy,
                  CASE WHEN p_latitude IS NOT NULL THEN NOW() ELSE NULL END
              );
              
          ELSE
              -- 2. Standard FEFO deduction (across all active non-expired batches)
              SELECT COALESCE(SUM(quantity), 0)
              INTO v_total_available
              FROM product_batches
              WHERE product_id = p_product_id AND (p_allow_expired OR expiry_date > CURRENT_DATE);
              
              IF v_total_available < p_quantity THEN
                  RAISE EXCEPTION 'Insufficient stock. Total stock available: %, requested: %', v_total_available, p_quantity;
              END IF;
              
              -- Loop through batches in FEFO order (earliest expiry first)
              FOR r_batch IN (
                  SELECT id, batch_number, quantity, warehouse_id
                  FROM product_batches
                  WHERE product_id = p_product_id 
                    AND (p_allow_expired OR expiry_date > CURRENT_DATE) 
                    AND quantity > 0
                  ORDER BY expiry_date ASC, created_at ASC
              ) LOOP
                  IF v_remaining_qty <= 0 THEN
                      EXIT;
                  END IF;
                  
                  IF r_batch.quantity >= v_remaining_qty THEN
                      v_deduct := v_remaining_qty;
                  ELSE
                      v_deduct := r_batch.quantity;
                  END IF;
                  
                  -- Deduct from batch
                  UPDATE product_batches
                  SET quantity = quantity - v_deduct,
                      updated_at = NOW()
                  WHERE id = r_batch.id;
                  
                  -- Insert inventory transaction with location data
                  INSERT INTO inventory_transactions (
                      product_id,
                      transaction_type,
                      quantity,
                      batch_number,
                      warehouse_id,
                      notes,
                      organization_id,
                      latitude,
                      longitude,
                      location_accuracy,
                      location_timestamp
                  ) VALUES (
                      p_product_id,
                      'STOCK OUT',
                      v_deduct,
                      r_batch.batch_number,
                      r_batch.warehouse_id,
                      p_notes || ' (Batch: ' || r_batch.batch_number || ')',
                      p_org_id,
                      p_latitude,
                      p_longitude,
                      p_location_accuracy,
                      CASE WHEN p_latitude IS NOT NULL THEN NOW() ELSE NULL END
                  );
                  
                  v_remaining_qty := v_remaining_qty - v_deduct;
              END LOOP;
              
              IF v_remaining_qty > 0 THEN
                  RAISE EXCEPTION 'Deduction failed. Unable to fully satisfy quantity from active batches.';
              END IF;
          END IF;
      END;
      $$ LANGUAGE plpgsql;
    `);

    // 5. RECREATE PROCEDURE: transfer_warehouse_stock
    console.log('Recreating procedure: transfer_warehouse_stock...');
    await client.query(`
      CREATE OR REPLACE FUNCTION transfer_warehouse_stock(
          p_product_id UUID,
          p_batch_number TEXT,
          p_from_wh UUID,
          p_to_wh UUID,
          p_quantity INTEGER,
          p_notes TEXT,
          p_org_id UUID DEFAULT 'd0000000-0000-0000-0000-000000000000',
          p_latitude NUMERIC DEFAULT NULL,
          p_longitude NUMERIC DEFAULT NULL,
          p_location_accuracy NUMERIC DEFAULT NULL
      ) RETURNS VOID AS $$
      DECLARE
          v_from_qty INT;
          v_mfg_date DATE;
          v_expiry_date DATE;
          v_price NUMERIC(12, 2);
      BEGIN
          -- 1. Check from_warehouse stock
          SELECT quantity, manufacturing_date, expiry_date, purchase_price
          INTO v_from_qty, v_mfg_date, v_expiry_date, v_price
          FROM product_batches
          WHERE product_id = p_product_id AND batch_number = p_batch_number AND warehouse_id = p_from_wh;
          
          IF v_from_qty IS NULL OR v_from_qty < p_quantity THEN
              RAISE EXCEPTION 'Insufficient stock in source warehouse. Available: %, Requested: %', COALESCE(v_from_qty, 0), p_quantity;
          END IF;
          
          -- 2. Deduct from source warehouse
          UPDATE product_batches
          SET quantity = quantity - p_quantity,
              updated_at = NOW()
          WHERE product_id = p_product_id AND batch_number = p_batch_number AND warehouse_id = p_from_wh;
          
          -- 3. Add/Upsert in target warehouse
          INSERT INTO product_batches (
              product_id,
              batch_number,
              manufacturing_date,
              expiry_date,
              warehouse_id,
              purchase_price,
              quantity,
              organization_id
          ) VALUES (
              p_product_id,
              p_batch_number,
              v_mfg_date,
              v_expiry_date,
              p_to_wh,
              v_price,
              p_quantity,
              p_org_id
          )
          ON CONFLICT (product_id, batch_number, warehouse_id) DO UPDATE
          SET quantity = product_batches.quantity + EXCLUDED.quantity,
              updated_at = NOW();
              
          -- 4. Record transfer
          INSERT INTO warehouse_transfers (
              product_id,
              batch_number,
              from_warehouse_id,
              to_warehouse_id,
              quantity,
              notes,
              organization_id
          ) VALUES (
              p_product_id,
              p_batch_number,
              p_from_wh,
              p_to_wh,
              p_quantity,
              p_notes,
              p_org_id
          );
          
          -- 5. Record transactions for audit trail (incorporating transfer coordinates)
          -- Out from source
          INSERT INTO inventory_transactions (
              product_id,
              transaction_type,
              quantity,
              batch_number,
              warehouse_id,
              notes,
              organization_id,
              latitude,
              longitude,
              location_accuracy,
              location_timestamp
          ) VALUES (
              p_product_id,
              'STOCK OUT',
              p_quantity,
              p_batch_number,
              p_from_wh,
              'Transfer exit: ' || p_notes,
              p_org_id,
              p_latitude,
              p_longitude,
              p_location_accuracy,
              CASE WHEN p_latitude IS NOT NULL THEN NOW() ELSE NULL END
          );
          
          -- In into target
          INSERT INTO inventory_transactions (
              product_id,
              transaction_type,
              quantity,
              batch_number,
              warehouse_id,
              notes,
              organization_id,
              latitude,
              longitude,
              location_accuracy,
              location_timestamp
          ) VALUES (
              p_product_id,
              'STOCK IN',
              p_quantity,
              p_batch_number,
              p_to_wh,
              'Transfer entry: ' || p_notes,
              p_org_id,
              p_latitude,
              p_longitude,
              p_location_accuracy,
              CASE WHEN p_latitude IS NOT NULL THEN NOW() ELSE NULL END
          );
      END;
      $$ LANGUAGE plpgsql;
    `);

    // 6. SEED MOCK GEOLOCATIONS FOR DEFAULT WAREHOUSES
    console.log('Seeding mock coordinates for default regional warehouses (Hyderabad, Khammam, Warangal)...');
    await client.query(`
      UPDATE warehouses
      SET latitude = 17.385044, 
          longitude = 78.486671, 
          address = 'Opposite Metro Station, Assembly Road', 
          city = 'Hyderabad', 
          state = 'Telangana', 
          country = 'India'
      WHERE warehouse_name = 'Hyderabad Main Hub';

      UPDATE warehouses
      SET latitude = 17.247253, 
          longitude = 80.151355, 
          address = 'Industrial Area, Bypass Road', 
          city = 'Khammam', 
          state = 'Telangana', 
          country = 'India'
      WHERE warehouse_name = 'Khammam Warehouse';

      UPDATE warehouses
      SET latitude = 17.968901, 
          longitude = 79.594055, 
          address = 'Subedari, Collectorate Road', 
          city = 'Warangal', 
          state = 'Telangana', 
          country = 'India'
      WHERE warehouse_name = 'Warangal Depot';
    `);

    console.log('----------------------------------------------------');
    console.log('✅ ALL GEOLOCATION DATABASE MIGRATIONS PASSED!');
    console.log('----------------------------------------------------');

  } catch (err) {
    console.error('\n❌ GEOLOCATION MIGRATIONS FAILED:', err.message);
  } finally {
    await client.end();
  }
}

runLocationMigrations();
