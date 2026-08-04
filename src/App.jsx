import React, { useState, useEffect, createContext, useContext } from 'react';
import { 
  LayoutDashboard, 
  Package, 
  Boxes, 
  History, 
  QrCode, 
  Activity,
  Truck,
  Users,
  BarChart3
} from 'lucide-react';
import Dashboard from './pages/Dashboard';
import ProductManagement from './pages/ProductManagement';
import InventoryPage from './pages/InventoryPage';
import TransactionHistory from './pages/TransactionHistory';
import SuppliersManagement from './pages/SuppliersManagement';
import CustomersManagement from './pages/CustomersManagement';
import ReportsAnalytics from './pages/ReportsAnalytics';
import Onboarding from './pages/Onboarding';
import Toast from './components/Toast';
import QrScanner from './components/QrScanner';
import { initSupabase } from './services/supabase';

export const AppContext = createContext();

export default function App() {
  const [configured, setConfigured] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [toasts, setToasts] = useState([]);
  const [showScanner, setShowScanner] = useState(false);
  const [scannerMode, setScannerMode] = useState('in'); // 'in' or 'out'
  const [supabaseCreds, setSupabaseCreds] = useState(null);

  // Check setup configuration status on boot
  useEffect(() => {
    checkConfig();
  }, []);

  const checkConfig = async () => {
    try {
      const res = await fetch('/api/config');
      const data = await res.json();
      if (data.configured) {
        initSupabase(data.supabaseUrl, data.supabaseAnonKey);
        setConfigured(true);
        setSupabaseCreds({
          url: data.supabaseUrl,
          anonKey: data.supabaseAnonKey
        });
      } else {
        setConfigured(false);
      }
    } catch (e) {
      setConfigured(false);
      showToast('Failed to connect to API server. Ensure backend is running.', 'danger');
    }
  };

  const showToast = (message, type = 'info') => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const triggerScanner = (mode) => {
    setScannerMode(mode);
    setShowScanner(true);
  };

  if (configured === null) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <Activity className="sidebar-logo" style={{ animation: 'spin 1.5s linear infinite', marginBottom: '16px' }} />
          <p style={{ color: '#4b5563', fontSize: '14px', fontWeight: '500' }}>Checking System Configurations...</p>
        </div>
      </div>
    );
  }

  if (!configured) {
    return (
      <AppContext.Provider value={{ showToast, checkConfig }}>
        <Onboarding />
        <div className="toast-container">
          {toasts.map((t) => (
            <Toast key={t.id} message={t.message} type={t.type} />
          ))}
        </div>
      </AppContext.Provider>
    );
  }

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <Dashboard />;
      case 'products':
        return <ProductManagement />;
      case 'inventory':
        return <InventoryPage />;
      case 'suppliers':
        return <SuppliersManagement />;
      case 'customers':
        return <CustomersManagement />;
      case 'reports':
        return <ReportsAnalytics />;
      case 'transactions':
        return <TransactionHistory />;
      default:
        return <Dashboard />;
    }
  };

  const getPageTitle = () => {
    switch (activeTab) {
      case 'dashboard': return 'Operations Dashboard';
      case 'products': return 'Product Repository';
      case 'inventory': return 'Inventory Stock Levels';
      case 'suppliers': return 'Suppliers & Procurements';
      case 'customers': return 'Customers & Shipments';
      case 'reports': return 'Reports, Safety Warnings & Audits';
      case 'transactions': return 'Stock Transaction History';
      default: return 'Dashboard';
    }
  };

  return (
    <AppContext.Provider value={{ showToast, supabaseCreds, triggerScanner }}>
      <div className="app-container">
        {/* Sidebar Nav */}
        <aside className="sidebar">
          <div className="sidebar-header">
            <Boxes className="sidebar-logo" />
            <h1 className="sidebar-title">MedAgency</h1>
          </div>
          
          <nav className="sidebar-nav">
            <div 
              className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
              onClick={() => setActiveTab('dashboard')}
            >
              <LayoutDashboard size={18} />
              Dashboard
            </div>
            <div 
              className={`nav-item ${activeTab === 'products' ? 'active' : ''}`}
              onClick={() => setActiveTab('products')}
            >
              <Package size={18} />
              Products
            </div>
            <div 
              className={`nav-item ${activeTab === 'inventory' ? 'active' : ''}`}
              onClick={() => setActiveTab('inventory')}
            >
              <Boxes size={18} />
              Inventory Stock
            </div>
            <div 
              className={`nav-item ${activeTab === 'suppliers' ? 'active' : ''}`}
              onClick={() => setActiveTab('suppliers')}
            >
              <Truck size={18} />
              Suppliers
            </div>
            <div 
              className={`nav-item ${activeTab === 'customers' ? 'active' : ''}`}
              onClick={() => setActiveTab('customers')}
            >
              <Users size={18} />
              Customers
            </div>
            <div 
              className={`nav-item ${activeTab === 'reports' ? 'active' : ''}`}
              onClick={() => setActiveTab('reports')}
            >
              <BarChart3 size={18} />
              Reports & Audits
            </div>
            <div 
              className={`nav-item ${activeTab === 'transactions' ? 'active' : ''}`}
              onClick={() => setActiveTab('transactions')}
            >
              <History size={18} />
              Transaction Log
            </div>
          </nav>

          <div className="sidebar-footer">
            B2B Distribution MVP
          </div>
        </aside>

        {/* Main Content Pane */}
        <main className="main-content">
          <header className="header">
            <h2 className="page-title">{getPageTitle()}</h2>
            <div style={{ display: 'flex', gap: '12px' }}>
              <button 
                className="btn btn-primary"
                onClick={() => triggerScanner('in')}
                style={{ backgroundColor: 'var(--accent-success)', border: 'none' }}
              >
                <QrCode size={16} />
                Quick Stock IN
              </button>
              <button 
                className="btn btn-primary"
                onClick={() => triggerScanner('out')}
                style={{ backgroundColor: 'var(--accent-danger)', border: 'none' }}
              >
                <QrCode size={16} />
                Quick Stock OUT
              </button>
            </div>
          </header>

          <div className="content-container">
            {renderContent()}
          </div>
        </main>
      </div>

      {/* Global Toast Overlay */}
      <div className="toast-container">
        {toasts.map((t) => (
          <Toast key={t.id} message={t.message} type={t.type} />
        ))}
      </div>

      {/* QR Scanner Overlay Modal */}
      {showScanner && (
        <QrScanner 
          mode={scannerMode} 
          onClose={() => setShowScanner(false)} 
        />
      )}
    </AppContext.Provider>
  );
}
