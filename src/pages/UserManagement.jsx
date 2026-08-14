import React, { useState, useEffect, useContext } from 'react';
import { Search, Plus, ShieldCheck, Mail, ShieldAlert, Trash2, Shield, UserPlus, RefreshCw } from 'lucide-react';
import { AppContext } from '../App';
import { auth } from '../services/supabase';
import Modal from '../components/Modal';

export default function UserManagement() {
  const { showToast, userRole, supabaseCreds } = useContext(AppContext);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Form State
  const [newUser, setNewUser] = useState({
    email: '',
    password: '',
    role: 'STAFF'
  });

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const data = await auth.getUsers();
      setUsers(data);
    } catch (err) {
      showToast('Failed to load users: ' + err.message, 'danger');
    } finally {
      setLoading(false);
    }
  };

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    if (!newUser.email.trim() || !newUser.password.trim()) {
      showToast('Email and Password are required.', 'danger');
      return;
    }
    if (newUser.password.length < 6) {
      showToast('Password must be at least 6 characters.', 'danger');
      return;
    }

    setSubmitting(true);
    try {
      const orgId = users.length > 0 ? users[0].organization_id : 'd0000000-0000-0000-0000-000000000000';
      
      const res = await fetch('/api/admin/create-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: newUser.email.trim(),
          password: newUser.password,
          role: newUser.role,
          orgId
        })
      });
      const data = await res.json();

      if (res.ok) {
        showToast(`User account created and role ${newUser.role} assigned.`, 'success');
        setShowAddModal(false);
        setNewUser({ email: '', password: '', role: 'STAFF' });
        fetchUsers();
      } else {
        showToast(data.error || 'Failed to provision user account.', 'danger');
      }
    } catch (err) {
      showToast('Network error: ' + err.message, 'danger');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (userId, newRole) => {
    try {
      await auth.updateUserRole(userId, newRole);
      showToast('User authorization role updated.', 'success');
      fetchUsers();
    } catch (err) {
      showToast('Failed to change role: ' + err.message, 'danger');
    }
  };

  const handleDeleteUser = async (userId) => {
    if (window.confirm('Are you sure you want to remove this user from the organization? This will block their login access immediately.')) {
      try {
        await auth.deleteUser(userId);
        showToast('User account successfully removed.', 'success');
        fetchUsers();
      } catch (err) {
        showToast('Failed to remove user: ' + err.message, 'danger');
      }
    }
  };

  const filteredUsers = users.filter(u => 
    u.email.toLowerCase().includes(search.toLowerCase()) ||
    u.role.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '24px', textAlign: 'left' }}>
      
      {/* Title Header area */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <span style={{ fontSize: '11px', color: 'var(--accent-primary)', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Access Control</span>
          <h2 style={{ margin: '4px 0 0 0', fontSize: '20px', fontWeight: '800' }}>User Access Management</h2>
        </div>
        
        {userRole === 'ADMIN' && (
          <button className="btn btn-primary" onClick={() => setShowAddModal(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <UserPlus size={16} />
            Add User Account
          </button>
        )}
      </div>

      {/* Main card */}
      <div className="card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        
        {/* Search tool */}
        <div style={{ position: 'relative' }}>
          <input
            type="text"
            className="form-input"
            style={{ paddingLeft: '32px' }}
            placeholder="Search users by email or role..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Search size={14} color="var(--text-muted)" style={{ position: 'absolute', left: '10px', top: '15px' }} />
        </div>

        {/* Users table */}
        <div className="table-container" style={{ margin: 0, border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Email Address</th>
                <th>Assigned Role</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="3" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-secondary)' }}>
                    <RefreshCw className="spin" size={20} style={{ animation: 'spin 1.5s linear infinite', marginBottom: '8px', display: 'inline' }} />
                    <div>Loading accounts...</div>
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan="3" style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                    No users matching criteria.
                  </td>
                </tr>
              ) : (
                filteredUsers.map(u => (
                  <tr key={u.id}>
                    <td style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '14px 16px' }}>
                      <div style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '50%',
                        backgroundColor: '#f3f4f6',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--text-secondary)',
                        fontWeight: '700',
                        fontSize: '13px'
                      }}>
                        {u.email[0].toUpperCase()}
                      </div>
                      <div>
                        <div style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{u.email}</div>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>UUID: {u.id}</div>
                      </div>
                    </td>
                    <td>
                      {userRole === 'ADMIN' ? (
                        <select
                          className="form-input"
                          style={{ padding: '4px 8px', fontSize: '12px', width: '130px' }}
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value)}
                        >
                          <option value="ADMIN">ADMIN</option>
                          <option value="MANAGER">MANAGER</option>
                          <option value="STAFF">STAFF</option>
                        </select>
                      ) : (
                        <span style={{
                          fontSize: '11px',
                          fontWeight: 'bold',
                          padding: '4px 8px',
                          borderRadius: '4px',
                          backgroundColor: u.role === 'ADMIN' ? 'rgba(37, 99, 235, 0.08)' : u.role === 'MANAGER' ? 'rgba(16, 185, 129, 0.08)' : '#f3f4f6',
                          color: u.role === 'ADMIN' ? 'var(--accent-primary)' : u.role === 'MANAGER' ? 'var(--accent-success)' : '#4b5563'
                        }}>
                          {u.role}
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', padding: '14px 16px' }}>
                      {userRole === 'ADMIN' && u.id !== auth.currentUser?.id ? (
                        <button className="btn btn-danger" onClick={() => handleDeleteUser(u.id)} title="Remove User account" style={{ padding: '6px' }}>
                          <Trash2 size={14} />
                        </button>
                      ) : (
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>--</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

      </div>

      {/* Add User Modal */}
      {showAddModal && (
        <Modal
          title="Create New Team Account"
          onClose={() => setShowAddModal(false)}
        >
          <form onSubmit={handleAddSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px', textAlign: 'left' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="new_email">Email Address *</label>
              <input
                type="email"
                id="new_email"
                className="form-input"
                placeholder="name@company.com"
                value={newUser.email}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="new_password">Password *</label>
              <input
                type="password"
                id="new_password"
                className="form-input"
                placeholder="••••••"
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="new_role">Access Role *</label>
              <select
                id="new_role"
                className="form-input"
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
              >
                <option value="STAFF">STAFF (QR camera scanning / stock inward & outward)</option>
                <option value="MANAGER">MANAGER (Products repository control & reports)</option>
                <option value="ADMIN">ADMIN (Full organization settings & deletions)</option>
              </select>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
              <button type="button" className="btn" onClick={() => setShowAddModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Creating...' : 'Create Account'}
              </button>
            </div>
          </form>
        </Modal>
      )}

    </div>
  );
}
