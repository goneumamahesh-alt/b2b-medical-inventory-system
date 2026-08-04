import React, { useState, useEffect, useContext } from 'react';
import { RefreshCw, FileText, Download, BarChart2, Calendar, Clipboard, ShieldAlert, CheckCircle, Bell } from 'lucide-react';
import { AppContext } from '../App';
import { db } from '../services/supabase';
import { jsPDF } from 'jspdf';

export default function ReportsAnalytics() {
  const { showToast } = useContext(AppContext);
  const [loading, setLoading] = useState(true);
  
  // Data State
  const [products, setProducts] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [dispatchOrders, setDispatchOrders] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);

  // Active Tab: 'analytics', 'expiry', 'audit', 'export'
  const [activeTab, setActiveTab] = useState('analytics');

  // Export State
  const [reportType, setReportType] = useState('inventory'); // 'inventory', 'transactions', 'expiry', 'suppliers', 'customers'
  
  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const prods = await db.getProducts();
      const inv = await db.getInventory();
      const txs = await db.getTransactions();
      const supps = await db.getSuppliers();
      const custs = await db.getCustomers();
      const pos = await db.getPurchaseOrders();
      const dos = await db.getDispatchOrders();
      const notifs = await db.getNotifications();
      const audits = await db.getAuditLogs();

      setProducts(prods);
      setInventory(inv);
      setTransactions(txs);
      setSuppliers(supps);
      setCustomers(custs);
      setPurchaseOrders(pos);
      setDispatchOrders(dos);
      setNotifications(notifs);
      setAuditLogs(audits);
    } catch (err) {
      showToast('Analytics fetch error: ' + err.message, 'danger');
    } finally {
      setLoading(false);
    }
  };

  const handleMarkRead = async (id) => {
    try {
      await db.markNotificationRead(id);
      showToast('Notification cleared.', 'success');
      fetchData();
    } catch (err) {
      showToast('Failed to dismiss alert: ' + err.message, 'danger');
    }
  };

  const handleClearAllNotifs = async () => {
    try {
      await db.clearAllNotifications();
      showToast('Notifications drawer cleared.', 'success');
      fetchData();
    } catch (err) {
      showToast('Failed to clear alerts: ' + err.message, 'danger');
    }
  };

  // Expiry date range checker helper
  const getExpiryDaysRemaining = (expDateStr) => {
    if (!expDateStr) return 9999;
    const diffTime = new Date(expDateStr) - new Date();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  };

  const expiredProducts = products.filter(p => getExpiryDaysRemaining(p.expiry_date) <= 0);
  const expiring30 = products.filter(p => {
    const days = getExpiryDaysRemaining(p.expiry_date);
    return days > 0 && days <= 30;
  });
  const expiring60 = products.filter(p => {
    const days = getExpiryDaysRemaining(p.expiry_date);
    return days > 30 && days <= 60;
  });
  const expiring90 = products.filter(p => {
    const days = getExpiryDaysRemaining(p.expiry_date);
    return days > 60 && days <= 90;
  });

  // Analytics Computations
  const totalInventoryValue = inventory.reduce((acc, item) => {
    const cost = item.products?.purchase_price || 0;
    return acc + (cost * item.current_stock);
  }, 0);

  // Category wise stock counts
  const categoryChartData = products.reduce((acc, p) => {
    const stock = inventory.find(i => i.product_id === p.id)?.current_stock || 0;
    const cat = p.category || 'Unclassified';
    acc[cat] = (acc[cat] || 0) + stock;
    return acc;
  }, {});

  // Top products by transaction volume
  const productMovementData = products.map(p => {
    const txCount = transactions.filter(t => t.product_id === p.id).reduce((acc, t) => acc + t.quantity, 0);
    return { name: p.product_name, sku: p.sku, volume: txCount };
  }).sort((a, b) => b.volume - a.volume).slice(0, 5);

  // CSV Exporter Utility
  const triggerCSVDownload = (headers, rows, filename) => {
    const csvContent = "data:text/csv;charset=utf-8," 
      + [headers.join(','), ...rows.map(row => row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Report dataset downloaded as CSV.', 'success');
  };

  // PDF Exporter Utility
  const triggerPDFDownload = (title, headers, rows, filename) => {
    const doc = new jsPDF();
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(title, 14, 20);
    
    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`MedAgency Enterprise Reporting System | Generated: ${new Date().toLocaleString()}`, 14, 26);
    doc.line(14, 28, 196, 28);
    
    let currentY = 36;
    doc.setFont('Helvetica', 'bold');
    headers.forEach((h, i) => {
      doc.text(h, 14 + (i * 30), currentY);
    });
    doc.line(14, currentY + 2, 196, currentY + 2);
    currentY += 8;
    
    doc.setFont('Helvetica', 'normal');
    rows.forEach(row => {
      if (currentY > 270) {
        doc.addPage();
        currentY = 20;
      }
      row.forEach((v, i) => {
        doc.text(String(v).slice(0, 18), 14 + (i * 30), currentY);
      });
      currentY += 6;
    });
    
    doc.save(filename);
    showToast('PDF Document generated successfully.', 'success');
  };

  // Handle compilation and exports
  const handleExport = (format) => {
    try {
      let headers = [];
      let rows = [];
      let title = '';
      let filename = '';

      switch (reportType) {
        case 'inventory':
          title = 'Current Stock Inventory Audit';
          filename = `inventory_valuation_${Date.now()}.csv`;
          headers = ['SKU', 'Product Name', 'Current Stock', 'Min Safety Limit', 'Location', 'Valuation'];
          rows = inventory.map(i => [
            i.products?.sku || '--',
            i.products?.product_name || '--',
            i.current_stock,
            i.minimum_stock,
            i.warehouse_location || 'Main',
            `$${(i.current_stock * (i.products?.purchase_price || 0)).toFixed(2)}`
          ]);
          break;

        case 'transactions':
          title = 'Stock Operations Transaction History';
          filename = `stock_movements_${Date.now()}.csv`;
          headers = ['Timestamp', 'SKU', 'Type', 'Quantity', 'Reference Notes'];
          rows = transactions.map(t => [
            new Date(t.timestamp).toLocaleDateString(),
            t.products?.sku || '--',
            t.transaction_type,
            t.quantity,
            t.notes || ''
          ]);
          break;

        case 'expiry':
          title = 'Medical Batches Expiry Risk Audit';
          filename = `batch_expiry_report_${Date.now()}.csv`;
          headers = ['SKU', 'Product Name', 'Batch No', 'Expiry Date', 'Days Left', 'Stock'];
          rows = products.map(p => {
            const stock = inventory.find(i => i.product_id === p.id)?.current_stock || 0;
            const days = getExpiryDaysRemaining(p.expiry_date);
            return [
              p.sku,
              p.product_name,
              p.batch_number || 'N/A',
              p.expiry_date || 'N/A',
              days === 9999 ? 'N/A' : days <= 0 ? 'EXPIRED' : days,
              stock
            ];
          });
          break;

        case 'suppliers':
          title = 'B2B Suppliers Purchases Ledger';
          filename = `suppliers_purchases_${Date.now()}.csv`;
          headers = ['Supplier Name', 'Contact Person', 'GST No', 'Address', 'Total POs'];
          rows = suppliers.map(s => {
            const poCount = purchaseOrders.filter(po => po.supplier_id === s.id).length;
            return [
              s.supplier_name,
              s.contact_person || 'N/A',
              s.gst_number || 'N/A',
              s.address || 'N/A',
              poCount
            ];
          });
          break;

        case 'customers':
          title = 'B2B Clients Dispatch Billing Log';
          filename = `clients_dispatch_${Date.now()}.csv`;
          headers = ['Customer Name', 'Contact Person', 'Email', 'Total Invoices', 'Shipped Orders'];
          rows = customers.map(c => {
            const clientOrders = dispatchOrders.filter(doOrder => doOrder.customer_id === c.id);
            const shippedCount = clientOrders.filter(o => o.status === 'DISPATCHED').length;
            return [
              c.customer_name,
              c.contact_person || 'N/A',
              c.email || 'N/A',
              clientOrders.length,
              shippedCount
            ];
          });
          break;
      }

      if (format === 'csv') {
        triggerCSVDownload(headers, rows, filename);
      } else {
        triggerPDFDownload(title, headers, rows, filename.replace('.csv', '.pdf'));
      }
    } catch (e) {
      showToast('Export compilation failure: ' + e.message, 'danger');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', height: 'calc(100vh - 130px)' }}>
      
      {/* Sub tabs navigation header */}
      <div style={{
        display: 'flex',
        borderBottom: '1px solid var(--border-color)',
        gap: '24px',
        paddingBottom: '4px'
      }}>
        <button
          onClick={() => setActiveTab('analytics')}
          style={{
            background: 'none',
            border: 'none',
            fontSize: '14px',
            fontWeight: '600',
            color: activeTab === 'analytics' ? 'var(--accent-primary)' : 'var(--text-secondary)',
            borderBottom: activeTab === 'analytics' ? '2px solid var(--accent-primary)' : 'none',
            paddingBottom: '10px',
            cursor: 'pointer'
          }}
        >
          <BarChart2 size={16} style={{ marginRight: '6px', display: 'inline', verticalAlign: 'text-bottom' }} />
          Business Analytics
        </button>
        <button
          onClick={() => setActiveTab('expiry')}
          style={{
            background: 'none',
            border: 'none',
            fontSize: '14px',
            fontWeight: '600',
            color: activeTab === 'expiry' ? 'var(--accent-primary)' : 'var(--text-secondary)',
            borderBottom: activeTab === 'expiry' ? '2px solid var(--accent-primary)' : 'none',
            paddingBottom: '10px',
            cursor: 'pointer'
          }}
        >
          <Calendar size={16} style={{ marginRight: '6px', display: 'inline', verticalAlign: 'text-bottom' }} />
          Expiry & Safety Logs
        </button>
        <button
          onClick={() => setActiveTab('audit')}
          style={{
            background: 'none',
            border: 'none',
            fontSize: '14px',
            fontWeight: '600',
            color: activeTab === 'audit' ? 'var(--accent-primary)' : 'var(--text-secondary)',
            borderBottom: activeTab === 'audit' ? '2px solid var(--accent-primary)' : 'none',
            paddingBottom: '10px',
            cursor: 'pointer'
          }}
        >
          <Clipboard size={16} style={{ marginRight: '6px', display: 'inline', verticalAlign: 'text-bottom' }} />
          Compliance Audit Log
        </button>
        <button
          onClick={() => setActiveTab('export')}
          style={{
            background: 'none',
            border: 'none',
            fontSize: '14px',
            fontWeight: '600',
            color: activeTab === 'export' ? 'var(--accent-primary)' : 'var(--text-secondary)',
            borderBottom: activeTab === 'export' ? '2px solid var(--accent-primary)' : 'none',
            paddingBottom: '10px',
            cursor: 'pointer'
          }}
        >
          <Download size={16} style={{ marginRight: '6px', display: 'inline', verticalAlign: 'text-bottom' }} />
          Exporters & PDF Forms
        </button>
      </div>

      {loading ? (
        <div style={{ flexGrow: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <RefreshCw size={24} className="spin" color="var(--text-secondary)" />
        </div>
      ) : (
        <div style={{ flexGrow: 1, overflowY: 'auto' }}>
          
          {/* TAB 1: BUSINESS ANALYTICS */}
          {activeTab === 'analytics' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              
              {/* Cards Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
                <div className="card" style={{ padding: '20px' }}>
                  <div style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Total Inventory Assets Cost
                  </div>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '8px' }}>
                    ${totalInventoryValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>

                <div className="card" style={{ padding: '20px' }}>
                  <div style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Supplier Purchase Contracts
                  </div>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '8px' }}>
                    {purchaseOrders.length} B2B Contracts
                  </div>
                </div>

                <div className="card" style={{ padding: '20px' }}>
                  <div style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Active Invoicing Cycles
                  </div>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '8px' }}>
                    {dispatchOrders.length} Invoices Compiled
                  </div>
                </div>
              </div>

              {/* Chart analysis block */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: '20px' }}>
                
                {/* Category inventory share chart */}
                <div className="card" style={{ padding: '24px' }}>
                  <h4 style={{ fontSize: '14px', fontWeight: '700', marginBottom: '16px' }}>Category-Wise Stock Share</h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    {Object.entries(categoryChartData).map(([cat, stock]) => {
                      const maxVal = Math.max(...Object.values(categoryChartData), 1);
                      const pct = (stock / maxVal) * 100;
                      return (
                        <div key={cat} style={{ fontSize: '12px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                            <strong>{cat}</strong>
                            <span>{stock} units</span>
                          </div>
                          <div style={{ height: '8px', backgroundColor: 'var(--border-color)', borderRadius: '4px', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${pct}%`, backgroundColor: 'var(--accent-primary)', borderRadius: '4px' }}></div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Top Moving items */}
                <div className="card" style={{ padding: '24px' }}>
                  <h4 style={{ fontSize: '14px', fontWeight: '700', marginBottom: '16px' }}>Top Moving Products (Transaction Volumes)</h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    {productMovementData.map((item, idx) => {
                      const maxVol = Math.max(...productMovementData.map(i => i.volume), 1);
                      const pct = (item.volume / maxVol) * 100;
                      return (
                        <div key={idx} style={{ fontSize: '12px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                            <strong>{item.name} ({item.sku})</strong>
                            <span>{item.volume} units moved</span>
                          </div>
                          <div style={{ height: '8px', backgroundColor: 'var(--border-color)', borderRadius: '4px', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${pct}%`, backgroundColor: 'var(--accent-success)', borderRadius: '4px' }}></div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

              </div>

            </div>
          )}

          {/* TAB 2: EXPIRY & SAFETY LOGS */}
          {activeTab === 'expiry' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              
              {/* Expiry KPI grids */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px' }}>
                <div className="card" style={{ padding: '16px', borderLeft: '4px solid var(--accent-danger)' }}>
                  <div style={{ fontSize: '11px', fontWeight: '600', color: 'var(--text-muted)' }}>EXPIRED BATCHES</div>
                  <div style={{ fontSize: '20px', fontWeight: '700', color: 'var(--accent-danger)', marginTop: '4px' }}>{expiredProducts.length} Items</div>
                </div>
                <div className="card" style={{ padding: '16px', borderLeft: '4px solid #ea580c' }}>
                  <div style={{ fontSize: '11px', fontWeight: '600', color: 'var(--text-muted)' }}>EXPIRING &lt; 30 DAYS</div>
                  <div style={{ fontSize: '20px', fontWeight: '700', color: '#ea580c', marginTop: '4px' }}>{expiring30.length} Items</div>
                </div>
                <div className="card" style={{ padding: '16px', borderLeft: '4px solid #f59e0b' }}>
                  <div style={{ fontSize: '11px', fontWeight: '600', color: 'var(--text-muted)' }}>EXPIRING &lt; 60 DAYS</div>
                  <div style={{ fontSize: '20px', fontWeight: '700', color: '#f59e0b', marginTop: '4px' }}>{expiring60.length} Items</div>
                </div>
                <div className="card" style={{ padding: '16px', borderLeft: '4px solid var(--accent-primary)' }}>
                  <div style={{ fontSize: '11px', fontWeight: '600', color: 'var(--text-muted)' }}>EXPIRING &lt; 90 DAYS</div>
                  <div style={{ fontSize: '20px', fontWeight: '700', color: 'var(--accent-primary)', marginTop: '4px' }}>{expiring90.length} Items</div>
                </div>
              </div>

              {/* Critical Alerts Drawer list */}
              <div className="card" style={{ padding: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                  <h3 style={{ fontSize: '15px', fontWeight: '700' }}>System Safety Logs & Notifications</h3>
                  <button className="btn" onClick={handleClearAllNotifs} style={{ fontSize: '12px' }}>Clear All</button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {notifications.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)', fontSize: '13px' }}>
                      <CheckCircle size={24} color="var(--accent-success)" style={{ marginBottom: '8px', display: 'block', margin: '0 auto' }} />
                      No safety warnings or threshold violations logged.
                    </div>
                  ) : (
                    notifications.map((notif) => (
                      <div
                        key={notif.id}
                        style={{
                          padding: '14px',
                          borderRadius: 'var(--radius-md)',
                          border: '1px solid var(--border-color)',
                          backgroundColor: notif.read_status ? 'white' : 'rgba(239, 68, 68, 0.03)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', gap: '12px', alignItems: 'start' }}>
                          <Bell size={16} color={notif.type.includes('STOCK') ? 'var(--accent-danger)' : 'var(--accent-primary)'} style={{ marginTop: '2px' }} />
                          <div style={{ fontSize: '13px' }}>
                            <strong style={{ color: 'var(--text-primary)' }}>{notif.title}</strong>
                            <p style={{ color: 'var(--text-secondary)', margin: '2px 0 0 0' }}>{notif.message}</p>
                          </div>
                        </div>

                        {!notif.read_status && (
                          <button className="btn btn-primary" onClick={() => handleMarkRead(notif.id)} style={{ padding: '4px 10px', fontSize: '11px', backgroundColor: 'var(--accent-primary)', border: 'none' }}>
                            Acknowledge
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

            </div>
          )}

          {/* TAB 3: COMPLIANCE AUDIT LOG */}
          {activeTab === 'audit' && (
            <div className="card" style={{ padding: '24px' }}>
              <div style={{ marginBottom: '16px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: '700' }}>Compliance Audit Trail</h3>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  Automatic recording of all record insertions and updates inside inventory and operations tables.
                </p>
              </div>

              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Time Logged</th>
                      <th>Action</th>
                      <th>Database Table</th>
                      <th>Record ID</th>
                      <th>Value Modifications</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                          No audit log rows processed.
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td style={{ fontSize: '12px' }}>{new Date(log.timestamp).toLocaleString()}</td>
                          <td>
                            <span className={`badge badge-${log.action_type === 'INSERT' ? 'success' : log.action_type === 'UPDATE' ? 'primary' : 'danger'}`}>
                              {log.action_type}
                            </span>
                          </td>
                          <td style={{ fontWeight: '500', fontSize: '12px' }}>{log.table_name}</td>
                          <td style={{ fontFamily: 'monospace', fontSize: '11px' }}>{log.record_id?.slice(0, 8)}...</td>
                          <td style={{ fontSize: '11px', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {log.new_values || log.old_values || '--'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: EXPORTERS & PDF FORMS */}
          {activeTab === 'export' && (
            <div className="card" style={{ padding: '28px', maxWidth: '600px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
              
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: '700' }}>Enterprise Document Compiler</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Generate and download printable PDF forms and audit spreadsheets compatible with modern database applications.
                </p>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="rep_type">Select Report Type</label>
                <select
                  id="rep_type"
                  className="form-input"
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value)}
                >
                  <option value="inventory">Inventory Stock Valuation Report</option>
                  <option value="transactions">Stock Movements & Transaction Audit</option>
                  <option value="expiry">Medical Expiry Risk & Shelf Limits</option>
                  <option value="suppliers">B2B Suppliers Ledger & Contract Counts</option>
                  <option value="customers">B2B Customers Invoicing Ledger</option>
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginTop: '10px' }}>
                <button
                  className="btn"
                  onClick={() => handleExport('csv')}
                  style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '14px', gap: '8px' }}
                >
                  <Download size={16} />
                  Download CSV Spreadsheet
                </button>

                <button
                  className="btn btn-primary"
                  onClick={() => handleExport('pdf')}
                  style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '14px', gap: '8px' }}
                >
                  <FileText size={16} />
                  Download PDF Report Document
                </button>
              </div>

            </div>
          )}

        </div>
      )}

    </div>
  );
}
