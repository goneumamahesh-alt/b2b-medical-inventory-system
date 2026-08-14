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
      const [supps, prods, pos, whs] = await Promise.all([
        db.getSuppliers(),
        db.getProducts(),
        db.getPurchaseOrders(),
        db.getWarehouses()
      ]);

      setSuppliers(supps);
      setProducts(prods);
      setPurchaseOrders(pos);
      setWarehouses(whs);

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

  // Receive PO Modal states
  const [showReceiveModal, setShowReceiveModal] = useState(false);
  const [receivingPo, setReceivingPo] = useState(null);
  const [receiveFormItems, setReceiveFormItems] = useState([]);
  const [warehouses, setWarehouses] = useState([]);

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
        status: 'DRAFT'
      };

      await db.createPurchaseOrder(poData, validItems);
      showToast('Purchase Order created in Draft state.', 'success');
      setShowPoModal(false);
      setPoNotes('');
      setPoItems([{ productId: '', quantityOrdered: '', unitPrice: '' }]);
      fetchData();
    } catch (err) {
      showToast('Failed to register PO: ' + err.message, 'danger');
    }
  };

  const handleUpdatePoStatus = async (poId, newStatus) => {
    try {
      await db.updatePurchaseOrderStatus(poId, newStatus);
      showToast(`Purchase Order status updated to ${newStatus}.`, 'success');
      fetchData();
    } catch (err) {
      showToast('Error updating PO: ' + err.message, 'danger');
    }
  };

  const handleOpenReceive = (po) => {
    setReceivingPo(po);
    const initialItems = po.purchase_order_items.map(item => ({
      itemId: item.id,
      productId: item.product_id,
      productName: item.products?.product_name || 'Product',
      sku: item.products?.sku || '',
      quantityOrdered: item.quantity_ordered,
      quantityPreviouslyReceived: item.quantity_received || 0,
      quantityReceived: '',
      batchNumber: '',
      manufacturingDate: '',
      expiryDate: '',
      warehouseId: warehouses[0]?.id || '',
      purchasePrice: item.unit_price
    }));
    setReceiveFormItems(initialItems);
    setShowReceiveModal(true);
  };

  const handleReceiveItemFieldChange = (index, field, value) => {
    const updated = [...receiveFormItems];
    updated[index][field] = value;
    setReceiveFormItems(updated);
  };

  const handleReceiveSubmit = async (e) => {
    e.preventDefault();
    try {
      const activeReceipts = receiveFormItems.filter(item => parseInt(item.quantityReceived || 0) > 0);
      if (activeReceipts.length === 0) {
        showToast('Specify received quantity for at least one item.', 'danger');
        return;
      }

      // Validation
      for (const item of activeReceipts) {
        if (!item.batchNumber.trim()) {
          showToast(`Batch Number is required for item ${item.sku}.`, 'danger');
          return;
        }
        if (!item.expiryDate) {
          showToast(`Expiry Date is required for item ${item.sku}.`, 'danger');
          return;
        }
        const remainingToReceive = item.quantityOrdered - item.quantityPreviouslyReceived;
        if (parseInt(item.quantityReceived) > remainingToReceive) {
          showToast(`Received quantity for ${item.sku} exceeds remaining balance. Max allowed: ${remainingToReceive}`, 'danger');
          return;
        }
      }

      // Call database operations
      for (const item of activeReceipts) {
        await db.receivePOItem(receivingPo.id, item.itemId, {
          productId: item.productId,
          batchNumber: item.batchNumber.trim().toUpperCase(),
          manufacturingDate: item.manufacturingDate || null,
          expiryDate: item.expiryDate,
          warehouseId: item.warehouseId || null,
          purchasePrice: item.purchasePrice,
          quantityReceived: parseInt(item.quantityReceived),
          notes: `PO Receipt ${receivingPo.id.slice(0, 8)}`
        });
      }

      showToast('Items received. Stock batches checked in.', 'success');
      setShowReceiveModal(false);
      fetchData();
    } catch (err) {
      showToast('Receipt submission failed: ' + err.message, 'danger');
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
                              <span className={
                                po.status === 'RECEIVED' ? 'badge badge-success' :
                                po.status === 'ORDERED' || po.status === 'PARTIALLY_RECEIVED' ? 'badge badge-warning' :
                                po.status === 'CANCELLED' ? 'badge badge-danger' :
                                po.status === 'SUBMITTED' || po.status === 'APPROVED' ? 'badge badge-info' : 'badge'
                              } style={{ border: po.status === 'DRAFT' ? '1px solid var(--border-color)' : 'none' }}>
                                {po.status}
                              </span>
                            </td>
                            <td style={{ fontSize: '12px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                <strong>{itemsCount} line items</strong>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                  {po.purchase_order_items?.map(it => `${it.products?.sku} (${it.quantity_received || 0}/${it.quantity_ordered})`).join(', ').slice(0, 45)}...
                                </span>
                              </div>
                            </td>
                            <td style={{ fontWeight: '600' }}>${totalVal.toFixed(2)}</td>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
                                {po.status === 'DRAFT' && (
                                  <>
                                    <button
                                      className="btn btn-primary"
                                      onClick={() => handleUpdatePoStatus(po.id, 'SUBMITTED')}
                                      style={{ padding: '4px 8px', fontSize: '11px', backgroundColor: 'var(--accent-info)', border: 'none' }}
                                    >
                                      Submit
                                    </button>
                                    <button
                                      className="btn btn-danger"
                                      onClick={() => handleCancelPo(po.id)}
                                      style={{ padding: '4px 8px', fontSize: '11px' }}
                                    >
                                      Cancel
                                    </button>
                                  </>
                                )}
                                {po.status === 'SUBMITTED' && (
                                  <>
                                    <button
                                      className="btn btn-primary"
                                      onClick={() => handleUpdatePoStatus(po.id, 'APPROVED')}
                                      style={{ padding: '4px 8px', fontSize: '11px', backgroundColor: 'var(--accent-info)', border: 'none' }}
                                    >
                                      Approve
                                    </button>
                                    <button
                                      className="btn btn-danger"
                                      onClick={() => handleCancelPo(po.id)}
                                      style={{ padding: '4px 8px', fontSize: '11px' }}
                                    >
                                      Cancel
                                    </button>
                                  </>
                                )}
                                {po.status === 'APPROVED' && (
                                  <>
                                    <button
                                      className="btn btn-primary"
                                      onClick={() => handleUpdatePoStatus(po.id, 'ORDERED')}
                                      style={{ padding: '4px 8px', fontSize: '11px', backgroundColor: 'var(--accent-warning)', border: 'none' }}
                                    >
                                      Mark Ordered
                                    </button>
                                    <button
                                      className="btn btn-danger"
                                      onClick={() => handleCancelPo(po.id)}
                                      style={{ padding: '4px 8px', fontSize: '11px' }}
                                    >
                                      Cancel
                                    </button>
                                  </>
                                )}
                                {(po.status === 'ORDERED' || po.status === 'PARTIALLY_RECEIVED') && (
                                  <>
                                    <button
                                      className="btn btn-primary"
                                      onClick={() => handleOpenReceive(po)}
                                      style={{ padding: '4px 8px', fontSize: '11px', backgroundColor: 'var(--accent-success)', border: 'none' }}
                                    >
                                      <CheckCircle size={11} style={{ marginRight: '3px' }} />
                                      Receive Items
                                    </button>
                                    <button
                                      className="btn btn-danger"
                                      onClick={() => handleCancelPo(po.id)}
                                      style={{ padding: '4px 8px', fontSize: '11px' }}
                                    >
                                      Cancel
                                    </button>
                                  </>
                                )}
                                {po.status === 'RECEIVED' && (
                                  <span style={{ fontSize: '11px', color: 'var(--accent-success)', fontWeight: '600' }}>Fully Received</span>
                                )}
                                {po.status === 'CANCELLED' && (
                                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Cancelled</span>
                                )}
                              </div>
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

      {/* Receive Purchase Order Items Modal */}
      {showReceiveModal && receivingPo && (
        <Modal
          title={`Receive Items: PO #${receivingPo.id.slice(0, 8)}`}
          onClose={() => setShowReceiveModal(false)}
          maxWidth="750px"
        >
          <form onSubmit={handleReceiveSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ maxHeight: '350px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px', paddingRight: '4px' }}>
              {receiveFormItems.map((item, index) => {
                const remaining = item.quantityOrdered - item.quantityPreviouslyReceived;
                return (
                  <div key={item.itemId} style={{
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '12px',
                    backgroundColor: 'var(--bg-secondary)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}>
                    {/* Item header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: '700', color: 'var(--text-primary)' }}>
                        {item.productName} ({item.sku})
                      </span>
                      <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                        Ordered: <strong>{item.quantityOrdered}</strong> | Received: <strong>{item.quantityPreviouslyReceived}</strong> | Remaining: <strong style={{ color: 'var(--accent-warning)' }}>{remaining}</strong>
                      </span>
                    </div>

                    {/* Receipt inputs */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label" style={{ fontSize: '11px' }}>Qty Receiving</label>
                        <input
                          type="number"
                          className="form-input"
                          placeholder={`Max ${remaining}`}
                          value={item.quantityReceived}
                          onChange={(e) => handleReceiveItemFieldChange(index, 'quantityReceived', e.target.value)}
                          min="0"
                          max={remaining}
                        />
                      </div>
                      
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label" style={{ fontSize: '11px' }}>Batch Number</label>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="Batch e.g. B123"
                          value={item.batchNumber}
                          onChange={(e) => handleReceiveItemFieldChange(index, 'batchNumber', e.target.value)}
                          required={parseInt(item.quantityReceived || 0) > 0}
                        />
                      </div>

                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label" style={{ fontSize: '11px' }}>Warehouse</label>
                        <select
                          className="form-input"
                          value={item.warehouseId}
                          onChange={(e) => handleReceiveItemFieldChange(index, 'warehouseId', e.target.value)}
                          required={parseInt(item.quantityReceived || 0) > 0}
                        >
                          {warehouses.map(wh => (
                            <option key={wh.id} value={wh.id}>{wh.warehouse_name}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label" style={{ fontSize: '11px' }}>Mfg Date (Optional)</label>
                        <input
                          type="date"
                          className="form-input"
                          value={item.manufacturingDate}
                          onChange={(e) => handleReceiveItemFieldChange(index, 'manufacturingDate', e.target.value)}
                        />
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label" style={{ fontSize: '11px' }}>Expiry Date</label>
                        <input
                          type="date"
                          className="form-input"
                          value={item.expiryDate}
                          onChange={(e) => handleReceiveItemFieldChange(index, 'expiryDate', e.target.value)}
                          required={parseInt(item.quantityReceived || 0) > 0}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px' }}>
              <button type="button" className="btn" onClick={() => setShowReceiveModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" style={{ backgroundColor: 'var(--accent-success)', border: 'none' }}>
                Confirm Receipt
              </button>
            </div>
          </form>
        </Modal>
      )}

    </div>
  );
}
