import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../services/app_state.dart';
import 'qr_scanner_screen.dart';
import 'transfer_screen.dart';
import 'warehouse_map_screen.dart';
import 'settings_screen.dart';
import 'product_list_screen.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  int _currentIndex = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      Provider.of<AppState>(context, listen: false).refreshAll();
    });
  }

  // Switch tabs
  Widget _buildBody(AppState state) {
    switch (_currentIndex) {
      case 0:
        return _buildHomeTab(state);
      case 1:
        return const ProductListScreen();
      case 2:
        return const WarehouseMapScreen();
      case 3:
        return const SettingsScreen();
      default:
        return _buildHomeTab(state);
    }
  }

  Widget _buildHomeTab(AppState state) {
    if (state.loading && state.products.isEmpty) {
      return const Center(
        child: CircularProgressIndicator(color: Colors.blueAccent),
      );
    }

    // Calculations
    final totalProducts = state.products.length;
    final totalStock = state.inventory.fold<int>(0, (sum, item) => sum + ((item['current_stock'] ?? 0) as num).toInt());
    final lowStockCount = state.inventory.where((item) => ((item['current_stock'] ?? 0) as num) < ((item['minimum_stock'] ?? 0) as num)).length;
    
    double assetValue = 0;
    for (var item in state.inventory) {
      final qty = (item['current_stock'] ?? 0) as num;
      final cost = (item['products']?['purchase_price'] ?? 0) as num;
      assetValue += qty * cost;
    }

    return RefreshIndicator(
      onRefresh: state.refreshAll,
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(18),
        physics: const AlwaysScrollableScrollPhysics(),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Welcome Header
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'MediTrack AI Mobile',
                      style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold, letterSpacing: -0.5),
                    ),
                    Text(
                      'Default Organization Scope',
                      style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                    ),
                  ],
                ),
                IconButton(
                  icon: const Icon(Icons.refresh),
                  onPressed: state.refreshAll,
                )
              ],
            ),
            const SizedBox(height: 20),

            // Main Metrics Grid
            GridView.count(
              crossAxisCount: 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              crossAxisSpacing: 12,
              mainAxisSpacing: 12,
              childAspectRatio: 1.4,
              children: [
                _buildMetricCard('Total Items', totalStock.toString(), Icons.widgets, Colors.blue),
                _buildMetricCard('Asset Value', '\$${assetValue.toStringAsFixed(0)}', Icons.attach_money, Colors.green),
                _buildMetricCard('Catalog SKUs', totalProducts.toString(), Icons.inventory_2, Colors.indigo),
                _buildMetricCard(
                  'Low Stock',
                  lowStockCount.toString(),
                  Icons.warning_amber_rounded,
                  lowStockCount > 0 ? Colors.red : Colors.grey,
                ),
              ],
            ),
            const SizedBox(height: 24),

            // Low Stock Alert Warnings
            if (lowStockCount > 0) ...[
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.red.shade50,
                  border: Border.all(color: Colors.red.shade200),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Row(
                  children: [
                    Icon(Icons.warning, color: Colors.red.shade800),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        '$lowStockCount items require immediate restocking updates.',
                        style: TextStyle(color: Colors.red.shade900, fontWeight: FontWeight.w600, fontSize: 13),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),
            ],

            // Action Quick Triggers Panel
            const Text(
              'Quick Operations',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _buildOperationButton(
                    context,
                    'STOCK IN',
                    Icons.qr_code_scanner,
                    Colors.blue.shade600,
                    () => Navigator.push(
                      context,
                      MaterialPageRoute(builder: (_) => const QrScannerScreen(mode: 'in')),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _buildOperationButton(
                    context,
                    'STOCK OUT',
                    Icons.output_rounded,
                    Colors.red.shade600,
                    () => Navigator.push(
                      context,
                      MaterialPageRoute(builder: (_) => const QrScannerScreen(mode: 'out')),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _buildOperationButton(
                    context,
                    'TRANSFER',
                    Icons.swap_horiz_rounded,
                    Colors.purple.shade600,
                    () => Navigator.push(
                      context,
                      MaterialPageRoute(builder: (_) => const TransferScreen()),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 28),

            // Warehouse inventory stats
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text(
                  'Inventory by Warehouse',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
                TextButton(
                  onPressed: () => setState(() => _currentIndex = 2),
                  child: const Text('View on Map'),
                ),
              ],
            ),
            const SizedBox(height: 8),

            ListView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: state.warehouses.length,
              itemBuilder: (context, idx) {
                final wh = state.warehouses[idx];
                return _buildWarehouseCard(state, wh);
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMetricCard(String label, String value, IconData icon, Color color) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.grey.shade200),
        boxShadow: [
          BoxShadow(color: Colors.grey.shade50, blurRadius: 4, offset: const Offset(0, 2))
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(label, style: const TextStyle(fontSize: 12, color: Colors.grey, fontWeight: FontWeight.w600)),
              Icon(icon, color: color, size: 18),
            ],
          ),
          Text(
            value,
            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: Colors.black87),
          ),
        ],
      ),
    );
  }

  Widget _buildOperationButton(BuildContext context, String title, IconData icon, Color color, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 16),
        decoration: BoxDecoration(
          color: color.withOpacity(0.06),
          border: Border.all(color: color.withOpacity(0.15)),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          children: [
            Icon(icon, color: color, size: 24),
            const SizedBox(height: 8),
            Text(
              title,
              style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: color),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildWarehouseCard(AppState state, Map<String, dynamic> wh) {
    final whId = wh['id'];
    final qty = state.inventory.fold<int>(0, (sum, item) {
      if (item['products']?['warehouse_id'] == whId) {
        return sum + ((item['current_stock'] ?? 0) as num).toInt();
      }
      return sum;
    });

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: Colors.grey.shade100),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Row(
            children: [
              const Text('📍 ', style: TextStyle(fontSize: 16)),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    wh['warehouse_name'] ?? 'N/A',
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
                  ),
                  Text(
                    wh['city'] ?? 'Depot',
                    style: TextStyle(fontSize: 11, color: Colors.grey.shade500),
                  ),
                ],
              ),
            ],
          ),
          Text(
            '$qty units',
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = Provider.of<AppState>(context);

    return Scaffold(
      backgroundColor: Colors.grey.shade50,
      appBar: AppBar(
        title: const Text('MediTrack AI Operations', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
        backgroundColor: Colors.white,
        foregroundColor: Colors.black87,
        elevation: 0.5,
      ),
      body: _buildBody(state),
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _currentIndex,
        onTap: (index) => setState(() => _currentIndex = index),
        type: BottomNavigationBarType.fixed,
        selectedItemColor: Colors.blueAccent.shade700,
        unselectedItemColor: Colors.grey,
        backgroundColor: Colors.white,
        selectedFontSize: 11,
        unselectedFontSize: 11,
        items: const [
          BottomNavigationBarItem(icon: Icon(Icons.dashboard_rounded), label: 'Dashboard'),
          BottomNavigationBarItem(icon: Icon(Icons.medical_services_rounded), label: 'Catalog'),
          BottomNavigationBarItem(icon: Icon(Icons.map_rounded), label: 'Map'),
          BottomNavigationBarItem(icon: Icon(Icons.settings_rounded), label: 'Preferences'),
        ],
      ),
    );
  }
}
