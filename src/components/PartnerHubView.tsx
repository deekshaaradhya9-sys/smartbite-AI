import React, { useEffect, useMemo, useState } from 'react';
import {
  Store,
  Bike,
  ShieldAlert,
  Plus,
  Trash2,
  CheckCircle2,
  Lock,
  Sparkles,
  Leaf,
  QrCode,
  AlertTriangle,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { apiRequest } from '../services/api.ts';
import type {
  AuditLog,
  Complaint,
  Coupon,
  DeliveryPartnerProfile,
  InventoryItem,
  KitchenBatchSuggestion,
  MenuItem,
  Order,
  Restaurant,
  SecurityAlert,
  SurplusListing,
  UserProfile,
  UserRole,
} from '../types/index.ts';

interface PartnerHubViewProps {
  user: UserProfile | null;
  onOpenAuth: (tab?: 'login' | 'register' | 'admin_claim') => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function PartnerHubView({ user, onOpenAuth, onNotify }: PartnerHubViewProps) {
  const defaultTab =
    user?.role === 'delivery_partner'
      ? 'delivery'
      : user?.role === 'super_admin'
      ? 'super_admin'
      : 'restaurant';

  const [tab, setTab] = useState<'restaurant' | 'delivery' | 'super_admin'>(defaultTab);
  const [restSubTab, setRestSubTab] = useState<'ops' | 'kitchen' | 'waste' | 'menu'>('ops');

  // Restaurant Admin State
  const [restData, setRestData] = useState<{
    analytics: { totalOrders: number; totalRevenue: number; pendingOrders: number; completedOrders: number };
    restaurants: Restaurant[];
    orders: Order[];
    menuItems: MenuItem[];
  } | null>(null);

  const [kitchenIntel, setKitchenIntel] = useState<{
    advisor: { workloadLevel: string; summary: string; suggestions: KitchenBatchSuggestion[] };
    inventory: InventoryItem[];
    surplusListings: SurplusListing[];
  } | null>(null);

  const [newItemName, setNewItemName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('199');
  const [newItemCat, setNewItemCat] = useState('Biryani');
  const [newItemVeg, setNewItemVeg] = useState(true);
  const [newItemDesc, setNewItemDesc] = useState('');
  const [newItemAllergens, setNewItemAllergens] = useState('Dairy');

  // Surplus publish form
  const [surplusTitle, setSurplusTitle] = useState('');
  const [surplusOrigPrice, setSurplusOrigPrice] = useState('250');
  const [surplusPrice, setSurplusPrice] = useState('119');
  const [surplusPortions, setSurplusPortions] = useState('5');
  const [surplusType, setSurplusType] = useState<'discounted' | 'donation'>('discounted');
  const [surplusWindow, setSurplusWindow] = useState('Today 8:30 PM – 10:00 PM');

  // Delivery Partner State
  const [dpData, setDpData] = useState<{ partner: DeliveryPartnerProfile | null; orders: Order[] } | null>(null);
  const [handoverInputs, setHandoverInputs] = useState<Record<string, string>>({});

  // Super Admin State
  const [adminData, setAdminData] = useState<{
    metrics: { totalUsers: number; totalRestaurants: number; totalOrders: number; totalRevenue: number };
    users: UserProfile[];
    restaurants: Restaurant[];
    partners: DeliveryPartnerProfile[];
    orders: Order[];
    coupons: Coupon[];
    complaints: Complaint[];
    auditLogs: AuditLog[];
    securityAlerts?: SecurityAlert[];
  } | null>(null);
  const [couponCode, setCouponCode] = useState('');
  const [couponVal, setCouponVal] = useState('50');
  const [couponMin, setCouponMin] = useState('199');

  useEffect(() => {
    if (user?.role === 'delivery_partner') setTab('delivery');
    else if (user?.role === 'super_admin') setTab('super_admin');
    else if (user?.role === 'restaurant_admin') setTab('restaurant');
  }, [user?.role]);

  const loadRestaurantDashboard = () => {
    if (!user || !['restaurant_admin', 'super_admin'].includes(user.role)) return;
    apiRequest<typeof restData>('/api/restaurant-admin/dashboard')
      .then(setRestData)
      .catch((e) => onNotify('error', e instanceof Error ? e.message : 'Failed to load kitchen dashboard.'));
    apiRequest<typeof kitchenIntel>('/api/restaurant-admin/kitchen-intelligence')
      .then(setKitchenIntel)
      .catch(() => {});
  };

  const loadDeliveryDashboard = () => {
    if (!user || !['delivery_partner', 'super_admin'].includes(user.role)) return;
    apiRequest<typeof dpData>('/api/delivery/dashboard')
      .then(setDpData)
      .catch((e) => onNotify('error', e instanceof Error ? e.message : 'Failed to load delivery dashboard.'));
  };

  const loadSuperAdmin = () => {
    if (!user || user.role !== 'super_admin') return;
    apiRequest<typeof adminData>('/api/admin/overview')
      .then(setAdminData)
      .catch((e) => onNotify('error', e instanceof Error ? e.message : 'Failed to load admin overview.'));
  };

  useEffect(() => {
    if (tab === 'restaurant') loadRestaurantDashboard();
    if (tab === 'delivery') loadDeliveryDashboard();
    if (tab === 'super_admin') loadSuperAdmin();
  }, [tab, user]);

  const adminChartData = useMemo(() => {
    if (!adminData) return [];
    return adminData.restaurants.map((r) => {
      const revenue = adminData.orders
        .filter((o) => o.restaurantId === r.id && o.status !== 'cancelled')
        .reduce((s, o) => s + o.totalAmount, 0);
      const count = adminData.orders.filter((o) => o.restaurantId === r.id).length;
      return {
        name: r.name.length > 15 ? `${r.name.slice(0, 14)}…` : r.name,
        revenue,
        orders: count,
      };
    });
  }, [adminData]);

  const handleAddMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const firstRest = restData?.restaurants[0];
    if (!firstRest) return;
    try {
      await apiRequest('/api/restaurant-admin/menu', {
        method: 'POST',
        body: JSON.stringify({
          restaurantId: firstRest.id,
          name: newItemName,
          description: newItemDesc || 'Fresh kitchen preparation',
          category: newItemCat,
          price: Number(newItemPrice),
          isVeg: newItemVeg,
          allergens: newItemAllergens.split(',').map((s) => s.trim()).filter(Boolean),
        }),
      });
      setNewItemName('');
      setNewItemDesc('');
      onNotify('success', 'Menu item added to live catalog.');
      loadRestaurantDashboard();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to add menu item.');
    }
  };

  const handleToggleItemAvailability = async (item: MenuItem) => {
    try {
      await apiRequest(`/api/restaurant-admin/menu/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isAvailable: !item.isAvailable }),
      });
      loadRestaurantDashboard();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDeleteMenuItem = async (id: string) => {
    try {
      await apiRequest(`/api/restaurant-admin/menu/${id}`, { method: 'DELETE' });
      onNotify('info', 'Menu item deleted.');
      loadRestaurantDashboard();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleRestOrderStatus = async (orderId: string, status: string) => {
    try {
      await apiRequest(`/api/restaurant-admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onNotify('success', `Order ${orderId} updated to ${status.replace(/_/g, ' ')}`);
      loadRestaurantDashboard();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleUpdateInventory = async (inv: InventoryItem, deltaKg: number) => {
    try {
      await apiRequest(`/api/restaurant-admin/inventory/${inv.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          quantityKg: Math.max(0, Number((inv.quantityKg + deltaKg).toFixed(1))),
          expiresInDays: inv.expiresInDays,
        }),
      });
      onNotify('info', `Updated stock for ${inv.ingredientName}`);
      loadRestaurantDashboard();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Inventory update failed.');
    }
  };

  const handlePublishSurplus = async (e: React.FormEvent) => {
    e.preventDefault();
    const firstRest = restData?.restaurants[0];
    if (!firstRest) return;
    try {
      await apiRequest('/api/restaurant-admin/surplus', {
        method: 'POST',
        body: JSON.stringify({
          restaurantId: firstRest.id,
          title: surplusTitle,
          description: 'Fresh end-of-service batch cleared with kitchen quality checks.',
          originalPrice: Number(surplusOrigPrice),
          surplusPrice: surplusType === 'donation' ? 0 : Number(surplusPrice),
          portionsLeft: Number(surplusPortions),
          listingType: surplusType,
          collectionWindow: surplusWindow,
          safetyCondition: 'Prepared same-day; held hot above 63°C or chilled below 5°C.',
        }),
      });
      setSurplusTitle('');
      onNotify('success', 'Surplus rescue listing published live.');
      loadRestaurantDashboard();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to publish surplus meal.');
    }
  };

  const handleClaimDelivery = async (orderId: string) => {
    try {
      await apiRequest(`/api/delivery/orders/${orderId}/claim`, { method: 'POST' });
      onNotify('success', `Order ${orderId} claimed.`);
      loadDeliveryDashboard();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Claim failed.');
    }
  };

  const handleDeliveryStatus = async (orderId: string, status: string) => {
    try {
      await apiRequest(`/api/delivery/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onNotify('success', `Delivery updated: ${status.replace(/_/g, ' ')}`);
      loadDeliveryDashboard();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleVerifyHandover = async (orderId: string) => {
    const code = (handoverInputs[orderId] || '').trim();
    if (!code) {
      onNotify('error', 'Enter the customer handover code first.');
      return;
    }
    try {
      await apiRequest(`/api/delivery/orders/${orderId}/verify-handover`, {
        method: 'POST',
        body: JSON.stringify({ handoverCode: code }),
      });
      onNotify('success', `QR/Code handover verified for ${orderId}. Order marked delivered!`);
      loadDeliveryDashboard();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Handover verification failed.');
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/coupons', {
        method: 'POST',
        body: JSON.stringify({
          code: couponCode,
          discountType: 'flat',
          discountValue: Number(couponVal),
          minOrder: Number(couponMin),
          maxDiscount: Number(couponVal),
        }),
      });
      setCouponCode('');
      onNotify('success', 'Promotional coupon activated.');
      loadSuperAdmin();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create coupon.');
    }
  };

  const handleResolveComplaint = async (id: string) => {
    try {
      await apiRequest(`/api/admin/complaints/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'resolved', resolutionNote: 'Reviewed & resolved by Super Admin.' }),
      });
      onNotify('success', 'Complaint marked resolved.');
      loadSuperAdmin();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleResolveAlert = async (id: string) => {
    try {
      await apiRequest(`/api/admin/security-alerts/${id}/resolve`, { method: 'PATCH' });
      onNotify('info', 'Security alert marked resolved.');
      loadSuperAdmin();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to resolve alert.');
    }
  };

  const handleRoleUpdate = async (userId: string, role: UserRole) => {
    try {
      await apiRequest(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      onNotify('success', 'User role updated.');
      loadSuperAdmin();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Role update failed.');
    }
  };

  const renderRoleGate = (requiredLabel: string, claimTab: 'login' | 'admin_claim' = 'login') => (
    <div className="p-10 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-center space-y-4">
      <Lock className="w-8 h-8 text-orange-600 mx-auto" />
      <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
        {requiredLabel} Authorization Required
      </h3>
      <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
        Role-based access control enforces server-side verification for this portal. Sign in with an authorized account to continue.
      </p>
      <button
        type="button"
        onClick={() => onOpenAuth(claimTab)}
        className="px-5 py-2.5 bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold rounded-lg"
      >
        {claimTab === 'admin_claim' ? 'Authenticate Super Admin' : 'Sign In / Switch Role'}
      </button>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Operations & Partner Hub</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Smart Kitchen AI batching, food waste rescue, QR courier handover, and Super Admin security governance
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('restaurant')}
            data-testid="hub-tab-restaurant"
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${
              tab === 'restaurant' ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs' : 'text-zinc-500'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            Restaurant Admin
          </button>
          <button
            type="button"
            onClick={() => setTab('delivery')}
            data-testid="hub-tab-delivery"
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${
              tab === 'delivery' ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs' : 'text-zinc-500'
            }`}
          >
            <Bike className="w-3.5 h-3.5" />
            Delivery Partner
          </button>
          <button
            type="button"
            onClick={() => setTab('super_admin')}
            data-testid="hub-tab-superadmin"
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${
              tab === 'super_admin' ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs' : 'text-zinc-500'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Super Admin
          </button>
        </div>
      </div>

      {/* RESTAURANT ADMIN */}
      {tab === 'restaurant' && (
        !user || !['restaurant_admin', 'super_admin'].includes(user.role) ? (
          renderRoleGate('Restaurant Admin')
        ) : restData ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
              {[
                { label: 'Total Orders', val: restData.analytics.totalOrders },
                { label: 'Gross Revenue', val: `₹${restData.analytics.totalRevenue}` },
                { label: 'Active Queue', val: restData.analytics.pendingOrders },
                { label: 'Completed', val: restData.analytics.completedOrders },
              ].map((kpi) => (
                <div key={kpi.label} className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                  <p className="text-xs text-zinc-500">{kpi.label}</p>
                  <p className="text-2xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">{kpi.val}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              {[
                { id: 'ops', label: 'Order Queue' },
                { id: 'kitchen', label: 'Smart Kitchen Queue AI' },
                { id: 'waste', label: 'Inventory & Surplus Rescue' },
                { id: 'menu', label: 'Menu Studio' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setRestSubTab(st.id as typeof restSubTab)}
                  className={`px-3.5 py-2 rounded-lg font-semibold border ${
                    restSubTab === st.id
                      ? 'bg-[#141416] dark:bg-orange-600 text-white border-[#141416] dark:border-orange-600'
                      : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {restSubTab === 'ops' && (
              <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-4">
                <h2 className="font-bold text-base text-zinc-900 dark:text-zinc-100">Incoming Kitchen Orders</h2>
                <div className="grid md:grid-cols-2 gap-3">
                  {restData.orders.map((ord) => (
                    <div key={ord.id} className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2 text-xs">
                      <div className="flex justify-between font-semibold">
                        <span className="font-mono">{ord.id} · {ord.customerName}</span>
                        <span className="text-orange-600 uppercase">{ord.status.replace(/_/g, ' ')}</span>
                      </div>
                      <p className="text-zinc-500">
                        {ord.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')} · ₹{ord.totalAmount}
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {['restaurant_accepted', 'food_preparation', 'ready_for_pickup', 'cancelled'].map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleRestOrderStatus(ord.id, st)}
                            className="px-2.5 py-1 rounded border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 capitalize"
                          >
                            {st.replace(/_/g, ' ')}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {restSubTab === 'kitchen' && (
              <div className="p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-bold text-base text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-orange-600" />
                    Smart Kitchen Workload & Station Batching
                  </h2>
                  {kitchenIntel && (
                    <span className="font-semibold uppercase text-orange-600">
                      Load: {kitchenIntel.advisor.workloadLevel}
                    </span>
                  )}
                </div>
                {kitchenIntel ? (
                  <>
                    <p className="text-zinc-600 dark:text-zinc-400">{kitchenIntel.advisor.summary}</p>
                    <div className="grid md:grid-cols-2 gap-4">
                      {kitchenIntel.advisor.suggestions.map((sug, i) => (
                        <div key={i} className="p-4 rounded-xl bg-[#FAF7F2] dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
                          <div className="flex justify-between font-bold text-zinc-900 dark:text-zinc-100">
                            <span>Station: {sug.station}</span>
                            <span className="text-emerald-600">~{sug.estimatedTimeSavedMins}m saved</span>
                          </div>
                          <p className="text-zinc-600 dark:text-zinc-400">{sug.dishSummary}</p>
                          <p className="text-zinc-500">
                            <strong>Sequence:</strong> {sug.recommendedSequence}
                          </p>
                          <p className="font-mono text-[11px] text-zinc-400">
                            Orders: {sug.orderIds.join(', ')}
                          </p>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-zinc-500">Analyzing station workload...</p>
                )}
              </div>
            )}

            {restSubTab === 'waste' && (
              <div className="grid lg:grid-cols-12 gap-6 text-xs">
                <div className="lg:col-span-7 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3">
                  <h2 className="font-bold text-base text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <Leaf className="w-4 h-4 text-emerald-600" />
                    Kitchen Inventory & Expiry Alerts
                  </h2>
                  <div className="space-y-2.5">
                    {(kitchenIntel?.inventory || []).map((inv) => (
                      <div key={inv.id} className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-bold text-zinc-900 dark:text-zinc-100">{inv.ingredientName}</p>
                          <p className="text-zinc-500">
                            Stock: {inv.quantityKg} kg (min {inv.minThresholdKg} kg) · Expires in {inv.expiresInDays}d ·{' '}
                            <span className={inv.status === 'healthy' ? 'text-emerald-600' : 'text-amber-600 font-semibold'}>
                              {inv.status.replace('_', ' ')}
                            </span>
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleUpdateInventory(inv, -1)}
                            className="px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700"
                          >
                            -1kg
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateInventory(inv, 2)}
                            className="px-2 py-1 rounded bg-zinc-900 dark:bg-zinc-800 text-white"
                          >
                            +2kg
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <form onSubmit={handlePublishSurplus} className="lg:col-span-5 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3">
                  <h2 className="font-bold text-base text-zinc-900 dark:text-zinc-100">Publish Surplus / NGO Batch</h2>
                  <input
                    type="text"
                    required
                    value={surplusTitle}
                    onChange={(e) => setSurplusTitle(e.target.value)}
                    placeholder="Listing title (e.g. Evening Biryani Rescue Box)"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      required
                      value={surplusOrigPrice}
                      onChange={(e) => setSurplusOrigPrice(e.target.value)}
                      placeholder="Orig ₹"
                      className="px-2.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                    />
                    <input
                      type="number"
                      required
                      value={surplusPrice}
                      onChange={(e) => setSurplusPrice(e.target.value)}
                      placeholder="Surplus ₹"
                      className="px-2.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                    />
                    <input
                      type="number"
                      required
                      min={1}
                      value={surplusPortions}
                      onChange={(e) => setSurplusPortions(e.target.value)}
                      placeholder="Portions"
                      className="px-2.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                    />
                  </div>
                  <select
                    value={surplusType}
                    onChange={(e) => setSurplusType(e.target.value as 'discounted' | 'donation')}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                  >
                    <option value="discounted">Discounted Consumer Surplus Box</option>
                    <option value="donation">NGO Community Donation Batch (₹0)</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={surplusWindow}
                    onChange={(e) => setSurplusWindow(e.target.value)}
                    placeholder="Collection window"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                  />
                  <button type="submit" className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg">
                    Publish Surplus Rescue Listing
                  </button>
                </form>
              </div>
            )}

            {restSubTab === 'menu' && (
              <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-4">
                <h2 className="font-bold text-base text-zinc-900 dark:text-zinc-100">Menu Catalog CRUD</h2>
                <form onSubmit={handleAddMenuItem} className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pb-4 border-b border-zinc-200 dark:border-zinc-800 text-xs">
                  <input
                    type="text"
                    required
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    placeholder="Dish name"
                    className="col-span-2 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                  />
                  <input
                    type="number"
                    required
                    min={10}
                    value={newItemPrice}
                    onChange={(e) => setNewItemPrice(e.target.value)}
                    placeholder="Price ₹"
                    className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                  />
                  <select
                    value={newItemCat}
                    onChange={(e) => setNewItemCat(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                  >
                    <option value="Biryani">Biryani</option>
                    <option value="Pizza">Pizza</option>
                    <option value="South Indian">South Indian</option>
                    <option value="Burgers">Burgers</option>
                    <option value="Healthy Bowls">Healthy Bowls</option>
                  </select>
                  <input
                    type="text"
                    value={newItemAllergens}
                    onChange={(e) => setNewItemAllergens(e.target.value)}
                    placeholder="Allergens (comma separated)"
                    className="col-span-2 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                  />
                  <label className="flex items-center gap-2 px-2">
                    <input
                      type="checkbox"
                      checked={newItemVeg}
                      onChange={(e) => setNewItemVeg(e.target.checked)}
                      className="accent-emerald-600"
                    />
                    Pure Veg
                  </label>
                  <button
                    type="submit"
                    className="py-2 bg-orange-600 hover:bg-orange-700 text-white font-semibold rounded-lg flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Dish
                  </button>
                </form>

                <div className="grid sm:grid-cols-2 gap-2.5 max-h-80 overflow-y-auto">
                  {restData.menuItems.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{item.name}</p>
                        <p className="text-zinc-500 tabular-nums">₹{item.price} · {item.category}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleItemAvailability(item)}
                          className={`px-2 py-1 rounded text-[11px] font-medium ${
                            item.isAvailable ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                          }`}
                        >
                          {item.isAvailable ? 'In Stock' : 'Out of Stock'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMenuItem(item.id)}
                          className="text-zinc-400 hover:text-red-600"
                          aria-label="Delete menu item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-zinc-500">Loading restaurant console...</p>
        )
      )}

      {/* DELIVERY PARTNER */}
      {tab === 'delivery' && (
        !user || !['delivery_partner', 'super_admin'].includes(user.role) ? (
          renderRoleGate('Delivery Partner')
        ) : dpData ? (
          <div className="space-y-6">
            {dpData.partner && (
              <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-bold text-lg text-zinc-900 dark:text-zinc-100">{dpData.partner.name}</h2>
                  <p className="text-xs text-zinc-500">
                    {dpData.partner.vehicleType} ({dpData.partner.vehicleNumber}) · Rating {dpData.partner.rating} ★
                  </p>
                </div>
                <div className="flex items-center gap-6 text-xs tabular-nums">
                  <div>
                    <span className="text-zinc-500">Deliveries</span>
                    <p className="text-lg font-bold">{dpData.partner.totalDeliveries}</p>
                  </div>
                  <div>
                    <span className="text-zinc-500">Earnings</span>
                    <p className="text-lg font-bold text-emerald-600">₹{dpData.partner.totalEarnings}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest('/api/delivery/availability', {
                        method: 'PATCH',
                        body: JSON.stringify({ isAvailable: !dpData.partner?.isAvailable }),
                      });
                      loadDeliveryDashboard();
                    }}
                    className={`px-3.5 py-2 rounded-lg font-semibold ${
                      dpData.partner.isAvailable ? 'bg-emerald-600 text-white' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {dpData.partner.isAvailable ? 'Online & Available' : 'Offline'}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-3">
              <h3 className="font-bold text-base text-zinc-900 dark:text-zinc-100">
                Assigned & Ready-for-Pickup Orders (with QR Handover Check)
              </h3>
              {dpData.orders.map((ord) => (
                <div key={ord.id} className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
                  <div className="space-y-1">
                    <p className="font-mono font-bold text-sm">{ord.id} · {ord.restaurantName}</p>
                    <p className="text-zinc-600 dark:text-zinc-400">
                      Dropoff: {ord.deliveryAddress.addressLine}, {ord.deliveryAddress.city} ({ord.customerName})
                    </p>
                    <p className="text-orange-600 font-semibold uppercase">Status: {ord.status.replace(/_/g, ' ')}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!ord.deliveryPartnerId && (
                      <button
                        type="button"
                        onClick={() => handleClaimDelivery(ord.id)}
                        className="px-3 py-1.5 bg-zinc-900 dark:bg-orange-600 text-white rounded-lg font-semibold"
                      >
                        Accept Delivery
                      </button>
                    )}
                    {ord.deliveryPartnerId && ord.status !== 'delivered' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleDeliveryStatus(ord.id, 'picked_up')}
                          className="px-3 py-1.5 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                        >
                          Picked Up
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeliveryStatus(ord.id, 'out_for_delivery')}
                          className="px-3 py-1.5 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                        >
                          Out for Delivery
                        </button>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={handoverInputs[ord.id] || ''}
                            onChange={(e) =>
                              setHandoverInputs((prev) => ({ ...prev, [ord.id]: e.target.value.toUpperCase() }))
                            }
                            placeholder="SB-XXXX-XX"
                            className="w-28 px-2 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => handleVerifyHandover(ord.id)}
                            className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-semibold flex items-center gap-1"
                          >
                            <QrCode className="w-3.5 h-3.5" /> Verify Handover
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeliveryStatus(ord.id, 'delivered')}
                          className="px-3 py-1.5 border border-emerald-600 text-emerald-700 dark:text-emerald-400 rounded-lg font-semibold flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Mark Delivered
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-zinc-500">Loading delivery partner queue...</p>
        )
      )}

      {/* SUPER ADMIN */}
      {tab === 'super_admin' && (
        !user || user.role !== 'super_admin' ? (
          renderRoleGate('Super Admin', 'admin_claim')
        ) : adminData ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
              {[
                { label: 'Total Users', val: adminData.metrics.totalUsers },
                { label: 'Restaurants', val: adminData.metrics.totalRestaurants },
                { label: 'Total Orders', val: adminData.metrics.totalOrders },
                { label: 'Platform Revenue', val: `₹${adminData.metrics.totalRevenue}` },
              ].map((m) => (
                <div key={m.label} className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                  <p className="text-xs text-zinc-500">{m.label}</p>
                  <p className="text-2xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">{m.val}</p>
                </div>
              ))}
            </div>

            {/* Recharts Revenue by Restaurant Chart */}
            <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3">
              <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                Restaurant Revenue & Order Analytics (Recharts)
              </h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={adminChartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="revenue" name="Revenue (₹)" fill="#EA580C" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Live Security Alerts */}
            {adminData.securityAlerts && adminData.securityAlerts.length > 0 && (
              <div className="p-5 rounded-2xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-zinc-900 space-y-3">
                <h3 className="font-bold text-sm text-red-600 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  Security Alerts & Lockout Events ({adminData.securityAlerts.filter((a) => !a.resolved).length} open)
                </h3>
                <div className="space-y-2 text-xs">
                  {adminData.securityAlerts.map((al) => (
                    <div key={al.id} className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {al.type} ({al.severity}) · {al.actorEmail || al.ipAddress}
                        </p>
                        <p className="text-zinc-500">{al.message}</p>
                      </div>
                      {al.resolved ? (
                        <span className="text-emerald-600 font-semibold">Resolved</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleResolveAlert(al.id)}
                          className="px-3 py-1 bg-zinc-900 dark:bg-orange-600 text-white rounded font-semibold shrink-0"
                        >
                          Resolve
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid lg:grid-cols-2 gap-6">
              {/* Users & Roles */}
              <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3">
                <h3 className="font-bold text-sm">User & Role Management</h3>
                <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
                  {adminData.users.map((u) => (
                    <div key={u.id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-zinc-100 dark:border-zinc-800">
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{u.name}</p>
                        <p className="text-zinc-500 truncate">{u.email}</p>
                      </div>
                      <select
                        value={u.role}
                        onChange={(e) => handleRoleUpdate(u.id, e.target.value as UserRole)}
                        className="px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                      >
                        <option value="customer">customer</option>
                        <option value="restaurant_admin">restaurant_admin</option>
                        <option value="delivery_partner">delivery_partner</option>
                        <option value="super_admin">super_admin</option>
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Coupons & Complaints */}
              <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-4">
                <h3 className="font-bold text-sm">Coupon Management</h3>
                <form onSubmit={handleCreateCoupon} className="grid grid-cols-3 gap-2 text-xs">
                  <input
                    type="text"
                    required
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    placeholder="CODE"
                    className="px-2.5 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 font-mono"
                  />
                  <input
                    type="number"
                    required
                    value={couponVal}
                    onChange={(e) => setCouponVal(e.target.value)}
                    placeholder="Flat ₹"
                    className="px-2.5 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                  />
                  <button type="submit" className="bg-orange-600 text-white rounded font-semibold">
                    Create
                  </button>
                </form>

                <h3 className="font-bold text-sm pt-2">Customer Complaints ({adminData.complaints.length})</h3>
                <div className="space-y-2 max-h-40 overflow-y-auto text-xs">
                  {adminData.complaints.length === 0 ? (
                    <p className="text-zinc-500">No open complaints.</p>
                  ) : (
                    adminData.complaints.map((c) => (
                      <div key={c.id} className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold">{c.subject} ({c.status})</p>
                          <p className="text-zinc-500">{c.description}</p>
                        </div>
                        {c.status !== 'resolved' && (
                          <button
                            type="button"
                            onClick={() => handleResolveComplaint(c.id)}
                            className="px-2.5 py-1 bg-emerald-600 text-white rounded shrink-0"
                          >
                            Resolve
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Security Event & Audit Logs */}
            <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3">
              <h3 className="font-bold text-sm">Security Event & Audit Logs</h3>
              <div className="overflow-x-auto max-h-64">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                      <th className="py-2 pr-3">Timestamp</th>
                      <th className="py-2 pr-3">Severity</th>
                      <th className="py-2 pr-3">Action</th>
                      <th className="py-2 pr-3">Actor</th>
                      <th className="py-2">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {adminData.auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 pr-3 font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleTimeString()}
                        </td>
                        <td className="py-2 pr-3 font-semibold uppercase">
                          <span className={log.severity === 'critical' ? 'text-red-600' : log.severity === 'warn' ? 'text-amber-600' : 'text-zinc-600 dark:text-zinc-400'}>
                            {log.severity}
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-mono">{log.action}</td>
                        <td className="py-2 pr-3 text-zinc-500">{log.userEmail || 'anonymous'}</td>
                        <td className="py-2 text-zinc-600 dark:text-zinc-400">{log.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-zinc-500">Loading Super Admin overview...</p>
        )
      )}
    </div>
  );
}
