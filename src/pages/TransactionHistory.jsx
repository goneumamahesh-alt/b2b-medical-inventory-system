import React, { useState, useEffect, useContext, useRef } from 'react';
import { Search, RefreshCw, FileText, Download, ArrowUpRight, ArrowDownLeft, Activity, MapPin } from 'lucide-react';
import { AppContext } from '../App';
import { db } from '../services/supabase';
import { jsPDF } from 'jspdf';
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

export default function TransactionHistory() {
  const { showToast } = useContext(AppContext);
  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState([]);
  
  // Search & Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');

  // Geolocation Map modal
  const [mapModalTx, setMapModalTx] = useState(null);
  const historyMapInstanceRef = useRef(null);

  const cleanupHistoryMiniMap = () => {
    if (historyMapInstanceRef.current) {
      historyMapInstanceRef.current.remove();
      historyMapInstanceRef.current = null;
    }
  };

  const handleShowMapModal = async (tx) => {
    setMapModalTx(tx);
    try {
      const L = await loadLeafletAssets();
      setTimeout(() => {
        const container = document.getElementById('history-map-container');
        if (!container) return;

        const map = L.map(container, {
          zoomControl: true,
          attributionControl: false
        }).setView([parseFloat(tx.latitude), parseFloat(tx.longitude)], 14);

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);

        const defaultIcon = L.icon({
          iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
          iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
          shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
          iconSize: [25, 41],
          iconAnchor: [12, 41]
        });

        L.marker([parseFloat(tx.latitude), parseFloat(tx.longitude)], { icon: defaultIcon })
          .addTo(map)
          .bindPopup(`📍 Transaction Location (Accuracy: ${Math.round(tx.location_accuracy || 0)}m)`)
          .openPopup();

        historyMapInstanceRef.current = map;
      }, 200);
    } catch (err) {
      console.error('Failed to load Leaflet for history popup:', err);
    }
  };

  useEffect(() => {
    fetchTransactions();
    return () => {
      if (historyMapInstanceRef.current) {
        historyMapInstanceRef.current.remove();
      }
    };
  }, []);

  const fetchTransactions = async () => {
    try {
      setLoading(true);
      const data = await db.getTransactions();
      setTransactions(data);
    } catch (e) {
      showToast('Failed to load transaction history: ' + e.message, 'danger');
    } finally {
      setLoading(false);
    }
  };

  // 1. Export CSV
  const exportCsv = () => {
    if (filteredTx.length === 0) {
      showToast('No records available to export.', 'warning');
      return;
    }

    try {
      const headers = ['Timestamp', 'Product Name', 'SKU', 'Transaction Type', 'Quantity', 'Notes'];
      const rows = filteredTx.map(tx => [
        new Date(tx.timestamp).toLocaleString(),
        tx.products?.product_name || 'Deleted Product',
        tx.products?.sku || '',
        tx.transaction_type,
        tx.quantity,
        tx.notes || ''
      ]);

      const csvContent = [
        headers.join(','), 
        ...rows.map(e => e.map(val => `"${val.toString().replace(/"/g, '""')}"`).join(','))
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `medagency_transactions_${Date.now()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      
      showToast('Transaction log exported to CSV.', 'success');
    } catch (err) {
      showToast('Failed to export CSV: ' + err.message, 'danger');
    }
  };

  // 2. Export PDF Report
  const exportPdf = () => {
    if (filteredTx.length === 0) {
      showToast('No records available to export.', 'warning');
      return;
    }

    try {
      const doc = new jsPDF();
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(16);
      doc.text("MedAgency - Operations Report", 14, 20);
      
      doc.setFontSize(10);
      doc.setFont("Helvetica", "normal");
      doc.text(`Generated on: ${new Date().toLocaleString()}`, 14, 26);
      doc.text(`Filter Type: ${typeFilter}`, 14, 30);
      doc.text(`Export Count: ${filteredTx.length} items`, 14, 34);

      let y = 46;
      doc.setFont("Helvetica", "bold");
      doc.text("Date / Time", 14, y);
      doc.text("Product Details (SKU)", 54, y);
      doc.text("Type", 120, y);
      doc.text("Quantity", 145, y);
      doc.text("Notes", 168, y);
      
      doc.setDrawColor(229, 231, 235);
      doc.line(14, y + 2, 196, y + 2);
      y += 8;

      doc.setFont("Helvetica", "normal");
      filteredTx.forEach((tx) => {
        if (y > 280) {
          doc.addPage();
          y = 20;
        }

        const dateStr = new Date(tx.timestamp).toLocaleDateString() + ' ' + new Date(tx.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const nameStr = `${tx.products?.product_name || 'Deleted'} (${tx.products?.sku || ''})`;
        
        doc.text(dateStr, 14, y);
        // Truncate name safety check
        doc.text(nameStr.length > 32 ? nameStr.substring(0, 30) + '...' : nameStr, 54, y);
        doc.text(tx.transaction_type, 120, y);
        doc.text(tx.quantity.toString(), 145, y);
        
        const noteStr = tx.notes || '--';
        doc.text(noteStr.length > 18 ? noteStr.substring(0, 16) + '...' : noteStr, 168, y);
        
        y += 7;
      });

      doc.save(`medagency_transactions_${Date.now()}.pdf`);
      showToast('Transaction report exported to PDF.', 'success');
    } catch (err) {
      showToast('Failed to generate PDF: ' + err.message, 'danger');
    }
  };

  // Filter Log Results
  const filteredTx = transactions.filter((tx) => {
    const p = tx.products || {};
    const query = search.toLowerCase();
    
    const matchesSearch = 
      (p.product_name || '').toLowerCase().includes(query) ||
      (p.sku || '').toLowerCase().includes(query);
      
    const matchesType = typeFilter === 'ALL' || tx.transaction_type === typeFilter;

    return matchesSearch && matchesType;
  });

  return (
    <div>
      {/* Filters and Actions Bar */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '16px',
        marginBottom: '24px'
      }}>
        
        <div style={{ display: 'flex', gap: '12px', flexGrow: 1, maxWidth: '500px' }}>
          <div style={{ position: 'relative', flexGrow: 1 }}>
            <input
              type="text"
              className="form-input"
              placeholder="Filter by Product Name or SKU..."
              style={{ paddingLeft: '40px' }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '14px', top: '14px' }} />
          </div>

          <div style={{ position: 'relative', width: '150px' }}>
            <select
              className="form-input"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="ALL">All Actions</option>
              <option value="STOCK IN">Stock IN</option>
              <option value="STOCK OUT">Stock OUT</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="btn" onClick={exportCsv} title="Export CSV log file">
            <Download size={14} style={{ marginRight: '6px' }} />
            CSV
          </button>
          <button className="btn" onClick={exportPdf} title="Export printable PDF Report">
            <FileText size={14} style={{ marginRight: '6px' }} />
            PDF Report
          </button>
          <button className="btn btn-primary" onClick={fetchTransactions}>
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* Transactions Table Log */}
      {loading ? (
        <div style={{ height: '35vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center' }}>
            <Activity className="sidebar-logo" style={{ animation: 'spin 1.5s linear infinite', marginBottom: '12px' }} />
            <p style={{ color: '#4b5563', fontSize: '14px' }}>Loading History Logs...</p>
          </div>
        </div>
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date / Time</th>
                <th>Product Description</th>
                <th>SKU</th>
                <th>Warehouse</th>
                <th>Operation</th>
                <th>Quantity</th>
                <th>Location</th>
                <th>Operator Notes</th>
              </tr>
            </thead>
            <tbody>
              {filteredTx.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '32px' }}>
                    No stock movements match filter settings.
                  </td>
                </tr>
              ) : (
                filteredTx.map((tx) => (
                  <tr key={tx.id}>
                    <td style={{ fontSize: '13px' }}>
                      {new Date(tx.timestamp).toLocaleString('en-US', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </td>
                    <td style={{ fontWeight: '600', color: 'var(--text-primary)' }}>
                      {tx.products?.product_name || 'Deleted Product'}
                    </td>
                    <td style={{ fontFamily: 'monospace' }}>{tx.products?.sku || '--'}</td>
                    <td style={{ fontSize: '13px' }}>
                      {tx.warehouses?.warehouse_name || '--'}
                    </td>
                    <td>
                      <span className={`badge ${tx.transaction_type === 'STOCK IN' ? 'badge-success' : 'badge-danger'}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        {tx.transaction_type === 'STOCK IN' ? <ArrowUpRight size={10} /> : <ArrowDownLeft size={10} />}
                        {tx.transaction_type}
                      </span>
                    </td>
                    <td style={{ fontWeight: '700', fontSize: '15px' }}>
                      {tx.transaction_type === 'STOCK IN' ? '+' : '-'}{tx.quantity}
                    </td>
                    <td>
                      {tx.latitude && tx.longitude ? (
                        <button
                          className="btn-link"
                          onClick={() => handleShowMapModal(tx)}
                          style={{
                            border: 'none',
                            background: 'none',
                            cursor: 'pointer',
                            color: 'var(--accent-primary)',
                            fontWeight: '600',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: 0
                          }}
                        >
                          <MapPin size={12} />
                          <span>Show Map</span>
                        </button>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>Location not captured</span>
                      )}
                    </td>
                    <td style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      {tx.notes || '--'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Geolocation Map Modal Popup */}
      {mapModalTx && (
        <Modal title="Transaction Geolocation" onClose={() => { setMapModalTx(null); cleanupHistoryMiniMap(); }}>
          <div style={{ padding: '4px' }}>
            <div style={{ marginBottom: '14px', fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
              <div><strong>Product:</strong> {mapModalTx.products?.product_name} ({mapModalTx.products?.sku})</div>
              <div><strong>Action:</strong> {mapModalTx.transaction_type} of {mapModalTx.quantity} units</div>
              <div><strong>Warehouse Point:</strong> {mapModalTx.warehouses?.warehouse_name || 'N/A'}</div>
              <div><strong>Recorded At:</strong> {new Date(mapModalTx.timestamp).toLocaleString()}</div>
              {mapModalTx.location_accuracy && (
                <div><strong>GPS Accuracy:</strong> {Math.round(mapModalTx.location_accuracy)} meters</div>
              )}
            </div>
            
            {/* OSM Map Container */}
            <div 
              id="history-map-container" 
              style={{ height: '300px', width: '100%', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', position: 'relative', overflow: 'hidden' }}
            ></div>
          </div>
        </Modal>
      )}

    </div>
  );
}
