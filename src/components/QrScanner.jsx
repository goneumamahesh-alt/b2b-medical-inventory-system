import React, { useEffect, useState, useContext } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, X, AlertTriangle, CheckCircle, Activity, ArrowRight } from 'lucide-react';
import { AppContext } from '../App';
import { db } from '../services/supabase';
import confetti from 'canvas-confetti';

export default function QrScanner({ mode, onClose }) {
  const { showToast } = useContext(AppContext);
  const [scanning, setScanning] = useState(true);
  const [cameraError, setCameraError] = useState(null);
  
  // Scanned State
  const [scannedProduct, setScannedProduct] = useState(null);
  const [currentStock, setCurrentStock] = useState(0);
  
  // Transaction forms
  const [qty, setQty] = useState('1');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let html5QrCode = new Html5Qrcode("scanner-video-pane");

    const startScanner = async () => {
      try {
        await html5QrCode.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: { width: 220, height: 220 },
          },
          (decodedText) => {
            // Code parsed successfully!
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

  const handleScanSuccess = async (decodedText, scannerInstance) => {
    try {
      // 1. Stop scanning immediately on lock
      if (scannerInstance.isScanning) {
        await scannerInstance.stop();
      }
      setScanning(false);
      
      let productId = null;
      let isJson = false;
      
      // Attempt to parse as our JSON payload first
      try {
        const payload = JSON.parse(decodedText);
        productId = payload.id;
        isJson = true;
      } catch (jsonErr) {
        // If not JSON, it might be a raw barcode or SKU string
        console.log('Scanned raw text, attempting DB lookup:', decodedText);
      }

      // 3. Fetch product details from DB
      const client = db.getSupabase();
      let productData = null;

      if (productId) {
        const { data, error } = await client
          .from('products')
          .select('*')
          .eq('id', productId)
          .maybeSingle();
        
        if (data) productData = data;
      }

      // Fallback: search by SKU, Barcode (product_code), or QR Identifier (only for non-JSON strings)
      if (!productData && !isJson) {
        const { data, error } = await client
          .from('products')
          .select('*')
          .or(`product_code.eq."${decodedText}",sku.eq."${decodedText}",qr_identifier.eq."${decodedText}"`)
          .maybeSingle();

        if (data) productData = data;
      }

      if (!productData) {
        throw new Error('Product not found. Scanning lookup requires a matching SKU or Barcode.');
      }

      // Get current inventory levels for the matched product
      const { data: invData, error: invErr } = await client
        .from('inventory')
        .select('current_stock')
        .eq('product_id', productData.id)
        .single();

      if (invErr) {
        setCurrentStock(0);
      } else {
        setCurrentStock(invData.current_stock);
      }

      setScannedProduct(productData);
      showToast(`Locked onto product: ${productData.product_name}`, 'success');
      
    } catch (e) {
      showToast('Scan Error: ' + e.message, 'danger');
      // Restart scanner if invalid QR is read
      setScannedProduct(null);
      setScanning(true);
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
  };

  const handleProcessTransaction = async (e) => {
    e.preventDefault();
    if (!scannedProduct || submitting || !qty) return;

    // Safety checks for stock-outs
    if (mode === 'out' && currentStock < parseInt(qty)) {
      showToast(`Transaction blocked: Insufficient stock. Available: ${currentStock}, Requested: ${qty}`, 'danger');
      return;
    }

    setSubmitting(true);
    try {
      await db.createTransaction({
        productId: scannedProduct.id,
        type: mode === 'in' ? 'STOCK IN' : 'STOCK OUT',
        quantity: qty,
        notes: notes || `Scan transaction (${mode.toUpperCase()})`
      });

      // Fire particle confetti on successful operations!
      confetti({
        particleCount: 80,
        spread: 60,
        origin: { y: 0.7 }
      });

      showToast(`Stock ${mode === 'in' ? 'received' : 'dispatched'} successfully!`, 'success');
      onClose();
    } catch (err) {
      showToast('Transaction failure: ' + err.message, 'danger');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1200 }}>
      <div className="modal-content" style={{ maxWidth: '440px', padding: '24px' }}>
        
        <div className="modal-header" style={{ marginBottom: '16px' }}>
          <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '16px' }}>
            <Camera size={18} />
            Scan QR Code: Stock {mode === 'in' ? 'IN' : 'OUT'}
          </h3>
          <button className="modal-close" onClick={onClose} disabled={submitting}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* CAMERA FEED VIEW PORT */}
          {scanning && (
            <div style={{ textAlign: 'center' }}>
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
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '12px' }}>
                Center the product QR label inside the square frame.
              </p>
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
            <form onSubmit={handleProcessTransaction}>
              <div style={{
                padding: '16px',
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--radius-md)',
                marginBottom: '16px'
              }}>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                  Product Found
                </div>
                <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '4px' }}>
                  {scannedProduct.product_name}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px', fontFamily: 'monospace' }}>
                  SKU: {scannedProduct.sku}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '12px', borderTop: '1px solid var(--border-color)', paddingTop: '10px' }}>
                  <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Current Stock:</span>
                  <span style={{ fontSize: '14px', fontWeight: '700' }}>{currentStock} units</span>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="s_qty">Adjust Quantity</label>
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
                    Maximum dispatch limit: {currentStock} units.
                  </div>
                )}
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="s_notes">Notes / Destination</label>
                <input
                  type="text"
                  id="s_notes"
                  className="form-input"
                  placeholder="e.g. Ward 4 dispatch, Supplier return"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', gap: '12px', marginTop: '24px' }}>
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
                    border: 'none'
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
