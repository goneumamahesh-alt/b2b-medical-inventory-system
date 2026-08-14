import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:provider/provider.dart';
import '../services/app_state.dart';
import '../services/supabase_service.dart';

class QrScannerScreen extends StatefulWidget {
  final String mode; // 'in' or 'out'
  const QrScannerScreen({super.key, required this.mode});

  @override
  State<QrScannerScreen> createState() => _QrScannerScreenState();
}

class _QrScannerScreenState extends State<QrScannerScreen> {
  final MobileScannerController _scannerController = MobileScannerController();
  final _api = SupabaseService();

  bool _isProcessing = false;
  Map<String, dynamic>? _detectedProduct;
  String _operationMode = 'in'; // 'in' or 'out'
  
  // Scanned Payload Prefilled Details
  String _scannedBatch = '';
  String _scannedExpiry = '';

  // Form Fields
  final _formKey = GlobalKey<FormState>();
  String _batchNumber = '';
  String _expiryDate = '';
  String _mfgDate = '';
  String? _selectedWarehouseId; // Stock In destination / Stock Out filter
  double _purchasePrice = 0.0;
  int _quantity = 1;
  String _notes = '';
  bool _allowExpiredOverride = false;
  
  String? _selectedOutBatch; // Stock Out chosen batch
  String? _selectedShopId; // Stock Out chosen B2B destination

