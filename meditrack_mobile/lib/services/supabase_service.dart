import 'dart:convert';
import 'package:flutter/services.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class SupabaseService {
  static final SupabaseService _instance = SupabaseService._internal();
  factory SupabaseService() => _instance;
  SupabaseService._internal();

  bool _initialized = false;
  late final SupabaseClient client;

  Future<void> initialize() async {
    if (_initialized) return;

    try {
      // Load keys from assets/config.json to avoid hardcoded secrets
      final configString = await rootBundle.loadString('assets/config.json');
      final config = json.decode(configString);

      await Supabase.initialize(
        url: config['supabaseUrl'],
        anonKey: config['supabaseAnonKey'],
      );

      client = Supabase.instance.client;
      _initialized = true;
      print('✅ Supabase initialized successfully in Mobile Client.');
    } catch (e) {
      print('❌ Failed to initialize Supabase: $e');
      rethrow;
    }
  }

  // Fetch all warehouses
  Future<List<Map<String, dynamic>>> getWarehouses() async {
    final response = await client
        .from('warehouses')
        .select('*')
        .order('warehouse_name', ascending: true);
    return List<Map<String, dynamic>>.from(response);
  }

  // Fetch inventory catalog items (current stock metrics)
  Future<List<Map<String, dynamic>>> getInventory() async {
    final response = await client
        .from('inventory')
        .select('*, products (*)')
        .order('current_stock', ascending: false);
    return List<Map<String, dynamic>>.from(response);
  }

  // Fetch products and active batches
  Future<List<Map<String, dynamic>>> getProducts() async {
    final response = await client
        .from('products')
        .select('*, product_batches(*)');
    return List<Map<String, dynamic>>.from(response);
  }

  // Fetch active batches inside a warehouse
  Future<List<Map<String, dynamic>>> getWarehouseBatches(String warehouseId) async {
    final response = await client
        .from('product_batches')
        .select('*, products(*)')
        .eq('warehouse_id', warehouseId)
        .gt('quantity', 0);
    return List<Map<String, dynamic>>.from(response);
  }

  // Fetch batches for a specific product
  Future<List<Map<String, dynamic>>> getProductBatches(String productId) async {
    final response = await client
        .from('product_batches')
        .select('*, warehouses(*)')
        .eq('product_id', productId)
        .gt('quantity', 0);
    return List<Map<String, dynamic>>.from(response);
  }

  // Fetch transactions list with joins
  Future<List<Map<String, dynamic>>> getTransactions() async {
    final response = await client
        .from('inventory_transactions')
        .select('*, products (*), warehouses (*)')
        .order('timestamp', ascending: false);
    return List<Map<String, dynamic>>.from(response);
  }

  // Atomic Stock Check-In
  Future<void> stockIn({
    required String productId,
    required String batchNumber,
    String? mfgDate,
    required String expiryDate,
    required String warehouseId,
    required double purchasePrice,
    required int quantity,
    required String notes,
    double? latitude,
    double? longitude,
    double? accuracy,
  }) async {
    await client.rpc('stock_in', params: {
      'p_product_id': productId,
      'p_batch_number': batchNumber.toUpperCase().trim(),
      'p_mfg_date': mfgDate,
      'p_expiry_date': expiryDate,
      'p_warehouse_id': warehouseId,
      'p_purchase_price': purchasePrice,
      'p_quantity': quantity,
      'p_notes': notes,
      'p_org_id': 'd0000000-0000-0000-0000-000000000000',
      'p_latitude': latitude,
      'p_longitude': longitude,
      'p_location_accuracy': accuracy,
    });
  }

  // Atomic FEFO Stock Out (with override option)
  Future<void> stockOut({
    required String productId,
    required int quantity,
    required String notes,
    required bool allowExpired,
    String? batchNumber,
    double? latitude,
    double? longitude,
    double? accuracy,
    String? warehouseId,
    String? shopId,
  }) async {
    await client.rpc('fefo_stock_out', params: {
      'p_product_id': productId,
      'p_quantity': quantity,
      'p_notes': notes,
      'p_org_id': 'd0000000-0000-0000-0000-000000000000',
      'p_allow_expired': allowExpired,
      'p_batch_number': batchNumber,
      'p_latitude': latitude,
      'p_longitude': longitude,
      'p_location_accuracy': accuracy,
      'p_warehouse_id': warehouseId,
      'p_shop_id': shopId,
    });
  }

  // Atomic Warehouse relocation
  Future<void> transferStock({
    required String productId,
    required String batchNumber,
    required String fromWarehouseId,
    required String toWarehouseId,
    required int quantity,
    required String notes,
    double? latitude,
    double? longitude,
    double? accuracy,
  }) async {
    await client.rpc('transfer_warehouse_stock', params: {
      'p_product_id': productId,
      'p_batch_number': batchNumber,
      'p_from_wh': fromWarehouseId,
      'p_to_wh': toWarehouseId,
      'p_quantity': quantity,
      'p_notes': notes,
      'p_org_id': 'd0000000-0000-0000-0000-000000000000',
      'p_latitude': latitude,
      'p_longitude': longitude,
      'p_location_accuracy': accuracy,
    });
  }

  // Create warehouse row
  Future<void> createWarehouse(Map<String, dynamic> data) async {
    await client.from('warehouses').insert(data);
  }

  // Update warehouse location
  Future<void> updateWarehouse(String id, Map<String, dynamic> data) async {
    await client.from('warehouses').update(data).eq('id', id);
  }

  // Auth Operations
  Future<AuthResponse> login(String email, String password) async {
    return await client.auth.signInWithPassword(email: email, password: password);
  }

  Future<AuthResponse> register(String email, String password, {String? orgName, String? orgId}) async {
    return await client.auth.signUp(
      email: email,
      password: password,
      data: {
        'role': orgName != null ? 'ADMIN' : 'STAFF',
        'org_name': orgName,
        'org_id': orgId,
      },
    );
  }

  Future<void> logout() async {
    await client.auth.signOut();
  }

  Future<void> resetPassword(String email) async {
    await client.auth.resetPasswordForEmail(email);
  }

  Session? get currentSession => client.auth.currentSession;
  User? get currentUser => client.auth.currentUser;

  Future<Map<String, dynamic>?> getUserProfile(String userId) async {
    final response = await client
        .from('users')
        .select('*, organizations(*)')
        .eq('id', userId)
        .maybeSingle();
    return response;
  }

  // Fetch all shops
  Future<List<Map<String, dynamic>>> getShops() async {
    final response = await client
        .from('shops')
        .select('*')
        .order('name', ascending: true);
    return List<Map<String, dynamic>>.from(response);
  }
}
