const { Client } = require('pg');

async function runMigrations({ host, password }) {
  const pgClient = new Client({
    connectionString: `postgres://postgres:${password}@${host}:5432/postgres`,
    ssl: { rejectUnauthorized: false } // Required for secure Supabase SSL connections
  });

  const sqlMigration = `
    -- Enable UUID extension
    CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

    -- 1. PRODUCTS TABLE
    CREATE TABLE IF NOT EXISTS products (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        product_name TEXT NOT NULL,
        product_code TEXT NOT NULL UNIQUE,
        sku TEXT NOT NULL UNIQUE,
        category TEXT,
        manufacturer TEXT,
        batch_number TEXT,
        expiry_date DATE,
        manufacturing_date DATE,
        unit TEXT DEFAULT 'Packs',
        unit_price NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
        purchase_price NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
        description TEXT,
        qr_identifier TEXT NOT NULL UNIQUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    ALTER TABLE products DISABLE ROW LEVEL SECURITY;

    CREATE INDEX IF NOT EXISTS idx_products_search ON products (sku, product_code, qr_identifier);
    CREATE INDEX IF NOT EXISTS idx_products_name ON products (product_name);

    -- 2. SUPPLIERS TABLE
    CREATE TABLE IF NOT EXISTS suppliers (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        supplier_name TEXT NOT NULL UNIQUE,
        contact_person TEXT,
        phone TEXT,
        email TEXT,
        gst_number TEXT,
        address TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    ALTER TABLE suppliers DISABLE ROW LEVEL SECURITY;

    -- 3. CUSTOMERS TABLE
    CREATE TABLE IF NOT EXISTS customers (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        customer_name TEXT NOT NULL UNIQUE,
        contact_person TEXT,
        phone TEXT,
        email TEXT,
        address TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    ALTER TABLE customers DISABLE ROW LEVEL SECURITY;

    -- 4. WAREHOUSES TABLE
    CREATE TABLE IF NOT EXISTS warehouses (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        warehouse_name TEXT NOT NULL UNIQUE,
        location_code TEXT UNIQUE,
        description TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    ALTER TABLE warehouses DISABLE ROW LEVEL SECURITY;

    -- 5. INVENTORY TABLE
    CREATE TABLE IF NOT EXISTS inventory (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE UNIQUE,
        current_stock INTEGER NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
        minimum_stock INTEGER NOT NULL DEFAULT 10,
        reserved_stock INTEGER NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0),
        reorder_level INTEGER NOT NULL DEFAULT 15,
        last_stock_update TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        warehouse_location TEXT DEFAULT 'Main Warehouse'
    );

    ALTER TABLE inventory DISABLE ROW LEVEL SECURITY;

    CREATE INDEX IF NOT EXISTS idx_inventory_product_id ON inventory (product_id);

    -- 6. INVENTORY TRANSACTIONS TABLE
    CREATE TABLE IF NOT EXISTS inventory_transactions (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        transaction_type TEXT NOT NULL CHECK (transaction_type IN ('STOCK IN', 'STOCK OUT')),
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        notes TEXT
    );

    ALTER TABLE inventory_transactions DISABLE ROW LEVEL SECURITY;

    CREATE INDEX IF NOT EXISTS idx_transactions_product_timestamp ON inventory_transactions (product_id, timestamp DESC);

    -- 7. PURCHASE ORDERS TABLE
    CREATE TABLE IF NOT EXISTS purchase_orders (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
        order_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'COMPLETED', 'CANCELLED')),
        notes TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    ALTER TABLE purchase_orders DISABLE ROW LEVEL SECURITY;

    -- 8. PURCHASE ORDER ITEMS TABLE
    CREATE TABLE IF NOT EXISTS purchase_order_items (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        po_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
        product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
        quantity_ordered INTEGER NOT NULL CHECK (quantity_ordered > 0),
        quantity_received INTEGER NOT NULL DEFAULT 0 CHECK (quantity_received >= 0),
        unit_price NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    ALTER TABLE purchase_order_items DISABLE ROW LEVEL SECURITY;

    -- 9. DISPATCH ORDERS TABLE
    CREATE TABLE IF NOT EXISTS dispatch_orders (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
        dispatch_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'DISPATCHED', 'CANCELLED')),
        invoice_number TEXT UNIQUE,
        notes TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    ALTER TABLE dispatch_orders DISABLE ROW LEVEL SECURITY;

    -- 10. DISPATCH ORDER ITEMS TABLE
    CREATE TABLE IF NOT EXISTS dispatch_order_items (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        do_id UUID NOT NULL REFERENCES dispatch_orders(id) ON DELETE CASCADE,
        product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
        quantity_dispatched INTEGER NOT NULL CHECK (quantity_dispatched > 0),
        unit_price NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    ALTER TABLE dispatch_order_items DISABLE ROW LEVEL SECURITY;

    -- 11. NOTIFICATIONS TABLE
    CREATE TABLE IF NOT EXISTS notifications (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        type TEXT NOT NULL, -- 'LOW_STOCK', 'OUT_OF_STOCK', 'EXPIRY_SOON', 'EXPIRED', 'SYSTEM'
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        read_status BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    ALTER TABLE notifications DISABLE ROW LEVEL SECURITY;

    -- 12. AUDIT LOGS TABLE
    CREATE TABLE IF NOT EXISTS audit_logs (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        action_type TEXT NOT NULL, -- 'INSERT', 'UPDATE', 'DELETE'
        table_name TEXT NOT NULL,
        record_id UUID,
        changed_by TEXT DEFAULT 'SYSTEM',
        old_values TEXT,
        new_values TEXT,
        timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    ALTER TABLE audit_logs DISABLE ROW LEVEL SECURITY;

    -- ========================================================
    -- PROCEDURES & TRIGGERS
    -- ========================================================

    -- A. CREATE PRODUCT INVENTORY ROW TRIGGER
    CREATE OR REPLACE FUNCTION trg_fn_create_product_inventory_row()
    RETURNS TRIGGER AS $$
    BEGIN
        INSERT INTO inventory (product_id, current_stock, minimum_stock, reorder_level, warehouse_location, last_stock_update)
        VALUES (NEW.id, 0, 10, 15, 'Main Warehouse', NOW())
        ON CONFLICT (product_id) DO NOTHING;
        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    DROP TRIGGER IF EXISTS trg_create_product_inventory ON products;
    CREATE TRIGGER trg_create_product_inventory
    AFTER INSERT ON products
    FOR EACH ROW
    EXECUTE FUNCTION trg_fn_create_product_inventory_row();

    -- B. PROCESS TRANSACTION TRIGGER (STOCKS CALCS)
    CREATE OR REPLACE FUNCTION trg_fn_process_inventory_transaction()
    RETURNS TRIGGER AS $$
    DECLARE
        v_current_stock INTEGER;
    BEGIN
        -- Ensure inventory row exists
        INSERT INTO inventory (product_id, current_stock, last_stock_update)
        VALUES (NEW.product_id, 0, NOW())
        ON CONFLICT (product_id) DO NOTHING;

        IF NEW.transaction_type = 'STOCK IN' THEN
            UPDATE inventory
            SET current_stock = current_stock + NEW.quantity,
                last_stock_update = NOW()
            WHERE product_id = NEW.product_id;
        ELSIF NEW.transaction_type = 'STOCK OUT' THEN
            SELECT current_stock INTO v_current_stock FROM inventory WHERE product_id = NEW.product_id;
            
            IF v_current_stock IS NULL OR v_current_stock < NEW.quantity THEN
                RAISE EXCEPTION 'Insufficient stock. Available: %, Requested: %', COALESCE(v_current_stock, 0), NEW.quantity;
            END IF;

            UPDATE inventory
            SET current_stock = current_stock - NEW.quantity,
                last_stock_update = NOW()
            WHERE product_id = NEW.product_id;
        END IF;

        -- Write Audit Log
        INSERT INTO audit_logs (action_type, table_name, record_id, new_values)
        VALUES (
            'INSERT',
            'inventory_transactions',
            NEW.id,
            json_build_object('product_id', NEW.product_id, 'type', NEW.transaction_type, 'qty', NEW.quantity)::text
        );

        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    DROP TRIGGER IF EXISTS trg_process_inventory_transaction ON inventory_transactions;
    CREATE TRIGGER trg_process_inventory_transaction
    BEFORE INSERT ON inventory_transactions
    FOR EACH ROW
    EXECUTE FUNCTION trg_fn_process_inventory_transaction();

    -- C. SAFETY & REORDER LIMITS NOTIFICATIONS TRIGGER
    CREATE OR REPLACE FUNCTION trg_fn_check_stock_limits()
    RETURNS TRIGGER AS $$
    DECLARE
        v_prod_name TEXT;
    BEGIN
        SELECT product_name INTO v_prod_name FROM products WHERE id = NEW.product_id;

        IF NEW.current_stock = 0 THEN
            INSERT INTO notifications (type, title, message)
            VALUES (
                'OUT_OF_STOCK',
                'Critical: Out of Stock',
                'Product "' || v_prod_name || '" is completely out of stock!'
            );
        ELSIF NEW.current_stock < NEW.minimum_stock THEN
            INSERT INTO notifications (type, title, message)
            VALUES (
                'LOW_STOCK',
                'Warning: Low Stock Alert',
                'Product "' || v_prod_name || '" has fallen below safety minimum (Current: ' || NEW.current_stock || ', Safety Limit: ' || NEW.minimum_stock || ')'
            );
        END IF;
        
        -- Logging update audit
        INSERT INTO audit_logs (action_type, table_name, record_id, old_values, new_values)
        VALUES (
            'UPDATE',
            'inventory',
            NEW.id,
            json_build_object('stock', OLD.current_stock)::text,
            json_build_object('stock', NEW.current_stock)::text
        );

        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    DROP TRIGGER IF EXISTS trg_check_stock_limits ON inventory;
    CREATE TRIGGER trg_check_stock_limits
    AFTER UPDATE OF current_stock ON inventory
    FOR EACH ROW
    EXECUTE FUNCTION trg_fn_check_stock_limits();

    -- D. AUTOMATE PO COMPLETION STOCK IN TRIGGER
    CREATE OR REPLACE FUNCTION trg_fn_process_po_completion()
    RETURNS TRIGGER AS $$
    DECLARE
        item RECORD;
        v_supp_name TEXT;
    BEGIN
        IF NEW.status = 'COMPLETED' AND OLD.status = 'PENDING' THEN
            SELECT supplier_name INTO v_supp_name FROM suppliers WHERE id = NEW.supplier_id;
            
            FOR item IN SELECT * FROM purchase_order_items WHERE po_id = NEW.id LOOP
                -- Insert transaction
                INSERT INTO inventory_transactions (product_id, transaction_type, quantity, notes)
                VALUES (item.product_id, 'STOCK IN', item.quantity_ordered, 'Fulfillment of PO #' || NEW.id || ' from ' || v_supp_name);
                
                -- Mark item quantity received
                UPDATE purchase_order_items
                SET quantity_received = quantity_ordered
                WHERE id = item.id;
            END LOOP;

            -- System notification
            INSERT INTO notifications (type, title, message)
            VALUES (
                'SYSTEM',
                'Purchase Order Received',
                'Stock from Purchase Order #' || NEW.id || ' has been received and checked into inventory.'
            );
        END IF;
        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    DROP TRIGGER IF EXISTS trg_process_po_completion ON purchase_orders;
    CREATE TRIGGER trg_process_po_completion
    AFTER UPDATE OF status ON purchase_orders
    FOR EACH ROW
    EXECUTE FUNCTION trg_fn_process_po_completion();

    -- E. AUTOMATE DISPATCH SHIPMENT STOCK OUT TRIGGER
    CREATE OR REPLACE FUNCTION trg_fn_process_do_completion()
    RETURNS TRIGGER AS $$
    DECLARE
        item RECORD;
        v_cust_name TEXT;
    BEGIN
        IF NEW.status = 'DISPATCHED' AND OLD.status = 'PENDING' THEN
            SELECT customer_name INTO v_cust_name FROM customers WHERE id = NEW.customer_id;
            
            FOR item IN SELECT * FROM dispatch_order_items WHERE do_id = NEW.id LOOP
                -- Insert stock-out transaction
                INSERT INTO inventory_transactions (product_id, transaction_type, quantity, notes)
                VALUES (item.product_id, 'STOCK OUT', item.quantity_dispatched, 'Dispatch order shipment #' || NEW.id || ' to ' || v_cust_name);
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

    DROP TRIGGER IF EXISTS trg_process_do_completion ON dispatch_orders;
    CREATE TRIGGER trg_process_do_completion
    AFTER UPDATE OF status ON dispatch_orders
    FOR EACH ROW
    EXECUTE FUNCTION trg_fn_process_do_completion();
  `;

  try {
    await pgClient.connect();
    console.log('Postgres connection established. Running schema setup...');
    await pgClient.query(sqlMigration);
    console.log('Tables, indexes, and triggers configured successfully.');

    // Seed mock data if database is empty
    const prodCountRes = await pgClient.query('SELECT COUNT(*) FROM products');
    const count = parseInt(prodCountRes.rows[0].count);
    
    if (count === 0) {
      console.log('Seeding B2B Enterprise medical database catalog...');

      // 1. Seed Warehouses
      const w1Id = '41530b1e-7b78-43d9-959c-851532050db1';
      const w2Id = '41530b1e-7b78-43d9-959c-851532050db2';
      await pgClient.query(`
        INSERT INTO warehouses (id, warehouse_name, location_code, description)
        VALUES 
        ('${w1Id}', 'Main Storage Hub', 'WH-MAIN', 'Central ambient temperature storage facility'),
        ('${w2Id}', 'Cold Chain Room', 'WH-COLD', 'Refrigerated vaccines and biologics room (2-8 C)')
        ON CONFLICT DO NOTHING;
      `);

      // 2. Seed Suppliers
      const s1Id = '759f2c16-95ff-4ab5-bc65-0c15320a1111';
      const s2Id = '759f2c16-95ff-4ab5-bc65-0c15320a2222';
      const s3Id = '759f2c16-95ff-4ab5-bc65-0c15320a3333';
      await pgClient.query(`
        INSERT INTO suppliers (id, supplier_name, contact_person, phone, email, gst_number, address)
        VALUES 
        ('${s1Id}', 'Sandoz Biotech Ltd', 'Gerd Mueller', '+49 89 2400', 'logistics@sandoz.com', 'GST-DE209302', 'Munich, Germany'),
        ('${s2Id}', 'Pfizer Global Logistics', 'Sarah Connor', '+1 800 2422', 'b2b-orders@pfizer.com', 'GST-US882201', 'New York, USA'),
        ('${s3Id}', 'Eli Lilly Distribution', 'John Smith', '+1 317 276', 'supplychain@lilly.com', 'GST-IN220892', 'Indianapolis, USA')
        ON CONFLICT DO NOTHING;
      `);

      // 3. Seed Customers
      const c1Id = '0892b1e2-b7b5-4b77-a8a2-2309852c0011';
      const c2Id = '0892b1e2-b7b5-4b77-a8a2-2309852c0022';
      const c3Id = '0892b1e2-b7b5-4b77-a8a2-2309852c0033';
      await pgClient.query(`
        INSERT INTO customers (id, customer_name, contact_person, phone, email, address)
        VALUES 
        ('${c1Id}', 'St. Mary General Hospital', 'Dr. Adams', '+1 555 0192', 'procurement@stmary.org', '100 Medical Plaza, Chicago IL'),
        ('${c2Id}', 'Metro Health Pediatric Clinic', 'Clara Barton', '+1 555 0144', 'billing@metrohealth.com', '45 Wellness Way, Detroit MI'),
        ('${c3Id}', 'City Care Chain Pharmacy', 'Robert Koch', '+1 555 0188', 'inventory@citycare.com', '808 Broadway, New York NY')
        ON CONFLICT DO NOTHING;
      `);

      // 4. Seed Products
      const p1Id = 'a1111111-1111-1111-1111-111111111111';
      const p2Id = 'b2222222-2222-2222-2222-222222222222';
      const p3Id = 'c3333333-3333-3333-3333-333333333333';
      const p4Id = 'd4444444-4444-4444-4444-444444444444';
      const p5Id = 'e5555555-5555-5555-5555-555555555555';
      const p6Id = 'f6666666-6666-6666-6666-666666666666';

      await pgClient.query(`
        INSERT INTO products (id, product_name, product_code, sku, category, manufacturer, batch_number, expiry_date, manufacturing_date, unit, unit_price, purchase_price, description, qr_identifier)
        VALUES 
        ('${p1Id}', 'EpiPen 0.3mg Auto-Injector (2-Pack)', '802422031045', 'EPI-300-AUTO', 'Emergency Care', 'Mylan Specialty', 'EPI7711', '2027-04-10', '2025-04-10', 'Packs', 145.00, 90.00, 'Autoinjector for emergency treatment of life-threatening allergic reactions (anaphylaxis).', 'prod_epi_300'),
        ('${p2Id}', 'Pfizer COVID-19 Vaccine (10-Dose Vial)', '802422031088', 'COV-PFI-10D', 'Vaccines', 'Pfizer Inc.', 'PFI8021', '2026-11-20', '2024-11-20', 'Vials', 220.00, 150.00, 'mRNA vaccine for active immunization to prevent COVID-19 infection. Requires ultra-cold storage.', 'prod_cov_pfi'),
        ('${p3Id}', 'Humalog 100 U/mL KwikPen (5-Pack)', '802422031099', 'HUM-100-KP5', 'Antidiabetics', 'Eli Lilly & Co.', 'LIL9018', '2027-08-30', '2025-08-30', 'Packs', 325.00, 210.00, 'Rapid-acting human insulin analog to manage blood sugar levels in diabetes.', 'prod_hum_100'),
        ('${p4Id}', 'Surgical Nitrile Gloves (Box of 100)', '802422031012', 'GLV-NIT-BOX', 'Surgical Supplies', 'Ansell Healthcare', 'ANS3010', '2030-05-15', '2025-05-15', 'Boxes', 18.50, 9.00, 'Powder-free textured nitrile examination gloves, sterile.', 'prod_glv_nit'),
        ('${p5Id}', 'Lipitor 20mg Tablets (90-Count)', '802422031034', 'LIP-20-TAB90', 'Cardiovascular', 'Viatris Inc.', 'VIA4092', '2028-02-15', '2025-02-15', 'Bottles', 85.00, 45.00, 'Lipid-lowering statin medication used to treat high cholesterol.', 'prod_lip_20'),
        ('${p6Id}', 'Ventolin HFA 90mcg Inhaler', '802422031055', 'VEN-90-INH', 'Respiratory', 'GlaxoSmithKline', 'GSK1044', '2027-02-28', '2025-02-28', 'Inhalers', 65.00, 35.00, 'Albuterol sulfate inhalation aerosol for treatment of asthma.', 'prod_ven_90');
      `);

      // 5. Update Inventory Configurations
      await pgClient.query(`
        UPDATE inventory SET minimum_stock = 25, reorder_level = 35, warehouse_location = 'Aisle E-2' WHERE product_id = '${p1Id}';
        UPDATE inventory SET minimum_stock = 10, reorder_level = 20, warehouse_location = 'Cold Storage Room' WHERE product_id = '${p2Id}';
        UPDATE inventory SET minimum_stock = 20, reorder_level = 30, warehouse_location = 'Cold Storage Room' WHERE product_id = '${p3Id}';
        UPDATE inventory SET minimum_stock = 100, reorder_level = 150, warehouse_location = 'Aisle B-1' WHERE product_id = '${p4Id}';
        UPDATE inventory SET minimum_stock = 50, reorder_level = 70, warehouse_location = 'Aisle A-3' WHERE product_id = '${p5Id}';
        UPDATE inventory SET minimum_stock = 30, reorder_level = 45, warehouse_location = 'Aisle D-4' WHERE product_id = '${p6Id}';
      `);

      // 6. Insert Transactions (Updating stock counts)
      await pgClient.query(`
        -- EpiPen (Low Stock Alert: current stock 8, minimum 25)
        INSERT INTO inventory_transactions (product_id, transaction_type, quantity, timestamp, notes)
        VALUES 
        ('${p1Id}', 'STOCK IN', 50, NOW() - INTERVAL '6 days', 'Supplier shipment received'),
        ('${p1Id}', 'STOCK OUT', 35, NOW() - INTERVAL '3 days', 'Hospital clinic order'),
        ('${p1Id}', 'STOCK OUT', 7, NOW() - INTERVAL '1 day', 'Emergency prescription distribution');

        -- COVID Vaccine (Healthy: current stock 40, minimum 10)
        INSERT INTO inventory_transactions (product_id, transaction_type, quantity, timestamp, notes)
        VALUES 
        ('${p2Id}', 'STOCK IN', 50, NOW() - INTERVAL '5 days', 'Cold chain delivery batch #12'),
        ('${p2Id}', 'STOCK OUT', 10, NOW() - INTERVAL '2 days', 'Community clinic dispatch');

        -- Humalog Insulin (Healthy: current stock 35, minimum 20)
        INSERT INTO inventory_transactions (product_id, transaction_type, quantity, timestamp, notes)
        VALUES 
        ('${p3Id}', 'STOCK IN', 60, NOW() - INTERVAL '4 days', 'Lilly distributor check-in'),
        ('${p3Id}', 'STOCK OUT', 25, NOW() - INTERVAL '1 day', 'Regional pharmacy dispatch');

        -- Nitrile Gloves (Healthy: current stock 150, minimum 100)
        INSERT INTO inventory_transactions (product_id, transaction_type, quantity, timestamp, notes)
        VALUES 
        ('${p4Id}', 'STOCK IN', 300, NOW() - INTERVAL '7 days', 'Bulk pallet receipt'),
        ('${p4Id}', 'STOCK OUT', 150, NOW() - INTERVAL '4 days', 'Surgical unit distribution');

        -- Lipitor (Healthy: current stock 85, minimum 50)
        INSERT INTO inventory_transactions (product_id, transaction_type, quantity, timestamp, notes)
        VALUES 
        ('${p5Id}', 'STOCK IN', 120, NOW() - INTERVAL '6 days', 'Imported statin batch #882'),
        ('${p5Id}', 'STOCK OUT', 35, NOW() - INTERVAL '2 days', 'City care pharmacy fulfillment');

        -- Ventolin Inhaler (Low Stock Alert: current stock 12, minimum 30)
        INSERT INTO inventory_transactions (product_id, transaction_type, quantity, timestamp, notes)
        VALUES 
        ('${p6Id}', 'STOCK IN', 70, NOW() - INTERVAL '5 days', 'GSK shipment batch #A4'),
        ('${p6Id}', 'STOCK OUT', 48, NOW() - INTERVAL '3 days', 'Asthma clinic fulfillment dispatch'),
        ('${p6Id}', 'STOCK OUT', 10, NOW() - INTERVAL '1 day', 'Local hospital emergency request');
      `);

      // 7. Seed completed/pending Purchase Orders and items
      const po1Id = 'b0123456-7b78-43d9-959c-851532050001';
      const po2Id = 'b0123456-7b78-43d9-959c-851532050002';
      await pgClient.query(`
        INSERT INTO purchase_orders (id, supplier_id, order_date, status, notes)
        VALUES 
        ('${po1Id}', '${s1Id}', NOW() - INTERVAL '8 days', 'COMPLETED', 'Initial inventory batch purchase'),
        ('${po2Id}', '${s2Id}', NOW() - INTERVAL '1 day', 'PENDING', 'Expedited winter vaccine batch reorder');

        INSERT INTO purchase_order_items (po_id, product_id, quantity_ordered, quantity_received, unit_price)
        VALUES 
        ('${po1Id}', '${p1Id}', 50, 50, 90.00),
        ('${po2Id}', '${p2Id}', 30, 0, 150.00);
      `);

      // 8. Seed completed/pending Dispatches and items
      const do1Id = 'd0123456-7b78-43d9-959c-851532050001';
      const do2Id = 'd0123456-7b78-43d9-959c-851532050002';
      await pgClient.query(`
        INSERT INTO dispatch_orders (id, customer_id, dispatch_date, status, invoice_number, notes)
        VALUES 
        ('${do1Id}', '${c1Id}', NOW() - INTERVAL '3 days', 'DISPATCHED', 'INV-2026-0001', 'Standard ward fulfillment'),
        ('${do2Id}', '${c2Id}', NOW() - INTERVAL '2 hours', 'PENDING', 'INV-2026-0002', 'Urgent pediatric request');

        INSERT INTO dispatch_order_items (do_id, product_id, quantity_dispatched, unit_price)
        VALUES 
        ('${do1Id}', '${p1Id}', 35, 145.00),
        ('${do2Id}', '${p6Id}', 10, 65.00);
      `);

      console.log('B2B Enterprise database seeded successfully.');
    }
  } catch (err) {
    console.error('Migration runtime failure:', err);
    throw err;
  } finally {
    await pgClient.end();
  }
}

module.exports = { runMigrations };
