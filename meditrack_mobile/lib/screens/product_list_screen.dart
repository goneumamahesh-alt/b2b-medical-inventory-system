import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../services/app_state.dart';

class ProductListScreen extends StatefulWidget {
  const ProductListScreen({super.key});

  @override
  State<ProductListScreen> createState() => _ProductListScreenState();
}

class _ProductListScreenState extends State<ProductListScreen> {
  final TextEditingController _searchController = TextEditingController();
  String _filterQuery = '';

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = Provider.of<AppState>(context);
    final items = state.inventory.where((item) {
      final name = (item['products']?['product_name'] ?? '').toString().toLowerCase();
      final sku = (item['products']?['sku'] ?? '').toString().toLowerCase();
      final q = _filterQuery.toLowerCase();
      return name.contains(q) || sku.contains(q);
    }).toList();

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      child: Column(
        children: [
          // Search Box
          TextField(
            controller: _searchController,
            onChanged: (value) => setState(() => _filterQuery = value),
            decoration: InputDecoration(
              hintText: 'Search by Product Name or SKU...',
              prefixIcon: const Icon(Icons.search, size: 20),
              suffixIcon: _filterQuery.isNotEmpty
                  ? IconButton(
                      icon: const Icon(Icons.clear, size: 18),
                      onPressed: () {
                        _searchController.clear();
                        setState(() => _filterQuery = '');
                      },
                    )
                  : null,
              contentPadding: const EdgeInsets.symmetric(vertical: 0, horizontal: 16),
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10),
                borderSide: BorderSide(color: Colors.grey.shade300),
              ),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10),
                borderSide: BorderSide(color: Colors.grey.shade200),
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10),
                borderSide: BorderSide(color: Colors.blueAccent.shade400, width: 1.5),
              ),
              fillColor: Colors.white,
              filled: true,
            ),
          ),
          const SizedBox(height: 16),

          // Catalog Listing
          Expanded(
            child: items.isEmpty
                ? const Center(
                    child: Text(
                      'No matching catalog products found.',
                      style: TextStyle(color: Colors.grey, fontSize: 13),
                    ),
                  )
                : ListView.builder(
                    itemCount: items.length,
                    itemBuilder: (context, idx) {
                      final item = items[idx];
                      final prod = item['products'] ?? {};
                      final currentStock = (item['current_stock'] ?? 0) as num;
                      final minStock = (item['minimum_stock'] ?? 0) as num;
                      final isLow = currentStock < minStock;

                      return Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: isLow ? Colors.red.shade100 : Colors.grey.shade100,
                          ),
                          boxShadow: [
                            BoxShadow(color: Colors.grey.shade50, blurRadius: 4, offset: const Offset(0, 1))
                          ],
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            // Product Title & SKU
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Expanded(
                                  child: Text(
                                    prod['product_name'] ?? 'Unknown Name',
                                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                  decoration: BoxDecoration(
                                    color: Colors.grey.shade100,
                                    borderRadius: BorderRadius.circular(4),
                                  ),
                                  child: Text(
                                    prod['category'] ?? 'General',
                                    style: TextStyle(fontSize: 10, color: Colors.grey.shade700, fontWeight: FontWeight.bold),
                                  ),
                                )
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'SKU: ${prod['sku'] ?? '--'}',
                              style: TextStyle(fontFamily: 'monospace', fontSize: 11, color: Colors.grey.shade600),
                            ),
                            const SizedBox(height: 12),

                            // Inventory Level indicators
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Row(
                                  children: [
                                    const Text('Stock Level: ', style: TextStyle(fontSize: 12, color: Colors.grey)),
                                    Text(
                                      '$currentStock units',
                                      style: TextStyle(
                                        fontSize: 13,
                                        fontWeight: FontWeight.bold,
                                        color: isLow ? Colors.red : Colors.black87,
                                      ),
                                    ),
                                  ],
                                ),
                                if (isLow)
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                    decoration: BoxDecoration(
                                      color: Colors.red.shade50,
                                      border: Border.all(color: Colors.red.shade100),
                                      borderRadius: BorderRadius.circular(4),
                                    ),
                                    child: const Row(
                                      children: [
                                        Icon(Icons.warning, color: Colors.red, size: 10),
                                        SizedBox(width: 4),
                                        Text('Low Stock', style: TextStyle(color: Colors.red, fontSize: 9, fontWeight: FontWeight.bold)),
                                      ],
                                    ),
                                  )
                              ],
                            )
                          ],
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}
