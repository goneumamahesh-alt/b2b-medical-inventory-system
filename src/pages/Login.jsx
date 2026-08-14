import React, { useState, useEffect, useContext } from 'react';
import { Boxes, Mail, Key, Eye, EyeOff, Building, User, Lock, ArrowRight, RefreshCw } from 'lucide-react';
import { auth } from '../services/supabase';
import { AppContext } from '../App';

export default function Login({ onAuthSuccess }) {
  const { showToast } = useContext(AppContext);
  const [view, setView] = useState('login'); // 'login', 'register', 'forgot'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // Registration specifics
  const [orgOption, setOrgOption] = useState('create'); // 'create' or 'join'
  const [orgName, setOrgName] = useState('');
  const [selectedOrgId, setSelectedOrgId] = useState('');
  const [organizationsList, setOrganizationsList] = useState([]);
  const [loadingOrgs, setLoadingOrgs] = useState(false);

  useEffect(() => {
    if (view === 'register') {
      fetchOrganizations();
    }
  }, [view]);

  const fetchOrganizations = async () => {
    try {
      setLoadingOrgs(true);
      const res = await fetch('/api/organizations');
      const data = await res.json();
      if (res.ok && data.organizations) {
        setOrganizationsList(data.organizations);
        if (data.organizations.length > 0) {
          setSelectedOrgId(data.organizations[0].id);
        }
      }
    } catch (err) {
      console.error('Failed to load organizations list:', err);
    } finally {
      setLoadingOrgs(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;

    setLoading(true);
    try {
      const data = await auth.login(email.trim(), password);
      showToast('Signed in successfully!', 'success');
      onAuthSuccess();
    } catch (err) {
      showToast(err.message || 'Login failed. Please check credentials.', 'danger');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;
    if (password !== confirmPassword) {
      showToast('Passwords do not match.', 'danger');
      return;
    }
    if (orgOption === 'create' && !orgName.trim()) {
      showToast('Organization Name is required to create a business.', 'danger');
      return;
    }
    if (orgOption === 'join' && !selectedOrgId) {
      showToast('Please select a business organization to join.', 'danger');
      return;
    }

    setLoading(true);
    try {
      await auth.register(
        email.trim(), 
        password, 
        orgOption === 'create' ? orgName.trim() : null, 
        orgOption === 'join' ? selectedOrgId : null
      );
      showToast('Registration successful! Please sign in.', 'success');
      setView('login');
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      showToast(err.message || 'Registration failed.', 'danger');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim()) return;

    setLoading(true);
    try {
      await auth.resetPassword(email.trim());
      showToast('Password recovery email dispatched.', 'success');
      setView('login');
    } catch (err) {
      showToast(err.message || 'Failed to dispatch recovery email.', 'danger');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'radial-gradient(circle at 10% 20%, rgb(240, 244, 255) 0%, rgb(249, 250, 251) 90.1%)',
      padding: '24px',
      fontFamily: 'Inter, sans-serif'
    }}>
      <div style={{
        width: '100%',
        maxWidth: '440px',
        backgroundColor: '#ffffff',
        borderRadius: '24px',
        padding: '40px',
        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 16px -8px rgba(0, 0, 0, 0.05)',
        border: '1px solid rgba(0, 0, 0, 0.04)',
        textAlign: 'center'
      }}>
        
        {/* Brand Logo header */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '16px',
            background: 'linear-gradient(135deg, #2563EB 0%, #3B82F6 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            boxShadow: '0 8px 16px rgba(37, 99, 235, 0.2)'
          }}>
            <Boxes size={24} />
          </div>
        </div>

        <h2 style={{ margin: '0 0 8px 0', fontSize: '24px', fontWeight: '800', color: '#111827', letterSpacing: '-0.5px' }}>
          {view === 'login' ? 'Welcome Back' : view === 'register' ? 'Join MediTrack AI' : 'Recover Password'}
        </h2>
        <p style={{ margin: '0 0 32px 0', fontSize: '13px', color: '#6b7280' }}>
          {view === 'login' ? 'Access your medical inventory dashboard' : view === 'register' ? 'Set up your B2B organization profile' : 'Enter email to receive a password reset link'}
        </p>

        {view === 'login' && (
          <form onSubmit={handleLoginSubmit} style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="email">Work Email</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="email"
                  id="email"
                  className="form-input"
                  style={{ paddingLeft: '38px' }}
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <Mail size={16} color="#9ca3af" style={{ position: 'absolute', left: '12px', top: '14px' }} />
              </div>
            </div>

            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label className="form-label" htmlFor="password" style={{ margin: 0 }}>Password</label>
                <span 
                  onClick={() => setView('forgot')}
                  style={{ fontSize: '12px', color: '#2563eb', fontWeight: '600', cursor: 'pointer' }}
                >
                  Forgot Password?
                </span>
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="password"
                  className="form-input"
                  style={{ paddingLeft: '38px', paddingRight: '38px' }}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <Key size={16} color="#9ca3af" style={{ position: 'absolute', left: '12px', top: '14px' }} />
                <span 
                  onClick={() => setShowPassword(!showPassword)}
                  style={{ position: 'absolute', right: '12px', top: '13px', cursor: 'pointer', color: '#6b7280' }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </span>
              </div>
            </div>

            <button 
              type="submit" 
              className="btn btn-primary" 
              style={{ width: '100%', padding: '12px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontSize: '14px', fontWeight: '700', border: 'none', cursor: 'pointer' }}
              disabled={loading}
            >
              {loading ? <RefreshCw size={16} className="spin" style={{ animation: 'spin 1s linear infinite' }} /> : (
                <>
                  Sign In
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>
        )}

        {view === 'register' && (
          <form onSubmit={handleRegisterSubmit} style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="reg-email">Work Email</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="email"
                  id="reg-email"
                  className="form-input"
                  style={{ paddingLeft: '38px' }}
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <Mail size={16} color="#9ca3af" style={{ position: 'absolute', left: '12px', top: '14px' }} />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="reg-pass">Password</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="password"
                  id="reg-pass"
                  className="form-input"
                  style={{ paddingLeft: '38px' }}
                  placeholder="•••••••• (Min 8 chars)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <Lock size={16} color="#9ca3af" style={{ position: 'absolute', left: '12px', top: '14px' }} />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="reg-confirm">Confirm Password</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="password"
                  id="reg-confirm"
                  className="form-input"
                  style={{ paddingLeft: '38px' }}
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
                <Lock size={16} color="#9ca3af" style={{ position: 'absolute', left: '12px', top: '14px' }} />
              </div>
            </div>

            {/* B2B Org options selection */}
            <div className="form-group">
              <label className="form-label">Business Scope</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
                <button
                  type="button"
                  className={`btn ${orgOption === 'create' ? 'btn-primary' : ''}`}
                  onClick={() => setOrgOption('create')}
                  style={{ fontSize: '11px', padding: '8px', border: orgOption !== 'create' ? '1px solid #d1d5db' : 'none', backgroundColor: orgOption !== 'create' ? 'transparent' : undefined, color: orgOption !== 'create' ? '#374151' : undefined }}
                >
                  Create Organization
                </button>
                <button
                  type="button"
                  className={`btn ${orgOption === 'join' ? 'btn-primary' : ''}`}
                  onClick={() => setOrgOption('join')}
                  style={{ fontSize: '11px', padding: '8px', border: orgOption !== 'join' ? '1px solid #d1d5db' : 'none', backgroundColor: orgOption !== 'join' ? 'transparent' : undefined, color: orgOption !== 'join' ? '#374151' : undefined }}
                >
                  Join Organization
                </button>
              </div>

              {orgOption === 'create' ? (
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    className="form-input"
                    style={{ paddingLeft: '38px' }}
                    placeholder="e.g. Apollo Pharmacy Corp"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    required
                  />
                  <Building size={16} color="#9ca3af" style={{ position: 'absolute', left: '12px', top: '14px' }} />
                </div>
              ) : (
                <div style={{ position: 'relative' }}>
                  {loadingOrgs ? (
                    <div style={{ fontSize: '12px', color: '#6b7280', padding: '8px 0' }}>Loading businesses...</div>
                  ) : (
                    <select
                      className="form-input"
                      style={{ paddingLeft: '38px' }}
                      value={selectedOrgId}
                      onChange={(e) => setSelectedOrgId(e.target.value)}
                      required
                    >
                      {organizationsList.length === 0 ? (
                        <option value="">No organizations available</option>
                      ) : (
                        organizationsList.map(o => (
                          <option key={o.id} value={o.id}>{o.name}</option>
                        ))
                      )}
                    </select>
                  )}
                  <Building size={16} color="#9ca3af" style={{ position: 'absolute', left: '12px', top: '14px' }} />
                </div>
              )}
            </div>

            <button 
              type="submit" 
              className="btn btn-primary" 
              style={{ width: '100%', padding: '12px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontSize: '14px', fontWeight: '700', border: 'none', cursor: 'pointer' }}
              disabled={loading}
            >
              {loading ? <RefreshCw size={16} className="spin" style={{ animation: 'spin 1s linear infinite' }} /> : (
                <>
                  Register Business
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>
        )}

        {view === 'forgot' && (
          <form onSubmit={handleForgotSubmit} style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="forgot-email">Account Email</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="email"
                  id="forgot-email"
                  className="form-input"
                  style={{ paddingLeft: '38px' }}
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <Mail size={16} color="#9ca3af" style={{ position: 'absolute', left: '12px', top: '14px' }} />
              </div>
            </div>

            <button 
              type="submit" 
              className="btn btn-primary" 
              style={{ width: '100%', padding: '12px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontSize: '14px', fontWeight: '700', border: 'none', cursor: 'pointer' }}
              disabled={loading}
            >
              {loading ? <RefreshCw size={16} className="spin" style={{ animation: 'spin 1s linear infinite' }} /> : 'Send Reset Link'}
            </button>
          </form>
        )}

        {/* Form switcher links footer */}
        <div style={{ marginTop: '28px', borderTop: '1px solid #f3f4f6', paddingTop: '20px', fontSize: '13px', color: '#6b7280' }}>
          {view === 'login' ? (
            <p style={{ margin: 0 }}>
              Need an organization account?{' '}
              <span 
                onClick={() => setView('register')} 
                style={{ color: '#2563eb', fontWeight: '600', cursor: 'pointer' }}
              >
                Register here
              </span>
            </p>
          ) : (
            <p style={{ margin: 0 }}>
              Already registered?{' '}
              <span 
                onClick={() => setView('login')} 
                style={{ color: '#2563eb', fontWeight: '600', cursor: 'pointer' }}
              >
                Sign In
              </span>
            </p>
          )}
        </div>

      </div>
    </div>
  );
}
