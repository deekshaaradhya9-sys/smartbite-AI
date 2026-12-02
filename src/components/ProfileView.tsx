import React, { useState } from 'react';
import { Award, CheckCircle2, MapPin, Plus, Trash2, Heart, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type { DeliveryAddress, LanguageCode, Restaurant, UserProfile } from '../types/index.ts';

interface ProfileViewProps {
  user: UserProfile;
  addresses: DeliveryAddress[];
  favorites: Restaurant[];
  onRefreshUser: (u: UserProfile) => void;
  onRefreshAddresses: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const DIETARY_PREF_OPTIONS = ['High Protein', 'Less Oil', 'Nut-Aware', 'Pure Veg', 'Low Calorie'];

export function ProfileView({
  user,
  addresses,
  favorites,
  onRefreshUser,
  onRefreshAddresses,
  onNotify,
}: ProfileViewProps) {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>(user.preferredLanguage);
  const [dietaryPrefs, setDietaryPrefs] = useState<string[]>(user.dietaryPrefs || []);
  const [saving, setSaving] = useState(false);

  const [newLabel, setNewLabel] = useState('Home');
  const [newLine, setNewLine] = useState('');
  const [newCity, setNewCity] = useState('Bengaluru');
  const [newPin, setNewPin] = useState('560038');

  const togglePref = (pref: string) => {
    setDietaryPrefs((prev) =>
      prev.includes(pref) ? prev.filter((p) => p !== pref) : [...prev, pref]
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name, phone, preferredLanguage, dietaryPrefs }),
      });
      onRefreshUser(res.user);
      onNotify('success', 'Profile & dietary preferences updated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyEmail = async () => {
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/verify-email', { method: 'POST' });
      onRefreshUser(res.user);
      onNotify('success', 'Email verified.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/addresses', {
        method: 'POST',
        body: JSON.stringify({
          label: newLabel,
          addressLine: newLine,
          city: newCity,
          pincode: newPin,
          isDefault: addresses.length === 0,
        }),
      });
      setNewLine('');
      onRefreshAddresses();
      onNotify('success', 'Delivery address saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save address.');
    }
  };

  const handleDeleteAddress = async (id: string) => {
    try {
      await apiRequest(`/api/addresses/${id}`, { method: 'DELETE' });
      onRefreshAddresses();
      onNotify('info', 'Address removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to delete address.');
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">{user.name}</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {user.email} · Role: {user.role.replace('_', ' ')} ·{' '}
            {user.emailVerified ? (
              <span className="text-emerald-600 font-medium">Email Verified</span>
            ) : (
              <button type="button" onClick={handleVerifyEmail} className="text-orange-600 underline font-medium">
                Verify Email Now
              </button>
            )}
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <div className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
            <span className="text-zinc-500 flex items-center gap-1">
              <Award className="w-3.5 h-3.5 text-orange-600" />
              Loyalty Points
            </span>
            <p className="text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {user.loyaltyPoints} pts
            </p>
          </div>
          <div className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
            <span className="text-zinc-500">Referral Code</span>
            <p className="text-base font-bold font-mono text-zinc-900 dark:text-zinc-100">
              {user.referralCode}
            </p>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-8">
        {/* Account & Dietary Settings */}
        <form onSubmit={handleSaveProfile} className="p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-4">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">Account & Dietary Intelligence</h2>
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">Phone Number</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">Preferred Language</label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as LanguageCode)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
            >
              <option value="en">English</option>
              <option value="kn">ಕನ್ನಡ (Kannada)</option>
              <option value="hi">हिन्दी (Hindi)</option>
            </select>
          </div>

          <div className="space-y-2 pt-1">
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Saved Dietary Preferences (used by AI Mood & BiteBot)
            </label>
            <div className="flex flex-wrap gap-2">
              {DIETARY_PREF_OPTIONS.map((pref) => {
                const active = dietaryPrefs.includes(pref);
                return (
                  <button
                    key={pref}
                    type="button"
                    onClick={() => togglePref(pref)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-orange-600 text-white border-orange-600'
                        : 'bg-[#FAF7F2] dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    {pref}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
            <span>
              AI order-history personalization is strictly opt-in inside BiteBot and Mood Scanner. Your dietary tags are stored securely in SQLite.
            </span>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold rounded-lg flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>

        {/* Saved Addresses */}
        <div className="p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-4">
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">Saved Delivery Addresses</h2>
          <div className="space-y-2.5">
            {addresses.map((addr) => (
              <div
                key={addr.id}
                className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-orange-600" />
                    {addr.label} {addr.isDefault && '· Default'}
                  </p>
                  <p className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {addr.addressLine}, {addr.city} - {addr.pincode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteAddress(addr.id)}
                  className="text-zinc-400 hover:text-red-600"
                  aria-label="Delete address"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddAddress} className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Add New Address</p>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Label"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
              />
              <input
                type="text"
                value={newCity}
                onChange={(e) => setNewCity(e.target.value)}
                placeholder="City"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
              />
              <input
                type="text"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="Pincode"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={newLine}
                onChange={(e) => setNewLine(e.target.value)}
                placeholder="Street, Building, Apartment..."
                className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
              />
              <button
                type="submit"
                className="px-3 py-1.5 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold rounded-lg flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Favorite Restaurants */}
      <div className="space-y-3">
        <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
          <Heart className="w-4 h-4 text-red-600" />
          Favorite Kitchens
        </h2>
        {favorites.length === 0 ? (
          <p className="text-xs text-zinc-500">Tap the heart icon on any restaurant card to save your favorites here.</p>
        ) : (
          <div className="grid sm:grid-cols-3 gap-4">
            {favorites.map((r) => (
              <div key={r.id} className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs">
                <p className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">{r.name}</p>
                <p className="text-zinc-500 mt-0.5">{r.cuisine} · {r.deliveryTimeMins} min</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
