import React, { useEffect, useState, useContext } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, X, AlertTriangle, CheckCircle, Activity, ArrowRight, MapPin, Search, Terminal } from 'lucide-react';
import { AppContext } from '../App';
import { db } from '../services/supabase';
import confetti from 'canvas-confetti';

export default function QrScanner({ mode: initialMode, onClose }) {
  const { showToast } = useContext(AppContext);
  const [scanning, setScanning] = useState(true);
  const [cameraError, setCameraError] = useState(null);
  
  // Scanned State
  const [scannedProduct, setScannedProduct] = useState(null);
  const [currentStock, setCurrentStock] = useState(0);
  const [productBatches, setProductBatches] = useState([]);
  
  // Mode selection (can be swapped after scanning)
  const [mode, setMode] = useState(initialMode || 'in');
  
  // General Form States
  const [qty, setQty] = useState('1');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Database options list
  const [warehouses, setWarehouses] = useState([]);
  const [shops, setShops] = useState([]);

  // Stock In Form Specifics
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [manufacturingDate, setManufacturingDate] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');

  // Stock Out Form Specifics
  const [selectedShopId, setSelectedShopId] = useState('');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState(''); // filter stockout
  const [selectedBatchNumber, setSelectedBatchNumber] = useState(''); // specific batch deduction
  const [allowExpiredOverride, setAllowExpiredOverride] = useState(false);

  // Manual fallback search SKU
  const [manualSku, setManualSku] = useState('');
  const [searchingManual, setSearchingManual] = useState(false);

  // Geolocation States
  const [latitude, setLatitude] = useState(null);
  const [longitude, setLongitude] = useState(null);
  const [locationAccuracy, setLocationAccuracy] = useState(null);
  const [locationCaptured, setLocationCaptured] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState(null);

  // Developer Diagnostics State
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [diagnosticsLog, setDiagnosticsLog] = useState({
    rawPayload: '',
    decodedJson: null,
    lookupResult: null,
    timestamp: null
  });

  useEffect(() => {
    let html5QrCode = new Html5Qrcode("scanner-video-pane");

    const loadData = async () => {
      try {
        const [whs, shps] = await Promise.all([
          db.getWarehouses(),
          db.getShops()
        ]);
        setWarehouses(whs);
        setShops(shps);
        if (whs.length > 0) {
          setWarehouseId(whs[0].id);
          setSelectedWarehouseId(whs[0].id);
        }
      } catch (err) {
        console.error('Failed to load form lookup data in scanner:', err);
      }
    };
    
    loadData();

    const startScanner = async () => {
      try {
        await html5QrCode.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: { width: 220, height: 220 },
          },
          (decodedText) => {
            handleScanSuccess(decodedText, html5QrCode);
          },
          (errorMessage) => {
            // Frame failed to decode QR, silently ignore
          }
        );
      } catch (err) {
        console.error("Camera initial failure:", err);
        setCameraError("Camera access denied or device is busy. Check permissions.");
        setScanning(false);
      }
    };

    startScanner();

    return () => {
      if (html5QrCode.isScanning) {
        html5QrCode.stop()
          .then(() => console.log('Scanner stopped.'))
          .catch(err => console.error('Failed to stop scanner:', err));
      }
    };
  }, []);

  // Update batches list whenever the product or isolated warehouse filters change
  useEffect(() => {
    if (scannedProduct) {
      loadBatches(scannedProduct.id);
    }
  }, [scannedProduct, selectedWarehouseId]);

  const loadBatches = async (productId) => {
    try {
      const bts = await db.getBatches(productId);
      // Filter by selected warehouse if specified
      if (selectedWarehouseId) {
        setProductBatches(bts.filter(b => b.warehouse_id === selectedWarehouseId));
      } else {
        setProductBatches(bts);
      }
    } catch (err) {
      console.error('Failed to load product batches:', err);
    }
  };

  const handleScanSuccess = async (decodedText, scannerInstance) => {
    try {
      // Log diagnostics raw payload
      setDiagnosticsLog(prev => ({
        ...prev,
        rawPayload: decodedText,
        timestamp: new Date().toLocaleTimeString()
      }));

      // Stop scanning on code lock
      if (scannerInstance && scannerInstance.isScanning) {
        await scannerInstance.stop();
      }
      setScanning(false);
      
      let parsed = null;
      let isJson = false;

      // 1. Validate JSON Format
      try {
        parsed = JSON.parse(decodedText);
        isJson = true;
        setDiagnosticsLog(prev => ({ ...prev, decodedJson: parsed }));
      } catch (jsonErr) {
        console.log('Scanned raw text payload:', decodedText);
      }

      if (!isJson) {
        throw new Error('Invalid MediTrack QR Code. Scanning requires a standardized JSON payload.');
      }

      // 2. Validate Type & Version
      if (parsed.type !== 'meditrack_product' && parsed.type !== 'meditrack_batch') {
        throw new Error('Invalid MediTrack QR Code. Type identifier is unsupported.');
      }
      if (parsed.version !== 1) {
        throw new Error('Invalid MediTrack QR Code. Unsupported version number.');
      }
      if (!parsed.product_id) {
        throw new Error('Invalid MediTrack QR Code. Product ID is missing.');
      }

      // 3. Query Supabase directly (Direct UUID Lookup)
      const client = db.getSupabase();
      const { data: productData, error: dbErr } = await client
        .from('products')
        .select('*')
        .eq('id', parsed.product_id)
        .maybeSingle();

      if (dbErr) throw dbErr;

      setDiagnosticsLog(prev => ({ ...prev, lookupResult: productData || 'NOT_FOUND' }));

      if (!productData) {
        throw new Error('Product Not Found in inventory database.');
      }

      // Load stock metrics
      const { data: invData } = await client
        .from('inventory')
        .select('current_stock')
        .eq('product_id', productData.id)
        .single();

      setCurrentStock(invData ? invData.current_stock : 0);

      // Prefill fields if it is a batch QR payload
      if (parsed.type === 'meditrack_batch') {
        if (parsed.batch_number) setBatchNumber(parsed.batch_number);
        if (parsed.expiry_date) setExpiryDate(parsed.expiry_date);
        if (parsed.batch_id) setSelectedBatchNumber(parsed.batch_number);
      }
      
      setPurchasePrice(productData.purchase_price || '');
      setScannedProduct(productData);
      showToast(`Locked onto product: ${productData.product_name}`, 'success');

    } catch (e) {
      showToast('Scan Error: ' + e.message, 'danger');
      setScannedProduct(null);
      setScanning(true);
      
      // Restart scanner if valid QR is read
      if (scannerInstance) {
        try {
          await scannerInstance.start(
            { facingMode: "environment" },
            { fps: 10, qrbox: { width: 220, height: 220 } },
            (txt) => handleScanSuccess(txt, scannerInstance),
            () => {}
          );
        } catch (err) {
          console.error("Failed to restart scanner:", err);
        }
      }
    }
  };

  const handleManualSearchSubmit = async (e) => {
    e.preventDefault();
    if (!manualSku.trim()) return;

    setSearchingManual(true);
    try {
      const client = db.getSupabase();
      // Search database by SKU or Barcode
      const { data: productData, error: dbErr } = await client
        .from('products')
        .select('*')
        .or(`sku.eq."${manualSku.trim()}",product_code.eq."${manualSku.trim()}"`)
        .maybeSingle();

      if (dbErr) throw dbErr;

      if (!productData) {
        throw new Error('SKU / Barcode not found in inventory.');
      }

      // Load stock metrics
      const { data: invData } = await client
        .from('inventory')
        .select('current_stock')
        .eq('product_id', productData.id)
        .single();

      setCurrentStock(invData ? invData.current_stock : 0);
      setPurchasePrice(productData.purchase_price || '');
      setScannedProduct(productData);
      
      // Stop scanner camera since we manually entered
      setScanning(false);
      showToast(`Manual match: ${productData.product_name}`, 'success');
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setSearchingManual(false);
    }
  };

  const handleGetGPS = () => {
    if (!navigator.geolocation) {
      showToast('Location services are not supported by this browser.', 'danger');
      setGpsError('Location services not supported.');
      return;
    }

    setGpsLoading(true);
    setGpsError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude);
        setLongitude(position.coords.longitude);
        setLocationAccuracy(position.coords.accuracy);
        setLocationCaptured(true);
        setGpsLoading(false);
        showToast('GPS Coordinates recorded successfully.', 'success');
      },
      (error) => {
        setGpsLoading(false);
        let errMsg = 'Location retrieval failed.';
        if (error.code === error.PERMISSION_DENIED) {
          errMsg = 'Location permission denied by user. Audited location will be blank.';
        }
        setGpsError(errMsg);
        showToast(errMsg, 'danger');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleProcessTransaction = async (e) => {
    e.preventDefault();
    if (!scannedProduct || submitting || !qty) return;

    setSubmitting(true);
    try {
      if (mode === 'in') {
        if (!batchNumber.trim()) {
          showToast('Batch number is required for Stock IN.', 'danger');
          setSubmitting(false);
          return;
        }
        if (!expiryDate) {
          showToast('Expiry date is required for Stock IN.', 'danger');
          setSubmitting(false);
          return;
        }

        await db.stockIn({
          productId: scannedProduct.id,
          batchNumber: batchNumber.trim().toUpperCase(),
          manufacturingDate: manufacturingDate || null,
          expiryDate: expiryDate,
          warehouseId: warehouseId || null,
          purchasePrice: purchasePrice ? parseFloat(purchasePrice) : 0,
          quantity: parseInt(qty),
          notes: notes.trim() || `Scan inward (${batchNumber.trim().toUpperCase()})`,
          latitude: latitude,
          longitude: longitude,
          locationAccuracy: locationAccuracy
        });
      } else {
        // STOCK OUT Flow
        if (!selectedShopId) {
          showToast('Select destination B2B shop for Stock OUT.', 'danger');
          setSubmitting(false);
          return;
        }

        // Validate available stock checks
        if (selectedBatchNumber) {
          const matchedBatch = productBatches.find(b => b.batch_number === selectedBatchNumber);
          if (matchedBatch && matchedBatch.quantity < parseInt(qty)) {
            showToast(`Transaction blocked: Insufficient stock in Batch ${selectedBatchNumber}. (Available: ${matchedBatch.quantity}, Requested: ${qty})`, 'danger');
            setSubmitting(false);
            return;
          }
        } else if (currentStock < parseInt(qty)) {
          showToast(`Transaction blocked: Insufficient stock overall. (Available: ${currentStock}, Requested: ${qty})`, 'danger');
          setSubmitting(false);
          return;
        }

        await db.stockOut({
          productId: scannedProduct.id,
          quantity: parseInt(qty),
          notes: notes.trim() || 'Scan outward FEFO issuance',
          allowExpired: allowExpiredOverride,
          batchNumber: selectedBatchNumber || null,
          latitude: latitude,
          longitude: longitude,
          locationAccuracy: locationAccuracy,
          warehouseId: selectedWarehouseId || null,
          shopId: selectedShopId
        });
      }

      // Fire particle confetti on successful operation
      confetti({
        particleCount: 80,
        spread: 60,
        origin: { y: 0.7 }
      });

      showToast(`Stock transaction executed successfully!`, 'success');
      onClose();
    } catch (err) {
      showToast('Transaction failed: ' + err.message, 'danger');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div className="modal-content" style={{ maxWidth: '480px', padding: '24px', maxHeight: '90vh', overflowY: 'auto' }}>
        
        {/* Modal Header */}
        <div className="modal-header" style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '16px', fontWeight: '700', margin: 0 }}>
            <Camera size={18} />
            Quick Stock Operations
          </h3>
          <button className="modal-close" onClick={onClose} disabled={submitting} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ textAlign: 'left' }}>
          {/* CAMERA FEED VIEW PORT */}
          {scanning && (
            <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div 
                id="scanner-video-pane" 
                style={{ 
                  width: '100%', 
                  height: '240px', 
                  borderRadius: 'var(--radius-md)', 
                  overflow: 'hidden',
                  backgroundColor: '#1f2937',
                  border: '2px solid var(--border-color)'
                }}
              ></div>
              
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
                Center the product QR label inside the square frame.
              </p>

              {/* Manual search input search bar */}
              <form onSubmit={handleManualSearchSubmit} style={{ display: 'flex', gap: '8px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <input
                    type="text"
                    className="form-input"
                    style={{ paddingLeft: '32px', fontSize: '12px' }}
                    placeholder="Barcode / SKU fallback search..."
                    value={manualSku}
                    onChange={(e) => setManualSku(e.target.value)}
                  />
                  <Search size={14} color="var(--text-muted)" style={{ position: 'absolute', left: '10px', top: '11px' }} />
                </div>
                <button type="submit" className="btn btn-primary" style={{ padding: '8px 16px', fontSize: '12px' }} disabled={searchingManual}>
                  {searchingManual ? 'Searching...' : 'Search'}
                </button>
              </form>
            </div>
          )}

          {cameraError && (
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '32px 16px',
              backgroundColor: 'var(--accent-danger-bg)',
              border: '1px solid var(--accent-danger)',
              borderRadius: 'var(--radius-md)',
              color: 'var(--accent-danger)',
              textAlign: 'center',
              gap: '12px'
            }}>
              <AlertTriangle size={32} />
              <div style={{ fontSize: '13px', fontWeight: '600' }}>{cameraError}</div>
              <button className="btn" onClick={onClose} style={{ fontSize: '12px', marginTop: '8px' }}>Close</button>
            </div>
          )}

          {/* ACTION DRAWER - WHEN PRODUCT IS LOCKED */}
          {scannedProduct && (
            <form onSubmit={handleProcessTransaction} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              
              {/* Product Card Details */}
              <div style={{
                padding: '16px',
                backgroundColor: 'rgba(37, 99, 235, 0.03)',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--radius-md)'
              }}>
                <div style={{ fontSize: '10px', color: 'var(--accent-primary)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Product Found
                </div>
                <div style={{ fontSize: '16px', fontWeight: '800', color: 'var(--text-primary)', marginTop: '4px' }}>
                  {scannedProduct.product_name}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px', fontFamily: 'monospace' }}>
                  SKU: {scannedProduct.sku}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '12px', borderTop: '1px solid var(--border-color)', paddingTop: '10px' }}>
                  <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Current Stock:</span>
                  <span style={{ fontSize: '13px', fontWeight: '700' }}>{currentStock} units</span>
                </div>
              </div>

              {/* Explicit Operation Selector ( STOCK IN / STOCK OUT ) */}
              <div className="form-group">
                <label className="form-label">Choose Action</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <button
                    type="button"
                    className={`btn ${mode === 'in' ? 'btn-primary' : ''}`}
                    onClick={() => setMode('in')}
                    style={{
                      padding: '12px',
                      fontSize: '13px',
                      fontWeight: '700',
                      border: mode !== 'in' ? '1px solid #d1d5db' : 'none',
                      backgroundColor: mode !== 'in' ? 'transparent' : 'var(--accent-success)',
                      color: mode !== 'in' ? '#374151' : '#ffffff'
                    }}
                  >
                    STOCK IN
                  </button>
                  <button
                    type="button"
                    className={`btn ${mode === 'out' ? 'btn-primary' : ''}`}
                    onClick={() => setMode('out')}
                    style={{
                      padding: '12px',
                      fontSize: '13px',
                      fontWeight: '700',
                      border: mode !== 'out' ? '1px solid #d1d5db' : 'none',
                      backgroundColor: mode !== 'out' ? 'transparent' : 'var(--accent-danger)',
                      color: mode !== 'out' ? '#374151' : '#ffffff'
                    }}
                  >
                    STOCK OUT
                  </button>
                </div>
              </div>

              {mode === 'in' ? (
                <>
                  {/* STOCK IN FIELDS */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="s_batch">Batch Number *</label>
                      <input
                        type="text"
                        id="s_batch"
                        className="form-input"
                        placeholder="e.g. B123"
                        value={batchNumber}
                        onChange={(e) => setBatchNumber(e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="s_wh">Target Warehouse *</label>
                      <select
                        id="s_wh"
                        className="form-input"
                        value={warehouseId}
                        onChange={(e) => setWarehouseId(e.target.value)}
                        required
                      >
                        <option value="">-- Select --</option>
                        {warehouses.map(w => (
                          <option key={w.id} value={w.id}>{w.warehouse_name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="s_mfg">Mfg Date</label>
                      <input
                        type="date"
                        id="s_mfg"
                        className="form-input"
                        value={manufacturingDate}
                        onChange={(e) => setManufacturingDate(e.target.value)}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="s_exp">Expiry Date *</label>
                      <input
                        type="date"
                        id="s_exp"
                        className="form-input"
                        value={expiryDate}
                        onChange={(e) => setExpiryDate(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor="s_cost">Purchase Price ($) *</label>
                    <input
                      type="number"
                      step="0.01"
                      id="s_cost"
                      className="form-input"
                      value={purchasePrice}
                      onChange={(e) => setPurchasePrice(e.target.value)}
                      required
                    />
                  </div>
                </>
              ) : (
                <>
                  {/* STOCK OUT FIELDS */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="s_wh_out">Warehouse Filter</label>
                      <select
                        id="s_wh_out"
                        className="form-input"
                        value={selectedWarehouseId}
                        onChange={(e) => setSelectedWarehouseId(e.target.value)}
                      >
                        <option value="">-- All Warehouses --</option>
                        {warehouses.map(w => (
                          <option key={w.id} value={w.id}>{w.warehouse_name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="s_select_batch">Select Batch *</label>
                      <select
                        id="s_select_batch"
                        className="form-input"
                        value={selectedBatchNumber}
                        onChange={(e) => setSelectedBatchNumber(e.target.value)}
                      >
                        <option value="">Auto-FEFO (Smart routing)</option>
                        {productBatches.map(b => (
                          <option key={b.id} value={b.batch_number}>
                            Batch: {b.batch_number} (Qty: {b.quantity} | Exp: {b.expiry_date})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor="s_shop_out">Select B2B Shop *</label>
                    <select
                      id="s_shop_out"
                      className="form-input"
                      value={selectedShopId}
                      onChange={(e) => setSelectedShopId(e.target.value)}
                      required
                    >
                      <option value="">-- Select Destination Shop --</option>
                      {shops.filter(s => s.status === 'ACTIVE').map(s => (
                        <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                      ))}
                    </select>
                  </div>

                  {selectedBatchNumber && (() => {
                    const matchedBatch = productBatches.find(b => b.batch_number === selectedBatchNumber);
                    if (!matchedBatch) return null;
                    const diffTime = new Date(matchedBatch.expiry_date) - new Date();
                    const daysRemaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                    
                    if (daysRemaining <= 0) {
                      return (
                        <div style={{
                          padding: '10px',
                          backgroundColor: 'var(--accent-danger-bg)',
                          border: '1px solid var(--accent-danger)',
                          borderRadius: 'var(--radius-sm)',
                          color: 'var(--accent-danger)',
                          fontSize: '11px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '4px'
                        }}>
                          <div style={{ fontWeight: '700' }}>⚠️ EXPIRED BATCH DETECTED</div>
                          <div>This batch expired on {matchedBatch.expiry_date}.</div>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '600', cursor: 'pointer', marginTop: '4px' }}>
                            <input
                              type="checkbox"
                              checked={allowExpiredOverride}
                              onChange={(e) => setAllowExpiredOverride(e.target.checked)}
                            />
                            Override Expiry Block (Admin Permission)
                          </label>
                        </div>
                      );
                    }
                    return null;
                  })()}
                </>
              )}

              {/* Geolocation Auditing Section */}
              {(() => {
                const captureEnabled = mode === 'in'
                  ? localStorage.getItem('meditrack_location_stock_in') === 'true'
                  : localStorage.getItem('meditrack_location_stock_out') === 'true';
                
                if (!captureEnabled) return null;

                return (
                  <div style={{
                    padding: '12px',
                    backgroundColor: 'rgba(37, 99, 235, 0.03)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-sm)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: '700', color: 'var(--text-primary)' }}>
                      <MapPin size={12} color="var(--accent-primary)" />
                      Record Transaction Location
                    </div>
                    
                    {!locationCaptured ? (
                      <>
                        <div style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>
                          MediTrack AI wants to access your location to record where this transaction occurs.
                        </div>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            className="btn"
                            onClick={handleGetGPS}
                            disabled={gpsLoading}
                            style={{ fontSize: '10px', padding: '6px 12px', flex: 1 }}
                          >
                            {gpsLoading ? <Activity size={10} className="spin" /> : 'Record Location'}
                          </button>
                          <button
                            type="button"
                            className="btn"
                            onClick={() => setLocationCaptured(true)}
                            style={{ fontSize: '10px', padding: '6px 12px', flex: 1, backgroundColor: 'white' }}
                          >
                            Skip Location
                          </button>
                        </div>
                        {gpsError && (
                          <div style={{ fontSize: '9px', color: 'var(--accent-danger)' }}>
                            ⚠️ {gpsError}
                          </div>
                        )}
                      </>
                    ) : (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', color: 'var(--accent-success)', fontWeight: '600' }}>
                        <span>
                          {latitude ? `✅ GPS Locked (Accuracy: ${Math.round(locationAccuracy)}m)` : '⚠️ Skipped (No Location)'}
                        </span>
                        {latitude && (
                          <button
                            type="button"
                            onClick={() => { setLocationCaptured(false); setLatitude(null); }}
                            style={{ border: 'none', background: 'none', color: 'var(--text-secondary)', cursor: 'pointer', textDecoration: 'underline', fontSize: '10px' }}
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="form-group">
                <label className="form-label" htmlFor="s_qty">Adjust Quantity *</label>
                <input
                  type="number"
                  id="s_qty"
                  className="form-input"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  min="1"
                  required
                />
                {mode === 'out' && (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '11px',
                    color: currentStock < parseInt(qty || 0) ? 'var(--accent-danger)' : 'var(--text-muted)',
                    marginTop: '4px'
                  }}>
                    <AlertTriangle size={11} />
                    Maximum stock limit available: {currentStock} units.
                  </div>
                )}
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="s_notes">Notes / Destination Details</label>
                <input
                  type="text"
                  id="s_notes"
                  className="form-input"
                  placeholder="e.g. Ward 3 emergency refill"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              {/* Developer Diagnostic Toggle & Display */}
              <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowDiagnostics(!showDiagnostics)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-secondary)',
                    fontSize: '11px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer',
                    textDecoration: 'underline'
                  }}
                >
                  <Terminal size={12} />
                  {showDiagnostics ? 'Hide Diagnostic Logs' : 'Show Diagnostic Logs'}
                </button>

                {showDiagnostics && (
                  <div style={{
                    backgroundColor: '#1f2937',
                    color: '#10b981',
                    fontFamily: 'monospace',
                    fontSize: '10px',
                    padding: '12px',
                    borderRadius: 'var(--radius-sm)',
                    marginTop: '8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    maxHeight: '150px',
                    overflowY: 'auto'
                  }}>
                    <div><strong>[Telemetry Logs] {diagnosticsLog.timestamp || 'N/A'}</strong></div>
                    <div>Raw Scan text: "{diagnosticsLog.rawPayload}"</div>
                    <div>Decoded type: {diagnosticsLog.decodedJson?.type || 'N/A'}</div>
                    <div>Decoded ver: {diagnosticsLog.decodedJson?.version || 'N/A'}</div>
                    <div>Decoded product_id: {diagnosticsLog.decodedJson?.product_id || 'N/A'}</div>
                    <div>DB Lookup: {diagnosticsLog.lookupResult ? (diagnosticsLog.lookupResult === 'NOT_FOUND' ? '❌ Product Not Found' : `✓ ${diagnosticsLog.lookupResult.product_name}`) : 'Pending'}</div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '12px', marginTop: '16px' }}>
                <button 
                  type="button" 
                  className="btn" 
                  onClick={() => {
                    setScannedProduct(null);
                    setScanning(true);
                  }} 
                  style={{ flex: 1 }}
                  disabled={submitting}
                >
                  Scan Again
                </button>
                <button 
                  type="submit" 
                  className="btn btn-primary" 
                  style={{ 
                    flex: 1, 
                    backgroundColor: mode === 'in' ? 'var(--accent-success)' : 'var(--accent-danger)',
                    border: 'none',
                    cursor: 'pointer'
                  }}
                  disabled={submitting}
                >
                  {submitting ? (
                    <Activity size={14} className="spin" />
                  ) : (
                    <>
                      Confirm {mode === 'in' ? 'Inward' : 'Outward'}
                      <ArrowRight size={14} />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

        </div>

      </div>
    </div>
  );
}
