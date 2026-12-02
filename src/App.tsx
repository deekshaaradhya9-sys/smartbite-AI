import React, { useEffect, useMemo, useState } from 'react';
import {
  ShoppingBag,
  Sun,
  Moon,
  User as UserIcon,
  LogOut,
  Bell,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { TRANSLATIONS } from './i18n/translations.ts';
import { apiRequest, setAuthToken } from './services/api.ts';
import {
  cacheCatalogSnapshot,
  loadCachedCatalogSnapshot,
  loadOfflineCart,
  saveOfflineCart,
} from './services/offlineDb.ts';
import { OfflineIndicator, PWAInstallButton } from './hooks/usePWA.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { ToastContainer, type ToastMessage } from './components/Toast.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { StorefrontView } from './components/StorefrontView.tsx';
import { AiFoodLabView } from './components/AiFoodLabView.tsx';
import { SmartPantryView } from './components/SmartPantryView.tsx';
import { GroupFeastView } from './components/GroupFeastView.tsx';
import { RewardsView } from './components/RewardsView.tsx';
import { CartCheckoutDrawer } from './components/CartCheckoutDrawer.tsx';
import { OrdersTrackingView } from './components/OrdersTrackingView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { PartnerHubView } from './components/PartnerHubView.tsx';
import { QaTestingLabView } from './components/QaTestingLabView.tsx';
import { BiteBotWidget } from './components/BiteBotWidget.tsx';
import { ArFoodPreviewModal } from './components/ArFoodPreviewModal.tsx';
import { FoodPassportModal } from './components/FoodPassportModal.tsx';
import type {
  CartItemInput,
  Coupon,
  DeliveryAddress,
  LanguageCode,
  MenuItem,
  NotificationItem,
  Restaurant,
  Review,
  UserProfile,
} from './types/index.ts';

type ActiveView =
  | 'discover'
  | 'ai-lab'
  | 'pantry'
  | 'group-feast'
  | 'orders'
  | 'rewards'
  | 'partners'
  | 'qa'
  | 'profile';

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [activeView, setActiveView] = useState<ActiveView>('discover');

  const [user, setUser] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialTab, setAuthInitialTab] = useState<'login' | 'register' | 'admin_claim'>('login');

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [selectedLocation, setSelectedLocation] = useState('Indiranagar, Bengaluru');
  const [searchQuery, setSearchQuery] = useState('');
  const [vegFilter, setVegFilter] = useState<'all' | 'veg' | 'nonveg'>('all');

  const [cart, setCart] = useState<CartItemInput[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [addresses, setAddresses] = useState<DeliveryAddress[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [arPreviewItem, setArPreviewItem] = useState<MenuItem | null>(null);
  const [passportTargetId, setPassportTargetId] = useState<string | null>(null);

  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [supportSubject, setSupportSubject] = useState('');
  const [supportDesc, setSupportDesc] = useState('');

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const t = TRANSLATIONS[language];

  const notify = (type: ToastMessage['type'], message: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  };

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  // Initial catalog fetch + IndexedDB offline cache hydration
  useEffect(() => {
    setLoadingCatalog(true);
    loadOfflineCart()
      .then((cachedBag) => {
        if (cachedBag.length > 0) setCart(cachedBag);
      })
      .catch(() => {});

    Promise.all([
      apiRequest<{ restaurants: Restaurant[] }>('/api/restaurants'),
      apiRequest<{ items: MenuItem[] }>('/api/menu'),
      apiRequest<{ coupons: Coupon[] }>('/api/coupons'),
      apiRequest<{ reviews: Review[] }>('/api/reviews'),
    ])
      .then(([r, m, c, rv]) => {
        setRestaurants(r.restaurants);
        setMenuItems(m.items);
        setCoupons(c.coupons);
        setReviews(rv.reviews);
        cacheCatalogSnapshot(r.restaurants, m.items).catch(() => {});
      })
      .catch(async (err) => {
        const offlineSnapshot = await loadCachedCatalogSnapshot().catch(() => null);
        if (offlineSnapshot && offlineSnapshot.restaurants.length > 0) {
          setRestaurants(offlineSnapshot.restaurants);
          setMenuItems(offlineSnapshot.menuItems);
          notify('info', 'Offline mode: showing cached SmartBite menus from IndexedDB.');
        } else {
          notify('error', err instanceof Error ? err.message : 'Failed to load catalog.');
        }
      })
      .finally(() => setLoadingCatalog(false));
  }, []);

  const loadUserExtras = () => {
    apiRequest<{ addresses: DeliveryAddress[] }>('/api/addresses')
      .then((res) => setAddresses(res.addresses))
      .catch(() => {});
    apiRequest<{ favoriteIds: string[] }>('/api/favorites')
      .then((res) => setFavoriteIds(res.favoriteIds))
      .catch(() => {});
    apiRequest<{ notifications: NotificationItem[] }>('/api/notifications')
      .then((res) => setNotifications(res.notifications))
      .catch(() => {});
    apiRequest<{ items: CartItemInput[] }>('/api/cart')
      .then((res) => {
        if (res.items.length > 0 && cart.length === 0) {
          setCart(res.items);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (user) {
      loadUserExtras();
    } else {
      setAddresses([]);
      setFavoriteIds([]);
      setNotifications([]);
    }
  }, [user?.id]);

  // Persist cart to IndexedDB + server when signed in
  useEffect(() => {
    saveOfflineCart(cart).catch(() => {});
    if (!user) return;
    apiRequest('/api/cart', {
      method: 'PUT',
      body: JSON.stringify({ items: cart }),
    }).catch(() => {});
  }, [cart, user?.id]);

  const handleAuthSuccess = (loggedUser: UserProfile, token: string) => {
    setAuthToken(token);
    setUser(loggedUser);
    setLanguage(loggedUser.preferredLanguage || 'en');
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
    setActiveView('discover');
    notify('info', 'Signed out cleanly.');
  };

  const handleAddToCart = (newItem: CartItemInput, itemDetails: MenuItem) => {
    if (cart.length > 0) {
      const existingFirst = menuItems.find((m) => m.id === cart[0].menuItemId);
      if (existingFirst && existingFirst.restaurantId !== itemDetails.restaurantId) {
        setCart([newItem]);
        notify('info', `Started a new bag from ${itemDetails.restaurantName || 'this kitchen'}.`);
        return;
      }
    }
    setCart((prev) => {
      const idx = prev.findIndex(
        (c) =>
          c.menuItemId === newItem.menuItemId &&
          JSON.stringify(c.selectedCustomizations) === JSON.stringify(newItem.selectedCustomizations)
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + newItem.quantity };
        return copy;
      }
      return [...prev, newItem];
    });
    notify('success', `Added ${itemDetails.name} to bag`);
  };

  const handleToggleFavorite = async (restaurantId: string) => {
    if (!user) {
      setAuthInitialTab('login');
      setAuthModalOpen(true);
      return;
    }
    try {
      const res = await apiRequest<{ favorited: boolean }>('/api/favorites/toggle', {
        method: 'POST',
        body: JSON.stringify({ restaurantId }),
      });
      setFavoriteIds((prev) =>
        res.favorited ? [...prev, restaurantId] : prev.filter((id) => id !== restaurantId)
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update favorites.');
    }
  };

  const handleSubmitSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setSupportModalOpen(false);
      setAuthModalOpen(true);
      return;
    }
    try {
      await apiRequest('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({ subject: supportSubject, description: supportDesc }),
      });
      setSupportSubject('');
      setSupportDesc('');
      setSupportModalOpen(false);
      notify('success', 'Support ticket submitted.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to submit ticket.');
    }
  };

  const totalBagCount = cart.reduce((acc, c) => acc + c.quantity, 0);
  const unreadNotifs = notifications.filter((n) => !n.isRead).length;
  const favoriteRestaurants = useMemo(
    () => restaurants.filter((r) => favoriteIds.includes(r.id)),
    [restaurants, favoriteIds]
  );

  const primaryNavLinks: Array<{ id: ActiveView; label: string }> = [
    { id: 'discover', label: t.navDiscover },
    { id: 'orders', label: t.navOrders },
    { id: 'partners', label: t.navPartners },
    { id: 'qa', label: t.navQaLab },
  ];

  const subNavLinks: Array<{ id: ActiveView; label: string }> = [
    { id: 'ai-lab', label: t.navAiLab },
    { id: 'pantry', label: t.navPantry },
    { id: 'group-feast', label: t.navGroupFeast },
    { id: 'rewards', label: t.navRewards },
  ];

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#FAF7F2] dark:bg-[#141416] text-[#141416] dark:text-[#FAF7F2] transition-colors">
        <OfflineIndicator />

        {/* Strict 3-Zone Top Bar */}
        <header className="sticky top-0 z-30 bg-[#FAF7F2]/95 dark:bg-[#141416]/95 backdrop-blur-sm border-b border-zinc-200/80 dark:border-zinc-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => setActiveView('discover')}
              className="font-display text-xl font-extrabold tracking-tight text-[#141416] dark:text-[#FAF7F2] whitespace-nowrap shrink-0"
            >
              {t.brand}
            </button>

            <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
              {primaryNavLinks.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => setActiveView(link.id)}
                  data-testid={`nav-${link.id}`}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                    activeView === link.id
                      ? 'border-orange-600 text-[#141416] dark:text-[#FAF7F2]'
                      : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-[#141416] dark:hover:text-[#FAF7F2]'
                  }`}
                >
                  {link.label}
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-2.5 shrink-0">
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                data-testid="cart-trigger-btn"
                className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <ShoppingBag className="w-4 h-4" />
                <span className="tabular-nums">Bag ({totalBagCount})</span>
              </button>
            </div>
          </div>
        </header>

        {/* Secondary Intelligence & Workspace Toolbar */}
        <div className="border-b border-zinc-200/70 dark:border-zinc-900 bg-white/70 dark:bg-zinc-900/40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-4 overflow-x-auto">
              <div className="flex md:hidden items-center gap-3">
                {primaryNavLinks.map((link) => (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => setActiveView(link.id)}
                    className={`whitespace-nowrap font-medium ${
                      activeView === link.id ? 'text-orange-600' : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {link.label}
                  </button>
                ))}
              </div>
              <span className="hidden md:inline text-zinc-300 dark:text-zinc-700">|</span>
              {subNavLinks.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => setActiveView(link.id)}
                  data-testid={`nav-${link.id}`}
                  className={`whitespace-nowrap font-semibold transition-colors ${
                    activeView === link.id
                      ? 'text-orange-600'
                      : 'text-zinc-700 dark:text-zinc-300 hover:text-orange-600'
                  }`}
                >
                  {link.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 ml-auto">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                data-testid="lang-select"
                aria-label="Select interface language"
                className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300"
              >
                <option value="en">English</option>
                <option value="kn">ಕನ್ನಡ</option>
                <option value="hi">हिन्दी</option>
              </select>

              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                data-testid="theme-toggle-btn"
                aria-label="Toggle dark or light mode"
                className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              </button>

              {user ? (
                <div className="flex items-center gap-2 relative">
                  <button
                    type="button"
                    onClick={async () => {
                      setNotifOpen((o) => !o);
                      if (unreadNotifs > 0) {
                        await apiRequest('/api/notifications/read-all', { method: 'PATCH' }).catch(() => {});
                        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                      }
                    }}
                    className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 relative"
                    aria-label="Notifications"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    {unreadNotifs > 0 && (
                      <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-orange-600 text-white text-[9px] flex items-center justify-center font-bold">
                        {unreadNotifs}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 top-9 w-72 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-lg p-3 z-40 space-y-2">
                      <div className="flex justify-between items-center pb-1 border-b border-zinc-100 dark:border-zinc-800">
                        <span className="font-semibold">Notifications</span>
                        <button type="button" onClick={() => setNotifOpen(false)}>
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {notifications.length === 0 ? (
                        <p className="text-zinc-500 py-2">No notifications yet.</p>
                      ) : (
                        notifications.slice(0, 5).map((n) => (
                          <div key={n.id} className="text-[11px] pb-1.5 border-b border-zinc-100 dark:border-zinc-800 last:border-0">
                            <p className="font-semibold text-zinc-900 dark:text-zinc-100">{n.title}</p>
                            <p className="text-zinc-500">{n.message}</p>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveView('profile')}
                    data-testid="profile-nav-btn"
                    className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-medium flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <UserIcon className="w-3.5 h-3.5 text-orange-600" />
                    <span className="max-w-[110px] truncate">{user.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    data-testid="logout-btn"
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-red-600"
                    aria-label="Sign out"
                    title="Sign out"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAuthInitialTab('login');
                    setAuthModalOpen(true);
                  }}
                  data-testid="open-auth-btn"
                  className="px-3 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-semibold text-zinc-900 dark:text-zinc-100 hover:border-orange-600 whitespace-nowrap"
                >
                  {t.signIn}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Animated Main Viewport */}
        <main>
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              {activeView === 'discover' && (
                <StorefrontView
                  language={language}
                  user={user}
                  restaurants={restaurants}
                  menuItems={menuItems}
                  coupons={coupons}
                  reviews={reviews}
                  favoriteIds={favoriteIds}
                  loading={loadingCatalog}
                  selectedLocation={selectedLocation}
                  onLocationChange={setSelectedLocation}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  vegFilter={vegFilter}
                  onVegFilterChange={setVegFilter}
                  onToggleFavorite={handleToggleFavorite}
                  onAddToCart={handleAddToCart}
                  onOpenArPreview={(item) => setArPreviewItem(item)}
                  onOpenPassport={(targetId) => setPassportTargetId(targetId)}
                  onNavigateView={(v) => setActiveView(v)}
                  onRequireAuth={() => {
                    setAuthInitialTab('login');
                    setAuthModalOpen(true);
                  }}
                  onNotify={notify}
                  onOpenSupport={() => setSupportModalOpen(true)}
                />
              )}

              {activeView === 'ai-lab' && (
                <AiFoodLabView
                  user={user}
                  menuItems={menuItems}
                  onAddToCart={handleAddToCart}
                  onOpenPassport={(id) => setPassportTargetId(id)}
                  onNotify={notify}
                />
              )}

              {activeView === 'pantry' && (
                <SmartPantryView
                  language={language}
                  menuItems={menuItems}
                  onAddToCart={handleAddToCart}
                  onNotify={notify}
                />
              )}

              {activeView === 'group-feast' && (
                <GroupFeastView
                  user={user}
                  restaurants={restaurants}
                  menuItems={menuItems}
                  onRequireAuth={() => {
                    setAuthInitialTab('login');
                    setAuthModalOpen(true);
                  }}
                  onOrderFinalized={(orderId) => {
                    setSelectedOrderId(orderId);
                    setActiveView('orders');
                  }}
                  onNotify={notify}
                />
              )}

              {activeView === 'orders' && (
                <OrdersTrackingView
                  user={user}
                  selectedOrderId={selectedOrderId}
                  onSelectOrderId={setSelectedOrderId}
                  onOpenPassport={(id) => setPassportTargetId(id)}
                  onRequireAuth={() => {
                    setAuthInitialTab('login');
                    setAuthModalOpen(true);
                  }}
                  onNotify={notify}
                />
              )}

              {activeView === 'rewards' && (
                <RewardsView
                  user={user}
                  onRequireAuth={() => {
                    setAuthInitialTab('login');
                    setAuthModalOpen(true);
                  }}
                  onRefreshUserPoints={(newTotal) =>
                    setUser((prev) => (prev ? { ...prev, loyaltyPoints: newTotal } : prev))
                  }
                  onNotify={notify}
                />
              )}

              {activeView === 'partners' && (
                <PartnerHubView
                  user={user}
                  onOpenAuth={(tab = 'login') => {
                    setAuthInitialTab(tab);
                    setAuthModalOpen(true);
                  }}
                  onNotify={notify}
                />
              )}

              {activeView === 'qa' && <QaTestingLabView onNotify={notify} />}

              {activeView === 'profile' && user && (
                <ProfileView
                  user={user}
                  addresses={addresses}
                  favorites={favoriteRestaurants}
                  onRefreshUser={(u) => setUser(u)}
                  onRefreshAddresses={loadUserExtras}
                  onNotify={notify}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Modals, Drawers & BiteBot */}
        <AuthModal
          isOpen={authModalOpen}
          initialTab={authInitialTab}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={handleAuthSuccess}
          onNotify={notify}
        />

        <ArFoodPreviewModal
          item={arPreviewItem}
          onClose={() => setArPreviewItem(null)}
          onAddToCart={(item) =>
            handleAddToCart({ menuItemId: item.id, quantity: 1, selectedCustomizations: [] }, item)
          }
        />

        <FoodPassportModal
          targetId={passportTargetId}
          onClose={() => setPassportTargetId(null)}
        />

        <CartCheckoutDrawer
          isOpen={cartOpen}
          onClose={() => setCartOpen(false)}
          cart={cart}
          onUpdateQty={(idx, delta) => {
            setCart((prev) => {
              const copy = [...prev];
              const nextQty = copy[idx].quantity + delta;
              if (nextQty <= 0) copy.splice(idx, 1);
              else copy[idx] = { ...copy[idx], quantity: nextQty };
              return copy;
            });
          }}
          onRemoveItem={(idx) => setCart((prev) => prev.filter((_, i) => i !== idx))}
          onClearCart={() => setCart([])}
          user={user}
          addresses={addresses}
          selectedLocation={selectedLocation}
          onRequireAuth={() => {
            setCartOpen(false);
            setAuthInitialTab('login');
            setAuthModalOpen(true);
          }}
          onOrderCompleted={(orderId) => {
            setCartOpen(false);
            setSelectedOrderId(orderId);
            setActiveView('orders');
          }}
          onNotify={notify}
        />

        {supportModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base">Help & Customer Support</h3>
                <button type="button" onClick={() => setSupportModalOpen(false)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSubmitSupport} className="space-y-3 text-xs">
                <input
                  type="text"
                  required
                  value={supportSubject}
                  onChange={(e) => setSupportSubject(e.target.value)}
                  placeholder="Subject"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                />
                <textarea
                  required
                  rows={3}
                  value={supportDesc}
                  onChange={(e) => setSupportDesc(e.target.value)}
                  placeholder="Describe your issue or feedback..."
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                />
                <button type="submit" className="w-full py-2.5 bg-orange-600 text-white font-semibold rounded-lg">
                  Submit Support Ticket
                </button>
              </form>
            </div>
          </div>
        )}

        <BiteBotWidget
          language={language}
          onLanguageChange={setLanguage}
          menuItems={menuItems}
          onAddItemToCart={(item) =>
            handleAddToCart({ menuItemId: item.id, quantity: 1, selectedCustomizations: [] }, item)
          }
          onApplyVegFilter={() => {
            setVegFilter('veg');
            setActiveView('discover');
          }}
          onApplySearch={(q) => {
            setSearchQuery(q);
            setActiveView('discover');
          }}
          onNavigateOrders={() => setActiveView('orders')}
          onNavigateGroupFeast={() => setActiveView('group-feast')}
        />

        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
        />
      </div>
    </ErrorBoundary>
  );
}
