const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

async function runSaaSMigrations() {
  const configPath = path.join(__dirname, '..', 'config.json');
  if (!fs.existsSync(configPath)) {
    console.error('config.json not found! Cannot run migrations.');
    process.exit(1);
  }

  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const { dbHost, dbPassword } = config;

  if (!dbHost || !dbPassword) {
    console.error('dbHost or dbPassword missing from config.json!');
    process.exit(1);
  }

  const client = new Client({
    connectionString: `postgres://postgres:${dbPassword}@${dbHost}:5432/postgres`,
    ssl: { rejectUnauthorized: false }
  });

  const sql = `
    -- Enable UUID extension
    CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

    -- 1. ORGANIZATIONS
    CREATE TABLE IF NOT EXISTS organizations (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        name TEXT NOT NULL,
        slug TEXT UNIQUE NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    -- Seed default organization
    INSERT INTO organizations (id, name, slug)
    VALUES ('d0000000-0000-0000-0000-000000000000', 'MediTrack AI Default Org', 'meditrack-default')
    ON CONFLICT (id) DO NOTHING;

    -- 2. USERS
    CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000',
        email TEXT UNIQUE NOT NULL,
        role TEXT NOT NULL DEFAULT 'Viewer' CHECK (role IN ('Super Admin', 'Organization Admin', 'Inventory Manager', 'Warehouse Staff', 'Sales Staff', 'Viewer')),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    -- Seed default user
    INSERT INTO users (id, organization_id, email, role)
    VALUES ('00000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000000', 'admin@meditrack.ai', 'Super Admin')
    ON CONFLICT (id) DO NOTHING;

    -- 3. ALTER EXISTING TABLES
    ALTER TABLE products ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000';
    ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000';
    ALTER TABLE customers ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000';
    ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000';
    ALTER TABLE inventory ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000';
    ALTER TABLE inventory_transactions ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000';
    ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000';
    ALTER TABLE purchase_order_items ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000';
    ALTER TABLE dispatch_orders ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000';
    ALTER TABLE dispatch_order_items ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000';
    ALTER TABLE notifications ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000';
    ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000';

    -- Alter inventory_transactions to support batch and warehouse reference
    ALTER TABLE inventory_transactions ADD COLUMN IF NOT EXISTS batch_number TEXT;
    ALTER TABLE inventory_transactions ADD COLUMN IF NOT EXISTS warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL;

    -- Drop old purchase order status check constraint FIRST
    ALTER TABLE purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_status_check;

    -- Now update existing status values to match new statuses (COMPLETED -> RECEIVED, PENDING -> ORDERED)
    UPDATE purchase_orders SET status = 'RECEIVED' WHERE status = 'COMPLETED';
    UPDATE purchase_orders SET status = 'ORDERED' WHERE status = 'PENDING';

    -- Add the new constraint with all B2B stages
    ALTER TABLE purchase_orders ADD CONSTRAINT purchase_orders_status_check 
        CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'));

    -- Alter dispatch_orders status constraints to reflect B2B stages
    ALTER TABLE dispatch_orders DROP CONSTRAINT IF EXISTS dispatch_orders_status_check;
    ALTER TABLE dispatch_orders ADD CONSTRAINT dispatch_orders_status_check 
        CHECK (status IN ('PENDING', 'RESERVED', 'DISPATCHED', 'CANCELLED'));

    -- 4. CATEGORIES TABLE
    CREATE TABLE IF NOT EXISTS categories (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000',
        name TEXT NOT NULL,
        description TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        UNIQUE (organization_id, name)
    );

    -- Seed categories from products
    INSERT INTO categories (name)
    SELECT DISTINCT category FROM products WHERE category IS NOT NULL AND category <> ''
    ON CONFLICT (organization_id, name) DO NOTHING;

    -- 5. PRODUCT BATCHES TABLE (Tracks batch level inventory details)
    CREATE TABLE IF NOT EXISTS product_batches (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000',
        product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        batch_number TEXT NOT NULL,
        manufacturing_date DATE,
        expiry_date DATE NOT NULL,
        warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
        purchase_price NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
        quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        UNIQUE (product_id, batch_number, warehouse_id)
    );

    -- Migrate existing inventory to default batches to avoid data loss
    INSERT INTO product_batches (product_id, batch_number, manufacturing_date, expiry_date, quantity, purchase_price, warehouse_id)
    SELECT 
        p.id, 
        COALESCE(p.batch_number, 'LEGACY-01'), 
        COALESCE(p.manufacturing_date, '2025-01-01'::DATE), 
        COALESCE(p.expiry_date, '2028-12-31'::DATE), 
        COALESCE(i.current_stock, 0),
        p.purchase_price,
        (SELECT id FROM warehouses LIMIT 1) -- Assign to first available warehouse
    FROM products p
    LEFT JOIN inventory i ON i.product_id = p.id
    ON CONFLICT (product_id, batch_number, warehouse_id) DO NOTHING;

    -- 6. WAREHOUSE TRANSFERS TABLE
    CREATE TABLE IF NOT EXISTS warehouse_transfers (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000',
        product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        batch_number TEXT NOT NULL,
        from_warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
        to_warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('PENDING', 'COMPLETED', 'CANCELLED')),
        transfer_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        notes TEXT
    );

    -- 7. AI FORECASTS TABLE
    CREATE TABLE IF NOT EXISTS ai_forecasts (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000',
        product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE UNIQUE,
        avg_daily_usage NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
        estimated_days_remaining NUMERIC(10, 2),
        predicted_demand_30d INTEGER,
        recommended_reorder INTEGER,
        forecast_date TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    -- 8. REORDER RECOMMENDATIONS TABLE
    CREATE TABLE IF NOT EXISTS reorder_recommendations (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000',
        product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE UNIQUE,
        current_stock INTEGER NOT NULL,
        reorder_level INTEGER NOT NULL,
        recommended_quantity INTEGER NOT NULL,
        preferred_supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ORDERED', 'DISMISSED')),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    -- 9. TRANSACTION PROCEDURES (STOCK_IN & FEFO_STOCK_OUT)
    
    CREATE OR REPLACE FUNCTION stock_in(
        p_product_id UUID,
        p_batch_number TEXT,
        p_mfg_date DATE,
        p_expiry_date DATE,
        p_warehouse_id UUID,
        p_purchase_price NUMERIC,
        p_quantity INTEGER,
        p_notes TEXT,
        p_org_id UUID DEFAULT 'd0000000-0000-0000-0000-000000000000'
    ) RETURNS VOID AS $$
    BEGIN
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
            p_org_id
        )
        ON CONFLICT (product_id, batch_number, warehouse_id) DO UPDATE
        SET quantity = product_batches.quantity + EXCLUDED.quantity,
            expiry_date = EXCLUDED.expiry_date,
            manufacturing_date = COALESCE(EXCLUDED.manufacturing_date, product_batches.manufacturing_date),
            purchase_price = EXCLUDED.purchase_price,
            updated_at = NOW();

        -- 2. Insert transaction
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
            'STOCK IN',
            p_quantity,
            p_batch_number,
            p_warehouse_id,
            p_notes || ' (Batch: ' || p_batch_number || ')',
            p_org_id
        );
    END;
    $$ LANGUAGE plpgsql;

    CREATE OR REPLACE FUNCTION fefo_stock_out(
        p_product_id UUID,
        p_quantity INTEGER,
        p_notes TEXT,
        p_org_id UUID DEFAULT 'd0000000-0000-0000-0000-000000000000'
    ) RETURNS VOID AS $$
    DECLARE
        r_batch RECORD;
        v_remaining_qty INT := p_quantity;
        v_deduct INT;
        v_total_available INT;
    BEGIN
        -- 1. Calculate total available non-expired stock
        SELECT COALESCE(SUM(quantity), 0)
        INTO v_total_available
        FROM product_batches
        WHERE product_id = p_product_id AND expiry_date > CURRENT_DATE;
        
        IF v_total_available < p_quantity THEN
            RAISE EXCEPTION 'Insufficient stock. Total non-expired stock available: %, requested: %', v_total_available, p_quantity;
        END IF;
        
        -- 2. Loop through non-expired batches in FEFO order (earliest expiry first)
        FOR r_batch IN (
            SELECT id, batch_number, quantity, warehouse_id
            FROM product_batches
            WHERE product_id = p_product_id AND expiry_date > CURRENT_DATE AND quantity > 0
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
    END;
    $$ LANGUAGE plpgsql;

    -- WAREHOUSE TRANSFER PROCEDURE
    CREATE OR REPLACE FUNCTION transfer_warehouse_stock(
        p_product_id UUID,
        p_batch_number TEXT,
        p_from_wh UUID,
        p_to_wh UUID,
        p_quantity INTEGER,
        p_notes TEXT,
        p_org_id UUID DEFAULT 'd0000000-0000-0000-0000-000000000000'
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
        
        -- 5. Record transactions for audit trail
        -- Out from source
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
            p_from_wh,
            'Transfer exit: ' || p_notes,
            p_org_id
        );
        
        -- In into target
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
            'STOCK IN',
            p_quantity,
            p_batch_number,
            p_to_wh,
            'Transfer entry: ' || p_notes,
            p_org_id
        );
    END;
    $$ LANGUAGE plpgsql;

    -- 10. REBUILD PO AND DO TRIGGER FUNCTIONS
    
    -- PO completions: Disable automatic stock-in to prevent double counts when batches are manually checking in.
    -- We can drop the trigger entirely or change the trigger to only do the notification.
    CREATE OR REPLACE FUNCTION trg_fn_process_po_completion()
    RETURNS TRIGGER AS $$
    BEGIN
        IF NEW.status = 'RECEIVED' AND OLD.status <> 'RECEIVED' THEN
            -- System notification only. We will check in stock via client using batch details.
            INSERT INTO notifications (type, title, message)
            VALUES (
                'SYSTEM',
                'Purchase Order Received',
                'Purchase Order #' || NEW.id || ' has been fully received and verified.'
            );
        END IF;
        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    -- Rebuild the DO completions trigger to apply FEFO stock-out
    CREATE OR REPLACE FUNCTION trg_fn_process_do_completion()
    RETURNS TRIGGER AS $$
    DECLARE
        item RECORD;
        v_cust_name TEXT;
    BEGIN
        IF NEW.status = 'DISPATCHED' AND OLD.status <> 'DISPATCHED' THEN
            SELECT customer_name INTO v_cust_name FROM customers WHERE id = NEW.customer_id;
            
            FOR item IN SELECT * FROM dispatch_order_items WHERE do_id = NEW.id LOOP
                -- Call FEFO stock out!
                PERFORM fefo_stock_out(item.product_id, item.quantity_dispatched, 'Dispatch order shipment #' || NEW.id || ' to ' || v_cust_name, NEW.organization_id);
            END LOOP;

            -- System notification
            INSERT INTO notifications (type, title, message)
            VALUES (
                'SYSTEM',
                'Dispatch Order Shipped',
                'Dispatch Invoice ' || COALESCE(NEW.invoice_number, NEW.id::text) || ' has been shipped to customer.'
            );
        END IF;
        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
  `;

  try {
    await client.connect();
    console.log('Postgres connection established. Running SaaS migrations...');
    await client.query(sql);
    console.log('SaaS Migrations executed successfully.');
  } catch (err) {
    console.error('Migration runtime failure:', err);
  } finally {
    await client.end();
  }
}

runSaaSMigrations();
