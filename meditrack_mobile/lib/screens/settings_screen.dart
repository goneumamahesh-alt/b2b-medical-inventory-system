import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../services/app_state.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final state = Provider.of<AppState>(context);

    return SingleChildScrollView(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Security Alert Info Card
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.blue.shade50.withOpacity(0.4),
              border: Border.all(color: Colors.blue.shade100),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(Icons.shield_outlined, color: Colors.blue.shade700, size: 24),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'On-Demand Geotracking Privacy',
                        style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.blue.shade900),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'Location coordinate points are captured only during active stock operations (check-in, check-out, transfer) and warehouse creations. Background location or employee route tracking is not active.',
                        style: const TextStyle(fontSize: 11, color: Colors.blue, height: 1.4),
                      ),
                    ],
                  ),
                )
              ],
            ),
          ),
          const SizedBox(height: 24),

          // Preference options card
          const Text(
            'Audited Location Preferences',
            style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 12),

          Container(
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: Colors.grey.shade200),
            ),
            child: Column(
              children: [
                SwitchListTile(
                  title: const Text('Capture location on Stock In', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                  subtitle: const Text('Audits coordinates when checking new batches into warehouses.', style: TextStyle(fontSize: 11)),
                  value: state.prefStockInLocation,
                  onChanged: (_) => state.togglePreference('stock_in'),
                  activeColor: Colors.blueAccent,
                ),
                const Divider(height: 1),
                SwitchListTile(
                  title: const Text('Capture location on Stock Out', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                  subtitle: const Text('Audits coordinates when dishing out/dispatching medical items.', style: TextStyle(fontSize: 11)),
                  value: state.prefStockOutLocation,
                  onChanged: (_) => state.togglePreference('stock_out'),
                  activeColor: Colors.blueAccent,
                ),
                const Divider(height: 1),
                SwitchListTile(
                  title: const Text('Capture location on Transfers', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                  subtitle: const Text('Audits coordinates when shifting inventory batches between storage depots.', style: TextStyle(fontSize: 11)),
                  value: state.prefTransferLocation,
                  onChanged: (_) => state.togglePreference('transfer'),
                  activeColor: Colors.blueAccent,
                ),
              ],
            ),
          )
        ],
      ),
    );
  }
}
