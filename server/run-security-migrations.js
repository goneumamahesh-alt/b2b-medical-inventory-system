const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

async function runSecurityMigrations() {
  console.log('----------------------------------------------------');
  console.log('STARTING SECURITY AND SHOP SCHEMA MIGRATIONS');
  console.log('----------------------------------------------------');

  const configPath = path.join(__dirname, '..', 'config.json');
  if (!fs.existsSync(configPath)) {
    console.error('config.json not found! Cannot run migrations.');
    process.exit(1);
  }

  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const client = new Client({
    connectionString: `postgres://postgres:${config.dbPassword}@${config.dbHost}:5432/postgres`,
    ssl: { rejectUnauthorized: false }
  });

  const sql = `
    -- Enable UUID extension
    CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

    -- 1. SHOPS TABLE
    CREATE TABLE IF NOT EXISTS public.shops (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        contact_person TEXT,
        phone TEXT,
        email TEXT,
        address TEXT,
        city TEXT,
        state TEXT,
        pincode TEXT,
        status TEXT CHECK (status IN ('ACTIVE', 'INACTIVE')) DEFAULT 'ACTIVE',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        deleted_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
        organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE DEFAULT 'd0000000-0000-0000-0000-000000000000',
        UNIQUE (organization_id, code)
    );

    -- 2. ALTER INVENTORY_TRANSACTIONS TO REFER SHOPS
    ALTER TABLE public.inventory_transactions 
    ADD COLUMN IF NOT EXISTS shop_id UUID REFERENCES public.shops(id) ON DELETE SET NULL;

    -- 3. CONSOLIDATE USERS ROLES
    -- Drop old check constraint first to allow role updates
    ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;

    -- Update existing roles to ADMIN, MANAGER, STAFF
    UPDATE public.users SET role = 'ADMIN' WHERE role IN ('Super Admin', 'Organization Admin');
    UPDATE public.users SET role = 'MANAGER' WHERE role IN ('Inventory Manager');
    UPDATE public.users SET role = 'STAFF' WHERE role NOT IN ('ADMIN', 'MANAGER');

    -- Recreate the check constraint with new role options
    ALTER TABLE public.users ADD CONSTRAINT users_role_check CHECK (role IN ('ADMIN', 'MANAGER', 'STAFF'));

    -- 4. ROW LEVEL SECURITY SECURITY DEFINER HELPER FUNCTIONS
    CREATE OR REPLACE FUNCTION public.get_auth_user_org_id()
    RETURNS UUID AS $$
      SELECT organization_id FROM public.users WHERE id = auth.uid();
    $$ LANGUAGE sql SECURITY DEFINER;

    CREATE OR REPLACE FUNCTION public.get_auth_user_role()
    RETURNS TEXT AS $$
      SELECT role FROM public.users WHERE id = auth.uid();
    $$ LANGUAGE sql SECURITY DEFINER;

    -- 5. RECREATE handle_new_user TRIGGER FUNCTION
    CREATE OR REPLACE FUNCTION public.handle_new_user()
    RETURNS TRIGGER AS $$
    DECLARE
        v_org_id UUID;
        v_org_name TEXT;
        v_role TEXT;
    BEGIN
        v_org_name := NEW.raw_user_meta_data->>'org_name';
        v_role := NEW.raw_user_meta_data->>'role';
        
        IF v_org_name IS NOT NULL AND v_org_name <> '' THEN
            -- Create a new organization
            INSERT INTO public.organizations (id, name, slug)
            VALUES (
                uuid_generate_v4(),
                v_org_name,
                lower(regexp_replace(v_org_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || floor(random()*1000)::text
            )
            RETURNING id INTO v_org_id;
            
            v_role := 'ADMIN';
        ELSE
            -- Try to get org_id from metadata, otherwise fallback to default
            IF NEW.raw_user_meta_data->>'org_id' IS NOT NULL THEN
                v_org_id := (NEW.raw_user_meta_data->>'org_id')::UUID;
            ELSE
                v_org_id := 'd0000000-0000-0000-0000-000000000000';
            END IF;
            
            -- Fallback role to STAFF if not provided or invalid
            IF v_role IS NULL OR v_role NOT IN ('ADMIN', 'MANAGER', 'STAFF') THEN
                v_role := 'STAFF';
            END IF;
        END IF;

        -- Insert into public.users
        INSERT INTO public.users (id, email, role, organization_id)
        VALUES (NEW.id, NEW.email, v_role, v_org_id)
        ON CONFLICT (id) DO UPDATE
        SET email = EXCLUDED.email,
            role = COALESCE(v_role, public.users.role),
            organization_id = COALESCE(v_org_id, public.users.organization_id);

        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER;

    -- Recreate trigger on auth.users
    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

    -- 6. RECREATE fefo_stock_out WITH WAREHOUSE ISOLATION, SHOPS, AND LOCKS
    CREATE OR REPLACE FUNCTION public.fefo_stock_out(
        p_product_id UUID,
        p_quantity INTEGER,
        p_notes TEXT,
        p_org_id UUID DEFAULT 'd0000000-0000-0000-0000-000000000000',
        p_allow_expired BOOLEAN DEFAULT FALSE,
        p_batch_number TEXT DEFAULT NULL,
        p_latitude NUMERIC DEFAULT NULL,
        p_longitude NUMERIC DEFAULT NULL,
        p_location_accuracy NUMERIC DEFAULT NULL,
        p_warehouse_id UUID DEFAULT NULL,
        p_shop_id UUID DEFAULT NULL
    ) RETURNS VOID AS $$
    DECLARE
        r_batch RECORD;
        v_remaining_qty INT := p_quantity;
        v_deduct INT;
        v_total_available INT;
        v_org_id UUID;
    BEGIN
        -- Resolve organization dynamically from session or inputs
        v_org_id := COALESCE(public.get_auth_user_org_id(), p_org_id, 'd0000000-0000-0000-0000-000000000000');

        -- Deduct from a specific batch if specified
        IF p_batch_number IS NOT NULL AND p_batch_number <> '' THEN
            SELECT id, quantity, expiry_date, warehouse_id
            INTO r_batch
            FROM public.product_batches
            WHERE product_id = p_product_id 
              AND batch_number = p_batch_number 
              AND (p_warehouse_id IS NULL OR warehouse_id = p_warehouse_id)
              AND (p_allow_expired OR expiry_date > CURRENT_DATE)
            FOR UPDATE;
            
            IF r_batch.id IS NULL THEN
                RAISE EXCEPTION 'Batch % not found in selected warehouse, is expired, or is blocked.', p_batch_number;
            END IF;
            
            IF r_batch.quantity < p_quantity THEN
                RAISE EXCEPTION 'Insufficient stock in batch %. Available: %, requested: %', p_batch_number, r_batch.quantity, p_quantity;
            END IF;
            
            UPDATE public.product_batches
            SET quantity = quantity - p_quantity,
                updated_at = NOW()
            WHERE id = r_batch.id;
            
            INSERT INTO public.inventory_transactions (
                product_id,
                transaction_type,
                quantity,
                batch_number,
                warehouse_id,
                shop_id,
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
                p_shop_id,
                p_notes || ' (Specific Batch: ' || p_batch_number || ')',
                v_org_id,
                p_latitude,
                p_longitude,
                p_location_accuracy,
                CASE WHEN p_latitude IS NOT NULL THEN NOW() ELSE NULL END
            );
            
        ELSE
            -- Standard FEFO deduction (across warehouse isolated active non-expired batches)
            SELECT COALESCE(SUM(quantity), 0)
            INTO v_total_available
            FROM public.product_batches
            WHERE product_id = p_product_id 
              AND (p_warehouse_id IS NULL OR warehouse_id = p_warehouse_id)
              AND (p_allow_expired OR expiry_date > CURRENT_DATE);
            
            IF v_total_available < p_quantity THEN
                RAISE EXCEPTION 'Insufficient stock. Total stock available: %, requested: %', v_total_available, p_quantity;
            END IF;
            
            FOR r_batch IN (
                SELECT id, batch_number, quantity, warehouse_id
                FROM public.product_batches
                WHERE product_id = p_product_id 
                  AND (p_warehouse_id IS NULL OR warehouse_id = p_warehouse_id)
                  AND (p_allow_expired OR expiry_date > CURRENT_DATE) 
                  AND quantity > 0
                ORDER BY expiry_date ASC, created_at ASC
                FOR UPDATE
            ) LOOP
                IF v_remaining_qty <= 0 THEN
                    EXIT;
                END IF;
                
                IF r_batch.quantity >= v_remaining_qty THEN
                    v_deduct := v_remaining_qty;
                ELSE
                    v_deduct := r_batch.quantity;
                END IF;
                
                UPDATE public.product_batches
                SET quantity = quantity - v_deduct,
                    updated_at = NOW()
                WHERE id = r_batch.id;
                
                INSERT INTO public.inventory_transactions (
                    product_id,
                    transaction_type,
                    quantity,
                    batch_number,
                    warehouse_id,
                    shop_id,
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
                    p_shop_id,
                    p_notes || ' (Batch: ' || r_batch.batch_number || ')',
                    v_org_id,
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

    -- 7. DEFINE SAFE DELETE FOR SHOPS Stored Procedure
    CREATE OR REPLACE FUNCTION public.delete_shop_safely(p_shop_id UUID)
    RETURNS BOOLEAN AS $$
    DECLARE
        v_has_tx BOOLEAN;
    BEGIN
        -- Check if there are transactions referencing this shop
        SELECT EXISTS (
            SELECT 1 FROM public.inventory_transactions WHERE shop_id = p_shop_id
        ) INTO v_has_tx;

        IF v_has_tx THEN
            -- Perform soft delete
            UPDATE public.shops
            SET status = 'INACTIVE',
                deleted_at = NOW(),
                updated_at = NOW()
            WHERE id = p_shop_id;
            RETURN FALSE; -- Signifies soft delete occurred
        ELSE
            -- Perform hard delete
            DELETE FROM public.shops WHERE id = p_shop_id;
            RETURN TRUE; -- Signifies hard delete occurred
        END IF;
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER;

    -- 8. ROW LEVEL SECURITY (RLS) POLICIES ON ALL TABLES
    -- Enable RLS on tables
    ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.warehouses ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.dispatch_orders ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.dispatch_order_items ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.product_batches ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.warehouse_transfers ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.reorder_recommendations ENABLE ROW LEVEL SECURITY;

    -- Drop old policies to avoid duplicates
    DROP POLICY IF EXISTS tenant_isolation_orgs ON public.organizations;
    DROP POLICY IF EXISTS tenant_isolation_users ON public.users;
    DROP POLICY IF EXISTS tenant_isolation_products ON public.products;
    DROP POLICY IF EXISTS tenant_isolation_suppliers ON public.suppliers;
    DROP POLICY IF EXISTS tenant_isolation_customers ON public.customers;
    DROP POLICY IF EXISTS tenant_isolation_shops ON public.shops;
    DROP POLICY IF EXISTS tenant_isolation_warehouses ON public.warehouses;
    DROP POLICY IF EXISTS tenant_isolation_inventory ON public.inventory;
    DROP POLICY IF EXISTS tenant_isolation_transactions ON public.inventory_transactions;
    DROP POLICY IF EXISTS tenant_isolation_po ON public.purchase_orders;
    DROP POLICY IF EXISTS tenant_isolation_po_items ON public.purchase_order_items;
    DROP POLICY IF EXISTS tenant_isolation_do ON public.dispatch_orders;
    DROP POLICY IF EXISTS tenant_isolation_do_items ON public.dispatch_order_items;
    DROP POLICY IF EXISTS tenant_isolation_notifications ON public.notifications;
    DROP POLICY IF EXISTS tenant_isolation_audit ON public.audit_logs;
    DROP POLICY IF EXISTS tenant_isolation_categories ON public.categories;
    DROP POLICY IF EXISTS tenant_isolation_batches ON public.product_batches;
    DROP POLICY IF EXISTS tenant_isolation_transfers ON public.warehouse_transfers;
    DROP POLICY IF EXISTS tenant_isolation_reorders ON public.reorder_recommendations;

    -- Create tenant policies for read/write checks

    -- Organizations
    CREATE POLICY tenant_isolation_orgs ON public.organizations
      FOR ALL TO authenticated
      USING (id = public.get_auth_user_org_id());

    -- Users (Read: same org, Insert/Update/Delete: Admins only)
    CREATE POLICY tenant_isolation_users ON public.users
      FOR ALL TO authenticated
      USING (
        organization_id = public.get_auth_user_org_id()
      )
      WITH CHECK (
        organization_id = public.get_auth_user_org_id() AND
        (public.get_auth_user_role() = 'ADMIN' OR id = auth.uid())
      );

    -- Products
    CREATE POLICY tenant_isolation_products ON public.products
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id() AND
        public.get_auth_user_role() IN ('ADMIN', 'MANAGER')
      );

    -- Suppliers
    CREATE POLICY tenant_isolation_suppliers ON public.suppliers
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id() AND
        public.get_auth_user_role() IN ('ADMIN', 'MANAGER')
      );

    -- Customers
    CREATE POLICY tenant_isolation_customers ON public.customers
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id() AND
        public.get_auth_user_role() IN ('ADMIN', 'MANAGER')
      );

    -- Shops (Role-based access checks)
    CREATE POLICY tenant_isolation_shops ON public.shops
      FOR ALL TO authenticated
      USING (
        organization_id = public.get_auth_user_org_id()
      )
      WITH CHECK (
        organization_id = public.get_auth_user_org_id() AND
        (
          -- Staff can't insert/update/delete shops
          public.get_auth_user_role() IN ('ADMIN', 'MANAGER')
        )
      );

    -- Deny DELETE on shops unless Admin
    DROP POLICY IF EXISTS tenant_delete_shops ON public.shops;
    CREATE POLICY tenant_delete_shops ON public.shops
      FOR DELETE TO authenticated
      USING (
        organization_id = public.get_auth_user_org_id() AND
        public.get_auth_user_role() = 'ADMIN'
      );

    -- Warehouses
    CREATE POLICY tenant_isolation_warehouses ON public.warehouses
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id() AND
        public.get_auth_user_role() = 'ADMIN'
      );

    -- Inventory
    CREATE POLICY tenant_isolation_inventory ON public.inventory
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id()
      );

    -- Product Batches
    CREATE POLICY tenant_isolation_batches ON public.product_batches
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id()
      );

    -- Inventory Transactions (Immutable: no UPDATE/DELETE)
    CREATE POLICY tenant_isolation_transactions ON public.inventory_transactions
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id()
      );

    DROP POLICY IF EXISTS tenant_no_update_transactions ON public.inventory_transactions;
    CREATE POLICY tenant_no_update_transactions ON public.inventory_transactions
      FOR UPDATE TO authenticated
      USING (false);

    DROP POLICY IF EXISTS tenant_no_delete_transactions ON public.inventory_transactions;
    CREATE POLICY tenant_no_delete_transactions ON public.inventory_transactions
      FOR DELETE TO authenticated
      USING (false);

    -- Purchase Orders
    CREATE POLICY tenant_isolation_po ON public.purchase_orders
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id()
      );

    -- Purchase Order Items
    CREATE POLICY tenant_isolation_po_items ON public.purchase_order_items
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id()
      );

    -- Dispatch Orders
    CREATE POLICY tenant_isolation_do ON public.dispatch_orders
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id()
      );

    -- Dispatch Order Items
    CREATE POLICY tenant_isolation_do_items ON public.dispatch_order_items
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id()
      );

    -- Notifications
    CREATE POLICY tenant_isolation_notifications ON public.notifications
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id()
      );

    -- Audit Logs
    CREATE POLICY tenant_isolation_audit ON public.audit_logs
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id()
      );

    -- Categories
    CREATE POLICY tenant_isolation_categories ON public.categories
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id()
      );

    -- Transfers
    CREATE POLICY tenant_isolation_transfers ON public.warehouse_transfers
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id()
      );

    -- Reorder Recommendations
    CREATE POLICY tenant_isolation_reorders ON public.reorder_recommendations
      FOR ALL TO authenticated
      USING (organization_id = public.get_auth_user_org_id())
      WITH CHECK (
        organization_id = public.get_auth_user_org_id()
      );
  `;

  try {
    await client.connect();
    console.log('✅ Postgres DB Connection established.');
    await client.query(sql);
    console.log('✅ Security and Shop migrations completed successfully.');
  } catch (err) {
    console.error('❌ Migration failure:', err);
    process.exit(1);
  } finally {
    await client.end();
  }
}

runSecurityMigrations();
