import React, { useState, useEffect, useContext, useRef } from 'react';
import { RefreshCw, Plus, MapPin, ArrowRightLeft, Calendar, FileText, ClipboardList, TrendingUp, Edit, Save } from 'lucide-react';
import { AppContext } from '../App';
import { db } from '../services/supabase';
import Modal from '../components/Modal';

// Helper to load Leaflet asynchronously
const loadLeafletAssets = () => {
  return new Promise((resolve) => {
    if (window.L) {
      resolve(window.L);
      return;
    }

    // Load CSS
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(link);

    // Load Script
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.onload = () => {
      resolve(window.L);
    };
    document.body.appendChild(script);
  });
};

export default function WarehouseManagement() {
  const { showToast } = useContext(AppContext);
  const [loading, setLoading] = useState(true);
  
  // Data States
  const [warehouses, setWarehouses] = useState([]);
  const [batches, setBatches] = useState([]);
  const [products, setProducts] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [selectedWarehouse, setSelectedWarehouse] = useState(null);

  // Modal Control
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);

  // Add Warehouse Form State
  const [addForm, setAddForm] = useState({
    name: '',
    code: '',
    description: '',
    address: '',
    city: '',
    state: '',
    country: '',
    latitude: '',
    longitude: '',
    status: 'ACTIVE'
  });

  // Edit Warehouse Location Form State
  const [editForm, setEditForm] = useState({
    address: '',
    city: '',
    state: '',
    country: '',
    latitude: '',
    longitude: '',
    status: 'ACTIVE'
  });

  // GPS / Map Loading States
  const [geolocationLoading, setGeolocationLoading] = useState(false);
  const [geolocationAccuracy, setGeolocationAccuracy] = useState(null);
  const [gpsError, setGpsError] = useState(null);

  const miniMapInstanceRef = useRef(null);
  const miniMarkerRef = useRef(null);

  // Form State - Stock Transfer
  const [transferForm, setTransferForm] = useState({
    productId: '',
    batchNumber: '',
    fromWarehouseId: '',
    toWarehouseId: '',
    quantity: '',
    notes: ''
  });

  // Filtered active batches for the chosen source warehouse
  const [sourceBatches, setSourceBatches] = useState([]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [whs, bts, prods, tfs] = await Promise.all([
        db.getWarehouses(),
        db.getAllBatches(),
        db.getProducts(),
        db.getWarehouseTransfers()
      ]);

      setWarehouses(whs);
      setBatches(bts);
      setProducts(prods);
      setTransfers(tfs);

      if (whs.length > 0 && !selectedWarehouse) {
        setSelectedWarehouse(whs[0]);
      } else if (selectedWarehouse) {
        const updatedSelected = whs.find(w => w.id === selectedWarehouse.id);
        setSelectedWarehouse(updatedSelected || whs[0]);
      }
    } catch (err) {
      showToast('Error loading warehouse data: ' + err.message, 'danger');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenTransfer = () => {
    setTransferForm({
      productId: '',
      batchNumber: '',
      fromWarehouseId: selectedWarehouse?.id || '',
      toWarehouseId: '',
      quantity: '',
      notes: ''
    });
    setSourceBatches([]);
    setShowTransferModal(true);
  };

  // Triggered when product or source warehouse changes in the transfer form
  useEffect(() => {
    if (transferForm.productId && transferForm.fromWarehouseId) {
      const filtered = batches.filter(b => 
        b.product_id === transferForm.productId && 
        b.warehouse_id === transferForm.fromWarehouseId &&
        b.quantity > 0
      );
      setSourceBatches(filtered);
      // Reset selected batch if not in the new filtered list
      if (filtered.length > 0) {
        setTransferForm(prev => ({ ...prev, batchNumber: filtered[0].batch_number }));
      } else {
        setTransferForm(prev => ({ ...prev, batchNumber: '' }));
      }
    } else {
      setSourceBatches([]);
    }
  }, [transferForm.productId, transferForm.fromWarehouseId, batches]);

  const cleanupMiniMap = () => {
    if (miniMapInstanceRef.current) {
      miniMapInstanceRef.current.remove();
      miniMapInstanceRef.current = null;
    }
    miniMarkerRef.current = null;
  };

  const handleOpenAdd = () => {
    cleanupMiniMap();
    setAddForm({
      name: '',
      code: '',
      description: '',
      address: '',
      city: '',
      state: '',
      country: '',
      latitude: '',
      longitude: '',
      status: 'ACTIVE'
    });
    setGeolocationAccuracy(null);
    setGpsError(null);
    setShowAddModal(true);
  };

  const handleOpenEdit = () => {
    if (!selectedWarehouse) return;
    cleanupMiniMap();
    setEditForm({
      address: selectedWarehouse.address || '',
      city: selectedWarehouse.city || '',
      state: selectedWarehouse.state || '',
      country: selectedWarehouse.country || '',
      latitude: selectedWarehouse.latitude || '',
      longitude: selectedWarehouse.longitude || '',
      status: selectedWarehouse.location_status || 'ACTIVE'
    });
    setGeolocationAccuracy(null);
    setGpsError(null);
    setShowEditModal(true);
    
    if (selectedWarehouse.latitude && selectedWarehouse.longitude) {
      initOrUpdateMiniMap(parseFloat(selectedWarehouse.latitude), parseFloat(selectedWarehouse.longitude));
    }
  };

  const handleGetGPS = (formSetter) => {
    if (!navigator.geolocation) {
      showToast('Geolocation is not supported by this browser.', 'danger');
      return;
    }

    setGeolocationLoading(true);
    setGpsError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const acc = position.coords.accuracy;

        formSetter(prev => ({
          ...prev,
          latitude: lat.toFixed(6),
          longitude: lng.toFixed(6)
        }));

        setGeolocationAccuracy(acc);
        setGeolocationLoading(false);
        showToast(`GPS Position locked successfully (Accuracy: ${Math.round(acc)}m).`, 'success');
        initOrUpdateMiniMap(lat, lng);
      },
      (error) => {
        setGeolocationLoading(false);
        let errMsg = 'Unable to retrieve location coordinates.';
        if (error.code === error.PERMISSION_DENIED) {
          errMsg = 'Location permission was denied. Please allow camera/location in settings.';
        }
        setGpsError(errMsg);
        showToast(errMsg, 'danger');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const initOrUpdateMiniMap = async (lat, lng) => {
    if (!lat || !lng) return;
    try {
      const L = await loadLeafletAssets();
      setTimeout(() => {
        const container = document.getElementById('mini-map-preview') || document.getElementById('mini-map-preview-edit');
        if (!container) return;

        if (!miniMapInstanceRef.current) {
          const map = L.map(container, {
            zoomControl: false,
            attributionControl: false
          }).setView([lat, lng], 13);

          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);

          const defaultIcon = L.icon({
            iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
            iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
            shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
            iconSize: [25, 41],
            iconAnchor: [12, 41]
          });

          const marker = L.marker([lat, lng], { icon: defaultIcon }).addTo(map);

          miniMapInstanceRef.current = map;
          miniMarkerRef.current = marker;
        } else {
          const map = miniMapInstanceRef.current;
          const marker = miniMarkerRef.current;

          map.setView([lat, lng], 13);
          marker.setLatLng([lat, lng]);
          map.invalidateSize();
        }
      }, 150);
    } catch (err) {
      console.error('Mini map load error:', err);
    }
  };

  const handleAddWarehouseSubmit = async (e) => {
    e.preventDefault();
    try {
      if (!addForm.name.trim()) {
        showToast('Warehouse name is required.', 'danger');
        return;
      }

      await db.createWarehouse({
        warehouse_name: addForm.name.trim(),
        location_code: addForm.code.trim() || `WH-${addForm.name.slice(0, 3).toUpperCase()}`,
        description: addForm.description.trim() || null,
        address: addForm.address.trim() || null,
        city: addForm.city.trim() || null,
        state: addForm.state.trim() || null,
        country: addForm.country.trim() || null,
        latitude: addForm.latitude ? parseFloat(addForm.latitude) : null,
        longitude: addForm.longitude ? parseFloat(addForm.longitude) : null,
        location_status: addForm.status
      });

      showToast('Warehouse registered successfully.', 'success');
      setShowAddModal(false);
      cleanupMiniMap();
      fetchData();
    } catch (err) {
      showToast('Registration failed: ' + err.message, 'danger');
    }
  };

  const handleEditWarehouseSubmit = async (e) => {
    e.preventDefault();
    if (!selectedWarehouse) return;
    try {
      await db.updateWarehouse(selectedWarehouse.id, {
        address: editForm.address.trim() || null,
        city: editForm.city.trim() || null,
        state: editForm.state.trim() || null,
        country: editForm.country.trim() || null,
        latitude: editForm.latitude ? parseFloat(editForm.latitude) : null,
        longitude: editForm.longitude ? parseFloat(editForm.longitude) : null,
        location_status: editForm.status
      });

      showToast('Warehouse coordinates and details updated.', 'success');
      setShowEditModal(false);
      cleanupMiniMap();
      fetchData();
    } catch (err) {
      showToast('Update failed: ' + err.message, 'danger');
    }
  };

  const handleTransferSubmit = async (e) => {
    e.preventDefault();
    try {
      const qty = parseInt(transferForm.quantity);
      if (isNaN(qty) || qty <= 0) {
        showToast('Specify a valid transfer quantity.', 'danger');
        return;
      }

      if (transferForm.fromWarehouseId === transferForm.toWarehouseId) {
        showToast('Source and destination warehouses must be different.', 'danger');
        return;
      }

      const matchedBatch = sourceBatches.find(b => b.batch_number === transferForm.batchNumber);
      if (!matchedBatch || matchedBatch.quantity < qty) {
        showToast(`Insufficient stock in selected batch. Available: ${matchedBatch?.quantity || 0}`, 'danger');
        return;
      }

      // Check if Location preference is enabled for transfers
      let lat = null;
      let lng = null;
      let acc = null;

      const captureLoc = localStorage.getItem('meditrack_location_transfer') === 'true';
      if (captureLoc) {
        showToast('📍 Requesting transaction location coordinates...', 'info');
        try {
          const position = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: true,
              timeout: 8000
            });
          });
          lat = position.coords.latitude;
          lng = position.coords.longitude;
          acc = position.coords.accuracy;
          showToast(`Location coordinates recorded (Accuracy: ${Math.round(acc)}m).`, 'success');
        } catch (gpsErr) {
          console.warn('Geolocation capture failed:', gpsErr);
          const confirmProceed = window.confirm(
            'Location access was unavailable or denied. The transfer transaction can continue, but its location will not be recorded. Do you want to proceed?'
          );
          if (!confirmProceed) return;
        }
      }

      await db.transferStock({
        productId: transferForm.productId,
        batchNumber: transferForm.batchNumber,
        fromWarehouseId: transferForm.fromWarehouseId,
        toWarehouseId: transferForm.toWarehouseId,
        quantity: qty,
        notes: transferForm.notes.trim() || 'Internal warehouse stock relocation',
        latitude: lat,
        longitude: lng,
        locationAccuracy: acc
      });

      showToast('Warehouse transfer executed successfully.', 'success');
      setShowTransferModal(false);
      fetchData();
    } catch (err) {
      showToast('Transfer failed: ' + err.message, 'danger');
    }
  };

  // Computations for Selected Warehouse
  const selectedWhStock = batches.filter(b => b.warehouse_id === (selectedWarehouse?.id || ''));
  const totalItems = selectedWhStock.reduce((acc, curr) => acc + curr.quantity, 0);
  const totalValue = selectedWhStock.reduce((acc, curr) => acc + (parseFloat(curr.purchase_price || 0) * curr.quantity), 0);
  const uniqueSKUs = [...new Set(selectedWhStock.map(b => b.product_id))].length;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: '24px', height: 'calc(100vh - 130px)', alignItems: 'stretch' }}>
      
      {/* Left panel: Warehouse list */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ fontSize: '15px', fontWeight: '700' }}>Warehouses</h3>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button className="btn" onClick={handleOpenAdd} style={{ padding: '6px' }} title="Register Warehouse">
              <Plus size={14} />
            </button>
            <button className="btn" onClick={fetchData} style={{ padding: '6px' }} title="Refresh list">
              <RefreshCw size={14} />
            </button>
          </div>
        </div>

        {loading ? (
          <div style={{ display: 'flex', flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}>
            <RefreshCw size={20} className="spin" color="var(--text-secondary)" />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', overflowY: 'auto', flexGrow: 1, paddingRight: '4px' }}>
            {warehouses.map((wh) => {
              const whBatches = batches.filter(b => b.warehouse_id === wh.id);
              const val = whBatches.reduce((sum, b) => sum + (parseFloat(b.purchase_price || 0) * b.quantity), 0);
              const qty = whBatches.reduce((sum, b) => sum + b.quantity, 0);

              return (
                <div
                  key={wh.id}
                  onClick={() => setSelectedWarehouse(wh)}
                  style={{
                    padding: '14px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid ' + (selectedWarehouse?.id === wh.id ? 'var(--text-primary)' : 'var(--border-color)'),
                    backgroundColor: selectedWarehouse?.id === wh.id ? 'rgba(31, 41, 55, 0.02)' : 'white',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ fontWeight: '600', fontSize: '13px', color: 'var(--text-primary)' }}>{wh.warehouse_name}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', fontFamily: 'monospace' }}>Code: {wh.location_code}</div>
                  
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '10px', fontSize: '11px', borderTop: '1px solid #f3f4f6', paddingTop: '8px' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Stock: <strong>{qty}</strong> units</span>
                    <span style={{ color: 'var(--text-secondary)' }}>Valuation: <strong>${val.toLocaleString(undefined, { maximumFractionDigits: 0 })}</strong></span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right panel: Stocks & Transfer logs */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', overflowY: 'auto' }}>
        {selectedWarehouse ? (
          <>
            {/* Meta statistics */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
              <div className="card" style={{ padding: '16px 20px' }}>
                <div className="card-title" style={{ fontSize: '10px' }}>Total Active Stock</div>
                <div className="card-value" style={{ fontSize: '22px' }}>{totalItems} <span style={{ fontSize: '12px', fontWeight: '400', color: 'var(--text-muted)' }}>Units</span></div>
              </div>
              <div className="card" style={{ padding: '16px 20px' }}>
                <div className="card-title" style={{ fontSize: '10px' }}>Unique Catalog SKUs</div>
                <div className="card-value" style={{ fontSize: '22px' }}>{uniqueSKUs} <span style={{ fontSize: '12px', fontWeight: '400', color: 'var(--text-muted)' }}>Products</span></div>
              </div>
              <div className="card" style={{ padding: '16px 20px' }}>
                <div className="card-title" style={{ fontSize: '10px' }}>Warehouse Asset Value</div>
                <div className="card-value" style={{ fontSize: '22px' }}>${totalValue.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
              </div>
            </div>

            {/* Warehouse Stock breakdown */}
            <div className="card" style={{ padding: '24px', flexGrow: 1, minHeight: '300px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <div>
                  <h3 style={{ fontSize: '15px', fontWeight: '700' }}>Active Stock in {selectedWarehouse.warehouse_name}</h3>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: 0 }}>
                    {selectedWarehouse.address ? `${selectedWarehouse.address}, ${selectedWarehouse.city}` : 'No location coordinates captured'}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button className="btn" onClick={handleOpenEdit} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Edit size={14} />
                    Edit Location
                  </button>
                  <button className="btn btn-primary" onClick={handleOpenTransfer} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <ArrowRightLeft size={14} />
                    Transfer Stock
                  </button>
                </div>
              </div>

              <div className="table-container" style={{ margin: 0 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Product Name</th>
                      <th>SKU</th>
                      <th>Batch Number</th>
                      <th>Expiry Date</th>
                      <th style={{ textAlign: 'right' }}>Unit Cost</th>
                      <th style={{ textAlign: 'right' }}>Qty in Stock</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedWhStock.length === 0 ? (
                      <tr>
                        <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '32px' }}>
                          No stock is currently logged in this warehouse.
                        </td>
                      </tr>
                    ) : (
                      selectedWhStock.map((batch) => (
                        <tr key={batch.id}>
                          <td style={{ fontWeight: '600' }}>{batch.products?.product_name}</td>
                          <td style={{ fontFamily: 'monospace', fontSize: '12px' }}>{batch.products?.sku}</td>
                          <td style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: '600' }}>{batch.batch_number}</td>
                          <td style={{ fontSize: '12px' }}>{batch.expiry_date}</td>
                          <td style={{ textAlign: 'right' }}>${parseFloat(batch.purchase_price || 0).toFixed(2)}</td>
                          <td style={{ textAlign: 'right', fontWeight: '700', fontSize: '15px' }}>{batch.quantity}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Warehouse Transfer Logs */}
            <div className="card" style={{ padding: '24px' }}>
              <h3 style={{ fontSize: '15px', fontWeight: '700', marginBottom: '16px' }}>Recent Stock Transfers</h3>
              
              <div className="table-container" style={{ margin: 0 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Product Name</th>
                      <th>Batch</th>
                      <th>From</th>
                      <th>To</th>
                      <th>Quantity</th>
                      <th>Transfer Date</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transfers.length === 0 ? (
                      <tr>
                        <td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                          No internal stock transfers logged.
                        </td>
                      </tr>
                    ) : (
                      transfers.map((tf) => (
                        <tr key={tf.id}>
                          <td style={{ fontWeight: '600' }}>{tf.products?.product_name}</td>
                          <td style={{ fontFamily: 'monospace', fontSize: '12px' }}>{tf.batch_number}</td>
                          <td style={{ fontSize: '13px' }}>{tf.from_wh?.warehouse_name || 'N/A'}</td>
                          <td style={{ fontSize: '13px' }}>{tf.to_wh?.warehouse_name || 'N/A'}</td>
                          <td style={{ fontWeight: '700', color: 'var(--accent-info)' }}>{tf.quantity}</td>
                          <td style={{ fontSize: '12px' }}>{new Date(tf.transfer_date).toLocaleDateString()}</td>
                          <td style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{tf.notes}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : null}
      </div>

      {/* Warehouse Stock Transfer Dialog Modal */}
      {showTransferModal && (
        <Modal title="Internal Warehouse Stock Transfer" onClose={() => setShowTransferModal(false)} maxWidth="520px">
          <form onSubmit={handleTransferSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            
            <div className="form-group">
              <label className="form-label" htmlFor="tf_prod">Select Product</label>
              <select
                id="tf_prod"
                className="form-input"
                value={transferForm.productId}
                onChange={(e) => setTransferForm({ ...transferForm, productId: e.target.value })}
                required
              >
                <option value="">-- Choose Product --</option>
                {products.map(p => (
                  <option key={p.id} value={p.id}>{p.product_name} ({p.sku})</option>
                ))}
              </select>
            </div>

            {transferForm.productId && (
              <div className="form-group">
                <label className="form-label" htmlFor="tf_batch">Select Batch (Available in Source)</label>
                <select
                  id="tf_batch"
                  className="form-input"
                  value={transferForm.batchNumber}
                  onChange={(e) => setTransferForm({ ...transferForm, batchNumber: e.target.value })}
                  required
                >
                  <option value="">-- Choose Batch --</option>
                  {sourceBatches.map(b => (
                    <option key={b.id} value={b.batch_number}>
                      Batch: {b.batch_number} (Qty: {b.quantity} | Exp: {b.expiry_date})
                    </option>
                  ))}
                </select>
                {sourceBatches.length === 0 && (
                  <span style={{ fontSize: '11px', color: 'var(--accent-danger)', marginTop: '4px', display: 'block' }}>
                    No active stock batches found for this product in {selectedWarehouse?.warehouse_name}.
                  </span>
                )}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="tf_from">Source Warehouse</label>
                <select
                  id="tf_from"
                  className="form-input"
                  value={transferForm.fromWarehouseId}
                  onChange={(e) => setTransferForm({ ...transferForm, fromWarehouseId: e.target.value })}
                  required
                >
                  {warehouses.map(wh => (
                    <option key={wh.id} value={wh.id}>{wh.warehouse_name}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="tf_to">Destination Warehouse</label>
                <select
                  id="tf_to"
                  className="form-input"
                  value={transferForm.toWarehouseId}
                  onChange={(e) => setTransferForm({ ...transferForm, toWarehouseId: e.target.value })}
                  required
                >
                  <option value="">-- Select Destination --</option>
                  {warehouses.map(wh => (
                    <option key={wh.id} value={wh.id}>{wh.warehouse_name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="tf_qty">Transfer Quantity</label>
              <input
                type="number"
                id="tf_qty"
                className="form-input"
                placeholder="Number of units"
                value={transferForm.quantity}
                onChange={(e) => setTransferForm({ ...transferForm, quantity: e.target.value })}
                min="1"
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="tf_notes">Transfer Notes / Reason</label>
              <input
                type="text"
                id="tf_notes"
                className="form-input"
                placeholder="e.g. Relocating temperature-sensitive vaccine batches"
                value={transferForm.notes}
                onChange={(e) => setTransferForm({ ...transferForm, notes: e.target.value })}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
              <button type="button" className="btn" onClick={() => setShowTransferModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={sourceBatches.length === 0}>
                Execute Transfer
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: ADD WAREHOUSE */}
      {showAddModal && (
        <Modal title="Register New Warehouse" onClose={() => { setShowAddModal(false); cleanupMiniMap(); }}>
          <form onSubmit={handleAddWarehouseSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="wh_name">Warehouse Name *</label>
              <input
                type="text"
                id="wh_name"
                className="form-input"
                placeholder="e.g. Hyderabad Main Hub"
                value={addForm.name}
                onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                required
              />
            </div>
            
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="wh_code">Location Code</label>
                <input
                  type="text"
                  id="wh_code"
                  className="form-input"
                  placeholder="e.g. WH-HYD"
                  value={addForm.code}
                  onChange={(e) => setAddForm({ ...addForm, code: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="wh_status">Status</label>
                <select
                  id="wh_status"
                  className="form-input"
                  value={addForm.status}
                  onChange={(e) => setAddForm({ ...addForm, status: e.target.value })}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="wh_desc">Description</label>
              <input
                type="text"
                id="wh_desc"
                className="form-input"
                placeholder="Details about storage temperature zones, capacity"
                value={addForm.description}
                onChange={(e) => setAddForm({ ...addForm, description: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="wh_addr">Street Address</label>
              <input
                type="text"
                id="wh_addr"
                className="form-input"
                placeholder="e.g. 102 Industrial Estate Road"
                value={addForm.address}
                onChange={(e) => setAddForm({ ...addForm, address: e.target.value })}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="wh_city">City</label>
                <input
                  type="text"
                  id="wh_city"
                  className="form-input"
                  value={addForm.city}
                  onChange={(e) => setAddForm({ ...addForm, city: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="wh_state">State</label>
                <input
                  type="text"
                  id="wh_state"
                  className="form-input"
                  value={addForm.state}
                  onChange={(e) => setAddForm({ ...addForm, state: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="wh_country">Country</label>
                <input
                  type="text"
                  id="wh_country"
                  className="form-input"
                  value={addForm.country}
                  onChange={(e) => setAddForm({ ...addForm, country: e.target.value })}
                />
              </div>
            </div>

            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px', marginTop: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-primary)' }}>📍 Geolocation Coordinates</span>
                <button
                  type="button"
                  className="btn"
                  onClick={() => handleGetGPS(setAddForm)}
                  disabled={geolocationLoading}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', padding: '6px 12px' }}
                >
                  {geolocationLoading ? <RefreshCw size={12} className="spin" /> : <MapPin size={12} />}
                  Use Current Location
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="wh_lat">Latitude</label>
                  <input
                    type="number"
                    step="0.000001"
                    id="wh_lat"
                    className="form-input"
                    placeholder="e.g. 17.3850"
                    value={addForm.latitude}
                    onChange={(e) => setAddForm({ ...addForm, latitude: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="wh_lng">Longitude</label>
                  <input
                    type="number"
                    step="0.000001"
                    id="wh_lng"
                    className="form-input"
                    placeholder="e.g. 78.4866"
                    value={addForm.longitude}
                    onChange={(e) => setAddForm({ ...addForm, longitude: e.target.value })}
                  />
                </div>
              </div>

              {geolocationAccuracy && (
                <div style={{ fontSize: '11px', color: 'var(--accent-success)', marginTop: '4px', fontWeight: '500' }}>
                  GPS accuracy parameters: {Math.round(geolocationAccuracy)} meters.
                </div>
              )}
              {gpsError && (
                <div style={{ fontSize: '11px', color: 'var(--accent-danger)', marginTop: '4px', fontWeight: '500' }}>
                  ⚠️ {gpsError}
                </div>
              )}

              {/* Dynamic Mini Map Preview Container */}
              {addForm.latitude && addForm.longitude && (
                <div id="mini-map-preview" style={{ height: '160px', width: '100%', borderRadius: 'var(--radius-sm)', marginTop: '12px', border: '1px solid var(--border-color)' }}></div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '24px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
              <button type="button" className="btn" onClick={() => { setShowAddModal(false); cleanupMiniMap(); }}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save Warehouse</button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: EDIT LOCATION */}
      {showEditModal && selectedWarehouse && (
        <Modal title={`Adjust Location: ${selectedWarehouse.warehouse_name}`} onClose={() => { setShowEditModal(false); cleanupMiniMap(); }}>
          <form onSubmit={handleEditWarehouseSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="wh_addr_edit">Street Address</label>
              <input
                type="text"
                id="wh_addr_edit"
                className="form-input"
                value={editForm.address}
                onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="wh_city_edit">City</label>
                <input
                  type="text"
                  id="wh_city_edit"
                  className="form-input"
                  value={editForm.city}
                  onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="wh_state_edit">State</label>
                <input
                  type="text"
                  id="wh_state_edit"
                  className="form-input"
                  value={editForm.state}
                  onChange={(e) => setEditForm({ ...editForm, state: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="wh_country_edit">Country</label>
                <input
                  type="text"
                  id="wh_country_edit"
                  className="form-input"
                  value={editForm.country}
                  onChange={(e) => setEditForm({ ...editForm, country: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="wh_status_edit">Status</label>
              <select
                id="wh_status_edit"
                className="form-input"
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </div>

            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px', marginTop: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-primary)' }}>📍 Geolocation Coordinates</span>
                <button
                  type="button"
                  className="btn"
                  onClick={() => handleGetGPS(setEditForm)}
                  disabled={geolocationLoading}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', padding: '6px 12px' }}
                >
                  {geolocationLoading ? <RefreshCw size={12} className="spin" /> : <MapPin size={12} />}
                  Use Current Location
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="wh_lat_edit">Latitude</label>
                  <input
                    type="number"
                    step="0.000001"
                    id="wh_lat_edit"
                    className="form-input"
                    value={editForm.latitude}
                    onChange={(e) => {
                      setEditForm({ ...editForm, latitude: e.target.value });
                      initOrUpdateMiniMap(parseFloat(e.target.value), parseFloat(editForm.longitude));
                    }}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="wh_lng_edit">Longitude</label>
                  <input
                    type="number"
                    step="0.000001"
                    id="wh_lng_edit"
                    className="form-input"
                    value={editForm.longitude}
                    onChange={(e) => {
                      setEditForm({ ...editForm, longitude: e.target.value });
                      initOrUpdateMiniMap(parseFloat(editForm.latitude), parseFloat(e.target.value));
                    }}
                  />
                </div>
              </div>

              {geolocationAccuracy && (
                <div style={{ fontSize: '11px', color: 'var(--accent-success)', marginTop: '4px', fontWeight: '500' }}>
                  GPS accuracy parameters: {Math.round(geolocationAccuracy)} meters.
                </div>
              )}

              {/* Dynamic Mini Map Preview Container */}
              {editForm.latitude && editForm.longitude && (
                <div id="mini-map-preview-edit" style={{ height: '160px', width: '100%', borderRadius: 'var(--radius-sm)', marginTop: '12px', border: '1px solid var(--border-color)' }}></div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '24px', borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
              <button type="button" className="btn" onClick={() => { setShowEditModal(false); cleanupMiniMap(); }}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save Changes</button>
            </div>
          </form>
        </Modal>
      )}

    </div>
  );
}
