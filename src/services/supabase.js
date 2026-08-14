import { createClient } from '@supabase/supabase-js';

let supabaseClient = null;

export const initSupabase = (url, anonKey) => {
  supabaseClient = createClient(url, anonKey);
  return supabaseClient;
};

export const getSupabase = () => {
  return supabaseClient;
};

// Data Layer helper methods
export const db = {
  // Products Operations
  async getProducts() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');
    
    const { data, error } = await client
      .from('products')
      .select('*')
      .order('created_at', { ascending: false });
      
    if (error) throw error;
    return data;
  },

  async createProduct(productData) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('products')
      .insert([productData])
      .select();

    if (error) throw error;
    return data[0];
  },

  async updateProduct(id, productData) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('products')
      .update(productData)
      .eq('id', id)
      .select();

    if (error) throw error;
    return data[0];
  },

  async deleteProduct(id) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { error } = await client
      .from('products')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return true;
  },

  // Inventory Operations
  async getInventory() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('inventory')
      .select(`
        *,
        products (
          product_name,
          sku,
          category,
          batch_number,
          qr_identifier,
          unit,
          expiry_date
        )
      `);

    if (error) throw error;
    return data;
  },

  async updateInventoryLocation(id, warehouseLocation) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('inventory')
      .update({ warehouse_location: warehouseLocation })
      .eq('id', id)
      .select();

    if (error) throw error;
    return data[0];
  },

  async updateInventoryThresholds(id, minStock, reorderLevel) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('inventory')
      .update({ 
        minimum_stock: parseInt(minStock),
        reorder_level: parseInt(reorderLevel)
      })
      .eq('id', id)
      .select();

    if (error) throw error;
    return data[0];
  },

  // Transactions Operations
  async getTransactions() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('inventory_transactions')
      .select(`
        *,
        products (
          product_name,
          sku,
          category
        ),
        warehouses (
          id,
          warehouse_name,
          location_code
        )
      `)
      .order('timestamp', { ascending: false });

    if (error) throw error;
    return data;
  },

  async createTransaction({ productId, type, quantity, notes }) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('inventory_transactions')
      .insert([{
        product_id: productId,
        transaction_type: type,
        quantity: parseInt(quantity),
        notes: notes || ''
      }])
      .select();

    if (error) throw error;
    return data[0];
  },

  // Suppliers Operations
  async getSuppliers() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('suppliers')
      .select('*')
      .order('supplier_name', { ascending: true });

    if (error) throw error;
    return data;
  },

  async createSupplier(supplierData) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('suppliers')
      .insert([supplierData])
      .select();

    if (error) throw error;
    return data[0];
  },

  async updateSupplier(id, supplierData) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('suppliers')
      .update(supplierData)
      .eq('id', id)
      .select();

    if (error) throw error;
    return data[0];
  },

  async deleteSupplier(id) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { error } = await client
      .from('suppliers')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return true;
  },

  // Customers Operations
  async getCustomers() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('customers')
      .select('*')
      .order('customer_name', { ascending: true });

    if (error) throw error;
    return data;
  },

  async createCustomer(customerData) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('customers')
      .insert([customerData])
      .select();

    if (error) throw error;
    return data[0];
  },

  async updateCustomer(id, customerData) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('customers')
      .update(customerData)
      .eq('id', id)
      .select();

    if (error) throw error;
    return data[0];
  },

  async deleteCustomer(id) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { error } = await client
      .from('customers')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return true;
  },

  // Purchase Orders Operations
  async getPurchaseOrders() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('purchase_orders')
      .select(`
        *,
        suppliers (
          supplier_name
        ),
        purchase_order_items (
          *,
          products (
            product_name,
            sku
          )
        )
      `)
      .order('order_date', { ascending: false });

    if (error) throw error;
    return data;
  },

  async createPurchaseOrder(poData, items) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data: po, error: poErr } = await client
      .from('purchase_orders')
      .insert([poData])
      .select();

    if (poErr) throw poErr;
    const poId = po[0].id;

    const poItems = items.map(item => ({
      po_id: poId,
      product_id: item.productId,
      quantity_ordered: parseInt(item.quantityOrdered),
      unit_price: parseFloat(item.unitPrice)
    }));

    const { error: itemsErr } = await client
      .from('purchase_order_items')
      .insert(poItems);

    if (itemsErr) throw itemsErr;
    return po[0];
  },

  async updatePurchaseOrderStatus(id, status) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('purchase_orders')
      .update({ status })
      .eq('id', id)
      .select();

    if (error) throw error;
    return data[0];
  },

  // Dispatch Orders Operations
  async getDispatchOrders() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('dispatch_orders')
      .select(`
        *,
        customers (
          customer_name
        ),
        dispatch_order_items (
          *,
          products (
            product_name,
            sku
          )
        )
      `)
      .order('dispatch_date', { ascending: false });

    if (error) throw error;
    return data;
  },

  async createDispatchOrder(doData, items) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data: dispatch, error: doErr } = await client
      .from('dispatch_orders')
      .insert([doData])
      .select();

    if (doErr) throw doErr;
    const doId = dispatch[0].id;

    const doItems = items.map(item => ({
      do_id: doId,
      product_id: item.productId,
      quantity_dispatched: parseInt(item.quantityDispatched),
      unit_price: parseFloat(item.unitPrice)
    }));

    const { error: itemsErr } = await client
      .from('dispatch_order_items')
      .insert(doItems);

    if (itemsErr) throw itemsErr;
    return dispatch[0];
  },

  async updateDispatchOrderStatus(id, status) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('dispatch_orders')
      .update({ status })
      .eq('id', id)
      .select();

    if (error) throw error;
    return data[0];
  },

  // Warehouses Operations
  async getWarehouses() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('warehouses')
      .select('*')
      .order('warehouse_name', { ascending: true });

    if (error) throw error;
    return data;
  },

  async createWarehouse(warehouseData) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('warehouses')
      .insert([warehouseData])
      .select();

    if (error) throw error;
    return data[0];
  },

  async updateWarehouse(id, warehouseData) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('warehouses')
      .update(warehouseData)
      .eq('id', id)
      .select();

    if (error) throw error;
    return data[0];
  },

  // Notifications Operations
  async getNotifications() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data;
  },

  async markNotificationRead(id) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('notifications')
      .update({ read_status: true })
      .eq('id', id)
      .select();

    if (error) throw error;
    return data[0];
  },

  async clearAllNotifications() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { error } = await client
      .from('notifications')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000'); // Delete everything

    if (error) throw error;
    return true;
  },

  // Audit Logs Operations
  async getAuditLogs() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('audit_logs')
      .select('*')
      .order('timestamp', { ascending: false });

    if (error) throw error;
    return data;
  },

  // Categories Operations
  async getCategories() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('categories')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw error;
    return data;
  },

  async createCategory(catData) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('categories')
      .insert([catData])
      .select();

    if (error) throw error;
    return data[0];
  },

  // Batches Operations
  async getBatches(productId) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('product_batches')
      .select(`
        *,
        warehouses (
          warehouse_name,
          location_code
        )
      `)
      .eq('product_id', productId)
      .order('expiry_date', { ascending: true });

    if (error) throw error;
    return data;
  },

  async getAllBatches() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('product_batches')
      .select(`
        *,
        products (
          product_name,
          sku,
          category
        ),
        warehouses (
          warehouse_name,
          location_code
        )
      `)
      .order('expiry_date', { ascending: true });

    if (error) throw error;
    return data;
  },

  // Direct RPC stock actions (Atomic)
  async stockIn(data) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { error } = await client.rpc('stock_in', {
      p_product_id: data.productId,
      p_batch_number: data.batchNumber,
      p_mfg_date: data.manufacturingDate || null,
      p_expiry_date: data.expiryDate,
      p_warehouse_id: data.warehouseId || null,
      p_purchase_price: parseFloat(data.purchasePrice || 0),
      p_quantity: parseInt(data.quantity),
      p_notes: data.notes || 'Stock check-in',
      p_org_id: 'd0000000-0000-0000-0000-000000000000',
      p_latitude: data.latitude || null,
      p_longitude: data.longitude || null,
      p_location_accuracy: data.locationAccuracy || null
    });

    if (error) throw error;
    return true;
  },

  async stockOut(data) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { error } = await client.rpc('fefo_stock_out', {
      p_product_id: data.productId,
      p_quantity: parseInt(data.quantity),
      p_notes: data.notes || 'Stock issuance',
      p_org_id: 'd0000000-0000-0000-0000-000000000000',
      p_allow_expired: data.allowExpired || false,
      p_batch_number: data.batchNumber || null,
      p_latitude: data.latitude || null,
      p_longitude: data.longitude || null,
      p_location_accuracy: data.locationAccuracy || null,
      p_warehouse_id: data.warehouseId || null,
      p_shop_id: data.shopId || null
    });

    if (error) throw error;
    return true;
  },

  // Warehouse Transfer Operations
  async transferStock(data) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { error } = await client.rpc('transfer_warehouse_stock', {
      p_product_id: data.productId,
      p_batch_number: data.batchNumber,
      p_from_wh: data.fromWarehouseId,
      p_to_wh: data.toWarehouseId,
      p_quantity: parseInt(data.quantity),
      p_notes: data.notes || 'Warehouse transfer',
      p_org_id: 'd0000000-0000-0000-0000-000000000000',
      p_latitude: data.latitude || null,
      p_longitude: data.longitude || null,
      p_location_accuracy: data.locationAccuracy || null
    });

    if (error) throw error;
    return true;
  },

  async getWarehouseTransfers() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('warehouse_transfers')
      .select(`
        *,
        products (
          product_name,
          sku
        ),
        from_wh:from_warehouse_id (
          warehouse_name,
          location_code
        ),
        to_wh:to_warehouse_id (
          warehouse_name,
          location_code
        )
      `)
      .order('transfer_date', { ascending: false });

    if (error) throw error;
    return data;
  },

  // AI Demand Forecasting
  async getAiForecasts() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('ai_forecasts')
      .select(`
        *,
        products (
          product_name,
          sku,
          category
        )
      `);

    if (error) throw error;
    return data;
  },

  // Smart Reorders Operations
  async getReorderRecommendations() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('reorder_recommendations')
      .select(`
        *,
        products (
          product_name,
          sku,
          category
        ),
        suppliers (
          id,
          supplier_name,
          email
        )
      `)
      .eq('status', 'PENDING');

    if (error) throw error;
    return data;
  },

  async updateReorderRecommendationStatus(id, status) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('reorder_recommendations')
      .update({ status })
      .eq('id', id)
      .select();

    if (error) throw error;
    return data[0];
  },

  async createPurchaseOrderDirect(supplierId, items, notes) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data: po, error: poErr } = await client
      .from('purchase_orders')
      .insert([{
        supplier_id: supplierId,
        status: 'ORDERED',
        notes: notes || 'Direct system purchase order',
        organization_id: 'd0000000-0000-0000-0000-000000000000'
      }])
      .select();

    if (poErr) throw poErr;
    const poId = po[0].id;

    const poItems = items.map(item => ({
      po_id: poId,
      product_id: item.productId,
      quantity_ordered: parseInt(item.quantityOrdered),
      unit_price: parseFloat(item.unitPrice),
      organization_id: 'd0000000-0000-0000-0000-000000000000'
    }));

    const { error: itemsErr } = await client
      .from('purchase_order_items')
      .insert(poItems);

    if (itemsErr) throw itemsErr;
    return po[0];
  },

  // PO Receipt Management
  async receivePOItem(poId, itemId, data) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    // 1. Check stock in using stock_in RPC (ensures batch creation/increment and transaction logging)
    const { error: rpcErr } = await client.rpc('stock_in', {
      p_product_id: data.productId,
      p_batch_number: data.batchNumber,
      p_mfg_date: data.manufacturingDate || null,
      p_expiry_date: data.expiryDate,
      p_warehouse_id: data.warehouseId || null,
      p_purchase_price: parseFloat(data.purchasePrice || 0),
      p_quantity: parseInt(data.quantityReceived),
      p_notes: `PO Receipt: ${data.notes || ''}`,
      p_org_id: 'd0000000-0000-0000-0000-000000000000'
    });
    if (rpcErr) throw rpcErr;

    // 2. Update quantity_received in purchase_order_items
    const { data: item, error: itemErr } = await client
      .from('purchase_order_items')
      .select('quantity_received, quantity_ordered')
      .eq('id', itemId)
      .single();
    if (itemErr) throw itemErr;

    const newQtyReceived = (item.quantity_received || 0) + parseInt(data.quantityReceived);

    const { error: updateErr } = await client
      .from('purchase_order_items')
      .update({ quantity_received: newQtyReceived })
      .eq('id', itemId);
    if (updateErr) throw updateErr;

    // 3. Determine and update overall PO status based on items received
    const { data: allItems, error: listErr } = await client
      .from('purchase_order_items')
      .select('quantity_ordered, quantity_received')
      .eq('po_id', poId);
    if (listErr) throw listErr;

    let allReceived = true;
    let anyReceived = false;
    for (const it of allItems) {
      if (it.quantity_received < it.quantity_ordered) {
        allReceived = false;
      }
      if (it.quantity_received > 0) {
        anyReceived = true;
      }
    }

    let newStatus = 'ORDERED';
    if (allReceived) {
      newStatus = 'RECEIVED';
    } else if (anyReceived) {
      newStatus = 'PARTIALLY_RECEIVED';
    }

    const { error: statusErr } = await client
      .from('purchase_orders')
      .update({ status: newStatus })
      .eq('id', poId);
    if (statusErr) throw statusErr;

    return true;
  },

  // Shops Operations
  async getShops() {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');
    
    const { data, error } = await client
      .from('shops')
      .select('*')
      .order('name', { ascending: true });
      
    if (error) throw error;
    return data || [];
  },

  async createShop(shopData) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    // RLS policy will automatically verify/isolate by org
    const { data, error } = await client
      .from('shops')
      .insert([shopData])
      .select();

    if (error) throw error;
    return data[0];
  },

  async updateShop(id, shopData) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    const { data, error } = await client
      .from('shops')
      .update(shopData)
      .eq('id', id)
      .select();

    if (error) throw error;
    return data[0];
  },

  async deleteShopSafely(id) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not initialized.');

    // Calls PostgreSQL secure RPC function
    const { data, error } = await client.rpc('delete_shop_safely', { p_shop_id: id });
    if (error) throw error;
    return data;
  }
};

