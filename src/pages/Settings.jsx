import React, { useState, useEffect, useContext } from 'react';
import { ShieldCheck, Map, Settings as SettingsIcon, AlertCircle, Save } from 'lucide-react';
import { AppContext } from '../App';

export default function Settings() {
  const { showToast } = useContext(AppContext);
  const [preferences, setPreferences] = useState({
    stockIn: false,
    stockOut: false,
    transfer: false
  });

  // Load preferences from localStorage on mount
  useEffect(() => {
    setPreferences({
      stockIn: localStorage.getItem('meditrack_location_stock_in') === 'true',
      stockOut: localStorage.getItem('meditrack_location_stock_out') === 'true',
      transfer: localStorage.getItem('meditrack_location_transfer') === 'true'
    });
  }, []);

  const handleToggle = (key) => {
    setPreferences(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const handleSave = () => {
    localStorage.setItem('meditrack_location_stock_in', preferences.stockIn);
    localStorage.setItem('meditrack_location_stock_out', preferences.stockOut);
    localStorage.setItem('meditrack_location_transfer', preferences.transfer);
    showToast('Location preferences saved successfully.', 'success');
  };

  return (
    <div style={{ maxWidth: '640px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Privacy Notice Alert Panel */}
      <div style={{
        display: 'flex',
        gap: '16px',
        backgroundColor: 'rgba(37, 99, 235, 0.04)',
        border: '1px solid rgba(37, 99, 235, 0.15)',
        borderRadius: 'var(--radius-md)',
        padding: '20px',
        alignItems: 'flex-start'
      }}>
        <ShieldCheck size={28} color="var(--accent-primary)" style={{ flexShrink: 0, marginTop: '2px' }} />
        <div>
          <h4 style={{ margin: '0 0 6px 0', fontSize: '14px', fontWeight: '700', color: 'var(--text-primary)' }}>
            Privacy and Geolocation Security
          </h4>
          <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
            MediTrack AI captures location coordinates <strong>only</strong> on-demand during active inventory confirmations. 
            This application does <strong>not</strong> track background usage, employee routes, or continuous device GPS movements. 
            GPS triggers require explicit browser confirmations and are stored securely with auditing transactions.
          </p>
        </div>
      </div>

      {/* Main Settings Card */}
      <div className="card" style={{ padding: '28px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', borderBottom: '1px solid var(--border-color)', paddingBottom: '14px' }}>
          <SettingsIcon size={18} color="var(--text-secondary)" />
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700' }}>Location Preferences</h3>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          
          {/* Preference 1: Stock In */}
          <label style={{ display: 'flex', gap: '14px', cursor: 'pointer', alignItems: 'flex-start' }}>
            <input
              type="checkbox"
              style={{ marginTop: '4px', width: '16px', height: '16px', accentColor: 'var(--accent-primary)' }}
              checked={preferences.stockIn}
              onChange={() => handleToggle('stockIn')}
            />
            <div>
              <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-primary)', display: 'block' }}>
                Capture location during Stock Inward adjustments
              </span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                Prompts users for browser GPS permission before checking new batches into warehouses.
              </span>
            </div>
          </label>

          {/* Preference 2: Stock Out */}
          <label style={{ display: 'flex', gap: '14px', cursor: 'pointer', alignItems: 'flex-start' }}>
            <input
              type="checkbox"
              style={{ marginTop: '4px', width: '16px', height: '16px', accentColor: 'var(--accent-primary)' }}
              checked={preferences.stockOut}
              onChange={() => handleToggle('stockOut')}
            />
            <div>
              <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-primary)', display: 'block' }}>
                Capture location during Stock Outward deductions
              </span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                Records coordinates whenever batches are dispatched, shipped, or manually adjusted.
              </span>
            </div>
          </label>

          {/* Preference 3: Warehouse Transfer */}
          <label style={{ display: 'flex', gap: '14px', cursor: 'pointer', alignItems: 'flex-start' }}>
            <input
              type="checkbox"
              style={{ marginTop: '4px', width: '16px', height: '16px', accentColor: 'var(--accent-primary)' }}
              checked={preferences.transfer}
              onChange={() => handleToggle('transfer')}
            />
            <div>
              <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-primary)', display: 'block' }}>
                Capture location during Warehouse Transfers
              </span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                Audits geolocation coordinates of users shifting products from a source storage point to a destination.
              </span>
            </div>
          </label>

        </div>

        <button 
          className="btn btn-primary" 
          onClick={handleSave}
          style={{ alignSelf: 'flex-start', marginTop: '10px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
        >
          <Save size={14} />
          Save Preferences
        </button>
      </div>

      {/* Accuracy Helper Panel */}
      <div style={{
        backgroundColor: '#fff',
        border: '1px solid var(--border-color)',
        borderRadius: 'var(--radius-md)',
        padding: '16px',
        display: 'flex',
        gap: '12px',
        alignItems: 'center'
      }}>
        <AlertCircle size={18} color="var(--text-muted)" style={{ flexShrink: 0 }} />
        <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
          <strong>Note:</strong> MediTrack AI tracks accuracy parameters. If browser location services are blocked, users can bypass geolocation prompts to complete critical movements.
        </span>
      </div>

    </div>
  );
}
