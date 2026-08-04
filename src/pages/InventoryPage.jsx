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

  const handleOpenAdjust = (item) => {
    setActiveItem(item);
    setAdjustType('STOCK IN');
    setAdjustQty('');
    setAdjustNotes('');
    setShowAdjustModal(true);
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

      // Check stock limit for out transactions
      if (adjustType === 'STOCK OUT' && activeItem.current_stock < parseInt(adjustQty)) {
        showToast(`Adjustment denied. Insufficient stock. Available: ${activeItem.current_stock}`, 'danger');
        return;
      }

      await db.createTransaction({
        productId: activeItem.product_id,
        type: adjustType,
        quantity: adjustQty,
        notes: adjustNotes.trim() || 'Manual stock adjustment'
      });

      showToast(`Manual ${adjustType} transaction recorded.`, 'success');
      setShowAdjustModal(false);
      fetchInventory();
    } catch (err) {
      showToast('Transaction processing failed: ' + err.message, 'danger');
    }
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
                  
                  return (
                    <tr key={item.id} className={isLow ? 'highlighted' : ''}>
                      <td>
                        <div style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{p.product_name}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Category: {p.category || 'Unclassified'}</div>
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
