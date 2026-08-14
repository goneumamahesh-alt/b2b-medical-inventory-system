import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:geolocator/geolocator.dart';
import 'supabase_service.dart';

class AppState extends ChangeNotifier {
  final SupabaseService _api = SupabaseService();

  // Data Caches
  List<Map<String, dynamic>> warehouses = [];
  List<Map<String, dynamic>> inventory = [];
  List<Map<String, dynamic>> products = [];
  List<Map<String, dynamic>> transactions = [];
  
  bool loading = false;
  String? error;

  // Auth States
  User? currentUser;
  Map<String, dynamic>? userProfile;
  bool loadingSession = true;

  // Location Preferences
  bool prefStockInLocation = false;
  bool prefStockOutLocation = false;
  bool prefTransferLocation = false;

  AppState() {
    _loadPreferences();
    checkSession();
  }

  // Check Supabase Auth Session on startup
  Future<void> checkSession() async {
    loadingSession = true;
    notifyListeners();
    try {
      await _api.initialize();
      currentUser = _api.currentUser;
      if (currentUser != null) {
        userProfile = await _api.getUserProfile(currentUser!.id);
        await refreshAll();
      }
    } catch (e) {
      print('Boot check session failed: $e');
    } finally {
      loadingSession = false;
      notifyListeners();
    }
  }

  // Sign In Trigger
  Future<void> login(String email, String password) async {
    loading = true;
    error = null;
    notifyListeners();
    try {
      await _api.initialize();
      await _api.login(email, password);
      currentUser = _api.currentUser;
      if (currentUser != null) {
        userProfile = await _api.getUserProfile(currentUser!.id);
        await refreshAll();
      }
    } catch (e) {
      error = e.toString();
      rethrow;
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  // Sign Out Trigger
  Future<void> logout() async {
    loading = true;
    notifyListeners();
    try {
      await _api.logout();
      currentUser = null;
      userProfile = null;
      warehouses = [];
      inventory = [];
      products = [];
      transactions = [];
      shops = [];
    } catch (e) {
      print('Logout failed: $e');
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  // Load preferences from SharedPreferences
  Future<void> _loadPreferences() async {
    final prefs = await SharedPreferences.getInstance();
    prefStockInLocation = prefs.getBool('pref_stock_in_location') ?? false;
    prefStockOutLocation = prefs.getBool('pref_stock_out_location') ?? false;
    prefTransferLocation = prefs.getBool('pref_transfer_location') ?? false;
    notifyListeners();
  }

  // Save/Toggle Preferences
  Future<void> togglePreference(String key) async {
    final prefs = await SharedPreferences.getInstance();
    if (key == 'stock_in') {
      prefStockInLocation = !prefStockInLocation;
      await prefs.setBool('pref_stock_in_location', prefStockInLocation);
    } else if (key == 'stock_out') {
      prefStockOutLocation = !prefStockOutLocation;
      await prefs.setBool('pref_stock_out_location', prefStockOutLocation);
    } else if (key == 'transfer') {
      prefTransferLocation = !prefTransferLocation;
      await prefs.setBool('pref_transfer_location', prefTransferLocation);
    }
    notifyListeners();
  }

  // Polling data refresh
  Future<void> refreshAll() async {
    loading = true;
    error = null;
    notifyListeners();

    try {
      await _api.initialize();
      final results = await Future.wait([
        _api.getWarehouses(),
        _api.getInventory(),
        _api.getProducts(),
        _api.getTransactions(),
        _api.getShops(),
      ]);

      warehouses = results[0];
      inventory = results[1];
      products = results[2];
      transactions = results[3];
      shops = results[4];
    } catch (e) {
      error = e.toString();
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  // On-demand geolocator coordinates lock
  Future<Position?> acquireGPSCoordinates(BuildContext context) async {
    bool serviceEnabled;
    LocationPermission permission;

    // Check if location services are enabled
    serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      _showGPSWarning(context, 'Location services are disabled in device settings.');
      return null;
    }

    permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied) {
        _showGPSWarning(context, 'Location permission was denied by the user.');
        return null;
      }
    }

    if (permission == LocationPermission.deniedForever) {
      _showGPSWarning(context, 'Location permissions are permanently denied. Please allow them in settings.');
      return null;
    }

    try {
      return await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.high,
        timeLimit: const Duration(seconds: 8),
      );
    } catch (e) {
      print('GPS acquisition failed: $e');
      return null;
    }
  }

  void _showGPSWarning(BuildContext context, String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('📍 GPS Alert: $message'),
        backgroundColor: Colors.orange.shade800,
        duration: const Duration(seconds: 4),
      ),
    );
  }
}
