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
  }
};
