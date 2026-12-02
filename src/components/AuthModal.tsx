import React, { useEffect, useState } from 'react';
import { X, ShieldCheck, KeyRound, Mail, User, Phone, ArrowRight } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type { UserProfile, UserRole } from '../types/index.ts';

interface AuthModalProps {
  isOpen: boolean;
  initialTab?: 'login' | 'register' | 'forgot' | 'admin_claim';
  onClose: () => void;
  onSuccess: (user: UserProfile, token: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function AuthModal({
  isOpen,
  initialTab = 'login',
  onClose,
  onSuccess,
  onNotify,
}: AuthModalProps) {
  const [tab, setTab] = useState<'login' | 'register' | 'forgot' | 'admin_claim'>(initialTab);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<UserRole>('customer');
  const [resetCode, setResetCode] = useState('');
  const [previewResetCode, setPreviewResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [adminStatus, setAdminStatus] = useState<{ adminClaimed: boolean; envPasscodeConfigured: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setTab(initialTab);
    setError('');
  }, [initialTab, isOpen]);

  useEffect(() => {
    if (isOpen && tab === 'admin_claim') {
      apiRequest<{ adminClaimed: boolean; envPasscodeConfigured: boolean }>('/api/auth/admin-status')
        .then(setAdminStatus)
        .catch(() => {});
    }
  }, [isOpen, tab]);

  if (!isOpen) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      onSuccess(res.user, res.token);
      onNotify('success', `Welcome back, ${res.user.name}`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password, phone, role }),
      });
      onSuccess(res.user, res.token);
      onNotify('success', `Account created for ${res.user.name}`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoRole = async (targetRole: 'customer' | 'restaurant_admin' | 'delivery_partner') => {
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/demo-role', {
        method: 'POST',
        body: JSON.stringify({ role: targetRole }),
      });
      onSuccess(res.user, res.token);
      onNotify('info', `Signed in to ${targetRole.replace('_', ' ')} test account`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string; previewResetCode?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      if (res.previewResetCode) setPreviewResetCode(res.previewResetCode);
      onNotify('info', res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, resetCode, newPassword }),
      });
      onNotify('success', 'Password reset! Sign in with your new password.');
      setTab('login');
      setPreviewResetCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset confirmation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({ name: name || 'Super Admin', email, passcode: password }),
      });
      onSuccess(res.user, res.token);
      onNotify('success', 'Super Admin session authenticated.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <h2 id="auth-modal-title" className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {tab === 'login' && 'Sign in to SmartBite AI'}
            {tab === 'register' && 'Create your account'}
            {tab === 'forgot' && 'Reset your password'}
            {tab === 'admin_claim' && 'Super Admin Access'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            data-testid="auth-close-btn"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Close authentication modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-4 gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg text-xs font-medium">
            <button
              type="button"
              onClick={() => { setTab('login'); setError(''); }}
              data-testid="auth-tab-login"
              className={`py-1.5 rounded-md transition-colors ${tab === 'login' ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs' : 'text-zinc-600 dark:text-zinc-400'}`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setTab('register'); setError(''); }}
              data-testid="auth-tab-register"
              className={`py-1.5 rounded-md transition-colors ${tab === 'register' ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs' : 'text-zinc-600 dark:text-zinc-400'}`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => { setTab('forgot'); setError(''); }}
              className={`py-1.5 rounded-md transition-colors ${tab === 'forgot' ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs' : 'text-zinc-600 dark:text-zinc-400'}`}
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => { setTab('admin_claim'); setError(''); }}
              data-testid="auth-tab-admin"
              className={`py-1.5 rounded-md transition-colors ${tab === 'admin_claim' ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs' : 'text-zinc-600 dark:text-zinc-400'}`}
            >
              Admin
            </button>
          </div>

          {error && (
            <div data-testid="auth-error" className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {tab === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    data-testid="login-email-input"
                    placeholder="you@example.com"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-600"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Password</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    data-testid="login-password-input"
                    placeholder="Enter password"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-600"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                data-testid="login-submit-btn"
                className="w-full py-2.5 px-4 bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                {loading ? 'Signing in...' : 'Sign In'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {tab === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Full Name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    data-testid="register-name-input"
                    placeholder="Aarav Sharma"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  data-testid="register-email-input"
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Phone</label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98450..."
                      className="w-full pl-8 pr-2.5 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Account Role</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    data-testid="register-role-select"
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="customer">Customer</option>
                    <option value="restaurant_admin">Restaurant Admin</option>
                    <option value="delivery_partner">Delivery Partner</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Password (min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  data-testid="register-password-input"
                  placeholder="Create strong password"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                data-testid="register-submit-btn"
                className="w-full py-2.5 px-4 bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {loading ? 'Creating account...' : 'Create Account'}
              </button>
            </form>
          )}

          {tab === 'forgot' && (
            <div className="space-y-4">
              <form onSubmit={handleRequestReset} className="space-y-3">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">Account Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2 px-4 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-medium rounded-lg"
                >
                  Generate Reset Code
                </button>
              </form>
              {previewResetCode && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                  Preview Reset Code (no SMTP configured): <strong className="font-mono">{previewResetCode}</strong>
                </div>
              )}
              <form onSubmit={handleConfirmReset} className="space-y-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                <input
                  type="text"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="6-digit reset code"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2 px-4 bg-orange-600 text-white text-sm font-semibold rounded-lg"
                >
                  Update Password
                </button>
              </form>
            </div>
          )}

          {tab === 'admin_claim' && (
            <form onSubmit={handleAdminClaim} className="space-y-3.5">
              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-600 dark:text-zinc-300 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                <div>
                  {adminStatus?.envPasscodeConfigured
                    ? 'Server ADMIN_PASSCODE is active. Enter your admin email and configured passcode.'
                    : adminStatus?.adminClaimed
                    ? 'Super Admin has already been claimed. Sign in with the claimed admin email and passcode.'
                    : 'First-Run Setup: Claim the Super Admin account by setting a secure email and passcode (hashed on the server via scrypt).'}
                </div>
              </div>
              {!adminStatus?.adminClaimed && (
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Admin Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Platform Administrator"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Admin Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  data-testid="admin-claim-email"
                  placeholder="admin@smartbite.local"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Passcode (min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  data-testid="admin-claim-passcode"
                  placeholder="Enter admin passcode"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                data-testid="admin-claim-submit"
                className="w-full py-2.5 px-4 bg-zinc-900 dark:bg-orange-600 hover:bg-zinc-800 dark:hover:bg-orange-700 text-white text-sm font-semibold rounded-lg"
              >
                {adminStatus?.adminClaimed ? 'Verify Super Admin' : 'Claim & Activate Super Admin'}
              </button>
            </form>
          )}

          {(tab === 'login' || tab === 'register') && (
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Quick Demo Role Access (for QA & Hackathon Testing)
              </p>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleDemoRole('customer')}
                  data-testid="demo-customer-btn"
                  className="py-2 px-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 transition-colors"
                >
                  Customer
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoRole('restaurant_admin')}
                  data-testid="demo-restaurant-btn"
                  className="py-2 px-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 transition-colors"
                >
                  Kitchen Admin
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoRole('delivery_partner')}
                  data-testid="demo-driver-btn"
                  className="py-2 px-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 transition-colors"
                >
                  Delivery Partner
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
