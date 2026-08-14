import React, { useState, useEffect, useContext } from 'react';
import { RefreshCw, FileText, Download, BarChart2, Calendar, Clipboard, ShieldAlert, CheckCircle, Bell, Sparkles, XCircle } from 'lucide-react';
import { AppContext } from '../App';
import { db } from '../services/supabase';
import { jsPDF } from 'jspdf';
import Modal from '../components/Modal';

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
  const [batches, setBatches] = useState([]);

  // Active Tab: 'analytics', 'expiry', 'audit', 'export', 'ai-forecasting'
  const [activeTab, setActiveTab] = useState('analytics');

  // Export State
  const [reportType, setReportType] = useState('inventory'); // 'inventory', 'transactions', 'expiry', 'suppliers', 'customers'

  // AI Reorder PO Modal state
  const [showAiPoModal, setShowAiPoModal] = useState(false);
  const [aiPoProduct, setAiPoProduct] = useState(null);
  const [aiPoQty, setAiPoQty] = useState('');
  const [aiPoSupplierId, setAiPoSupplierId] = useState('');
  const [aiPoCost, setAiPoCost] = useState('');
  const [aiPoNotes, setAiPoNotes] = useState('');
  
  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [prods, inv, txs, supps, custs, pos, dos, notifs, audits, bts] = await Promise.all([
        db.getProducts(),
        db.getInventory(),
        db.getTransactions(),
        db.getSuppliers(),
        db.getCustomers(),
        db.getPurchaseOrders(),
        db.getDispatchOrders(),
        db.getNotifications(),
        db.getAuditLogs(),
        db.getAllBatches()
      ]);

      setProducts(prods);
      setInventory(inv);
      setTransactions(txs);
      setSuppliers(supps);
      setCustomers(custs);
      setPurchaseOrders(pos);
      setDispatchOrders(dos);
      setNotifications(notifs);
      setAuditLogs(audits);
      setBatches(bts);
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

  const calculateAiInsights = () => {
    const stockOutTx = transactions.filter(t => t.transaction_type === 'STOCK OUT');
    
    return products.map(p => {
      const invItem = inventory.find(i => i.product_id === p.id);
      const currentStock = invItem ? invItem.current_stock : 0;
      const minStock = invItem ? invItem.minimum_stock : 10;
      
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      
      const productTxs = stockOutTx.filter(t => 
        t.product_id === p.id && 
        new Date(t.timestamp || t.created_at) >= thirtyDaysAgo
      );
      
      const totalOutQty = productTxs.reduce((sum, t) => sum + Math.abs(t.quantity), 0);
      const dailyVelocity = totalOutQty / 30;
      const daysRemaining = dailyVelocity > 0 ? (currentStock / dailyVelocity) : 9999;
      
      const leadTimeDays = 7;
      const reorderPoint = (dailyVelocity * leadTimeDays) + minStock;
      const targetStockLevel = (dailyVelocity * 30) + minStock;
      const recommendedQty = Math.max(0, Math.ceil(targetStockLevel - currentStock));
      
      let priority = 'LOW';
      if (daysRemaining <= 7) priority = 'CRITICAL';
      else if (daysRemaining <= 15) priority = 'MEDIUM';
      
      let stdDev = 0.0;
      if (productTxs.length > 1) {
        const mean = totalOutQty / productTxs.length;
        const variance = productTxs.reduce((sum, t) => sum + Math.pow(t.quantity - mean, 2), 0) / (productTxs.length - 1);
        stdDev = Math.sqrt(variance);
      }

      return {
        product: p,
        currentStock,
        minStock,
        dailyVelocity,
        daysRemaining,
        stdDev,
        reorderPoint,
        recommendedQty,
        priority
      };
    });
  };

  const handleOpenAiPoModal = (insight) => {
    setAiPoProduct(insight.product);
    setAiPoQty(insight.recommendedQty);
    setAiPoSupplierId('');
    setAiPoCost(insight.product.purchase_price || '');
    setAiPoNotes(`AI Automated Reorder: cover safety limit & 30d usage velocity.`);
    setShowAiPoModal(true);
  };

  const handleAiPoSubmit = async (e) => {
    e.preventDefault();
    try {
      if (!aiPoSupplierId) {
        showToast('Select a supplier to dispatch this purchase order.', 'danger');
        return;
      }
      if (!aiPoQty || parseInt(aiPoQty) <= 0) {
        showToast('Valid reorder quantity is required.', 'danger');
        return;
      }

      const poData = {
        supplier_id: aiPoSupplierId,
        notes: aiPoNotes.trim(),
        status: 'DRAFT'
      };

      const poItem = {
        productId: aiPoProduct.id,
        quantityOrdered: parseInt(aiPoQty),
        unitPrice: parseFloat(aiPoCost || 0)
      };

      await db.createPurchaseOrder(poData, [poItem]);
      showToast(`AI Procurement Draft PO created successfully.`, 'success');
      setShowAiPoModal(false);
      fetchData();
    } catch (err) {
      showToast('Procurement generation failed: ' + err.message, 'danger');
    }
  };

  const expiredProducts = batches.filter(b => b.quantity > 0 && getExpiryDaysRemaining(b.expiry_date) <= 0);
  const expiring30 = batches.filter(b => {
    const days = getExpiryDaysRemaining(b.expiry_date);
    return b.quantity > 0 && days > 0 && days <= 30;
  });
  const expiring60 = batches.filter(b => {
    const days = getExpiryDaysRemaining(b.expiry_date);
    return b.quantity > 0 && days > 30 && days <= 60;
  });
  const expiring90 = batches.filter(b => {
    const days = getExpiryDaysRemaining(b.expiry_date);
    return b.quantity > 0 && days > 60 && days <= 90;
  });

  // Analytics Computations
  const totalInventoryValue = batches.reduce((acc, b) => {
    const cost = parseFloat(b.purchase_price || 0);
    return acc + (cost * b.quantity);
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
          title = 'Current Stock Inventory & Valuation Report';
          filename = `inventory_valuation_${Date.now()}.csv`;
          headers = ['SKU', 'Product Name', 'Batch No', 'Warehouse', 'Expiry Date', 'Available Stock', 'Purchase Cost', 'Valuation'];
          rows = batches.filter(b => b.quantity > 0).map(b => [
            b.products?.sku || '--',
            b.products?.product_name || '--',
            b.batch_number || '--',
            b.warehouses?.warehouse_name || 'Legacy Stock Location',
            b.expiry_date || '--',
            b.quantity,
            `$${parseFloat(b.purchase_price || 0).toFixed(2)}`,
            `$${(b.quantity * parseFloat(b.purchase_price || 0)).toFixed(2)}`
          ]);
          break;

        case 'transactions':
          title = 'Stock Operations Transaction History';
          filename = `stock_movements_${Date.now()}.csv`;
          headers = ['Timestamp', 'Product Name', 'SKU', 'Type', 'Quantity', 'Batch Number', 'Reference Notes'];
          rows = transactions.map(t => [
            new Date(t.timestamp || t.created_at).toLocaleDateString(),
            t.products?.product_name || '--',
            t.products?.sku || '--',
            t.transaction_type,
            t.quantity,
            t.batch_number || '--',
            t.notes || ''
          ]);
          break;

        case 'expiry':
          title = 'Medical Batches Expiry Risk Audit';
          filename = `batch_expiry_report_${Date.now()}.csv`;
          headers = ['SKU', 'Product Name', 'Batch Number', 'Warehouse', 'Expiry Date', 'Days Left', 'Stock Qty'];
          rows = batches.filter(b => b.quantity > 0).map(b => {
            const days = getExpiryDaysRemaining(b.expiry_date);
            return [
              b.products?.sku || '--',
              b.products?.product_name || '--',
              b.batch_number || '--',
              b.warehouses?.warehouse_name || 'Legacy Stock Location',
              b.expiry_date || '--',
              days <= 0 ? 'EXPIRED' : `${days} days`,
              b.quantity
            ];
          });
          break;

        case 'suppliers':
          title = 'B2B Suppliers Purchases Ledger';
          filename = `suppliers_purchases_${Date.now()}.csv`;
          headers = ['Supplier Name', 'Contact Person', 'GST No', 'Total POs Value', 'Pending POs', 'Received POs'];
          rows = suppliers.map(s => {
            const poList = purchaseOrders.filter(po => po.supplier_id === s.id);
            const totalVal = poList.reduce((acc, po) => acc + (po.purchase_order_items?.reduce((sum, it) => sum + (parseFloat(it.unit_price) * it.quantity_ordered), 0) || 0), 0);
            const pending = poList.filter(po => po.status !== 'RECEIVED' && po.status !== 'CANCELLED').length;
            const received = poList.filter(po => po.status === 'RECEIVED').length;
            return [
              s.supplier_name,
              s.contact_person || 'N/A',
              s.gst_number || 'N/A',
              `$${totalVal.toFixed(2)}`,
              pending,
              received
            ];
          });
          break;

        case 'customers':
          title = 'B2B Clients Dispatch Billing Log';
          filename = `clients_dispatch_${Date.now()}.csv`;
          headers = ['Customer Name', 'Contact Person', 'Email', 'Total Billing Value', 'Pending Orders', 'Shipped Orders'];
          rows = customers.map(c => {
            const doList = dispatchOrders.filter(o => o.customer_id === c.id);
            const totalVal = doList.reduce((acc, o) => acc + (o.dispatch_order_items?.reduce((sum, it) => sum + (parseFloat(it.unit_price) * it.quantity_dispatched), 0) || 0), 0);
            const pending = doList.filter(o => o.status !== 'DISPATCHED' && o.status !== 'CANCELLED').length;
            const shipped = doList.filter(o => o.status === 'DISPATCHED').length;
            return [
              c.customer_name,
              c.contact_person || 'N/A',
              c.email || 'N/A',
              `$${totalVal.toFixed(2)}`,
              pending,
              shipped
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
        <button
          onClick={() => setActiveTab('ai-forecasting')}
          style={{
            background: 'none',
            border: 'none',
            fontSize: '14px',
            fontWeight: '600',
            color: activeTab === 'ai-forecasting' ? 'var(--accent-primary)' : 'var(--text-secondary)',
            borderBottom: activeTab === 'ai-forecasting' ? '2px solid var(--accent-primary)' : 'none',
            paddingBottom: '10px',
            cursor: 'pointer'
          }}
        >
          <Sparkles size={16} style={{ marginRight: '6px', display: 'inline', verticalAlign: 'text-bottom' }} />
          AI Forecasts & Smart Reorders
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

          {/* TAB 5: AI FORECASTING & SMART REORDERS */}
          {activeTab === 'ai-forecasting' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              
              {/* Top Summary Banner */}
              <div style={{
                padding: '20px',
                backgroundColor: 'rgba(37, 99, 235, 0.03)',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--radius-md)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}>
                <div>
                  <h3 style={{ fontSize: '15px', fontWeight: '700', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Sparkles size={16} color="var(--accent-primary)" />
                    Predictive Demand Procurement Recommendations
                  </h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                    AI analyzes stock out patterns of the last 30 days, calculates daily usage velocity, statistical standard deviation, and forecasts runout intervals.
                  </p>
                </div>
              </div>

              {/* Smart Procurement Recommendations List */}
              <div className="card" style={{ padding: '24px' }}>
                <h4 style={{ fontSize: '14px', fontWeight: '700', marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>AI Generated Smart Procurement Recommendations</span>
                  <span style={{ fontSize: '11px', fontWeight: '400', color: 'var(--text-muted)' }}>Target: 30 days of coverage + Safety Stock</span>
                </h4>
                
                {(() => {
                  const insights = calculateAiInsights();
                  const recommendations = insights.filter(ins => ins.currentStock <= ins.reorderPoint && ins.recommendedQty > 0);
                  
                  if (recommendations.length === 0) {
                    return (
                      <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                        🎉 Excellent! All products have healthy stock levels. No procurement recommendations needed today.
                      </div>
                    );
                  }
                  
                  return (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '16px', marginTop: '12px' }}>
                      {recommendations.map(rec => (
                        <div key={rec.product.id} style={{
                          border: '1px solid var(--border-color)',
                          borderRadius: 'var(--radius-md)',
                          padding: '16px',
                          backgroundColor: '#ffffff',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '12px',
                          boxShadow: 'var(--shadow-sm)'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
                            <div>
                              <h5 style={{ fontSize: '13px', fontWeight: '700', margin: 0 }}>{rec.product.product_name}</h5>
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>SKU: {rec.product.sku}</span>
                            </div>
                            <span className={
                              rec.priority === 'CRITICAL' ? 'badge badge-danger' : 
                              rec.priority === 'MEDIUM' ? 'badge badge-warning' : 'badge'
                            }>
                              {rec.priority}
                            </span>
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '12px', borderTop: '1px solid #f3f4f6', borderBottom: '1px solid #f3f4f6', padding: '10px 0' }}>
                            <div>Stock Remaining: <strong style={{ color: rec.currentStock === 0 ? 'var(--accent-danger)' : 'var(--text-primary)' }}>{rec.currentStock}</strong></div>
                            <div>Daily Velocity: <strong>{rec.dailyVelocity.toFixed(1)} units/day</strong></div>
                            <div>Runout Estimate: <strong style={{ color: rec.daysRemaining <= 7 ? 'var(--accent-danger)' : 'var(--text-primary)' }}>
                              {rec.daysRemaining === 9999 ? 'No usage' : `${rec.daysRemaining.toFixed(0)} days`}
                            </strong></div>
                            <div>Reorder Trigger: <strong>{rec.reorderPoint.toFixed(0)} units</strong></div>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                              Recommend: <strong style={{ fontSize: '13px', color: 'var(--accent-primary)' }}>{rec.recommendedQty} units</strong>
                            </div>
                            <button
                              className="btn btn-primary"
                              style={{ padding: '6px 12px', fontSize: '11px' }}
                              onClick={() => handleOpenAiPoModal(rec)}
                            >
                              <Plus size={11} style={{ marginRight: '3px' }} />
                              Create PO Draft
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>

              {/* Demand Forecasting Table */}
              <div className="card" style={{ padding: '24px' }}>
                <h4 style={{ fontSize: '14px', fontWeight: '700', marginBottom: '12px' }}>AI Demand Forecasting Ledger</h4>
                <div className="table-container" style={{ margin: 0 }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Product Name</th>
                        <th>SKU</th>
                        <th>Current Stock</th>
                        <th>Velocity (Qty/Day)</th>
                        <th>Variability (Std Dev)</th>
                        <th>Optimal Reorder Pt</th>
                        <th>Safety Stock Limit</th>
                        <th>Forecast Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {calculateAiInsights().map(rec => {
                        const days = rec.daysRemaining;
                        let statusText = 'Healthy';
                        let badgeClass = 'badge badge-success';
                        
                        if (days <= 7) {
                          statusText = 'Critical Runout';
                          badgeClass = 'badge badge-danger';
                        } else if (days <= 20) {
                          statusText = 'Reorder Level';
                          badgeClass = 'badge badge-warning';
                        }
                        
                        return (
                          <tr key={rec.product.id}>
                            <td style={{ fontWeight: '600' }}>{rec.product.product_name}</td>
                            <td style={{ fontFamily: 'monospace', fontSize: '12px' }}>{rec.product.sku}</td>
                            <td style={{ fontWeight: '600' }}>{rec.currentStock}</td>
                            <td>{rec.dailyVelocity.toFixed(2)}</td>
                            <td>± {rec.stdDev.toFixed(2)}</td>
                            <td>{rec.reorderPoint.toFixed(0)} units</td>
                            <td>{rec.minStock} units</td>
                            <td>
                              <span className={badgeClass}>{statusText}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          )}

        </div>
      )}

      {/* Smart AI PO Creator Modal */}
      {showAiPoModal && aiPoProduct && (
        <Modal
          title={`Generate AI Purchase Order: ${aiPoProduct.product_name}`}
          onClose={() => setShowAiPoModal(false)}
          maxWidth="500px"
        >
          <form onSubmit={handleAiPoSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="form-group">
              <label className="form-label">Product Name</label>
              <input
                type="text"
                className="form-input"
                value={`${aiPoProduct.product_name} (${aiPoProduct.sku})`}
                disabled
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="ai_supplier">Assign Supplier *</label>
              <select
                id="ai_supplier"
                className="form-input"
                value={aiPoSupplierId}
                onChange={(e) => setAiPoSupplierId(e.target.value)}
                required
              >
                <option value="">-- Choose Supplier --</option>
                {suppliers.map(s => (
                  <option key={s.id} value={s.id}>{s.supplier_name}</option>
                ))}
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="ai_qty">Reorder Qty *</label>
                <input
                  type="number"
                  id="ai_qty"
                  className="form-input"
                  value={aiPoQty}
                  onChange={(e) => setAiPoQty(e.target.value)}
                  min="1"
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="ai_cost">Est. Unit Price ($)</label>
                <input
                  type="number"
                  step="0.01"
                  id="ai_cost"
                  className="form-input"
                  value={aiPoCost}
                  onChange={(e) => setAiPoCost(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="ai_notes">Order notes</label>
              <textarea
                id="ai_notes"
                className="form-input"
                rows="2"
                style={{ resize: 'none' }}
                value={aiPoNotes}
                onChange={(e) => setAiPoNotes(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
              <button type="button" className="btn" onClick={() => setShowAiPoModal(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Generate Purchase Order</button>
            </div>
          </form>
        </Modal>
      )}

    </div>
  );
}
