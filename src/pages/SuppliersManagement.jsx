import React, { useState, useEffect, useContext } from 'react';
import { Search, Plus, Phone, Mail, FileText, Clipboard, CheckCircle, XCircle, RefreshCw, Layers, Edit3, Trash2 } from 'lucide-react';
import { AppContext } from '../App';
import { db } from '../services/supabase';
import Modal from '../components/Modal';

export default function SuppliersManagement() {
  const { showToast } = useContext(AppContext);
  const [loading, setLoading] = useState(true);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [search, setSearch] = useState('');

  // Selected Supplier
  const [selectedSupplier, setSelectedSupplier] = useState(null);

  // Modals
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [showPoModal, setShowPoModal] = useState(false);
  
  // Form State - Supplier
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [supplierForm, setSupplierForm] = useState({
    supplier_name: '',
    contact_person: '',
    phone: '',
    email: '',
    gst_number: '',
    address: ''
  });

  // Form State - Purchase Order
  const [poNotes, setPoNotes] = useState('');
  const [poItems, setPoItems] = useState([
    { productId: '', quantityOrdered: '', unitPrice: '' }
  ]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const supps = await db.getSuppliers();
      const prods = await db.getProducts();
      const pos = await db.getPurchaseOrders();

      setSuppliers(supps);
      setProducts(prods);
      setPurchaseOrders(pos);

      if (supps.length > 0 && !selectedSupplier) {
        setSelectedSupplier(supps[0]);
      } else if (selectedSupplier) {
        // Refresh selected supplier details
        const updatedSelected = supps.find(s => s.id === selectedSupplier.id);
        setSelectedSupplier(updatedSelected || supps[0]);
      }
    } catch (err) {
      showToast('Error querying supplier database: ' + err.message, 'danger');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreateSupplier = () => {
    setEditingSupplier(null);
    setSupplierForm({
      supplier_name: '',
      contact_person: '',
      phone: '',
      email: '',
      gst_number: '',
      address: ''
    });
    setShowSupplierModal(true);
  };

  const handleOpenEditSupplier = (supplier) => {
    setEditingSupplier(supplier);
    setSupplierForm({
      supplier_name: supplier.supplier_name,
      contact_person: supplier.contact_person || '',
      phone: supplier.phone || '',
      email: supplier.email || '',
      gst_number: supplier.gst_number || '',
      address: supplier.address || ''
    });
    setShowSupplierModal(true);
  };

  const handleSupplierSubmit = async (e) => {
    e.preventDefault();
    try {
      if (!supplierForm.supplier_name.trim()) {
        showToast('Supplier Name is required.', 'danger');
        return;
      }

      if (editingSupplier) {
        const res = await db.updateSupplier(editingSupplier.id, supplierForm);
        showToast('Supplier profile updated.', 'success');
        setSelectedSupplier(res);
      } else {
        const res = await db.createSupplier(supplierForm);
        showToast('Supplier registered successfully.', 'success');
        setSelectedSupplier(res);
      }
      setShowSupplierModal(false);
      fetchData();
    } catch (err) {
      showToast('Failed to save supplier: ' + err.message, 'danger');
    }
  };

  const handleDeleteSupplier = async (id) => {
    if (!window.confirm('Are you sure you want to remove this supplier?')) return;
    try {
      await db.deleteSupplier(id);
      showToast('Supplier deleted.', 'success');
      setSelectedSupplier(null);
      fetchData();
    } catch (err) {
      showToast('Delete operation rejected (likely has related purchase orders).', 'danger');
    }
  };

  // PO Items helpers
  const addPoItem = () => {
    setPoItems([...poItems, { productId: '', quantityOrdered: '', unitPrice: '' }]);
  };

  const removePoItem = (index) => {
    setPoItems(poItems.filter((_, idx) => idx !== index));
  };

  const handleItemChange = (index, field, value) => {
    const updated = [...poItems];
    updated[index][field] = value;

    // Prefill purchase price when product changes
    if (field === 'productId') {
      const prod = products.find(p => p.id === value);
      if (prod) {
        updated[index].unitPrice = prod.purchase_price;
      }
    }
    setPoItems(updated);
  };

  const handlePoSubmit = async (e) => {
    e.preventDefault();
    try {
      // Validate
      const validItems = poItems.filter(item => item.productId && item.quantityOrdered && item.unitPrice);
      if (validItems.length === 0) {
        showToast('Add at least one product with valid quantity and price.', 'danger');
        return;
      }

      const poData = {
        supplier_id: selectedSupplier.id,
        notes: poNotes.trim(),
        status: 'PENDING'
      };

      await db.createPurchaseOrder(poData, validItems);
      showToast('Purchase Order registered in Pending state.', 'success');
      setShowPoModal(false);
      setPoNotes('');
      setPoItems([{ productId: '', quantityOrdered: '', unitPrice: '' }]);
      fetchData();
    } catch (err) {
      showToast('Failed to register PO: ' + err.message, 'danger');
    }
  };

  const handleCompletePo = async (poId) => {
    if (!window.confirm('Mark this purchase order as COMPLETED? This will automatically add stock to inventory.')) return;
    try {
      await db.updatePurchaseOrderStatus(poId, 'COMPLETED');
      showToast('Stock received. Inventory updated.', 'success');
      fetchData();
    } catch (err) {
      showToast('Error completing PO: ' + err.message, 'danger');
    }
  };

  const handleCancelPo = async (poId) => {
    if (!window.confirm('Cancel this purchase order?')) return;
    try {
      await db.updatePurchaseOrderStatus(poId, 'CANCELLED');
      showToast('Purchase Order cancelled.', 'info');
      fetchData();
    } catch (err) {
      showToast('Error cancelling PO: ' + err.message, 'danger');
    }
  };

  const filteredSuppliers = suppliers.filter(s =>
    s.supplier_name.toLowerCase().includes(search.toLowerCase()) ||
    (s.contact_person && s.contact_person.toLowerCase().includes(search.toLowerCase()))
  );

  const selectedSupplierOrders = purchaseOrders.filter(po => po.supplier_id === (selectedSupplier?.id || ''));

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '24px', height: 'calc(100vh - 130px)', alignItems: 'stretch' }}>
      
      {/* Left panel: Search & Supplier List */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ fontSize: '15px', fontWeight: '700' }}>Suppliers</h3>
          <button className="btn" onClick={handleOpenCreateSupplier} style={{ padding: '6px' }}>
            <Plus size={16} />
          </button>
        </div>

        <div style={{ position: 'relative' }}>
          <input
            type="text"
            className="form-input"
            placeholder="Search suppliers..."
            style={{ paddingLeft: '32px', fontSize: '12px' }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Search size={14} color="var(--text-muted)" style={{ position: 'absolute', left: '10px', top: '13px' }} />
        </div>

        {loading ? (
          <div style={{ display: 'flex', flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}>
            <RefreshCw size={20} className="spin" color="var(--text-secondary)" />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', overflowY: 'auto', flexGrow: 1, paddingRight: '4px' }}>
            {filteredSuppliers.length === 0 ? (
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '20px' }}>
                No suppliers registered.
              </span>
            ) : (
              filteredSuppliers.map((supp) => (
                <div
                  key={supp.id}
                  onClick={() => setSelectedSupplier(supp)}
                  style={{
                    padding: '12px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid ' + (selectedSupplier?.id === supp.id ? 'var(--accent-primary)' : 'var(--border-color)'),
                    backgroundColor: selectedSupplier?.id === supp.id ? 'rgba(37, 99, 235, 0.05)' : 'white',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ fontWeight: '600', fontSize: '13px', color: 'var(--text-primary)' }}>{supp.supplier_name}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{supp.contact_person || 'No Contact Person'}</div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Right panel: Details, History and Actions */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', overflowY: 'auto' }}>
        {selectedSupplier ? (
          <>
            {/* Supplier Meta Card */}
            <div className="card" style={{ padding: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <h2 style={{ fontSize: '18px', fontWeight: '700', color: 'var(--text-primary)' }}>{selectedSupplier.supplier_name}</h2>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: '600' }}>
                    GST: {selectedSupplier.gst_number || 'N/A'}
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', fontSize: '13px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Phone size={14} color="var(--text-secondary)" />
                    <span>{selectedSupplier.phone || '--'}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Mail size={14} color="var(--text-secondary)" />
                    <span>{selectedSupplier.email || '--'}</span>
                  </div>
                </div>

                <div style={{ fontSize: '13px' }}>
                  <strong style={{ display: 'block', fontSize: '11px', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Office Address</strong>
                  <p style={{ color: 'var(--text-secondary)', margin: 0 }}>{selectedSupplier.address || 'No address specified.'}</p>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button className="btn" onClick={() => handleOpenEditSupplier(selectedSupplier)}>
                  <Edit3 size={14} style={{ marginRight: '6px' }} />
                  Edit Profile
                </button>
                <button className="btn btn-danger" onClick={() => handleDeleteSupplier(selectedSupplier.id)}>
                  <Trash2 size={14} style={{ marginRight: '6px' }} />
                  Delete
                </button>
              </div>
            </div>

            {/* Purchase Orders Registry */}
            <div className="card" style={{ padding: '24px', flexGrow: 1, display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '15px', fontWeight: '700' }}>Purchase Order History</h3>
                <button className="btn btn-primary" onClick={() => setShowPoModal(true)}>
                  <Plus size={14} style={{ marginRight: '6px' }} />
                  New Purchase Order
                </button>
              </div>

              <div className="table-container" style={{ flexGrow: 1, overflowY: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Order ID</th>
                      <th>Date</th>
                      <th>Status</th>
                      <th>Order Items</th>
                      <th>Order Value</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedSupplierOrders.length === 0 ? (
                      <tr>
                        <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                          No Purchase Orders registered for this supplier.
                        </td>
                      </tr>
                    ) : (
                      selectedSupplierOrders.map((po) => {
                        const totalVal = po.purchase_order_items?.reduce((acc, it) => acc + (parseFloat(it.unit_price) * it.quantity_ordered), 0) || 0;
                        const itemsCount = po.purchase_order_items?.length || 0;

                        return (
                          <tr key={po.id}>
                            <td style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: '500' }}>{po.id.slice(0, 8)}...</td>
                            <td style={{ fontSize: '12px' }}>{new Date(po.order_date).toLocaleDateString()}</td>
                            <td>
                              <span className={`badge badge-${po.status === 'COMPLETED' ? 'success' : po.status === 'PENDING' ? 'warning' : 'danger'}`}>
                                {po.status}
                              </span>
                            </td>
                            <td style={{ fontSize: '12px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                <strong>{itemsCount} line items</strong>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                  {po.purchase_order_items?.map(it => `${it.products?.sku} (x${it.quantity_ordered})`).join(', ').slice(0, 35)}...
                                </span>
                              </div>
                            </td>
                            <td style={{ fontWeight: '600' }}>${totalVal.toFixed(2)}</td>
                            <td style={{ textAlign: 'right' }}>
                              {po.status === 'PENDING' && (
                                <div style={{ display: 'inline-flex', gap: '8px' }}>
                                  <button
                                    className="btn btn-primary"
                                    onClick={() => handleCompletePo(po.id)}
                                    style={{ padding: '4px 10px', fontSize: '11px', backgroundColor: 'var(--accent-success)', border: 'none' }}
                                  >
                                    <CheckCircle size={12} style={{ marginRight: '4px' }} />
                                    Receive Stock
                                  </button>
                                  <button
                                    className="btn btn-danger"
                                    onClick={() => handleCancelPo(po.id)}
                                    style={{ padding: '4px 10px', fontSize: '11px' }}
                                  >
                                    <XCircle size={12} style={{ marginRight: '4px' }} />
                                    Cancel
                                  </button>
                                </div>
                              )}
                              {po.status === 'COMPLETED' && (
                                <span style={{ fontSize: '11px', color: 'var(--accent-success)', fontWeight: '600' }}>Received</span>
                              )}
                              {po.status === 'CANCELLED' && (
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Cancelled</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <div className="card" style={{ flexGrow: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
            Select a supplier on the left panel to manage profiles and purchase orders.
          </div>
        )}
      </div>

      {/* Supplier Register/Edit Modal */}
      {showSupplierModal && (
        <Modal
          title={editingSupplier ? 'Modify Supplier Profile' : 'Register New Supplier'}
          onClose={() => setShowSupplierModal(false)}
        >
          <form onSubmit={handleSupplierSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="s_name">Supplier Name *</label>
              <input
                type="text"
                id="s_name"
                className="form-input"
                value={supplierForm.supplier_name}
                onChange={(e) => setSupplierForm({ ...supplierForm, supplier_name: e.target.value })}
                required
              />
            </div>
            
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="s_contact">Contact Person</label>
                <input
                  type="text"
                  id="s_contact"
                  className="form-input"
                  value={supplierForm.contact_person}
                  onChange={(e) => setSupplierForm({ ...supplierForm, contact_person: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="s_gst">GST Registration</label>
                <input
                  type="text"
                  id="s_gst"
                  className="form-input"
                  value={supplierForm.gst_number}
                  onChange={(e) => setSupplierForm({ ...supplierForm, gst_number: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="s_phone">Phone Number</label>
                <input
                  type="text"
                  id="s_phone"
                  className="form-input"
                  value={supplierForm.phone}
                  onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="s_mail">Email Address</label>
                <input
                  type="email"
                  id="s_mail"
                  className="form-input"
                  value={supplierForm.email}
                  onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="s_addr">Office Address</label>
              <textarea
                id="s_addr"
                className="form-input"
                rows="2"
                style={{ resize: 'none' }}
                value={supplierForm.address}
                onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
              <button type="button" className="btn" onClick={() => setShowSupplierModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save Supplier</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Create Purchase Order Modal */}
      {showPoModal && (
        <Modal
          title={`Draft Purchase Order: ${selectedSupplier?.supplier_name}`}
          onClose={() => setShowPoModal(false)}
          maxWidth="680px"
        >
          <form onSubmit={handlePoSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ maxHeight: '250px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px', paddingRight: '4px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1.2fr 40px', gap: '12px', alignItems: 'center', fontSize: '11px', fontWeight: '600', color: 'var(--text-secondary)' }}>
                <span>Select Medical Product</span>
                <span>Qty Ordered</span>
                <span>Unit Purchase Price</span>
                <span></span>
              </div>

              {poItems.map((item, index) => (
                <div key={index} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1.2fr 40px', gap: '12px', alignItems: 'center' }}>
                  <select
                    className="form-input"
                    value={item.productId}
                    onChange={(e) => handleItemChange(index, 'productId', e.target.value)}
                    required
                  >
                    <option value="">-- Choose Product --</option>
                    {products.map(p => (
                      <option key={p.id} value={p.id}>{p.product_name} ({p.sku})</option>
                    ))}
                  </select>

                  <input
                    type="number"
                    className="form-input"
                    placeholder="e.g. 50"
                    min="1"
                    value={item.quantityOrdered}
                    onChange={(e) => handleItemChange(index, 'quantityOrdered', e.target.value)}
                    required
                  />

                  <input
                    type="number"
                    step="0.01"
                    className="form-input"
                    placeholder="Cost"
                    min="0"
                    value={item.unitPrice}
                    onChange={(e) => handleItemChange(index, 'unitPrice', e.target.value)}
                    required
                  />

                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => removePoItem(index)}
                    disabled={poItems.length === 1}
                    style={{ padding: '8px' }}
                  >
                    <XCircle size={14} />
                  </button>
                </div>
              ))}
            </div>

            <button type="button" className="btn" onClick={addPoItem} style={{ width: 'fit-content', fontSize: '12px' }}>
              <Plus size={14} style={{ marginRight: '4px' }} />
              Add Product Line
            </button>

            <div className="form-group">
              <label className="form-label" htmlFor="po_notes">Order Details / Delivery Notes</label>
              <textarea
                id="po_notes"
                className="form-input"
                rows="2"
                style={{ resize: 'none' }}
                placeholder="Specify delivery instructions, logistics requests, cold storage requirements..."
                value={poNotes}
                onChange={(e) => setPoNotes(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px' }}>
              <button type="button" className="btn" onClick={() => setShowPoModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Generate Purchase Order</button>
            </div>
          </form>
        </Modal>
      )}

    </div>
  );
}