// Supabase Auth and User Administration Helpers
export const auth = {
  async login(email, password) {
    const client = getSupabase();
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  },

  async register(email, password, orgName, orgId) {
    const client = getSupabase();
    const options = {
      data: {
        role: orgName ? 'ADMIN' : 'STAFF',
        org_name: orgName || null,
        org_id: orgId || null
      }
    };
    const { data, error } = await client.auth.signUp({ email, password, options });
    if (error) throw error;
    return data;
  },

  async logout() {
    const client = getSupabase();
    const { error } = await client.auth.signOut();
    if (error) throw error;
    return true;
  },

  async resetPassword(email) {
    const client = getSupabase();
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin
    });
    if (error) throw error;
    return true;
  },

  async getSession() {
    const client = getSupabase();
    if (!client) return null;
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    return data.session;
  },

  async getProfile() {
    const client = getSupabase();
    const session = await this.getSession();
    if (!session) return null;
    
    // Query users table linked with organization name
    const { data, error } = await client
      .from('users')
      .select('*, organizations(name, slug)')
      .eq('id', session.user.id)
      .single();
      
    if (error) throw error;
    return data;
  },

  async getUsers() {
    const client = getSupabase();
    const { data, error } = await client
      .from('users')
      .select('*')
      .order('email');
    if (error) throw error;
    return data || [];
  },

  async updateUserRole(id, role) {
    const client = getSupabase();
    const { data, error } = await client
      .from('users')
      .update({ role })
      .eq('id', id)
      .select();
    if (error) throw error;
    return data[0];
  },

  async deleteUser(id) {
    const client = getSupabase();
    const { error } = await client
      .from('users')
      .delete()
      .eq('id', id);
    if (error) throw error;
    return true;
  }
};


