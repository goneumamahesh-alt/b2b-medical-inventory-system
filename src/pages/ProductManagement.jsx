import React, { useState, useEffect, useContext } from 'react';
import { Search, Plus, Filter, Edit, Trash2, QrCode, X, Activity, Eye, Sparkles, Camera } from 'lucide-react';
import { AppContext } from '../App';
import { db } from '../services/supabase';
import Modal from '../components/Modal';
import QrCodeGenerator from '../components/QrCodeGenerator';

export default function ProductManagement() {
  const { showToast } = useContext(AppContext);
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState([]);
  
  // Search & Filter
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [categories, setCategories] = useState([]);

  // Modal Control States
  const [showFormModal, setShowFormModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [activeQrProduct, setActiveQrProduct] = useState(null);

  // AI Smart OCR State variables
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrSelectedInvoice, setOcrSelectedInvoice] = useState('');
  const [ocrConfidence, setOcrConfidence] = useState(null);

  // Form Fields State
  const [formData, setFormData] = useState({
    product_name: '',
    product_code: '',
    sku: '',
    category: '',
    manufacturer: '',
    batch_number: '',
    expiry_date: '',
    unit_price: 0,
    purchase_price: 0,
    description: '',
    qr_identifier: '',
    unit: 'Packs',
    manufacturing_date: ''
  });

  useEffect(() => {
    fetchProducts();
  }, []);

  const fetchProducts = async () => {
    try {
      setLoading(true);
      const data = await db.getProducts();
      setProducts(data);
      
      // Pull unique categories for filtering
      const uniqueCats = [...new Set(data.map(p => p.category).filter(Boolean))];
      setCategories(uniqueCats);
    } catch (e) {
      showToast('Failed to load products: ' + e.message, 'danger');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreate = () => {
    setEditingProduct(null);
    setOcrSelectedInvoice('');
    setOcrConfidence(null);
    setFormData({
      product_name: '',
      product_code: '',
      sku: '',
      category: '',
      manufacturer: '',
      batch_number: '',
      expiry_date: '',
      unit_price: '',
      purchase_price: '',
      description: '',
      qr_identifier: '',
      unit: 'Packs',
      manufacturing_date: ''
    });
    setShowFormModal(true);
  };

  const handleSimulateOcr = async (invoiceKey) => {
    if (!invoiceKey) return;
    setOcrSelectedInvoice(invoiceKey);
    setOcrLoading(true);
    setOcrConfidence(null);
    showToast('Analyzing medical receipt layout via AI OCR...', 'info');

    // Simulate OCR processing time
    await new Promise(resolve => setTimeout(resolve, 1200));

    if (invoiceKey === 'pfizer') {
      setFormData({
        product_name: "Amoxicillin 500mg Vials",
        product_code: "BAR-AMX-9988",
        sku: "SKU-AMX-500",
        category: "Antibiotics",
        manufacturer: "Pfizer India Ltd",
        batch_number: "PFIZ-AMX-101",
        manufacturing_date: "2026-05-15",
        expiry_date: "2028-05-15",
        unit_price: 12.50,
        purchase_price: 7.20,
        description: "AI OCR Auto-extracted from Pfizer Invoice #99101.",
        qr_identifier: "PFIZ-AMX-101-QR",
        unit: "Vials"
      });
      setOcrConfidence(98.4);
      showToast('✨ AI OCR Completed: Pfizer Amoxicillin detected and form populated.', 'success');
    } else if (invoiceKey === 'cipla') {
      setFormData({
        product_name: "Paracetamol 650mg Tablets",
        product_code: "BAR-PAR-4433",
        sku: "SKU-PAR-650",
        category: "Analgesics",
        manufacturer: "Cipla Ltd",
        batch_number: "CIP-PAR-882",
        manufacturing_date: "2026-06-01",
        expiry_date: "2029-06-01",
        unit_price: 3.50,
        purchase_price: 1.80,
        description: "AI OCR Auto-extracted from Cipla Packing slip #4488.",
        qr_identifier: "CIP-PAR-882-QR",
        unit: "Packs"
      });
      setOcrConfidence(97.9);
      showToast('✨ AI OCR Completed: Cipla Paracetamol detected and form populated.', 'success');
    } else if (invoiceKey === 'abbott') {
      setFormData({
        product_name: "Lipitor 10mg Tablets",
        product_code: "BAR-LIP-7766",
        sku: "SKU-LIP-10M",
        category: "Cardiovascular",
        manufacturer: "Abbott Laboratories",
        batch_number: "ABB-LIP-303",
        manufacturing_date: "2026-04-10",
        expiry_date: "2028-04-10",
        unit_price: 24.00,
        purchase_price: 14.50,
        description: "AI OCR Auto-extracted from Abbott Consignment #30331.",
        qr_identifier: "ABB-LIP-303-QR",
        unit: "Boxes"
      });
      setOcrConfidence(99.1);
      showToast('✨ AI OCR Completed: Abbott Lipitor detected and form populated.', 'success');
    }
    setOcrLoading(false);
  };

  const handleOpenEdit = (p) => {
    setEditingProduct(p);
    setFormData({
      product_name: p.product_name,
      product_code: p.product_code,
      sku: p.sku,
      category: p.category || '',
      manufacturer: p.manufacturer || '',
      batch_number: p.batch_number || '',
      expiry_date: p.expiry_date || '',
      unit_price: p.unit_price,
      purchase_price: p.purchase_price,
      description: p.description || '',
      qr_identifier: p.qr_identifier,
      unit: p.unit || 'Packs',
      manufacturing_date: p.manufacturing_date || ''
    });
    setShowFormModal(true);
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this product? All inventory and transaction logs will be permanently deleted.')) return;
    try {
      await db.deleteProduct(id);
      showToast('Product deleted successfully.', 'success');
      fetchProducts();
    } catch (e) {
      showToast('Failed to delete product: ' + e.message, 'danger');
    }
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    
    // Auto-generate QR code identifier if empty
    const cleanFormData = { ...formData };
    if (!cleanFormData.qr_identifier) {
      cleanFormData.qr_identifier = `qr_${cleanFormData.sku.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
    }

    try {
      if (editingProduct) {
        await db.updateProduct(editingProduct.id, cleanFormData);
        showToast('Product updated successfully.', 'success');
      } else {
        await db.createProduct(cleanFormData);
        showToast('New product added to inventory system.', 'success');
      }
      setShowFormModal(false);
      fetchProducts();
    } catch (err) {
      showToast('Error saving product: ' + err.message, 'danger');
    }
  };

  const handleOpenQr = (p) => {
    setActiveQrProduct(p);
    setShowQrModal(true);
  };

  // Filter products by search query and category
  const filteredProducts = products.filter(p => {
    const query = search.toLowerCase();
    const matchesSearch = 
      p.product_name.toLowerCase().includes(query) ||
      p.sku.toLowerCase().includes(query) ||
      p.product_code.toLowerCase().includes(query);
      
    const matchesCategory = categoryFilter === '' || p.category === categoryFilter;
    
    return matchesSearch && matchesCategory;
  });

  return (
    <div>
      {/* Top Search & Action Bar */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '16px',
        marginBottom: '24px'
      }}>
        
        <div style={{ display: 'flex', gap: '12px', flexGrow: 1, maxWidth: '500px' }}>
          {/* Search bar */}
          <div style={{ position: 'relative', flexGrow: 1 }}>
            <input
              type="text"
              className="form-input"
              placeholder="Search by Name, SKU, Barcode..."
              style={{ paddingLeft: '40px' }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '14px', top: '14px' }} />
          </div>

          {/* Category filter */}
          <div style={{ position: 'relative', width: '160px' }}>
            <select
              className="form-input"
              style={{ paddingLeft: '32px' }}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">All Categories</option>
              {categories.map((cat, idx) => (
                <option key={idx} value={cat}>{cat}</option>
              ))}
            </select>
            <Filter size={14} color="var(--text-muted)" style={{ position: 'absolute', left: '10px', top: '15px' }} />
          </div>
        </div>

        <button className="btn btn-primary" onClick={handleOpenCreate}>
          <Plus size={16} />
          New Product SKU
        </button>
      </div>

      {/* Main Products Grid Table */}
      {loading ? (
        <div style={{ height: '35vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center' }}>
            <Activity className="sidebar-logo" style={{ animation: 'spin 1.5s linear infinite', marginBottom: '12px' }} />
            <p style={{ color: '#4b5563', fontSize: '14px' }}>Querying Product Database...</p>
          </div>
        </div>
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Product Details</th>
                <th>SKU Code</th>
                <th>Category</th>
                <th>Manufacturer</th>
                <th>Expiry Date</th>
                <th>Pricing (Sell/Buy)</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '32px' }}>
                    No products matching filter criteria.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{p.product_name}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Barcode: {p.product_code}</div>
                    </td>
                    <td style={{ fontFamily: 'monospace', fontWeight: '500' }}>{p.sku}</td>
                    <td>{p.category || '--'}</td>
                    <td>{p.manufacturer || '--'}</td>
                    <td style={{ fontSize: '13px' }}>
                      {p.expiry_date ? new Date(p.expiry_date).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '--'}
                    </td>
                    <td>
                      <div style={{ fontWeight: '500' }}>${parseFloat(p.unit_price).toFixed(2)}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Cost: ${parseFloat(p.purchase_price).toFixed(2)}</div>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '8px' }}>
                        <button className="btn" onClick={() => handleOpenQr(p)} title="View Details & QR Label">
                          <Eye size={15} />
                        </button>
                        <button className="btn" onClick={() => handleOpenEdit(p)} title="Edit Details">
                          <Edit size={15} />
                        </button>
                        <button className="btn btn-danger" onClick={() => handleDelete(p.id)} title="Delete SKU">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Form Dialog Modal (Create / Update) */}
      {showFormModal && (
        <Modal 
          title={editingProduct ? 'Modify Product SKU' : 'Register New Product SKU'} 
          onClose={() => setShowFormModal(false)}
        >
          <form onSubmit={handleFormSubmit}>
            {!editingProduct && (
              <div style={{
                backgroundColor: 'rgba(37, 99, 235, 0.03)',
                border: '1px dashed var(--border-color)',
                borderRadius: 'var(--radius-md)',
                padding: '16px',
                marginBottom: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: '700', color: 'var(--text-primary)' }}>
                  <Sparkles size={14} color="var(--accent-primary)" />
                  AI OCR Smart Invoice Autofill
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  Select a simulated B2B consignment receipt to auto-parse details and fill out the product repository profile.
                </div>
                
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ fontSize: '11px', padding: '6px 12px', flex: 1, backgroundColor: ocrSelectedInvoice === 'pfizer' ? '#eff6ff' : 'white', borderColor: ocrSelectedInvoice === 'pfizer' ? 'var(--accent-primary)' : 'var(--border-color)' }}
                    onClick={() => handleSimulateOcr('pfizer')}
                    disabled={ocrLoading}
                  >
                    Pfizer Invoice #99101
                  </button>
                  <button
                    type="button"
                    className="btn"
                    style={{ fontSize: '11px', padding: '6px 12px', flex: 1, backgroundColor: ocrSelectedInvoice === 'cipla' ? '#eff6ff' : 'white', borderColor: ocrSelectedInvoice === 'cipla' ? 'var(--accent-primary)' : 'var(--border-color)' }}
                    onClick={() => handleSimulateOcr('cipla')}
                    disabled={ocrLoading}
                  >
                    Cipla Slip #4482
                  </button>
                  <button
                    type="button"
                    className="btn"
                    style={{ fontSize: '11px', padding: '6px 12px', flex: 1, backgroundColor: ocrSelectedInvoice === 'abbott' ? '#eff6ff' : 'white', borderColor: ocrSelectedInvoice === 'abbott' ? 'var(--accent-primary)' : 'var(--border-color)' }}
                    onClick={() => handleSimulateOcr('abbott')}
                    disabled={ocrLoading}
                  >
                    Abbott Packing #3033
                  </button>
                </div>

                {ocrLoading && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-secondary)' }}>
                    <Activity size={12} className="spin" style={{ animation: 'spin 1s linear infinite' }} />
                    Scanning document layout and extracting chemical names...
                  </div>
                )}

                {ocrConfidence && (
                  <div style={{ fontSize: '11px', color: 'var(--accent-success)', fontWeight: '600' }}>
                    ✅ Extraction complete. AI Confidence score: {ocrConfidence}% (Fields updated).
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="form-group" style={{ gridColumn: 'span 2' }}>
                <label className="form-label" htmlFor="f_name">Product Name *</label>
                <input
                  type="text"
                  id="f_name"
                  className="form-input"
                  value={formData.product_name}
                  onChange={(e) => setFormData({ ...formData, product_name: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="f_sku">SKU Code *</label>
                <input
                  type="text"
                  id="f_sku"
                  className="form-input"
                  value={formData.sku}
                  onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="f_code">Product Barcode / UPC *</label>
                <input
                  type="text"
                  id="f_code"
                  className="form-input"
                  value={formData.product_code}
                  onChange={(e) => setFormData({ ...formData, product_code: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="f_cat">Category</label>
                <input
                  type="text"
                  id="f_cat"
                  className="form-input"
                  placeholder="e.g. Antibiotics"
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="f_unit">Measurement Unit</label>
                <select
                  id="f_unit"
                  className="form-input"
                  value={formData.unit}
                  onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                >
                  <option value="Packs">Packs</option>
                  <option value="Vials">Vials</option>
                  <option value="Boxes">Boxes</option>
                  <option value="Bottles">Bottles</option>
                  <option value="Inhalers">Inhalers</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="f_man">Manufacturer</label>
                <input
                  type="text"
                  id="f_man"
                  className="form-input"
                  value={formData.manufacturer}
                  onChange={(e) => setFormData({ ...formData, manufacturer: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="f_batch">Batch Number</label>
                <input
                  type="text"
                  id="f_batch"
                  className="form-input"
                  value={formData.batch_number}
                  onChange={(e) => setFormData({ ...formData, batch_number: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="f_mfg">Manufacturing Date</label>
                <input
                  type="date"
                  id="f_mfg"
                  className="form-input"
                  value={formData.manufacturing_date}
                  onChange={(e) => setFormData({ ...formData, manufacturing_date: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="f_exp">Expiry Date</label>
                <input
                  type="date"
                  id="f_exp"
                  className="form-input"
                  value={formData.expiry_date}
                  onChange={(e) => setFormData({ ...formData, expiry_date: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="f_sell">Selling Price ($) *</label>
                <input
                  type="number"
                  step="0.01"
                  id="f_sell"
                  className="form-input"
                  value={formData.unit_price}
                  onChange={(e) => setFormData({ ...formData, unit_price: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="f_buy">Purchase Price ($) *</label>
                <input
                  type="number"
                  step="0.01"
                  id="f_buy"
                  className="form-input"
                  value={formData.purchase_price}
                  onChange={(e) => setFormData({ ...formData, purchase_price: e.target.value })}
                  required
                />
              </div>

              <div className="form-group" style={{ gridColumn: 'span 2' }}>
                <label className="form-label" htmlFor="f_desc">Description</label>
                <textarea
                  id="f_desc"
                  className="form-input"
                  rows="3"
                  style={{ resize: 'none' }}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '20px' }}>
              <button type="button" className="btn" onClick={() => setShowFormModal(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save Product
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* QR Label Manager Dialog Modal */}
      {showQrModal && activeQrProduct && (
        <Modal 
          title={`Product Details & Labels: ${activeQrProduct.sku}`} 
          onClose={() => setShowQrModal(false)}
          maxWidth="700px"
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '24px', alignItems: 'start' }}>
            
            {/* Left Column: Details specifications */}
            <div style={{ fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '14px', borderRight: '1px solid var(--border-color)', paddingRight: '20px', textAlign: 'left' }}>
              <div>
                <strong style={{ display: 'block', fontSize: '11px', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Product Name</strong>
                <span style={{ fontSize: '15px', fontWeight: '700', color: 'var(--text-primary)' }}>{activeQrProduct.product_name}</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <strong style={{ display: 'block', fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>SKU Code</strong>
                  <span style={{ fontFamily: 'monospace', fontWeight: '500' }}>{activeQrProduct.sku}</span>
                </div>
                <div>
                  <strong style={{ display: 'block', fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>UPC Barcode</strong>
                  <span>{activeQrProduct.product_code}</span>
                </div>
                <div>
                  <strong style={{ display: 'block', fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Category</strong>
                  <span>{activeQrProduct.category || '--'}</span>
                </div>
                <div>
                  <strong style={{ display: 'block', fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Measurement Unit</strong>
                  <span>{activeQrProduct.unit || 'Packs'}</span>
                </div>
                <div>
                  <strong style={{ display: 'block', fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Manufacturer</strong>
                  <span>{activeQrProduct.manufacturer || '--'}</span>
                </div>
                <div>
                  <strong style={{ display: 'block', fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Batch Number</strong>
                  <span>{activeQrProduct.batch_number || '--'}</span>
                </div>
                <div>
                  <strong style={{ display: 'block', fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Mfg Date</strong>
                  <span>{activeQrProduct.manufacturing_date ? new Date(activeQrProduct.manufacturing_date).toLocaleDateString() : '--'}</span>
                </div>
                <div>
                  <strong style={{ display: 'block', fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Expiry Date</strong>
                  <span>{activeQrProduct.expiry_date ? new Date(activeQrProduct.expiry_date).toLocaleDateString() : '--'}</span>
                </div>
                <div>
                  <strong style={{ display: 'block', fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Selling Price</strong>
                  <span style={{ fontWeight: '600' }}>${parseFloat(activeQrProduct.unit_price).toFixed(2)}</span>
                </div>
                <div>
                  <strong style={{ display: 'block', fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Purchase Cost</strong>
                  <span style={{ fontWeight: '500' }}>${parseFloat(activeQrProduct.purchase_price).toFixed(2)}</span>
                </div>
              </div>

              <div>
                <strong style={{ display: 'block', fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Description</strong>
                <p style={{ color: 'var(--text-secondary)', lineHeight: '1.4' }}>{activeQrProduct.description || 'No description provided.'}</p>
              </div>
            </div>

            {/* Right Column: Local scannable QR Code */}
            <div>
              <QrCodeGenerator 
                id={activeQrProduct.id}
                name={activeQrProduct.product_name}
                sku={activeQrProduct.sku}
                batchNumber={activeQrProduct.batch_number}
                expiryDate={activeQrProduct.expiry_date}
              />
            </div>
            
          </div>
        </Modal>
      )}

    </div>
  );
}
