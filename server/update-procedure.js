const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

async function updateProcedure() {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8'));
  const client = new Client({
    connectionString: `postgres://postgres:${config.dbPassword}@${config.dbHost}:5432/postgres`,
    ssl: { rejectUnauthorized: false }
  });

  const sql = `
    CREATE OR REPLACE FUNCTION fefo_stock_out(
        p_product_id UUID,
        p_quantity INTEGER,
        p_notes TEXT,
        p_org_id UUID DEFAULT 'd0000000-0000-0000-0000-000000000000',
        p_allow_expired BOOLEAN DEFAULT FALSE,
        p_batch_number TEXT DEFAULT NULL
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
            
            -- Log transaction
            INSERT INTO inventory_transactions (
                product_id,
                transaction_type,
                quantity,
                batch_number,
                warehouse_id,
                notes,
                organization_id
            ) VALUES (
                p_product_id,
                'STOCK OUT',
                p_quantity,
                p_batch_number,
                r_batch.warehouse_id,
                p_notes || ' (Specific Batch: ' || p_batch_number || ')',
                p_org_id
            );
            
        ELSE
            -- 2. Standard FEFO deduction (across all active non-expired batches)
            -- Calculate total available non-expired stock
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
                
                -- Insert inventory transaction for this batch movement
                INSERT INTO inventory_transactions (
                    product_id,
                    transaction_type,
                    quantity,
                    batch_number,
                    warehouse_id,
                    notes,
                    organization_id
                ) VALUES (
                    p_product_id,
                    'STOCK OUT',
                    v_deduct,
                    r_batch.batch_number,
                    r_batch.warehouse_id,
                    p_notes || ' (Batch: ' || r_batch.batch_number || ')',
                    p_org_id
                );
                
                v_remaining_qty := v_remaining_qty - v_deduct;
            END LOOP;
            
            IF v_remaining_qty > 0 THEN
                RAISE EXCEPTION 'Deduction failed. Unable to fully satisfy quantity from active batches.';
            END IF;
        END IF;
    END;
    $$ LANGUAGE plpgsql;
  `;

  try {
    await client.connect();
    console.log('Postgres connection established. Updating fefo_stock_out procedure...');
    await client.query(sql);
    console.log('fefo_stock_out procedure updated successfully.');
  } catch (err) {
    console.error('Update failure:', err);
  } finally {
    await client.end();
  }
}

updateProcedure();
