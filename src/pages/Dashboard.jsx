import React, { useState, useEffect, useContext } from 'react';
import { 
  Package, 
  Layers, 
  ArrowUpRight, 
  ArrowDownLeft, 
  AlertTriangle, 
  TrendingUp,
  Activity,
  DollarSign,
  Calendar,
  ClipboardList
} from 'lucide-react';
import { AppContext } from '../App';
import { db } from '../services/supabase';
import SvgChart from '../components/SvgChart';

export default function Dashboard() {
  const { showToast, setActiveTab } = useContext(AppContext);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    totalProducts: 0,
    totalStock: 0,
    inventoryValue: 0,
    lowStockCount: 0,
    expiringSoonCount: 0,
    pendingPoCount: 0
  });
  const [recentTx, setRecentTx] = useState([]);
  const [pendingPOs, setPendingPOs] = useState([]);
  const [chartData, setChartData] = useState([]);
  const [warehouseStock, setWarehouseStock] = useState([]);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      const [products, inventory, transactions, pos, whs, bts] = await Promise.all([
        db.getProducts(),
        db.getInventory(),
        db.getTransactions(),
        db.getPurchaseOrders(),
        db.getWarehouses(),
        db.getAllBatches()
      ]);

      // 1. Calculate General Stats
      const totalProducts = products.length;
      
      const totalStock = inventory.reduce((acc, curr) => acc + curr.current_stock, 0);
      
      const lowStockCount = inventory.filter(item => item.current_stock < item.minimum_stock).length;

      const inventoryValue = inventory.reduce((acc, item) => {
        const cost = item.products?.purchase_price || 0;
        return acc + (cost * item.current_stock);
      }, 0);

      // Filter expiring soon in 90 days
      const expiringSoonCount = products.filter(p => {
        if (!p.expiry_date) return false;
        const diff = new Date(p.expiry_date) - new Date();
        const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
        return days > 0 && days <= 90;
      }).length;

      const pendingPoCount = pos.filter(po => po.status === 'PENDING').length;
      const activePending = pos.filter(po => po.status === 'PENDING').slice(0, 3);

      setStats({
        totalProducts,
        totalStock,
        inventoryValue,
        lowStockCount,
        expiringSoonCount,
        pendingPoCount
      });

      setPendingPOs(activePending);

      // Compile Warehouse Stock Summary
      const whStockSummary = whs.map(wh => {
        const qty = bts
          .filter(b => b.warehouse_id === wh.id)
          .reduce((sum, b) => sum + b.quantity, 0);
        return {
          id: wh.id,
          name: wh.warehouse_name,
          city: wh.city || 'Regional Depot',
          qty
        };
      });
      setWarehouseStock(whStockSummary);

      // 2. Take recent transactions
      setRecentTx(transactions.slice(0, 5));

      // 3. Compile Chart data for the last 7 days
      const today = new Date();
      const days = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(today.getDate() - i);
        const dateStr = d.toISOString().split('T')[0];
        
        const dayIn = transactions
          .filter(t => t.transaction_type === 'STOCK IN' && t.timestamp.startsWith(dateStr))
          .reduce((acc, curr) => acc + curr.quantity, 0);

        const dayOut = transactions
          .filter(t => t.transaction_type === 'STOCK OUT' && t.timestamp.startsWith(dateStr))
          .reduce((acc, curr) => acc + curr.quantity, 0);

        days.push({
          label: d.toLocaleDateString('en-US', { weekday: 'short' }),
          in: dayIn,
          out: dayOut
        });
      }
      setChartData(days);

    } catch (e) {
      showToast('Failed to load dashboard metrics: ' + e.message, 'danger');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div style={{ height: '50vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <Activity className="sidebar-logo" style={{ animation: 'spin 1.5s linear infinite', marginBottom: '16px' }} />
          <p style={{ color: '#4b5563', fontSize: '14px' }}>Loading Dashboard Metrics...</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* KPI Stats Cards Grid (3x2 or 6 columns) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
        
        <div className="card">
          <div>
            <div className="card-title">Total Products</div>
            <div className="card-value">{stats.totalProducts}</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-secondary)', marginTop: '12px' }}>
            <Package size={13} /> Active Registered SKUs
          </div>
        </div>

        <div className="card">
          <div>
            <div className="card-title">Current Stock</div>
            <div className="card-value">{stats.totalStock}</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-secondary)', marginTop: '12px' }}>
            <Layers size={13} /> Total units in warehouse
          </div>
        </div>

        <div className="card">
          <div>
            <div className="card-title">Inventory Value</div>
            <div className="card-value">${stats.inventoryValue.toLocaleString('en-US', { maximumFractionDigits: 0 })}</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-secondary)', marginTop: '12px' }}>
            <DollarSign size={13} /> Total asset purchase value
          </div>
        </div>

        <div className="card" style={{ borderColor: stats.lowStockCount > 0 ? 'var(--accent-danger)' : 'var(--border-color)' }}>
          <div>
            <div className="card-title">Low Stock Items</div>
            <div className="card-value" style={{ color: stats.lowStockCount > 0 ? 'var(--accent-danger)' : 'var(--text-primary)' }}>
              {stats.lowStockCount}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: stats.lowStockCount > 0 ? 'var(--accent-danger)' : 'var(--text-secondary)', marginTop: '12px' }}>
            <AlertTriangle size={13} /> Requires restocking
          </div>
        </div>

        <div className="card" style={{ borderColor: stats.expiringSoonCount > 0 ? '#ea580c' : 'var(--border-color)' }}>
          <div>
            <div className="card-title">Expiring Soon</div>
            <div className="card-value" style={{ color: stats.expiringSoonCount > 0 ? '#ea580c' : 'var(--text-primary)' }}>
              {stats.expiringSoonCount}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: stats.expiringSoonCount > 0 ? '#ea580c' : 'var(--text-secondary)', marginTop: '12px' }}>
            <Calendar size={13} /> Expiring within 90 days
          </div>
        </div>

        <div className="card" style={{ borderColor: stats.pendingPoCount > 0 ? 'var(--accent-warning)' : 'var(--border-color)' }}>
          <div>
            <div className="card-title">Pending Orders</div>
            <div className="card-value" style={{ color: stats.pendingPoCount > 0 ? 'var(--accent-warning)' : 'var(--text-primary)' }}>
              {stats.pendingPoCount}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: stats.pendingPoCount > 0 ? 'var(--accent-warning)' : 'var(--text-secondary)', marginTop: '12px' }}>
            <ClipboardList size={13} /> Pending procurements
          </div>
        </div>

      </div>

      {/* Grid for Chart and Recent Activity */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px' }}>
        
        {/* Trend Chart */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <TrendingUp size={18} />
            <h3 style={{ fontSize: '15px', fontWeight: '700' }}>Inventory Movement Trends</h3>
          </div>
          <div className="chart-container">
            <SvgChart data={chartData} />
            <div style={{ display: 'flex', justifyContent: 'center', gap: '24px', marginTop: '16px', fontSize: '11px' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ width: '12px', height: '3px', background: 'var(--accent-success)', borderRadius: '2px' }}></span>
                Stock Inwards
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ width: '12px', height: '3px', background: 'var(--accent-danger)', borderRadius: '2px' }}></span>
                Stock Outwards
              </span>
            </div>
          </div>
        </div>

        {/* Recent Transactions List */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: '700' }}>Recent Operations</h3>
            <button className="btn" onClick={fetchDashboardData} style={{ padding: '6px 12px', fontSize: '12px' }}>Refresh</button>
          </div>
          
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Action</th>
                  <th>Quantity</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {recentTx.length === 0 ? (
                  <tr>
                    <td colSpan="4" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                      No recent stock movements recorded.
                    </td>
                  </tr>
                ) : (
                  recentTx.map((tx) => (
                    <tr key={tx.id}>
                      <td style={{ fontWeight: '500' }}>
                        {tx.products?.product_name || 'Deleted Product'}
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {tx.products?.sku}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${tx.transaction_type === 'STOCK IN' ? 'badge-success' : 'badge-danger'}`}>
                          {tx.transaction_type}
                        </span>
                      </td>
                      <td style={{ fontWeight: '600' }}>
                        {tx.transaction_type === 'STOCK IN' ? '+' : '-'}{tx.quantity}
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
        </div>

      </div>

      {/* Pending audits & Warehouse Location summaries grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: '24px', alignItems: 'stretch' }}>
        
        {/* Left Side: Pending Purchases */}
        <div className="card" style={{ padding: '24px', display: 'flex', flexDirection: 'column' }}>
          <h3 style={{ fontSize: '15px', fontWeight: '700', marginBottom: '16px' }}>Pending Purchase Contract Audits</h3>
          <div className="table-container" style={{ margin: 0, flexGrow: 1 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order Ref</th>
                  <th>Supplier Name</th>
                  <th>Status</th>
                  <th>Date Drafted</th>
                  <th>Line Items</th>
                </tr>
              </thead>
              <tbody>
                {pendingPOs.length === 0 ? (
                  <tr>
                    <td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '16px', fontSize: '12px' }}>
                      No pending supplier procurements.
                    </td>
                  </tr>
                ) : (
                  pendingPOs.map((po) => (
                    <tr key={po.id}>
                      <td style={{ fontFamily: 'monospace', fontWeight: '600' }}>#{po.id.slice(0, 8).toUpperCase()}</td>
                      <td>{po.suppliers?.supplier_name}</td>
                      <td>
                        <span className="badge badge-warning">{po.status}</span>
                      </td>
                      <td style={{ fontSize: '12px' }}>{new Date(po.order_date).toLocaleDateString()}</td>
                      <td style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                        {po.purchase_order_items?.map(it => `${it.products?.sku} (x${it.quantity_ordered})`).join(', ')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Side: Inventory by Warehouse list */}
        <div className="card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '15px', fontWeight: '700' }}>Inventory by Warehouse</h3>
            <button 
              className="btn btn-primary" 
              onClick={() => setActiveTab('warehouse-map')}
              style={{ padding: '6px 12px', fontSize: '11px' }}
            >
              View on Map
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flexGrow: 1, justifyContent: 'center' }}>
            {warehouseStock.map(wh => (
              <div 
                key={wh.id} 
                style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center', 
                  padding: '10px 14px', 
                  border: '1px solid var(--border-color)', 
                  borderRadius: 'var(--radius-sm)'
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ color: 'var(--accent-primary)' }}>📍</span>
                  {wh.name}
                  <span style={{ fontSize: '9px', color: 'var(--text-muted)', fontWeight: 'normal' }}>({wh.city})</span>
                </div>
                <div style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-primary)' }}>
                  {wh.qty.toLocaleString()} <span style={{ fontSize: '10px', fontWeight: '400', color: 'var(--text-muted)' }}>units</span>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>

    </div>
  );
}
