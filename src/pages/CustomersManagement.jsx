import React, { useState, useEffect, useContext } from 'react';
import { Search, Plus, MapPin, Phone, Mail, FileText, CheckCircle, RefreshCw, XCircle, Trash2, Edit3 } from 'lucide-react';
import { AppContext } from '../App';
import { db } from '../services/supabase';
import Modal from '../components/Modal';

export default function CustomersManagement() {
  const { showToast } = useContext(AppContext);
  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [dispatchOrders, setDispatchOrders] = useState([]);
  const [search, setSearch] = useState('');

  // Selected Customer
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  // Modals
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showDispatchModal, setShowDispatchModal] = useState(false);

  // Form State - Customer
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [customerForm, setCustomerForm] = useState({
    customer_name: '',
    contact_person: '',
    phone: '',
    email: '',
    address: ''
  });

  // Form State - Dispatch Order
  const [dispatchNotes, setDispatchNotes] = useState('');
  const [dispatchItems, setDispatchItems] = useState([
    { productId: '', quantityDispatched: '', unitPrice: '' }
  ]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const custs = await db.getCustomers();
      const prods = await db.getProducts();
      const inv = await db.getInventory();
      const dos = await db.getDispatchOrders();

      setCustomers(custs);
      setProducts(prods);
      setInventory(inv);
      setDispatchOrders(dos);

      if (custs.length > 0 && !selectedCustomer) {
        setSelectedCustomer(custs[0]);
      } else if (selectedCustomer) {
        const updatedSelected = custs.find(c => c.id === selectedCustomer.id);
        setSelectedCustomer(updatedSelected || custs[0]);
      }
    } catch (err) {
      showToast('Error querying customer database: ' + err.message, 'danger');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreateCustomer = () => {
    setEditingCustomer(null);
    setCustomerForm({
      customer_name: '',
      contact_person: '',
      phone: '',
      email: '',
      address: ''
    });
    setShowCustomerModal(true);
  };

  const handleOpenEditCustomer = (customer) => {
    setEditingCustomer(customer);
    setCustomerForm({
      customer_name: customer.customer_name,
      contact_person: customer.contact_person || '',
      phone: customer.phone || '',
      email: customer.email || '',
      address: customer.address || ''
    });
    setShowCustomerModal(true);
  };

  const handleCustomerSubmit = async (e) => {
    e.preventDefault();
    try {
      if (!customerForm.customer_name.trim()) {
        showToast('Customer Name is required.', 'danger');
        return;
      }

      if (editingCustomer) {
        const res = await db.updateCustomer(editingCustomer.id, customerForm);
        showToast('Customer profile updated.', 'success');
        setSelectedCustomer(res);
      } else {
        const res = await db.createCustomer(customerForm);
        showToast('Customer profile registered.', 'success');
        setSelectedCustomer(res);
      }
      setShowCustomerModal(false);
      fetchData();
    } catch (err) {
      showToast('Failed to save customer: ' + err.message, 'danger');
    }
  };

  const handleDeleteCustomer = async (id) => {
    if (!window.confirm('Are you sure you want to remove this customer?')) return;
    try {
      await db.deleteCustomer(id);
      showToast('Customer deleted.', 'success');
      setSelectedCustomer(null);
      fetchData();
    } catch (err) {
      showToast('Delete operation rejected (likely has related dispatch orders).', 'danger');
    }
  };

  // Dispatch Items helpers
  const addDispatchItem = () => {
    setDispatchItems([...dispatchItems, { productId: '', quantityDispatched: '', unitPrice: '' }]);
  };

  const removeDispatchItem = (index) => {
    setDispatchItems(dispatchItems.filter((_, idx) => idx !== index));
  };

  const handleItemChange = (index, field, value) => {
    const updated = [...dispatchItems];
    updated[index][field] = value;

    // Prefill selling price when product changes
    if (field === 'productId') {
      const prod = products.find(p => p.id === value);
      if (prod) {
        updated[index].unitPrice = prod.unit_price;
      }
    }
    setDispatchItems(updated);
  };

  const handleDispatchSubmit = async (e) => {
    e.preventDefault();
    try {
      const validItems = dispatchItems.filter(item => item.productId && item.quantityDispatched && item.unitPrice);
      if (validItems.length === 0) {
        showToast('Add at least one product with valid quantity and price.', 'danger');
        return;
      }

      // Check stock limits in frontend before request
      for (const item of validItems) {
        const invItem = inventory.find(i => i.product_id === item.productId);
        const available = invItem ? invItem.current_stock : 0;
        const requested = parseInt(item.quantityDispatched);

        if (requested > available) {
          const prod = products.find(p => p.id === item.productId);
          showToast(`Insufficient stock for ${prod?.product_name || 'Item'}. Available: ${available}, Requested: ${requested}`, 'danger');
          return;
        }
      }

      // Generate invoice number
      const invoiceNumber = `INV-${Date.now().toString().slice(-6)}`;

      const doData = {
        customer_id: selectedCustomer.id,
        notes: dispatchNotes.trim(),
        invoice_number: invoiceNumber,
        status: 'PENDING'
      };

      await db.createDispatchOrder(doData, validItems);
      showToast(`Dispatch Invoice ${invoiceNumber} drafted successfully.`, 'success');
      setShowDispatchModal(false);
      setDispatchNotes('');
      setDispatchItems([{ productId: '', quantityDispatched: '', unitPrice: '' }]);
      fetchData();
    } catch (err) {
      showToast('Failed to draft dispatch order: ' + err.message, 'danger');
    }
  };

  const handleUpdateDispatchStatus = async (doId, newStatus) => {
    try {
      await db.updateDispatchOrderStatus(doId, newStatus);
      showToast(`Dispatch order status updated to ${newStatus}.`, 'success');
      fetchData();
    } catch (err) {
      showToast('Error updating dispatch order: ' + err.message, 'danger');
    }
  };

  const handleShipDispatch = async (doId, invoiceNum) => {
    if (!window.confirm(`Ship dispatch order ${invoiceNum}? This will automatically process stock out and verify warehouse quantities.`)) return;
    try {
      await db.updateDispatchOrderStatus(doId, 'DISPATCHED');
      showToast(`Invoice ${invoiceNum} shipped. Inventory levels updated.`, 'success');
      fetchData();
    } catch (err) {
      showToast('Shipment rejected: ' + err.message, 'danger');
    }
  };

  const handleCancelDispatch = async (doId) => {
    if (!window.confirm('Cancel this dispatch order?')) return;
    try {
      await db.updateDispatchOrderStatus(doId, 'CANCELLED');
      showToast('Dispatch order cancelled.', 'info');
      fetchData();
    } catch (err) {
      showToast('Error cancelling dispatch: ' + err.message, 'danger');
    }
  };

  const filteredCustomers = customers.filter(c =>
    c.customer_name.toLowerCase().includes(search.toLowerCase()) ||
    (c.contact_person && c.contact_person.toLowerCase().includes(search.toLowerCase()))
  );

  const selectedCustomerOrders = dispatchOrders.filter(doOrder => doOrder.customer_id === (selectedCustomer?.id || ''));

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '24px', height: 'calc(100vh - 130px)', alignItems: 'stretch' }}>
      
      {/* Left panel: Search & Customer List */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ fontSize: '15px', fontWeight: '700' }}>Customers</h3>
          <button className="btn" onClick={handleOpenCreateCustomer} style={{ padding: '6px' }}>
            <Plus size={16} />
          </button>
        </div>

        <div style={{ position: 'relative' }}>
          <input
            type="text"
            className="form-input"
            placeholder="Search customers..."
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
            {filteredCustomers.length === 0 ? (
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '20px' }}>
                No customers registered.
              </span>
            ) : (
              filteredCustomers.map((cust) => (
                <div
                  key={cust.id}
                  onClick={() => setSelectedCustomer(cust)}
                  style={{
                    padding: '12px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid ' + (selectedCustomer?.id === cust.id ? 'var(--accent-primary)' : 'var(--border-color)'),
                    backgroundColor: selectedCustomer?.id === cust.id ? 'rgba(37, 99, 235, 0.05)' : 'white',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ fontWeight: '600', fontSize: '13px', color: 'var(--text-primary)' }}>{cust.customer_name}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{cust.contact_person || 'No Contact Person'}</div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Right panel: Details, History and Actions */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', overflowY: 'auto' }}>
        {selectedCustomer ? (
          <>
            {/* Customer Details Card */}
            <div className="card" style={{ padding: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <h2 style={{ fontSize: '18px', fontWeight: '700', color: 'var(--text-primary)' }}>{selectedCustomer.customer_name}</h2>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>
                    CLIENT ID: #{selectedCustomer.id.slice(0, 8).toUpperCase()}
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', fontSize: '13px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Phone size={14} color="var(--text-secondary)" />
                    <span>{selectedCustomer.phone || '--'}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Mail size={14} color="var(--text-secondary)" />
                    <span>{selectedCustomer.email || '--'}</span>
                  </div>
                </div>

                <div style={{ fontSize: '13px' }}>
                  <strong style={{ display: 'block', fontSize: '11px', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '2px' }}>Delivery Address</strong>
                  <p style={{ color: 'var(--text-secondary)', margin: 0 }}>{selectedCustomer.address || 'No address specified.'}</p>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button className="btn" onClick={() => handleOpenEditCustomer(selectedCustomer)}>
                  <Edit3 size={14} style={{ marginRight: '6px' }} />
                  Edit Profile
                </button>
                <button className="btn btn-danger" onClick={() => handleDeleteCustomer(selectedCustomer.id)}>
                  <Trash2 size={14} style={{ marginRight: '6px' }} />
                  Delete
                </button>
              </div>
            </div>

            {/* Dispatch Invoices list */}
            <div className="card" style={{ padding: '24px', flexGrow: 1, display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '15px', fontWeight: '700' }}>Dispatch Order & Invoicing History</h3>
                <button className="btn btn-primary" onClick={() => setShowDispatchModal(true)}>
                  <Plus size={14} style={{ marginRight: '6px' }} />
                  Create Dispatch Order
                </button>
              </div>

              <div className="table-container" style={{ flexGrow: 1, overflowY: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Invoice No</th>
                      <th>Dispatch Date</th>
                      <th>Status</th>
                      <th>Items Dispatched</th>
                      <th>Invoice Total</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedCustomerOrders.length === 0 ? (
                      <tr>
                        <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                          No dispatch records logged for this clinic/hospital.
                        </td>
                      </tr>
                    ) : (
                      selectedCustomerOrders.map((doOrder) => {
                        const totalVal = doOrder.dispatch_order_items?.reduce((acc, it) => acc + (parseFloat(it.unit_price) * it.quantity_dispatched), 0) || 0;
                        const itemsCount = doOrder.dispatch_order_items?.length || 0;

                        return (
                          <tr key={doOrder.id}>
                            <td style={{ fontWeight: '600', color: 'var(--accent-primary)' }}>{doOrder.invoice_number}</td>
                            <td style={{ fontSize: '12px' }}>{new Date(doOrder.dispatch_date).toLocaleDateString()}</td>
                            <td>
                              <span className={
                                doOrder.status === 'DISPATCHED' ? 'badge badge-success' :
                                doOrder.status === 'RESERVED' ? 'badge badge-info' :
                                doOrder.status === 'PENDING' ? 'badge badge-warning' : 'badge badge-danger'
                              }>
                                {doOrder.status}
                              </span>
                            </td>
                            <td style={{ fontSize: '12px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                <strong>{itemsCount} line items</strong>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                  {doOrder.dispatch_order_items?.map(it => `${it.products?.sku} (x${it.quantity_dispatched})`).join(', ').slice(0, 35)}...
                                </span>
                              </div>
                            </td>
                            <td style={{ fontWeight: '600' }}>${totalVal.toFixed(2)}</td>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
                                {doOrder.status === 'PENDING' && (
                                  <>
                                    <button
                                      className="btn btn-primary"
                                      onClick={() => handleUpdateDispatchStatus(doOrder.id, 'RESERVED')}
                                      style={{ padding: '4px 8px', fontSize: '11px', backgroundColor: 'var(--accent-info)', border: 'none' }}
                                    >
                                      Reserve Stock
                                    </button>
                                    <button
                                      className="btn btn-danger"
                                      onClick={() => handleCancelDispatch(doOrder.id)}
                                      style={{ padding: '4px 8px', fontSize: '11px' }}
                                    >
                                      Cancel
                                    </button>
                                  </>
                                )}
                                {doOrder.status === 'RESERVED' && (
                                  <>
                                    <button
                                      className="btn btn-primary"
                                      onClick={() => handleShipDispatch(doOrder.id, doOrder.invoice_number)}
                                      style={{ padding: '4px 8px', fontSize: '11px', backgroundColor: 'var(--accent-success)', border: 'none' }}
                                    >
                                      Ship & Dispatch
                                    </button>
                                    <button
                                      className="btn btn-danger"
                                      onClick={() => handleCancelDispatch(doOrder.id)}
                                      style={{ padding: '4px 8px', fontSize: '11px' }}
                                    >
                                      Cancel
                                    </button>
                                  </>
                                )}
                                {doOrder.status === 'DISPATCHED' && (
                                  <span style={{ fontSize: '11px', color: 'var(--accent-success)', fontWeight: '600' }}>Shipped</span>
                                )}
                                {doOrder.status === 'CANCELLED' && (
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
            Select a customer clinic on the left panel to manage profiles and dispatch shipping.
          </div>
        )}
      </div>

      {/* Customer Registry Form Modal */}
      {showCustomerModal && (
        <Modal
          title={editingCustomer ? 'Modify Client details' : 'Register New Client Account'}
          onClose={() => setShowCustomerModal(false)}
        >
          <form onSubmit={handleCustomerSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="c_name">Hospital / Clinic / Pharmacy Name *</label>
              <input
                type="text"
                id="c_name"
                className="form-input"
                value={customerForm.customer_name}
                onChange={(e) => setCustomerForm({ ...customerForm, customer_name: e.target.value })}
                required
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="c_contact">Contact Representative</label>
                <input
                  type="text"
                  id="c_contact"
                  className="form-input"
                  value={customerForm.contact_person}
                  onChange={(e) => setCustomerForm({ ...customerForm, contact_person: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="c_phone">Phone Connection</label>
                <input
                  type="text"
                  id="c_phone"
                  className="form-input"
                  value={customerForm.phone}
                  onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="c_mail">Email Address</label>
              <input
                type="email"
                id="c_mail"
                className="form-input"
                value={customerForm.email}
                onChange={(e) => setCustomerForm({ ...customerForm, email: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="c_addr">Delivery Shipping Address</label>
              <textarea
                id="c_addr"
                className="form-input"
                rows="2"
                style={{ resize: 'none' }}
                value={customerForm.address}
                onChange={(e) => setCustomerForm({ ...customerForm, address: e.target.value })}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
              <button type="button" className="btn" onClick={() => setShowCustomerModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save Profile</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Draft Dispatch Invoice Modal */}
      {showDispatchModal && (
        <Modal
          title={`Draft Dispatch Shipping Invoice: ${selectedCustomer?.customer_name}`}
          onClose={() => setShowDispatchModal(false)}
          maxWidth="680px"
        >
          <form onSubmit={handleDispatchSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ maxHeight: '250px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px', paddingRight: '4px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1.2fr 40px', gap: '12px', alignItems: 'center', fontSize: '11px', fontWeight: '600', color: 'var(--text-secondary)' }}>
                <span>Select Stock Item</span>
                <span>Qty Dispatched</span>
                <span>Unit Billing Price</span>
                <span></span>
              </div>

              {dispatchItems.map((item, index) => {
                const invItem = inventory.find(i => i.product_id === item.productId);
                const currentStock = invItem ? invItem.current_stock : 0;

                return (
                  <div key={index} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1.2fr 40px', gap: '12px', alignItems: 'center' }}>
                    <select
                      className="form-input"
                      value={item.productId}
                      onChange={(e) => handleItemChange(index, 'productId', e.target.value)}
                      required
                    >
                      <option value="">-- Choose Item --</option>
                      {products.map(p => {
                        const productStock = inventory.find(i => i.product_id === p.id)?.current_stock || 0;
                        return (
                          <option key={p.id} value={p.id} disabled={productStock === 0}>
                            {p.product_name} ({p.sku}) -- Stock: {productStock}
                          </option>
                        );
                      })}
                    </select>

                    <input
                      type="number"
                      className="form-input"
                      placeholder={`Max ${currentStock}`}
                      min="1"
                      max={currentStock}
                      value={item.quantityDispatched}
                      onChange={(e) => handleItemChange(index, 'quantityDispatched', e.target.value)}
                      required
                    />

                    <input
                      type="number"
                      step="0.01"
                      className="form-input"
                      placeholder="Price"
                      min="0"
                      value={item.unitPrice}
                      onChange={(e) => handleItemChange(index, 'unitPrice', e.target.value)}
                      required
                    />

                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => removeDispatchItem(index)}
                      disabled={dispatchItems.length === 1}
                      style={{ padding: '8px' }}
                    >
                      <XCircle size={14} />
                    </button>
                  </div>
                );
              })}
            </div>

            <button type="button" className="btn" onClick={addDispatchItem} style={{ width: 'fit-content', fontSize: '12px' }}>
              <Plus size={14} style={{ marginRight: '4px' }} />
              Add Product Line
            </button>

            <div className="form-group">
              <label className="form-label" htmlFor="do_notes">Invoice Details & Shipping Instructions</label>
              <textarea
                id="do_notes"
                className="form-input"
                rows="2"
                style={{ resize: 'none' }}
                placeholder="Include shipping carrier details, cold chain logs, urgent clinic delivery notations..."
                value={dispatchNotes}
                onChange={(e) => setDispatchNotes(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px' }}>
              <button type="button" className="btn" onClick={() => setShowDispatchModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Draft Dispatch Invoice</button>
            </div>
          </form>
        </Modal>
      )}

    </div>
  );
}
