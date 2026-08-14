import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';
import '../services/app_state.dart';

class WarehouseMapScreen extends StatefulWidget {
  const WarehouseMapScreen({super.key});

  @override
  State<WarehouseMapScreen> createState() => _WarehouseMapScreenState();
}

class _WarehouseMapScreenState extends State<WarehouseMapScreen> {
  final MapController _mapController = MapController();

  void _showWarehouseDetails(BuildContext context, Map<String, dynamic> wh, int totalQty, int lowStockCount) {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (context) {
        return Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header title
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      wh['warehouse_name'] ?? 'Warehouse',
                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: wh['location_status'] == 'ACTIVE' ? Colors.green.shade50 : Colors.red.shade50,
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Text(
                      wh['location_status'] ?? 'ACTIVE',
                      style: TextStyle(
                        fontSize: 10,
                        color: wh['location_status'] == 'ACTIVE' ? Colors.green.shade700 : Colors.red.shade700,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  )
                ],
              ),
              const SizedBox(height: 4),
              Text(
                '${wh['address'] ?? ''}, ${wh['city'] ?? ''}, ${wh['state'] ?? ''}',
                style: TextStyle(color: Colors.grey.shade600, fontSize: 12),
              ),
              const Divider(height: 24),

              // KPI statistics
              Row(
                children: [
                  Expanded(
                    child: _buildDetailsKpi('Current Stock', '$totalQty units'),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: _buildDetailsKpi(
                      'Low Stock SKUs',
                      lowStockCount.toString(),
                      textColor: lowStockCount > 0 ? Colors.red : Colors.black87,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),

              if (lowStockCount > 0)
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: Colors.red.shade50,
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.warning, color: Colors.red, size: 14),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Some items stored here have fallen below minimum safety levels.',
                          style: TextStyle(color: Colors.red.shade900, fontSize: 11, fontWeight: FontWeight.w500),
                        ),
                      )
                    ],
                  ),
                ),
              const SizedBox(height: 8),
            ],
          ),
        );
      },
    );
  }

  Widget _buildDetailsKpi(String label, String value, {Color? textColor}) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 16),
      decoration: BoxDecoration(
        color: Colors.grey.shade50,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: Colors.grey.shade100),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontSize: 11, color: Colors.grey, fontWeight: FontWeight.bold)),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: textColor ?? Colors.black87),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = Provider.of<AppState>(context);

    // Filter warehouses that have valid lat/lng coordinates
    final mappedWarehouses = state.warehouses.where((wh) {
      return wh['latitude'] != null && wh['longitude'] != null;
    }).toList();

    // Map markers
    final markers = mappedWarehouses.map((wh) {
      final whId = wh['id'];
      
      // Compute details
      final whInventory = state.inventory.where((item) => item['products']?['warehouse_id'] == whId);
      final totalQty = whInventory.fold<int>(0, (sum, item) => sum + ((item['current_stock'] ?? 0) as num).toInt());
      final lowStockCount = whInventory.where((item) => ((item['current_stock'] ?? 0) as num) < ((item['minimum_stock'] ?? 0) as num)).length;

      final lat = (wh['latitude'] as num).toDouble();
      final lng = (wh['longitude'] as num).toDouble();

      return Marker(
        point: LatLng(lat, lng),
        width: 40,
        height: 40,
        child: GestureDetector(
          onTap: () => _showWarehouseDetails(context, wh, totalQty, lowStockCount),
          child: const Icon(
            Icons.location_on,
            color: Colors.redAccent,
            size: 38,
          ),
        ),
      );
    }).toList();

    return Scaffold(
      body: FlutterMap(
        mapController: _mapController,
        options: const MapOptions(
          initialCenter: LatLng(17.5, 79.2),
          initialZoom: 7.8,
        ),
        children: [
          TileLayer(
            urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
            userAgentPackageName: 'com.meditrack.ai.meditrack_mobile',
          ),
          MarkerLayer(markers: markers),
        ],
      ),
      floatingActionButton: FloatingActionButton(
        mini: true,
        backgroundColor: Colors.white,
        foregroundColor: Colors.blueAccent,
        onPressed: () {
          // Re-center on default coordinate zoom
          _mapController.move(const LatLng(17.5, 79.2), 7.8);
        },
        child: const Icon(Icons.gps_fixed),
      ),
    );
  }
}
