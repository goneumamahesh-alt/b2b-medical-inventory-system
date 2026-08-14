import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../services/app_state.dart';
import '../services/supabase_service.dart';

class TransferScreen extends StatefulWidget {
  const TransferScreen({super.key});

  @override
  State<TransferScreen> createState() => _TransferScreenState();
}

class _TransferScreenState extends State<TransferScreen> {
  final _api = SupabaseService();
  final _formKey = GlobalKey<FormState>();

  String? _selectedProductId;
  String? _selectedBatchNumber;
  String? _fromWarehouseId;
  String? _toWarehouseId;
  int? _quantity;
  String _notes = '';

  List<Map<String, dynamic>> _sourceBatches = [];
  bool _submitting = false;

  @override
  Widget build(BuildContext context) {
    final state = Provider.of<AppState>(context);

    // List of unique products inside state inventory
    final productsList = state.inventory.map((item) => item['products']).where((p) => p != null).toList();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Execute Stock Relocation', style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold)),
        backgroundColor: Colors.white,
        foregroundColor: Colors.black87,
        elevation: 0.5,
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Product selection
              const Text('Select Product', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              DropdownButtonFormField<String>(
                value: _selectedProductId,
                decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 12)),
                hint: const Text('Choose product to transfer'),
                items: productsList.map((p) {
                  return DropdownMenuItem<String>(
                    value: p['id'].toString(),
                    child: Text(p['product_name'] ?? 'Unknown'),
                  );
                }).toList(),
                onChanged: (val) async {
                  setState(() {
                    _selectedProductId = val;
                    _selectedBatchNumber = null;
                    _fromWarehouseId = null;
                    _sourceBatches = [];
                  });
                  if (val != null) {
                    final batches = await _api.getProductBatches(val);
                    setState(() {
                      _sourceBatches = batches;
                    });
                  }
                },
                validator: (val) => val == null ? 'Product selection is required' : null,
              ),
              const SizedBox(height: 20),

              // Batch selection
              if (_selectedProductId != null) ...[
                const Text('Select Batch', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                const SizedBox(height: 6),
                DropdownButtonFormField<String>(
                  value: _selectedBatchNumber,
                  decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 12)),
                  hint: const Text('Choose active stock batch'),
                  items: _sourceBatches.map((b) {
                    return DropdownMenuItem<String>(
                      value: b['batch_number'].toString(),
                      child: Text('Batch: ${b['batch_number']} (Qty: ${b['quantity']} | Wh: ${b['warehouses']?['warehouse_name']})'),
                    );
                  }).toList(),
                  onChanged: (val) {
                    final selectedBatch = _sourceBatches.firstWhere((b) => b['batch_number'] == val);
                    setState(() {
                      _selectedBatchNumber = val;
                      _fromWarehouseId = selectedBatch['warehouse_id'];
                    });
                  },
                  validator: (val) => val == null ? 'Batch selection is required' : null,
                ),
                const SizedBox(height: 20),
              ],

              // Destination selection
              const Text('Destination Warehouse', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              DropdownButtonFormField<String>(
                value: _toWarehouseId,
                decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 12)),
                hint: const Text('Choose target storage point'),
                items: state.warehouses.where((wh) => wh['id'] != _fromWarehouseId).map((wh) {
                  return DropdownMenuItem<String>(
                    value: wh['id'].toString(),
                    child: Text(wh['warehouse_name'] ?? 'Warehouse'),
                  );
                }).toList(),
                onChanged: (val) => setState(() => _toWarehouseId = val),
                validator: (val) => val == null ? 'Destination warehouse is required' : null,
              ),
              const SizedBox(height: 20),

              // Quantity
              const Text('Transfer Quantity', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              TextFormField(
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                  border: OutlineInputBorder(),
                  contentPadding: EdgeInsets.symmetric(horizontal: 12),
                  hintText: 'Enter quantity count to transfer',
                ),
                onChanged: (val) => setState(() => _quantity = int.tryParse(val)),
                validator: (val) {
                  if (val == null || int.tryParse(val) == null || int.parse(val) <= 0) {
                    return 'Please specify a valid count';
                  }
                  if (_selectedBatchNumber != null) {
                    final b = _sourceBatches.firstWhere((item) => item['batch_number'] == _selectedBatchNumber);
                    if (int.parse(val) > (b['quantity'] as num).toInt()) {
                      return 'Insufficient stock in batch. Available: ${b['quantity']}';
                    }
                  }
                  return null;
                },
              ),
              const SizedBox(height: 20),

              // Notes
              const Text('Transfer Reason / Notes', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              TextFormField(
                decoration: const InputDecoration(
                  border: OutlineInputBorder(),
                  contentPadding: EdgeInsets.symmetric(horizontal: 12),
                  hintText: 'e.g. Temperature regulation adjustments',
                ),
                onChanged: (val) => setState(() => _notes = val),
              ),
              const SizedBox(height: 32),

              // Submission button
              SizedBox(
                width: double.infinity,
                height: 48,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.blueAccent.shade700,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                  ),
                  onPressed: _submitting ? null : () => _executeTransfer(state),
                  child: _submitting
                      ? const CircularProgressIndicator(color: Colors.white)
                      : const Text('Execute Transfer', style: TextStyle(fontWeight: FontWeight.bold)),
                ),
              )
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _executeTransfer(AppState state) async {
    if (!_formKey.currentState!.validate()) return;

    setState(() => _submitting = true);

    double? lat;
    double? lng;
    double? acc;

    // Capture location coordinates if preference triggers are active
    if (state.prefTransferLocation) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Row(children: [CircularProgressIndicator(), SizedBox(width: 12), Text('📍 Locking coordinates...')],)),
      );
      final pos = await state.acquireGPSCoordinates(context);
      if (pos != null) {
        lat = pos.latitude;
        lng = pos.longitude;
        acc = pos.accuracy;
      }
    }

    try {
      await _api.transferStock(
        productId: _selectedProductId!,
        batchNumber: _selectedBatchNumber!,
        fromWarehouseId: _fromWarehouseId!,
        toWarehouseId: _toWarehouseId!,
        quantity: _quantity!,
        notes: _notes.trim().isEmpty ? 'Internal mobile transfer' : _notes.trim(),
        latitude: lat,
        longitude: lng,
        accuracy: acc,
      );

      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('🎉 Stock relocation recorded successfully!'), backgroundColor: Colors.green),
      );
      state.refreshAll();
      Navigator.pop(context);
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('❌ Relocation failed: $e'), backgroundColor: Colors.red),
      );
    } finally {
      setState(() => _submitting = false);
    }
  }
}
