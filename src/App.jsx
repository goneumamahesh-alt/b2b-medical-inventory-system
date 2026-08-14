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
  BarChart3,
  Warehouse,
  Map,
  Settings as SettingsIcon
} from 'lucide-react';
import Dashboard from './pages/Dashboard';
import ProductManagement from './pages/ProductManagement';
import InventoryPage from './pages/InventoryPage';
import TransactionHistory from './pages/TransactionHistory';
import SuppliersManagement from './pages/SuppliersManagement';
import ShopsManagement from './pages/ShopsManagement';
import UserManagement from './pages/UserManagement';
import Login from './pages/Login';
import ReportsAnalytics from './pages/ReportsAnalytics';
import WarehouseManagement from './pages/WarehouseManagement';
import Onboarding from './pages/Onboarding';
import Toast from './components/Toast';
import QrScanner from './components/QrScanner';
import Settings from './pages/Settings';
import WarehouseMap from './pages/WarehouseMap';
import { initSupabase, auth as authHelper } from './services/supabase';

export const AppContext = createContext();

export default function App() {
  const [configured, setConfigured] = useState(null);
  const [session, setSession] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loadingSession, setLoadingSession] = useState(true);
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
        const client = initSupabase(data.supabaseUrl, data.supabaseAnonKey);
        setConfigured(true);
        setSupabaseCreds({
          url: data.supabaseUrl,
          anonKey: data.supabaseAnonKey
        });

        // Get initial auth session
        const initialSession = await authHelper.getSession();
        setSession(initialSession);
        if (initialSession) {
          await loadUserProfile(client, initialSession.user.id);
        } else {
          setLoadingSession(false);
        }

        // Listen for session/auth changes
        client.auth.onAuthStateChange(async (event, sessionData) => {
          setSession(sessionData);
          if (sessionData) {
            await loadUserProfile(client, sessionData.user.id);
          } else {
            setUserProfile(null);
            setLoadingSession(false);
          }
        });
      } else {
        setConfigured(false);
        setLoadingSession(false);
      }
    } catch (e) {
      setConfigured(false);
      setLoadingSession(false);
      showToast('Failed to connect to API server. Ensure backend is running.', 'danger');
    }
  };

  const loadUserProfile = async (client, userId) => {
    try {
      const { data, error } = await client
        .from('users')
        .select('*, organizations(name, slug)')
        .eq('id', userId)
        .single();
      if (error) throw error;
      setUserProfile(data);
    } catch (err) {
      console.error('Failed to load user profile:', err);
      showToast('Profile query warning: Access rules might block metadata.', 'warning');
    } finally {
      setLoadingSession(false);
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

  if (configured === null || (configured && loadingSession)) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <Activity className="sidebar-logo" style={{ animation: 'spin 1.5s linear infinite', marginBottom: '16px' }} />
          <p style={{ color: '#4b5563', fontSize: '14px', fontWeight: '500' }}>Loading MediTrack AI System...</p>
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

  if (!session || !userProfile) {
    return (
      <AppContext.Provider value={{ showToast, checkConfig }}>
        <Login onAuthSuccess={() => checkConfig()} />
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
      case 'shops':
        return <ShopsManagement />;
      case 'users':
        return <UserManagement />;
      case 'reports':
        return <ReportsAnalytics />;
      case 'warehouses':
        return <WarehouseManagement />;
      case 'warehouse-map':
        return <WarehouseMap />;
      case 'transactions':
        return <TransactionHistory />;
      case 'settings':
        return <Settings />;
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
      case 'shops': return 'B2B Shops & Customers';
      case 'users': return 'Team Authorization Roles';
      case 'reports': return 'Reports, Safety Warnings & Audits';
      case 'warehouses': return 'Warehouse Stock & Transfers';
      case 'warehouse-map': return 'Interactive Warehouse Map';
      case 'transactions': return 'Stock Transaction History';
      case 'settings': return 'MediTrack AI Preferences';
      default: return 'Dashboard';
    }
  };

  return (
    <AppContext.Provider value={{ showToast, supabaseCreds, triggerScanner, setActiveTab, userRole: userProfile?.role }}>
      <div className="app-container">
        {/* Sidebar Nav */}
        <aside className="sidebar">
          <div className="sidebar-header">
            <Boxes className="sidebar-logo" />
            <h1 className="sidebar-title">MediTrack AI</h1>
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
            {userProfile?.role !== 'STAFF' && (
              <div 
                className={`nav-item ${activeTab === 'suppliers' ? 'active' : ''}`}
                onClick={() => setActiveTab('suppliers')}
              >
                <Truck size={18} />
                Suppliers
              </div>
            )}
            <div 
              className={`nav-item ${activeTab === 'shops' ? 'active' : ''}`}
              onClick={() => setActiveTab('shops')}
            >
              <Users size={18} />
              Shops
            </div>
            {userProfile?.role !== 'STAFF' && (
              <div 
                className={`nav-item ${activeTab === 'warehouses' ? 'active' : ''}`}
                onClick={() => setActiveTab('warehouses')}
              >
                <Warehouse size={18} />
                Warehouses
              </div>
            )}
            <div 
              className={`nav-item ${activeTab === 'warehouse-map' ? 'active' : ''}`}
              onClick={() => setActiveTab('warehouse-map')}
            >
              <Map size={18} />
              Warehouse Map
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
            {userProfile?.role === 'ADMIN' && (
              <div 
                className={`nav-item ${activeTab === 'users' ? 'active' : ''}`}
                onClick={() => setActiveTab('users')}
              >
                <Users size={18} />
                Team Accounts
              </div>
            )}
            <div 
              className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
              onClick={() => setActiveTab('settings')}
            >
              <SettingsIcon size={18} />
              Settings
            </div>
          </nav>

          <div className="sidebar-footer">
            AI-Powered B2B SaaS
          </div>
        </aside>

        {/* Main Content Pane */}
        <main className="main-content">
          <header className="header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
            <div>
              <h2 className="page-title" style={{ margin: 0 }}>{getPageTitle()}</h2>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px', display: 'flex', gap: '8px', alignItems: 'center' }}>
                <span style={{ fontWeight: '600' }}>{userProfile?.email}</span>
                <span>•</span>
                <span style={{
                  textTransform: 'uppercase',
                  fontWeight: '700',
                  color: userProfile?.role === 'ADMIN' ? 'var(--accent-primary)' : userProfile?.role === 'MANAGER' ? 'var(--accent-success)' : '#4b5563',
                  fontSize: '9px',
                  backgroundColor: userProfile?.role === 'ADMIN' ? 'rgba(37,99,235,0.08)' : userProfile?.role === 'MANAGER' ? 'rgba(16,185,129,0.08)' : '#f3f4f6',
                  padding: '1px 5px',
                  borderRadius: '3px'
                }}>{userProfile?.role}</span>
                <span>•</span>
                <span>Org: <strong>{userProfile?.organizations?.name || 'Default Org'}</strong></span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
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
              <button 
                className="btn" 
                onClick={() => authHelper.logout()}
                style={{ border: '1px solid var(--border-color)', backgroundColor: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                Sign Out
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
