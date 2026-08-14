import React, { useState, useEffect, useContext } from 'react';
import { Search, AlertTriangle, Edit, RefreshCw, MapPin, Layers, Activity, QrCode } from 'lucide-react';
import { AppContext } from '../App';
import { db } from '../services/supabase';
import Modal from '../components/Modal';
import QrCodeGenerator from '../components/QrCodeGenerator';

export default function InventoryPage() {
  const { showToast } = useContext(AppContext);
  const [loading, setLoading] = useState(true);
  const [inventory, setInventory] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  
  // Search & Filter
  const [search, setSearch] = useState('');
  const [stockStatus, setStockStatus] = useState('all'); // 'all', 'low', 'normal'

  // Modals state
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [activeItem, setActiveItem] = useState(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [activeQrProduct, setActiveQrProduct] = useState(null);

  // Edit fields
  const [newLocation, setNewLocation] = useState('');
  const [newMinStock, setNewMinStock] = useState(10);
  const [newReorderLevel, setNewReorderLevel] = useState(15);
  
  // Adjust stock fields
  const [adjustType, setAdjustType] = useState('STOCK IN');
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustNotes, setAdjustNotes] = useState('');

  // Batch states for collapsible details
  const [expandedProducts, setExpandedProducts] = useState({});
  const [productBatches, setProductBatches] = useState({});
  
  // Custom batch form fields for Stock In
  const [batchNumber, setBatchNumber] = useState('');
  const [manufacturingDate, setManufacturingDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');

  // Custom batch form fields for Stock Out
  const [selectedBatchNumber, setSelectedBatchNumber] = useState('');
  const [allowExpiredOverride, setAllowExpiredOverride] = useState(false);
  const [activeProductBatches, setActiveProductBatches] = useState([]);

  useEffect(() => {
    fetchInventory();
  }, []);

  const fetchInventory = async () => {
    try {
      setLoading(true);
      const [invData, whData] = await Promise.all([
        db.getInventory(),
        db.getWarehouses()
      ]);
      setInventory(invData);
      setWarehouses(whData);
    } catch (e) {
      showToast('Failed to load inventory counts: ' + e.message, 'danger');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenEditLocation = (item) => {
    setActiveItem(item);
    setNewLocation(item.warehouse_location || '');
    setNewMinStock(item.minimum_stock);
    setNewReorderLevel(item.reorder_level || 15);
    setShowLocationModal(true);
  };

  const handleOpenAdjust = async (item) => {
    setActiveItem(item);
    setAdjustType('STOCK IN');
    setAdjustQty('');
    setAdjustNotes('');
    
    // Pre-fill / reset form states
    setBatchNumber('');
    setManufacturingDate('');
    setExpiryDate('');
    setWarehouseId('');
    setPurchasePrice(item.products?.purchase_price || '');
    setSelectedBatchNumber('');
    setAllowExpiredOverride(false);
    setActiveProductBatches([]);
    
    setShowAdjustModal(true);

    try {
      const data = await db.getBatches(item.product_id);
      setActiveProductBatches(data);
    } catch (err) {
      console.error('Failed to load batches for adjustment selection:', err);
    }
  };

  const handleOpenQr = (p) => {
    setActiveQrProduct(p);
    setShowQrModal(true);
  };

  const handleLocationSubmit = async (e) => {
    e.preventDefault();
    try {
      await Promise.all([
        db.updateInventoryLocation(activeItem.id, newLocation),
        db.updateInventoryThresholds(activeItem.id, newMinStock, newReorderLevel)
      ]);
      showToast('Inventory location and safety parameters updated.', 'success');
      setShowLocationModal(false);
      fetchInventory();
    } catch (err) {
      showToast('Threshold save rejection: ' + err.message, 'danger');
    }
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    try {
      if (!adjustQty || parseInt(adjustQty) <= 0) {
        showToast('Valid adjustment quantity is required.', 'danger');
        return;
      }

      if (adjustType === 'STOCK IN') {
        if (!batchNumber.trim()) {
          showToast('Batch number is required for stocking in.', 'danger');
          return;
        }
        if (!expiryDate) {
          showToast('Expiry date is required for stocking in.', 'danger');
          return;
        }

        await db.stockIn({
          productId: activeItem.product_id,
          batchNumber: batchNumber.trim().toUpperCase(),
          manufacturingDate: manufacturingDate || null,
          expiryDate: expiryDate,
          warehouseId: warehouseId || null,
          purchasePrice: purchasePrice ? parseFloat(purchasePrice) : 0,
          quantity: adjustQty,
          notes: adjustNotes.trim() || 'Manual stock adjustment (IN)'
        });

        showToast('Stock check-in logged and batch updated.', 'success');
      } else {
        // STOCK OUT
        const maxStock = activeItem.current_stock;
        
        if (selectedBatchNumber) {
          const matchedBatch = activeProductBatches.find(b => b.batch_number === selectedBatchNumber);
          if (matchedBatch && matchedBatch.quantity < parseInt(adjustQty)) {
            showToast(`Adjustment denied. Insufficient stock in batch ${selectedBatchNumber}. Available: ${matchedBatch.quantity}`, 'danger');
            return;
          }
        } else if (maxStock < parseInt(adjustQty)) {
          showToast(`Adjustment denied. Insufficient stock overall. Available: ${maxStock}`, 'danger');
          return;
        }

        await db.stockOut({
          productId: activeItem.product_id,
          quantity: adjustQty,
          notes: adjustNotes.trim() || 'Manual stock adjustment (OUT)',
          allowExpired: allowExpiredOverride,
          batchNumber: selectedBatchNumber || null
        });

        showToast('Stock issuance logged (FEFO applied).', 'success');
      }

      // Clear cached batches for this product so they reload
      setProductBatches(prev => {
        const updated = { ...prev };
        delete updated[activeItem.product_id];
        return updated;
      });

      setShowAdjustModal(false);
      fetchInventory();
    } catch (err) {
      showToast('Transaction processing failed: ' + err.message, 'danger');
    }
  };

  const toggleExpand = async (productId) => {
    const isExpanded = !!expandedProducts[productId];
    setExpandedProducts({ ...expandedProducts, [productId]: !isExpanded });
    if (!isExpanded && !productBatches[productId]) {
      try {
        const data = await db.getBatches(productId);
        setProductBatches(prev => ({ ...prev, [productId]: data }));
      } catch (err) {
        showToast('Failed to load batch records: ' + err.message, 'danger');
      }
    }
  };

  const getExpiryDaysRemaining = (expDateStr) => {
    if (!expDateStr) return 9999;
    const diff = new Date(expDateStr) - new Date();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  };

  const getExpiryBadge = (expDateStr) => {
    const days = getExpiryDaysRemaining(expDateStr);
    if (days <= 0) return <span className="badge badge-danger">Expired</span>;
    if (days <= 30) return <span className="badge badge-danger-light">Critical (&lt;=30d)</span>;
    if (days <= 60) return <span className="badge badge-warning">Warning (&lt;=60d)</span>;
    if (days <= 90) return <span className="badge badge-info">Upcoming (&lt;=90d)</span>;
    return <span className="badge badge-success">Safe ({days}d)</span>;
  };


  // Filter inventory
  const filteredInventory = inventory.filter((item) => {
    const p = item.products || {};
    const matchesSearch = 
      p.product_name?.toLowerCase().includes(search.toLowerCase()) ||
      p.sku?.toLowerCase().includes(search.toLowerCase()) ||
      item.warehouse_location?.toLowerCase().includes(search.toLowerCase());

    const isLow = item.current_stock < item.minimum_stock;
    
    if (stockStatus === 'low') {
      return matchesSearch && isLow;
    } else if (stockStatus === 'normal') {
      return matchesSearch && !isLow;
    }
    return matchesSearch;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      {/* Top Search & Filter Bar */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '16px'
      }}>
        <div style={{ display: 'flex', gap: '12px', flexGrow: 1, maxWidth: '600px' }}>
          <div style={{ position: 'relative', flexGrow: 1 }}>
            <input
              type="text"
              className="form-input"
              placeholder="Search by SKU, Product Name, or Location..."
              style={{ paddingLeft: '40px' }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '14px', top: '14px' }} />
          </div>

          <select
            className="form-input"
            style={{ width: '160px' }}
            value={stockStatus}
            onChange={(e) => setStockStatus(e.target.value)}
          >
            <option value="all">All Stocks</option>
            <option value="low">Low Stock Alerts</option>
            <option value="normal">Healthy Stock</option>
          </select>
        </div>

        <button className="btn" onClick={fetchInventory} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>

      {/* Main Stock Table */}
      {loading ? (
        <div style={{ height: '35vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center' }}>
            <Activity className="sidebar-logo" style={{ animation: 'spin 1.5s linear infinite', marginBottom: '12px' }} />
            <p style={{ color: '#4b5563', fontSize: '14px' }}>Fetching Real-time Stock Counts...</p>
          </div>
        </div>
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Product Information</th>
                <th>SKU</th>
                <th>Warehouse Location</th>
                <th>Current Stock</th>
                <th>Safety Limit</th>
                <th>Reorder Level</th>
                <th>Stock Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredInventory.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '32px' }}>
                    No inventory records matching your query.
                  </td>
                </tr>
              ) : (
                filteredInventory.map((item) => {
                  const p = item.products || {};
                  const isLow = item.current_stock < item.minimum_stock;
                  const isExpanded = !!expandedProducts[p.id];
                  
                  return (
                    <React.Fragment key={item.id}>
                      <tr className={isLow ? 'highlighted' : ''}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <button 
                              className="btn" 
                              onClick={() => toggleExpand(p.id)} 
                              style={{ 
                                padding: '4px 6px', 
                                fontSize: '10px', 
                                height: '22px', 
                                minWidth: '22px',
                                border: 'none',
                                background: 'transparent'
                              }}
                              title="Toggle batch breakdown"
                            >
                              {isExpanded ? '▲' : '▼'}
                            </button>
                            <div>
                              <div style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{p.product_name}</div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Category: {p.category || 'Unclassified'}</div>
                            </div>
                          </div>
                        </td>
                        <td style={{ fontFamily: 'monospace', fontWeight: '500' }}>{p.sku}</td>
                        <td>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}>
                            <MapPin size={13} color="var(--text-muted)" />
                            {item.warehouse_location || 'Not Assigned'}
                          </div>
                        </td>
                        <td style={{ fontWeight: '700', fontSize: '15px' }}>
                          {item.current_stock} <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '400' }}>{p.unit || 'Packs'}</span>
                        </td>
                        <td style={{ color: 'var(--text-secondary)' }}>{item.minimum_stock}</td>
                        <td style={{ color: 'var(--text-secondary)' }}>{item.reorder_level || 15}</td>
                        <td>
                          {isLow ? (
                            <span className="badge badge-danger">
                              <AlertTriangle size={10} />
                              LOW STOCK
                            </span>
                          ) : (
                            <span className="badge badge-success">
                              HEALTHY
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '6px' }}>
                            <button className="btn" onClick={() => handleOpenQr(p)} title="Generate / Print QR Label">
                              <QrCode size={14} />
                            </button>
                            <button className="btn" onClick={() => handleOpenEditLocation(item)} title="Edit Location & Threshold">
                              <Edit size={14} />
                            </button>
                            <button 
                              className="btn btn-primary" 
                              onClick={() => handleOpenAdjust(item)}
                              style={{ padding: '6px 12px', fontSize: '12px' }}
                            >
                              <Layers size={12} />
                              Adjust
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Collapsible Batch Breakdown Row */}
                      {isExpanded && (
                        <tr style={{ backgroundColor: 'var(--bg-secondary)' }}>
                          <td colSpan="8" style={{ padding: '12px 24px' }}>
                            <div style={{
                              backgroundColor: '#ffffff',
                              border: '1px solid var(--border-color)',
                              borderRadius: 'var(--radius-sm)',
                              padding: '16px',
                              boxShadow: 'var(--shadow-sm)'
                            }}>
                              <div style={{ 
                                display: 'flex', 
                                justifyContent: 'space-between', 
                                alignItems: 'center',
                                marginBottom: '12px',
                                borderBottom: '1px solid var(--border-color)',
                                paddingBottom: '8px'
                              }}>
                                <h4 style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-primary)' }}>
                                  Active Batches — {p.product_name}
                                </h4>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                  FEFO Routing Priority (Earliest Expiry First)
                                </span>
                              </div>

                              {!productBatches[p.id] ? (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-muted)', padding: '8px' }}>
                                  <Activity size={12} className="spin" style={{ animation: 'spin 1s linear infinite' }} /> 
                                  Fetching active batches...
                                </div>
                              ) : productBatches[p.id].length === 0 ? (
                                <div style={{ fontSize: '12px', color: 'var(--text-muted)', padding: '8px', textAlign: 'center' }}>
                                  No batches found in stock. Use the "Adjust" button to check in stock.
                                </div>
                              ) : (
                                <table style={{ width: '100%', fontSize: '12px', borderCollapse: 'collapse' }}>
                                  <thead>
                                    <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-muted)', textAlign: 'left' }}>
                                      <th style={{ padding: '6px 8px', fontWeight: '600' }}>Batch Number</th>
                                      <th style={{ padding: '6px 8px', fontWeight: '600' }}>Warehouse</th>
                                      <th style={{ padding: '6px 8px', fontWeight: '600' }}>Mfg Date</th>
                                      <th style={{ padding: '6px 8px', fontWeight: '600' }}>Expiry Date</th>
                                      <th style={{ padding: '6px 8px', fontWeight: '600' }}>Status</th>
                                      <th style={{ padding: '6px 8px', fontWeight: '600', textAlign: 'right' }}>Purchase Price</th>
                                      <th style={{ padding: '6px 8px', fontWeight: '600', textAlign: 'right' }}>Quantity</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {productBatches[p.id].map((batch) => (
                                      <tr key={batch.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                                        <td style={{ padding: '8px', fontFamily: 'monospace', fontWeight: '600' }}>{batch.batch_number}</td>
                                        <td style={{ padding: '8px' }}>{batch.warehouses?.warehouse_name || 'Legacy Stock Location'}</td>
                                        <td style={{ padding: '8px', color: 'var(--text-secondary)' }}>{batch.manufacturing_date || 'N/A'}</td>
                                        <td style={{ padding: '8px', color: 'var(--text-secondary)' }}>{batch.expiry_date}</td>
                                        <td style={{ padding: '8px' }}>{getExpiryBadge(batch.expiry_date)}</td>
                                        <td style={{ padding: '8px', textAlign: 'right', color: 'var(--text-secondary)' }}>
                                          ${parseFloat(batch.purchase_price || 0).toFixed(2)}
                                        </td>
                                        <td style={{ padding: '8px', textAlign: 'right', fontWeight: '700', color: batch.quantity === 0 ? 'var(--text-muted)' : 'var(--text-primary)' }}>
                                          {batch.quantity} {p.unit || 'Packs'}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit Location & Threshold Modal */}
      {showLocationModal && activeItem && (
        <Modal title={`Inventory Setup: ${activeItem.products?.sku}`} onClose={() => setShowLocationModal(false)}>
          <form onSubmit={handleLocationSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="m_loc">Warehouse Allocation</label>
              <select
                id="m_loc"
                className="form-input"
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
              >
                <option value="">-- Choose Warehouse --</option>
                {warehouses.map(wh => (
                  <option key={wh.id} value={wh.warehouse_name}>{wh.warehouse_name} ({wh.location_code})</option>
                ))}
              </select>
            </div>
            
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="m_min">Minimum Safety Limit</label>
                <input
                  type="number"
                  id="m_min"
                  className="form-input"
                  value={newMinStock}
                  onChange={(e) => setNewMinStock(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="m_reorder">Reorder Threshold</label>
                <input
                  type="number"
                  id="m_reorder"
                  className="form-input"
                  value={newReorderLevel}
                  onChange={(e) => setNewReorderLevel(e.target.value)}
                  required
                />
              </div>
            </div>

            <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: 0 }}>
              The system automatically flags alerts when current units drop below safety limits, and lists items needing procurement below reorder levels.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
              <button type="button" className="btn" onClick={() => setShowLocationModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save Parameters</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Adjust Stock Level Modal */}
      {showAdjustModal && activeItem && (
        <Modal title={`Stock Adjustment: ${activeItem.products?.sku}`} onClose={() => setShowAdjustModal(false)}>
          <form onSubmit={handleAdjustSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="form-group">
              <label className="form-label">Adjustment Type</label>
              <div style={{ display: 'flex', gap: '16px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="adj_type"
                    checked={adjustType === 'STOCK IN'}
                    onChange={() => setAdjustType('STOCK IN')}
                  />
                  Receive Stock (Inwards)
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="adj_type"
                    checked={adjustType === 'STOCK OUT'}
                    onChange={() => setAdjustType('STOCK OUT')}
                  />
                  Issue Stock (Outwards)
                </label>
              </div>
            </div>

            {adjustType === 'STOCK IN' ? (
              <>
                {/* STOCK IN FIELDS */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                  <div className="form-group">
                    <label className="form-label" htmlFor="adj_batch">Batch Number</label>
                    <input
                      type="text"
                      id="adj_batch"
                      className="form-input"
                      placeholder="e.g. BTC2026"
                      value={batchNumber}
                      onChange={(e) => setBatchNumber(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="adj_wh">Warehouse Location</label>
                    <select
                      id="adj_wh"
                      className="form-input"
                      value={warehouseId}
                      onChange={(e) => setWarehouseId(e.target.value)}
                      required
                    >
                      <option value="">-- Choose Warehouse --</option>
                      {warehouses.map(wh => (
                        <option key={wh.id} value={wh.id}>{wh.warehouse_name} ({wh.location_code})</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                  <div className="form-group">
                    <label className="form-label" htmlFor="adj_mfg">Manufacturing Date</label>
                    <input
                      type="date"
                      id="adj_mfg"
                      className="form-input"
                      value={manufacturingDate}
                      onChange={(e) => setManufacturingDate(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="adj_exp">Expiry Date</label>
                    <input
                      type="date"
                      id="adj_exp"
                      className="form-input"
                      value={expiryDate}
                      onChange={(e) => setExpiryDate(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="adj_price">Purchase Price ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    id="adj_price"
                    className="form-input"
                    placeholder="0.00"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    required
                  />
                </div>
              </>
            ) : (
              <>
                {/* STOCK OUT FIELDS */}
                <div className="form-group">
                  <label className="form-label" htmlFor="adj_select_batch">Deduct from Batch</label>
                  <select
                    id="adj_select_batch"
                    className="form-input"
                    value={selectedBatchNumber}
                    onChange={(e) => setSelectedBatchNumber(e.target.value)}
                  >
                    <option value="">Auto-FEFO (Earliest Non-Expired Batch First)</option>
                    {activeProductBatches.map(b => (
                      <option key={b.id} value={b.batch_number}>
                        Batch: {b.batch_number} (Available: {b.quantity} | Exp: {b.expiry_date})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Expiry alerts & Overrides */}
                {selectedBatchNumber && (
                  (() => {
                    const selectedBatchObj = activeProductBatches.find(b => b.batch_number === selectedBatchNumber);
                    const daysRemaining = selectedBatchObj ? getExpiryDaysRemaining(selectedBatchObj.expiry_date) : 9999;
                    if (daysRemaining <= 0) {
                      return (
                        <div style={{
                          padding: '12px',
                          backgroundColor: 'var(--accent-danger-bg)',
                          border: '1px solid var(--accent-danger)',
                          borderRadius: 'var(--radius-sm)',
                          color: 'var(--accent-danger)',
                          fontSize: '12px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px'
                        }}>
                          <div style={{ fontWeight: '700', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <AlertTriangle size={14} /> WARNING: BATCH IS EXPIRED
                          </div>
                          <div>This batch expired on {selectedBatchObj?.expiry_date}. Issuing stock is blocked by default.</div>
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
                  })()
                )}
              </>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="adj_qty">Quantity Count</label>
              <input
                type="number"
                id="adj_qty"
                className="form-input"
                placeholder="Number of units"
                value={adjustQty}
                onChange={(e) => setAdjustQty(e.target.value)}
                min="1"
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="adj_notes">Adjustment Reasons / Notes</label>
              <textarea
                id="adj_notes"
                className="form-input"
                placeholder="e.g. Damage disposal, physical reconciliation check, packaging issues..."
                rows="2"
                style={{ resize: 'none' }}
                value={adjustNotes}
                onChange={(e) => setAdjustNotes(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
              <button type="button" className="btn" onClick={() => setShowAdjustModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Process Adjustment</button>
            </div>
          </form>
        </Modal>
      )}

      {/* QR Label Manager Dialog Modal */}
      {showQrModal && activeQrProduct && (
        <Modal 
          title={`Barcode Label: ${activeQrProduct.sku}`} 
          onClose={() => setShowQrModal(false)}
        >
          <QrCodeGenerator 
            id={activeQrProduct.id}
            name={activeQrProduct.product_name}
            sku={activeQrProduct.sku}
            batchNumber={activeQrProduct.batch_number}
            expiryDate={activeQrProduct.expiry_date}
          />
        </Modal>
      )}

    </div>
  );
}
