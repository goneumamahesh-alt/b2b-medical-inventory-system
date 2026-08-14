# MediTrack AI Mobile — Flutter Android Application

A premium, startup-ready **Flutter Mobile Application** for **MediTrack AI**, sharing the same Supabase database and RPC transactional business logic.

---

## 📱 Features

1. **Dashboard Overview**: Exposes metrics for Total Units, Asset Values, Catalog SKU counts, and warnings for Low-Stock products. Includes a listing of stock totals per warehouse with navigation hooks to target coordinates.
2. **Product Catalog**: Lists all items with live search filtering, batch codes, categories, and inventory alert tags.
3. **Camera QR Scanning**: Uses `mobile_scanner` to process serialized QR codes. Automates check-in confirmation forms (Stock In) and Sequential FEFO dispatches (Stock Out).
4. **Warehouse Relocation**: Allows transfers of specific batches between warehouses, validating safety bounds and inventory thresholds.
5. **Audited Geolocation**: Capture on-demand coordinate stamps (`latitude`, `longitude`, and `accuracy`) during stock movements only if enabled under Preferences. Privacy-safe, compliant, and secure.
6. **OSM Warehouse Map**: Pinpoints all active storage locations on a Leaflet map. Clicking markers opens bottom sheets summarizing stock assets and low stock indicators.

---

## 🛠️ Mobile Architecture

- **`lib/main.dart`**: Application entry point initializing provider contexts, theme color schemes, and page routing.
- **`lib/services/supabase_service.dart`**: Unified API service executing database queries, joins, and calling PG stored functions (`stock_in`, `fefo_stock_out`, `transfer_warehouse_stock`).
- **`lib/services/app_state.dart`**: Caches and updates inventory models, holds transactional inputs, and monitors device geolocation locks.
- **`lib/screens/`**:
  - `dashboard_screen.dart`: KPI statistics, alert grids, and quick operation buttons.
  - `product_list_screen.dart`: Live search catalog.
  - `qr_scanner_screen.dart`: Viewfinder scanner and transaction confirm forms.
  - `transfer_screen.dart`: Internal relocation inputs.
  - `settings_screen.dart`: On-demand location audit toggles.
  - `warehouse_map_screen.dart`: OSM maps with marker overlay dialog sheets.

---

## 🚀 Execution & Release Builds

### 1. Requirements
Ensure the **Flutter SDK** and the **Android SDK** are configured on your local system path.
- Flutter SDK target: `^3.12.2` (Framework: `3.44.8`, Dart: `3.12.2`)

### 2. Run Debug Mode
Ensure your Android emulator or physical device is connected, then run:
```bash
cd meditrack_mobile
flutter run
```

### 3. Build Release APK
Compile a release build of the Android Package (APK):
```bash
cd meditrack_mobile
flutter build apk --release
```
The compiled binary will be generated under `build/app/outputs/flutter-apk/app-release.apk`.
