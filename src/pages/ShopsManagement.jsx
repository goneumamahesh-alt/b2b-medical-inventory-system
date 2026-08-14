import React, { useState, useEffect, useContext } from 'react';
import { Search, Plus, MapPin, Phone, Mail, Trash2, Edit3, ShieldAlert, CheckCircle, RefreshCw, XCircle } from 'lucide-react';
import { AppContext } from '../App';
import { db } from '../services/supabase';
import Modal from '../components/Modal';

export default function ShopsManagement() {
  const { showToast, userRole } = useContext(AppContext);
  const [loading, setLoading] = useState(true);
  const [shops, setShops] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL', 'ACTIVE', 'INACTIVE'

  // Selected Shop Details
  const [selectedShop, setSelectedShop] = useState(null);

  // Modals
  const [showShopModal, setShowShopModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [shopToDelete, setShopToDelete] = useState(null);

  // Form State
  const [editingShop, setEditingShop] = useState(null);
  const [shopForm, setShopForm] = useState({
    name: '',
    code: '',
    contact_person: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    status: 'ACTIVE'
  });

  const isStaff = userRole === 'STAFF';

  useEffect(() => {
    fetchShops();
  }, []);

  const fetchShops = async () => {
    try {
      setLoading(true);
      const data = await db.getShops();
      setShops(data);
      if (data.length > 0 && !selectedShop) {
        setSelectedShop(data[0]);
      } else if (selectedShop) {
        const updatedSelected = data.find(s => s.id === selectedShop.id);
        setSelectedShop(updatedSelected || data[0]);
      }
    } catch (err) {
      showToast('Error querying shops database: ' + err.message, 'danger');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreate = () => {
    if (isStaff) return;
    setEditingShop(null);
    setShopForm({
      name: '',
      code: '',
      contact_person: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      state: '',
      pincode: '',
      status: 'ACTIVE'
    });
    setShowShopModal(true);
  };

  const handleOpenEdit = (shop) => {
    if (isStaff) return;
    setEditingShop(shop);
    setShopForm({
      name: shop.name,
      code: shop.code,
      contact_person: shop.contact_person || '',
      phone: shop.phone || '',
      email: shop.email || '',
      address: shop.address || '',
      city: shop.city || '',
      state: shop.state || '',
      pincode: shop.pincode || '',
      status: shop.status || 'ACTIVE'
    });
    setShowShopModal(true);
  };

  const handleShopSubmit = async (e) => {
    e.preventDefault();
    if (isStaff) return;
    try {
      if (!shopForm.name.trim() || !shopForm.code.trim()) {
        showToast('Shop Name and Shop Code are required.', 'danger');
        return;
      }

      if (editingShop) {
        const updated = await db.updateShop(editingShop.id, shopForm);
        showToast('Shop details updated successfully.', 'success');
      } else {
        const created = await db.createShop(shopForm);
        showToast('New B2B Customer Shop registered.', 'success');
      }
      setShowShopModal(false);
      fetchShops();
    } catch (err) {
      showToast('Action failed: ' + err.message, 'danger');
    }
  };

  const handleTriggerDelete = (shop) => {
    if (userRole !== 'ADMIN') {
      showToast('Permission Denied: Only Administrators can deactivate or delete shops.', 'danger');
      return;
    }
    setShopToDelete(shop);
    setShowDeleteConfirm(true);
  };

  const handleConfirmDelete = async () => {
    if (!shopToDelete) return;
    try {
      const isHardDeleted = await db.deleteShopSafely(shopToDelete.id);
      if (isHardDeleted) {
        showToast('Shop permanently deleted (no historical records found).', 'success');
      } else {
        showToast('Shop marked as INACTIVE (historical transactions preserved).', 'info');
      }
      setShowDeleteConfirm(false);
      setShopToDelete(null);
      fetchShops();
    } catch (err) {
      showToast('Deletion failed: ' + err.message, 'danger');
    }
  };

  // Filtering and Searching
  const filteredShops = shops.filter(s => {
    const matchesSearch = 
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.code.toLowerCase().includes(search.toLowerCase()) ||
      (s.contact_person && s.contact_person.toLowerCase().includes(search.toLowerCase())) ||
      (s.city && s.city.toLowerCase().includes(search.toLowerCase()));

    const matchesStatus = 
      statusFilter === 'ALL' || s.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '24px', height: 'calc(100vh - 120px)' }}>
      
      {/* Left Pane: Shop List Catalog */}
      <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px', overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700' }}>Customer Shops</h3>
          {!isStaff && (
            <button className="btn btn-primary" onClick={handleOpenCreate} style={{ padding: '6px 10px', fontSize: '12px' }}>
              <Plus size={14} />
              Add Shop
            </button>
          )}
        </div>

        {/* Search */}
        <div style={{ position: 'relative' }}>
          <input
            type="text"
            className="form-input"
            style={{ paddingLeft: '32px', fontSize: '12px' }}
            placeholder="Search by name, code or city..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Search size={14} color="var(--text-muted)" style={{ position: 'absolute', left: '10px', top: '11px' }} />
        </div>

        {/* Filter status buttons */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr 1.2fr', gap: '6px' }}>
          {['ALL', 'ACTIVE', 'INACTIVE'].map(status => (
            <button
              key={status}
              className={`btn ${statusFilter === status ? 'btn-primary' : ''}`}
              style={{
                fontSize: '10px',
                padding: '6px 4px',
                border: statusFilter !== status ? '1px solid #d1d5db' : 'none',
                backgroundColor: statusFilter !== status ? 'transparent' : undefined,
                color: statusFilter !== status ? '#374151' : undefined
              }}
              onClick={() => setStatusFilter(status)}
            >
              {status}
            </button>
          ))}
        </div>

        {/* List catalog container */}
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', paddingRight: '4px' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '20px 0', color: 'var(--text-secondary)' }}>
              <RefreshCw className="spin" size={20} style={{ animation: 'spin 1.5s linear infinite', marginBottom: '8px' }} />
              <div>Fetching B2B Shops...</div>
            </div>
          ) : filteredShops.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '20px 0', color: 'var(--text-muted)', fontSize: '12px' }}>
              No matching shops registered.
            </div>
          ) : (
            filteredShops.map(s => (
              <div
                key={s.id}
                onClick={() => setSelectedShop(s)}
                style={{
                  padding: '12px',
                  borderRadius: 'var(--radius-sm)',
                  border: `1px solid ${selectedShop?.id === s.id ? 'var(--accent-primary)' : 'var(--border-color)'}`,
                  backgroundColor: selectedShop?.id === s.id ? 'rgba(37, 99, 235, 0.03)' : '#ffffff',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  textAlign: 'left'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '4px' }}>
                  <span style={{ fontWeight: '700', fontSize: '13px', color: 'var(--text-primary)' }}>{s.name}</span>
                  <span style={{
                    fontSize: '9px',
                    fontWeight: 'bold',
                    padding: '2px 6px',
                    borderRadius: '9999px',
                    backgroundColor: s.status === 'ACTIVE' ? 'var(--accent-success-bg)' : '#f3f4f6',
                    color: s.status === 'ACTIVE' ? 'var(--accent-success)' : '#6b7280'
                  }}>
                    {s.status}
                  </span>
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Code: {s.code}</div>
                {s.city && <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}><MapPin size={10} style={{ display: 'inline', marginRight: '2px' }} />{s.city}, {s.state}</div>}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Right Pane: Selected Shop Specs & Operations */}
      <div className="card" style={{ padding: '28px', display: 'flex', flexDirection: 'column', gap: '24px', overflowY: 'auto', textAlign: 'left' }}>
        {selectedShop ? (
          <>
            {/* Header section with name, badge, and action options */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid var(--border-color)', paddingBottom: '20px' }}>
              <div>
                <span style={{ fontSize: '11px', color: 'var(--accent-primary)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px' }}>B2B Customer Profile</span>
                <h2 style={{ margin: '4px 0 6px 0', fontSize: '20px', fontWeight: '800' }}>{selectedShop.name}</h2>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Registered Unique Code: <strong style={{ fontFamily: 'monospace' }}>{selectedShop.code}</strong></div>
              </div>

              {!isStaff && (
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button className="btn" onClick={() => handleOpenEdit(selectedShop)} title="Edit Shop specifications">
                    <Edit3 size={14} style={{ marginRight: '6px' }} />
                    Edit Details
                  </button>
                  {userRole === 'ADMIN' && (
                    <button className="btn btn-danger" onClick={() => handleTriggerDelete(selectedShop)} title="Delete / Deactivate Shop">
                      <Trash2 size={14} style={{ marginRight: '6px' }} />
                      Delete Shop
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Grid specifications */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
              <div>
                <h4 style={{ margin: '0 0 10px 0', fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Contact Information</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <User size={14} color="var(--text-muted)" />
                    <span>{selectedShop.contact_person || 'No contact person specified'}</span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <Phone size={14} color="var(--text-muted)" />
                    <span>{selectedShop.phone || 'No phone number'}</span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <Mail size={14} color="var(--text-muted)" />
                    <span>{selectedShop.email || 'No email address'}</span>
                  </div>
                </div>
              </div>

              <div>
                <h4 style={{ margin: '0 0 10px 0', fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Delivery & Location Details</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
                    <MapPin size={14} color="var(--text-muted)" style={{ marginTop: '2px', flexShrink: 0 }} />
                    <div>
                      <div>{selectedShop.address || 'No address specified'}</div>
                      <div style={{ color: 'var(--text-secondary)', marginTop: '2px' }}>
                        {[selectedShop.city, selectedShop.state, selectedShop.pincode].filter(Boolean).join(', ')}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Status alerts */}
            {selectedShop.status === 'INACTIVE' && (
              <div style={{
                display: 'flex',
                gap: '12px',
                backgroundColor: 'rgba(239, 68, 68, 0.05)',
                border: '1px solid rgba(239, 68, 68, 0.15)',
                padding: '16px',
                borderRadius: 'var(--radius-md)',
                alignItems: 'center',
                color: 'var(--accent-danger)'
              }}>
                <ShieldAlert size={20} />
                <span style={{ fontSize: '12px', fontWeight: '500' }}>
                  This customer shop has been marked as <strong>INACTIVE</strong>. It cannot receive new Stock Outwards dispatches, but its historical records remain fully preserved.
                </span>
              </div>
            )}
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-muted)' }}>
            <MapPin size={48} style={{ marginBottom: '12px', opacity: 0.3 }} />
            <p>Select a customer shop from the catalog listing to view its profile specifications.</p>
          </div>
        )}
      </div>

      {/* Edit / Create Form Modal */}
      {showShopModal && (
        <Modal
          title={editingShop ? 'Modify Shop Profile' : 'Register New Shop Client'}
          onClose={() => setShowShopModal(false)}
        >
          <form onSubmit={handleShopSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px', textAlign: 'left' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '16px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="shop_name">Shop Name *</label>
                <input
                  type="text"
                  id="shop_name"
                  className="form-input"
                  value={shopForm.name}
                  onChange={(e) => setShopForm({ ...shopForm, name: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="shop_code">Shop Code *</label>
                <input
                  type="text"
                  id="shop_code"
                  className="form-input"
                  placeholder="e.g. AP-01"
                  value={shopForm.code}
                  onChange={(e) => setShopForm({ ...shopForm, code: e.target.value })}
                  required
                  disabled={editingShop} // Don't allow code updates to protect references
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="shop_contact">Contact Person</label>
                <input
                  type="text"
                  id="shop_contact"
                  className="form-input"
                  value={shopForm.contact_person}
                  onChange={(e) => setShopForm({ ...shopForm, contact_person: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="shop_status">Status</label>
                <select
                  id="shop_status"
                  className="form-input"
                  value={shopForm.status}
                  onChange={(e) => setShopForm({ ...shopForm, status: e.target.value })}
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="shop_phone">Contact Phone</label>
                <input
                  type="text"
                  id="shop_phone"
                  className="form-input"
                  value={shopForm.phone}
                  onChange={(e) => setShopForm({ ...shopForm, phone: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="shop_email">Contact Email</label>
                <input
                  type="email"
                  id="shop_email"
                  className="form-input"
                  value={shopForm.email}
                  onChange={(e) => setShopForm({ ...shopForm, email: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="shop_address">Street Address</label>
              <input
                type="text"
                id="shop_address"
                className="form-input"
                value={shopForm.address}
                onChange={(e) => setShopForm({ ...shopForm, address: e.target.value })}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 0.8fr', gap: '16px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="shop_city">City</label>
                <input
                  type="text"
                  id="shop_city"
                  className="form-input"
                  value={shopForm.city}
                  onChange={(e) => setShopForm({ ...shopForm, city: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="shop_state">State</label>
                <input
                  type="text"
                  id="shop_state"
                  className="form-input"
                  value={shopForm.state}
                  onChange={(e) => setShopForm({ ...shopForm, state: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="shop_pincode">Pincode</label>
                <input
                  type="text"
                  id="shop_pincode"
                  className="form-input"
                  value={shopForm.pincode}
                  onChange={(e) => setShopForm({ ...shopForm, pincode: e.target.value })}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
              <button type="button" className="btn" onClick={() => setShowShopModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save Shop</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete / Deactivate Confirmation Modal */}
      {showDeleteConfirm && shopToDelete && (
        <Modal
          title="Delete Shop?"
          onClose={() => setShowDeleteConfirm(false)}
          maxWidth="400px"
        >
          <div style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <div style={{ display: 'flex', gap: '12px', color: 'var(--accent-danger)' }}>
              <ShieldAlert size={24} style={{ flexShrink: 0 }} />
              <div style={{ fontSize: '13px', fontWeight: '700' }}>Confirm Deletion / Deactivation</div>
            </div>
            
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0, lineHeight: '1.5' }}>
              Shop: <strong>{shopToDelete.name}</strong>
            </p>

            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0, lineHeight: '1.5' }}>
              This shop may have historical transactions. Deleting/deactivating it will not remove transaction history, orders, audit history, or inventory logs. If no transactions exist, it will be permanently deleted; otherwise, its status will be safely set to <strong>INACTIVE</strong>.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '6px' }}>
              <button className="btn" onClick={() => setShowDeleteConfirm(false)}>Cancel</button>
              <button className="btn btn-danger" onClick={handleConfirmDelete}>Confirm</button>
            </div>
          </div>
        </Modal>
      )}

    </div>
  );
}