  // Active batches list for stock out selection
  List<Map<String, dynamic>> _productBatches = [];
  int _currentStock = 0;
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    _operationMode = widget.mode;
  }

  @override
  void dispose() {
    _scannerController.dispose();
    super.dispose();
  }

  // Fetch batches when warehouse filter changes
  void _loadActiveBatches(String productId) async {
    try {
      final bts = await _api.getProductBatches(productId);
      setState(() {
        if (_selectedWarehouseId != null && _selectedWarehouseId!.isNotEmpty) {
          _productBatches = bts.where((b) => b['warehouse_id'] == _selectedWarehouseId).toList();
        } else {
          _productBatches = bts;
        }
      });
    } catch (e) {
      print('Failed to load batches: $e');
    }
  }

  // Parse QR string payload
  void _onDetect(BarcodeCapture capture) async {
    if (_isProcessing || _detectedProduct != null) return;
    
    final barcode = capture.barcodes.first;
    final codeString = barcode.rawValue;
    if (codeString == null || codeString.isEmpty) return;

    setState(() => _isProcessing = true);

    try {
      // 1. Check if payload is valid JSON
      if (!codeString.startsWith('{') || !codeString.endsWith('}')) {
        throw const FormatException('Invalid MediTrack QR Code. Scanning requires a standardized JSON payload.');
      }

      final payload = json.decode(codeString);

      // 2. Validate format and version
      if (payload['type'] != 'meditrack_product' && payload['type'] != 'meditrack_batch') {
        throw const FormatException('Invalid MediTrack QR Code. Type identifier is unsupported.');
      }
      if (payload['version'] != 1) {
        throw const FormatException('Invalid MediTrack QR Code. Unsupported version number.');
      }
      final String? prodId = payload['product_id'];
      if (prodId == null || prodId.isEmpty) {
        throw const FormatException('Invalid MediTrack QR Code. Product ID is missing.');
      }

      // 3. Query Supabase directly
      final response = await _api.client
          .from('products')
          .select('*')
          .eq('id', prodId)
          .maybeSingle();

      if (response == null) {
        throw Exception('Product not found in inventory database.');
      }

      // Load stock level
      final invResponse = await _api.client
          .from('inventory')
          .select('current_stock')
          .eq('product_id', prodId)
          .maybeSingle();

      final int stock = invResponse != null ? (invResponse['current_stock'] as num).toInt() : 0;

      _scannedBatch = payload['batch_number'] ?? '';
      _scannedExpiry = payload['expiry_date'] ?? '';

      setState(() {
        _detectedProduct = response;
        _currentStock = stock;
        _batchNumber = _scannedBatch;
        _expiryDate = _scannedExpiry;
        _purchasePrice = (response['purchase_price'] as num?)?.toDouble() ?? 0.0;
        _isProcessing = false;
      });

      // Stop camera scans while handling confirm form
      _scannerController.stop();

      // Load active batches for stock out
      _loadActiveBatches(prodId);

      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('🎉 Locked: ${response['product_name']}'), backgroundColor: Colors.green),
      );

    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('❌ Scan Error: ${e.toString().replaceAll('Exception:', '')}'), backgroundColor: Colors.red),
      );
      setState(() => _isProcessing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = Provider.of<AppState>(context);

    return Scaffold(
      appBar: AppBar(
        title: Text(
          _detectedProduct == null
              ? (_operationMode == 'in' ? 'Scan Inward check-in' : 'Scan Outward dispatch')
              : 'Execute Inventory Action',
          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
        ),
        backgroundColor: Colors.white,
        foregroundColor: Colors.black87,
        elevation: 0.5,
      ),
      body: _detectedProduct == null
          ? Stack(
              children: [
                MobileScanner(
                  controller: _scannerController,
                  onDetect: _onDetect,
                ),
                // Overlay viewfinder grid
                Center(
                  child: Container(
                    width: 250,
                    height: 250,
                    decoration: BoxDecoration(
                      border: Border.all(color: Colors.blueAccent, width: 2.5),
                      borderRadius: BorderRadius.circular(16),
                      color: Colors.transparent,
                    ),
                  ),
                ),
                Positioned(
                  bottom: 50,
                  left: 20,
                  right: 20,
                  child: Container(
                    padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 16),
                    decoration: BoxDecoration(
                      color: Colors.black.withOpacity(0.7),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Text(
                      'Position the printed product QR code inside the bounding box scanner.',
                      style: TextStyle(color: Colors.white, fontSize: 12),
                      textAlign: TextAlign.center,
                    ),
                  ),
                )
              ],
            )
          : _buildConfirmationForm(state),
    );
  }

  Widget _buildConfirmationForm(AppState state) {
    final prod = _detectedProduct!;
    final captureEnabled = _operationMode == 'in' ? state.prefStockInLocation : state.prefStockOutLocation;

    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Form(
        key: _formKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Scanned Product Details card
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.grey.shade100,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Row(
                children: [
                  const Icon(Icons.inventory_2, color: Colors.blueAccent, size: 28),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(prod['product_name'] ?? 'Product', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                        Text('SKU: ${prod['sku'] ?? ''} | Category: ${prod['category'] ?? ''}', style: const TextStyle(fontSize: 11, color: Colors.grey)),
                        const SizedBox(height: 6),
                        Text('Current Available Stock: $_currentStock units', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.blueAccent)),
                      ],
                    ),
                  )
                ],
              ),
            ),
            const SizedBox(height: 20),

            // Mode Selector Action
            const Text('Action type', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.black87)),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: ElevatedButton(
                    onPressed: () => setState(() => _operationMode = 'in'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: _operationMode == 'in' ? Colors.green : Colors.grey.shade200,
                      foregroundColor: _operationMode == 'in' ? Colors.white : Colors.black87,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                    ),
                    child: const Text('STOCK IN'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: ElevatedButton(
                    onPressed: () => setState(() => _operationMode = 'out'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: _operationMode == 'out' ? Colors.red : Colors.grey.shade200,
                      foregroundColor: _operationMode == 'out' ? Colors.white : Colors.black87,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                    ),
                    child: const Text('STOCK OUT'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 20),

            if (_operationMode == 'in') ...[
              // INWARD FIELDS
              const Text('Batch Number *', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              TextFormField(
                initialValue: _batchNumber,
                decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 12)),
                onChanged: (val) => setState(() => _batchNumber = val),
                validator: (val) => val == null || val.trim().isEmpty ? 'Batch number required' : null,
              ),
              const SizedBox(height: 16),

              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('Mfg Date (YYYY-MM-DD)', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                        const SizedBox(height: 6),
                        TextFormField(
                          decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 12), hintText: 'Optional'),
                          onChanged: (val) => setState(() => _mfgDate = val),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('Expiry Date *', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                        const SizedBox(height: 6),
                        TextFormField(
                          initialValue: _expiryDate,
                          decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 12), hintText: 'YYYY-MM-DD'),
                          onChanged: (val) => setState(() => _expiryDate = val),
                          validator: (val) => val == null || val.trim().isEmpty ? 'Expiry required' : null,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),

              const Text('Target Warehouse *', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              DropdownButtonFormField<String>(
                value: _selectedWarehouseId,
                decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 12)),
                hint: const Text('Select warehouse point'),
                items: state.warehouses.map((wh) {
                  return DropdownMenuItem<String>(
                    value: wh['id'].toString(),
                    child: Text(wh['warehouse_name'] ?? ''),
                  );
                }).toList(),
                onChanged: (val) => setState(() => _selectedWarehouseId = val),
                validator: (val) => val == null ? 'Warehouse required' : null,
              ),
              const SizedBox(height: 16),

              const Text('Purchase Cost per Unit', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              TextFormField(
                initialValue: _purchasePrice.toString(),
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 12)),
                onChanged: (val) => setState(() => _purchasePrice = double.tryParse(val) ?? 0.0),
              ),
            ] else ...[
              // OUTWARD FIELDS
              const Text('Source Warehouse (Filter)', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              DropdownButtonFormField<String>(
                value: _selectedWarehouseId,
                decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 12)),
                hint: const Text('All Warehouse Stocks'),
                items: [
                  const DropdownMenuItem<String>(
                    value: '',
                    child: Text('All Warehouse Stocks'),
                  ),
                  ...state.warehouses.map((wh) {
                    return DropdownMenuItem<String>(
                      value: wh['id'].toString(),
                      child: Text(wh['warehouse_name'] ?? ''),
                    );
                  })
                ],
                onChanged: (val) {
                  setState(() {
                    _selectedWarehouseId = val == '' ? null : val;
                    _selectedOutBatch = null;
                  });
                  _loadActiveBatches(prod['id']);
                },
              ),
              const SizedBox(height: 16),

              const Text('Select Batch *', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              DropdownButtonFormField<String>(
                value: _selectedOutBatch,
                decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 12)),
                hint: const Text('Auto-FEFO (Smart routing)'),
                items: [
                  const DropdownMenuItem<String>(
                    value: '',
                    child: Text('Auto-FEFO (Smart routing)'),
                  ),
                  ..._productBatches.map((b) {
                    return DropdownMenuItem<String>(
                      value: b['batch_number'].toString(),
                      child: Text('Batch: ${b['batch_number']} (Qty: ${b['quantity']} | Exp: ${b['expiry_date']})'),
                    );
                  })
                ],
                onChanged: (val) {
                  setState(() {
                    _selectedOutBatch = val == '' ? null : val;
                  });
                },
              ),
              const SizedBox(height: 16),

              const Text('Select Destination B2B Shop *', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              DropdownButtonFormField<String>(
                value: _selectedShopId,
                decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 12)),
                hint: const Text('Choose customer shop'),
                items: state.shops.where((s) => s['status'] == 'ACTIVE').map((s) {
                  return DropdownMenuItem<String>(
                    value: s['id'].toString(),
                    child: Text('${s['name']} (${s['code']})'),
                  );
                }).toList(),
                onChanged: (val) => setState(() => _selectedShopId = val),
                validator: (val) => val == null ? 'B2B Shop destination required' : null,
              ),
              const SizedBox(height: 16),

              // Expired Batch Overrides Warning Checkbox
              if (_selectedOutBatch != null && _selectedOutBatch!.isNotEmpty) ...[
                (() {
                  final b = _productBatches.firstWhere((item) => item['batch_number'] == _selectedOutBatch, orElse: () => {});
                  if (b.isEmpty || b['expiry_date'] == null) return const SizedBox.shrink();
                  final exp = DateTime.parse(b['expiry_date']);
                  if (exp.isBefore(DateTime.now())) {
                    return Container(
                      padding: const EdgeInsets.all(12),
                      margin: const EdgeInsets.only(bottom: 16),
                      decoration: BoxDecoration(color: Colors.red.shade50, borderRadius: BorderRadius.circular(6), border: Border.all(color: Colors.red.shade100)),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('⚠️ EXPIRED BATCH DETECTED', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12, color: Colors.red)),
                          const SizedBox(height: 4),
                          CheckboxListTile(
                            contentPadding: EdgeInsets.zero,
                            title: const Text('Override Expiry Block (Admin authorization)', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                            value: _allowExpiredOverride,
                            onChanged: (val) => setState(() => _allowExpiredOverride = val ?? false),
                          )
                        ],
                      ),
                    );
                  }
                  return const SizedBox.shrink();
                })(),
              ],
            ],

            const SizedBox(height: 16),
            const Text('Quantity *', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
            const SizedBox(height: 6),
            TextFormField(
              keyboardType: TextInputType.number,
              initialValue: '1',
              decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 12)),
              onChanged: (val) => setState(() => _quantity = int.tryParse(val) ?? 1),
              validator: (val) => val == null || int.tryParse(val) == null || int.parse(val) <= 0 ? 'Specify valid count' : null,
            ),
            const SizedBox(height: 16),

            const Text('Operation Notes', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
            const SizedBox(height: 6),
            TextFormField(
              decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 12)),
              onChanged: (val) => setState(() => _notes = val),
            ),
            const SizedBox(height: 24),

            // Location verification tags
            if (captureEnabled) ...[
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.blue.shade50.withOpacity(0.3),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.blue.shade100),
                ),
                child: const Row(
                  children: [
                    Icon(Icons.location_on, color: Colors.blue, size: 16),
                    SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Audited coordinates will be automatically compiled on confirmation.',
                        style: TextStyle(fontSize: 10, color: Colors.blueAccent),
                      ),
                    )
                  ],
                ),
              ),
              const SizedBox(height: 24),
            ],

            // Submit Buttons
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () {
                      setState(() {
                        _detectedProduct = null;
                        _scannedBatch = '';
                        _scannedExpiry = '';
                      });
                      _scannerController.start();
                    },
                    child: const Text('Scan Again'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: _operationMode == 'in' ? Colors.green : Colors.red,
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                    ),
                    onPressed: _submitting ? null : () => _submitTransaction(state),
                    child: _submitting ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2)) : const Text('Confirm'),
                  ),
                )
              ],
            )
          ],
        ),
      ),
    );
  }

  Future<void> _submitTransaction(AppState state) async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _submitting = true);

    double? lat;
    double? lng;
    double? acc;

    final captureEnabled = _operationMode == 'in' ? state.prefStockInLocation : state.prefStockOutLocation;
    if (captureEnabled) {
      final pos = await state.acquireGPSCoordinates(context);
      if (pos != null) {
        lat = pos.latitude;
        lng = pos.longitude;
        acc = pos.accuracy;
      }
    }

    try {
      if (_operationMode == 'in') {
        if (_selectedWarehouseId == null) {
          throw Exception('Target warehouse is required for Stock IN.');
        }
        await _api.stockIn(
          productId: _detectedProduct!['id'],
          batchNumber: _batchNumber,
          mfgDate: _mfgDate.trim().isEmpty ? null : _mfgDate.trim(),
          expiryDate: _expiryDate.trim(),
          warehouseId: _selectedWarehouseId!,
          purchasePrice: _purchasePrice,
          quantity: _quantity,
          notes: _notes.trim().isEmpty ? 'Scan inward check-in' : _notes.trim(),
          latitude: lat,
          longitude: lng,
          accuracy: acc,
        );
      } else {
        if (_selectedShopId == null) {
          throw Exception('B2B customer shop is required for Stock OUT.');
        }

        // Validate stock levels before emitting
        if (_selectedOutBatch != null && _selectedOutBatch!.isNotEmpty) {
          final matchedBatch = _productBatches.firstWhere((b) => b['batch_number'] == _selectedOutBatch, orElse: () => {});
          if (matchedBatch.isNotEmpty && (matchedBatch['quantity'] as num).toInt() < _quantity) {
            throw Exception('Insufficient quantity in batch $_selectedOutBatch.');
          }
        } else if (_currentStock < _quantity) {
          throw Exception('Insufficient total stock available.');
        }

        await _api.stockOut(
          productId: _detectedProduct!['id'],
          quantity: _quantity,
          notes: _notes.trim().isEmpty ? 'Scan outward FEFO dispatch' : _notes.trim(),
          allowExpired: _allowExpiredOverride,
          batchNumber: _selectedOutBatch,
          latitude: lat,
          longitude: lng,
          accuracy: acc,
          warehouseId: _selectedWarehouseId, // limit source warehouse
          shopId: _selectedShopId,
        );
      }

      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('🎉 Transaction executed successfully!'), backgroundColor: Colors.green),
      );
      state.refreshAll();
      Navigator.pop(context);
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('❌ Operation failed: ${e.toString().replaceAll('Exception:', '')}'), backgroundColor: Colors.red),
      );
    } finally {
      setState(() => _submitting = false);
    }
  }
}
