import { useMemo, useState } from 'react';
import {
  Search,
  MapPin,
  Heart,
  Mic,
  MicOff,
  SlidersHorizontal,
  Sparkles,
  Plus,
  AlertTriangle,
  Star,
  Clock,
  Tag,
  X,
  MessageSquarePlus,
  Box,
  QrCode,
  ChefHat,
  Users,
  TrendingUp,
} from 'lucide-react';
import { motion } from 'motion/react';
import { TRANSLATIONS } from '../i18n/translations.ts';
import { apiRequest } from '../services/api.ts';
import { SurplusMealsSection } from './SurplusMealsSection.tsx';
import type {
  CartItemInput,
  Coupon,
  LanguageCode,
  MenuItem,
  Restaurant,
  Review,
  UserProfile,
} from '../types/index.ts';

interface StorefrontViewProps {
  language: LanguageCode;
  user: UserProfile | null;
  restaurants: Restaurant[];
  menuItems: MenuItem[];
  coupons: Coupon[];
  reviews: Review[];
  favoriteIds: string[];
  loading: boolean;
  selectedLocation: string;
  onLocationChange: (loc: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  vegFilter: 'all' | 'veg' | 'nonveg';
  onVegFilterChange: (v: 'all' | 'veg' | 'nonveg') => void;
  onToggleFavorite: (restaurantId: string) => void;
  onAddToCart: (item: CartItemInput, itemDetails: MenuItem) => void;
  onOpenArPreview: (item: MenuItem) => void;
  onOpenPassport: (targetId: string) => void;
  onNavigateView: (view: 'ai-lab' | 'pantry' | 'group-feast') => void;
  onRequireAuth: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
  onOpenSupport: () => void;
}

const CATEGORIES = ['All', 'Biryani', 'Pizza', 'South Indian', 'Burgers', 'Healthy Bowls'];
const LOCATIONS = [
  'Indiranagar, Bengaluru',
  'Koramangala 4th Block, Bengaluru',
  'Malleswaram, Bengaluru',
  'Church Street, Bengaluru',
  'Lavelle Road, Bengaluru',
];

export function StorefrontView({
  language,
  user,
  restaurants,
  menuItems,
  coupons,
  reviews,
  favoriteIds,
  loading,
  selectedLocation,
  onLocationChange,
  searchQuery,
  onSearchChange,
  vegFilter,
  onVegFilterChange,
  onToggleFavorite,
  onAddToCart,
  onOpenArPreview,
  onOpenPassport,
  onNavigateView,
  onRequireAuth,
  onNotify,
  onOpenSupport,
}: StorefrontViewProps) {
  const t = TRANSLATIONS[language];
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [maxPrice, setMaxPrice] = useState<number>(0);
  const [minRating, setMinRating] = useState<number>(0);
  const [sortBy, setSortBy] = useState<'popular' | 'rating' | 'price_asc' | 'fastest'>('popular');
  const [aiMatching, setAiMatching] = useState(false);
  const [aiMatchedIds, setAiMatchedIds] = useState<string[] | null>(null);
  const [aiExplanation, setAiExplanation] = useState('');
  const [listeningVoice, setListeningVoice] = useState(false);
  const [activeRestaurant, setActiveRestaurant] = useState<Restaurant | null>(null);
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [selectedCustoms, setSelectedCustoms] = useState<string[]>([]);
  const [specialNote, setSpecialNote] = useState('');

  const suggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const dishHits = menuItems
      .filter((m) => m.name.toLowerCase().includes(q) || m.ingredients.some((i) => i.toLowerCase().includes(q)))
      .slice(0, 4)
      .map((m) => m.name);
    const restHits = restaurants
      .filter((r) => r.name.toLowerCase().includes(q) || r.cuisine.toLowerCase().includes(q))
      .slice(0, 2)
      .map((r) => r.name);
    return Array.from(new Set([...dishHits, ...restHits])).slice(0, 5);
  }, [searchQuery, menuItems, restaurants]);

  const filteredItems = useMemo(() => {
    let list = [...menuItems];
    if (aiMatchedIds) {
      const idSet = new Set(aiMatchedIds);
      list = list.filter((i) => idSet.has(i.id));
    }
    if (selectedCategory !== 'All') {
      list = list.filter((i) => i.category === selectedCategory);
    }
    if (vegFilter === 'veg') list = list.filter((i) => i.isVeg);
    if (vegFilter === 'nonveg') list = list.filter((i) => !i.isVeg);
    if (maxPrice > 0) list = list.filter((i) => i.price <= maxPrice);
    if (minRating > 0) list = list.filter((i) => i.rating >= minRating);
    if (searchQuery.trim() && !aiMatchedIds) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q) ||
          i.category.toLowerCase().includes(q) ||
          (i.restaurantName ?? '').toLowerCase().includes(q) ||
          i.ingredients.some((ing) => ing.toLowerCase().includes(q))
      );
    }
    if (sortBy === 'price_asc') list.sort((a, b) => a.price - b.price);
    else if (sortBy === 'rating') list.sort((a, b) => b.rating - a.rating);
    else if (sortBy === 'fastest') list.sort((a, b) => a.prepTimeMins - b.prepTimeMins);
    else list.sort((a, b) => b.orderCount - a.orderCount);

    return list;
  }, [menuItems, aiMatchedIds, selectedCategory, vegFilter, maxPrice, minRating, searchQuery, sortBy]);

  const handleAiSemanticSearch = async () => {
    if (!searchQuery.trim()) {
      setAiMatchedIds(null);
      setAiExplanation('');
      return;
    }
    setAiMatching(true);
    try {
      const res = await apiRequest<{ itemIds: string[]; explanation: string }>('/api/ai/smart-search', {
        method: 'POST',
        body: JSON.stringify({ query: searchQuery }),
      });
      setAiMatchedIds(res.itemIds);
      setAiExplanation(res.explanation);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'AI Search unavailable.');
    } finally {
      setAiMatching(false);
    }
  };

  const handleVoiceSearch = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      onNotify('info', 'Voice recognition unavailable in this browser. Type your query in the search bar.');
      return;
    }

    const recognition = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    recognition.lang = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
    recognition.interimResults = false;
    setListeningVoice(true);

    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? '';
      if (transcript) {
        onSearchChange(transcript);
        setAiMatchedIds(null);
        onNotify('info', `Recognized speech: "${transcript}"`);
      }
    };
    recognition.onerror = () => {
      setListeningVoice(false);
      onNotify('error', 'Microphone permission denied or speech capture failed.');
    };
    recognition.onend = () => setListeningVoice(false);
    recognition.start();
  };

  const openCustomize = (item: MenuItem) => {
    if (!item.isAvailable) return;
    if (item.customizations.length === 0) {
      onAddToCart({ menuItemId: item.id, quantity: 1, selectedCustomizations: [] }, item);
      return;
    }
    setCustomizingItem(item);
    setSelectedCustoms([]);
    setSpecialNote('');
  };

  const restaurantMenu = useMemo(() => {
    if (!activeRestaurant) return [];
    return menuItems.filter((m) => m.restaurantId === activeRestaurant.id);
  }, [activeRestaurant, menuItems]);

  return (
    <div className="space-y-12 pb-16">
      {/* Editorial Asymmetric Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
        <div className="grid lg:grid-cols-12 gap-8 items-stretch">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="lg:col-span-7 flex flex-col justify-center space-y-6 py-4"
          >
            <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-600 dark:text-zinc-400">
              <div className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-orange-600" />
                <select
                  value={selectedLocation}
                  onChange={(e) => onLocationChange(e.target.value)}
                  data-testid="location-select"
                  aria-label="Delivery location"
                  className="bg-transparent font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none cursor-pointer"
                >
                  {LOCATIONS.map((loc) => (
                    <option key={loc} value={loc} className="bg-white dark:bg-zinc-900">
                      {loc}
                    </option>
                  ))}
                </select>
              </div>
              <span aria-hidden="true">·</span>
              <span>SHA-256 Freshness Passports</span>
              <span aria-hidden="true">·</span>
              <span>3D Dish Previews</span>
            </div>

            <h1
              className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#141416] dark:text-[#FAF7F2] leading-[1.1]"
              style={{ textWrap: 'balance' }}
            >
              {t.heroTitle}
            </h1>

            <p className="text-base text-zinc-600 dark:text-zinc-400 max-w-xl leading-relaxed">
              {t.heroSubtitle}
            </p>

            {/* Smart Search Bar */}
            <div className="relative max-w-2xl">
              <div className="flex flex-col sm:flex-row gap-2 p-2 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 shadow-sm">
                <div className="flex-1 flex items-center gap-2.5 px-2.5">
                  <Search className="w-4 h-4 text-zinc-400 shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      onSearchChange(e.target.value);
                      if (!e.target.value) {
                        setAiMatchedIds(null);
                        setAiExplanation('');
                      }
                    }}
                    data-testid="search-input"
                    placeholder={t.searchPlaceholder}
                    className="w-full py-1.5 text-sm bg-transparent text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        onSearchChange('');
                        setAiMatchedIds(null);
                        setAiExplanation('');
                      }}
                      className="text-zinc-400 hover:text-zinc-600"
                      aria-label="Clear search"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleVoiceSearch}
                    data-testid="voice-search-btn"
                    className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      listeningVoice
                        ? 'bg-red-600 text-white animate-voice-pulse'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {listeningVoice ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    {t.voiceBtn}
                  </button>
                  <button
                    type="button"
                    onClick={handleAiSemanticSearch}
                    disabled={aiMatching}
                    data-testid="ai-search-btn"
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#FF5A36] hover:opacity-95 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 transition-opacity whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {aiMatching ? 'Matching...' : t.aiSearchBtn}
                  </button>
                </div>
              </div>

              {suggestions.length > 0 && !aiMatchedIds && (
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <span>Suggestions:</span>
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => onSearchChange(s)}
                      className="underline decoration-zinc-300 dark:decoration-zinc-700 hover:text-orange-600 transition-colors"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}

              {aiExplanation && (
                <div className="mt-2.5 flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900 text-xs text-orange-900 dark:text-orange-200">
                  <span>{aiExplanation}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAiMatchedIds(null);
                      setAiExplanation('');
                    }}
                    className="font-semibold underline shrink-0"
                  >
                    Clear AI filter
                  </button>
                </div>
              )}
            </div>

            {/* Intelligence Feature Launchers */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigateView('ai-lab')}
                className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-orange-500 text-left transition-colors"
              >
                <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-orange-600" /> Mood Scanner
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5">Match cravings & macros</p>
              </button>
              <button
                type="button"
                onClick={() => onNavigateView('pantry')}
                className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-orange-500 text-left transition-colors"
              >
                <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <ChefHat className="w-3.5 h-3.5 text-orange-600" /> Smart Pantry AI
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5">Fridge photo → dishes</p>
              </button>
              <button
                type="button"
                onClick={() => onNavigateView('group-feast')}
                className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-orange-500 text-left transition-colors"
              >
                <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-orange-600" /> Group Feast
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5">Live WebSocket split bag</p>
              </button>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4 }}
            className="lg:col-span-5"
          >
            <div className="h-64 sm:h-80 lg:h-full min-h-[300px] rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-[#141416] relative shadow-md">
              <img
                src="/src/assets/images/hero_smartbite_feast_1796101258397.jpg"
                alt="Curated gourmet spread of wood-fired pizza, saffron biryani, masala dosa, and harvest bowl"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 p-5 bg-gradient-to-t from-black/85 via-black/45 to-transparent text-white space-y-1">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-orange-400">
                  Live Bengaluru Ecosystem
                </p>
                <p className="text-xs font-medium text-zinc-200">
                  5 Partner Kitchens · Predictive ETA · Instant Server Coupon Quote
                </p>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Featured Kitchens */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              {t.featuredRestaurants}
            </h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Inspect verified kitchen menus, allergen disclosures, and prep times
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateView('ai-lab')}
            className="text-xs font-semibold text-orange-600 hover:underline flex items-center gap-1"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            Explore Food Value Matrix
          </button>
        </div>

        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-72 rounded-xl bg-zinc-200/60 dark:bg-zinc-900 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {restaurants.map((rest) => {
              const isFav = favoriteIds.includes(rest.id);
              return (
                <article
                  key={rest.id}
                  data-testid={`restaurant-card-${rest.id}`}
                  className="group bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden hover:shadow-md transition-all duration-200 flex flex-col"
                >
                  <div
                    onClick={() => setActiveRestaurant(rest)}
                    className="relative aspect-[4/3] bg-zinc-100 dark:bg-zinc-800 overflow-hidden cursor-pointer"
                  >
                    <img
                      src={rest.imageUrl}
                      alt={rest.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(rest.id);
                      }}
                      aria-label={isFav ? 'Remove from favorites' : 'Save to favorites'}
                      className="absolute top-3 right-3 p-2 rounded-full bg-white/90 dark:bg-zinc-900/90 text-zinc-700 dark:text-zinc-200 hover:text-red-600 transition-colors"
                    >
                      <Heart className={`w-4 h-4 ${isFav ? 'fill-red-600 text-red-600' : ''}`} />
                    </button>
                    <div className="absolute bottom-3 left-3 right-3 text-white">
                      <p className="text-xs text-zinc-200 truncate">{rest.cuisine}</p>
                    </div>
                  </div>
                  <div
                    onClick={() => setActiveRestaurant(rest)}
                    className="p-4 flex-1 flex flex-col justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold text-base text-zinc-900 dark:text-zinc-100 truncate">
                          {rest.name}
                        </h3>
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums shrink-0 flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-orange-500 text-orange-500" />
                          {rest.rating.toFixed(1)}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-2">
                        {rest.description}
                      </p>
                    </div>
                    <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                      <span>{rest.deliveryTimeMins} min</span>
                      <span aria-hidden="true">·</span>
                      <span>₹{rest.priceForTwo} for two</span>
                      <span aria-hidden="true">·</span>
                      <span className={rest.isOpen ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-red-600 font-medium'}>
                        {rest.isOpen ? 'Open' : 'Closed'}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Filter Toolbar & Recommended Dishes */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              {t.popularDishes}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Showing {filteredItems.length} dishes with 3D plating previews, macros & SHA-256 Freshness Passports
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-1 bg-zinc-100 dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium">
              <button
                type="button"
                onClick={() => onVegFilterChange('all')}
                className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                  vegFilter === 'all' ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs' : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {t.allDishes}
              </button>
              <button
                type="button"
                onClick={() => onVegFilterChange('veg')}
                data-testid="veg-filter-btn"
                className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                  vegFilter === 'veg' ? 'bg-emerald-600 text-white shadow-xs' : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {t.vegOnly}
              </button>
              <button
                type="button"
                onClick={() => onVegFilterChange('nonveg')}
                className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                  vegFilter === 'nonveg' ? 'bg-red-600 text-white shadow-xs' : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {t.nonVegOnly}
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400" />
              <select
                value={maxPrice}
                onChange={(e) => setMaxPrice(Number(e.target.value))}
                aria-label="Filter by max price"
                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200"
              >
                <option value={0}>Any Price</option>
                <option value={150}>Under ₹150</option>
                <option value={200}>Under ₹200</option>
                <option value={300}>Under ₹300</option>
              </select>
              <select
                value={minRating}
                onChange={(e) => setMinRating(Number(e.target.value))}
                aria-label="Filter by minimum rating"
                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200"
              >
                <option value={0}>Any Rating</option>
                <option value={4.7}>4.7★ & above</option>
                <option value={4.8}>4.8★ & above</option>
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="Sort dishes"
                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200"
              >
                <option value="popular">Popular</option>
                <option value="rating">Top Rated</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="fastest">Fastest Prep</option>
              </select>
            </div>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              data-testid={`category-tab-${cat.toLowerCase().replace(/\s+/g, '-')}`}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                selectedCategory === cat
                  ? 'bg-[#141416] dark:bg-orange-600 text-white border-[#141416] dark:border-orange-600'
                  : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Dishes Grid */}
        {filteredItems.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl space-y-2">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">No dishes match your active filters.</p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('All');
                onVegFilterChange('all');
                setMaxPrice(0);
                setMinRating(0);
                onSearchChange('');
                setAiMatchedIds(null);
              }}
              className="text-xs font-semibold text-orange-600 underline"
            >
              Reset all filters
            </button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredItems.map((item) => (
              <article
                key={item.id}
                data-testid={`menu-item-card-${item.id}`}
                className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden flex flex-col hover:shadow-md transition-shadow"
              >
                <div className="relative aspect-[4/3] bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover ${!item.isAvailable ? 'grayscale opacity-60' : ''}`}
                  />
                  {!item.isAvailable && (
                    <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                      <span className="px-3 py-1 bg-zinc-900 text-white text-xs font-semibold rounded-md">
                        {t.outOfStock}
                      </span>
                    </div>
                  )}
                  <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenArPreview(item)}
                      data-testid={`ar-preview-${item.id}`}
                      className="px-2.5 py-1 rounded-lg bg-[#141416]/85 hover:bg-[#141416] text-white text-[11px] font-medium backdrop-blur-xs flex items-center gap-1"
                    >
                      <Box className="w-3 h-3 text-orange-400" />
                      3D View
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenPassport(item.id)}
                      data-testid={`passport-btn-${item.id}`}
                      className="px-2.5 py-1 rounded-lg bg-white/90 hover:bg-white text-zinc-900 text-[11px] font-medium backdrop-blur-xs flex items-center gap-1"
                    >
                      <QrCode className="w-3 h-3 text-orange-600" />
                      Passport
                    </button>
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="truncate font-medium">
                        <span className={item.isVeg ? 'text-emerald-600' : 'text-red-600'}>
                          {item.isVeg ? '● Veg' : '▲ Non-Veg'}
                        </span>
                        <span aria-hidden="true"> · </span>
                        {item.restaurantName}
                      </span>
                      <span className="tabular-nums shrink-0 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {item.prepTimeMins}m
                      </span>
                    </div>

                    <h3 className="font-semibold text-base text-zinc-900 dark:text-zinc-100 leading-snug">
                      {item.name}
                    </h3>

                    <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                      {item.description}
                    </p>

                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 pt-1 tabular-nums">
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">
                        {item.calories} kcal · {item.proteinG}g protein
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>
                        Allergens: {item.allergens.length > 0 ? item.allergens.join(', ') : 'None declared'}
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                        ₹{item.price}
                      </span>
                      <span className="text-xs text-zinc-400 ml-2 tabular-nums">
                        ★ {item.rating.toFixed(1)}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!item.isAvailable}
                      onClick={() => openCustomize(item)}
                      data-testid={`add-to-cart-${item.id}`}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        item.isAvailable
                          ? 'bg-orange-600 hover:bg-orange-700 text-white'
                          : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500 cursor-not-allowed'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {item.isAvailable ? t.addToCart : t.outOfStock}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Food Waste Intelligence & Surplus Meals Rescue */}
      <SurplusMealsSection user={user} onRequireAuth={onRequireAuth} onNotify={onNotify} />

      {/* Offers & Verified Customer Reviews */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-8 pt-4">
        <div className="lg:col-span-5 space-y-4">
          <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Active Offers</h2>
          <div className="space-y-3">
            {coupons.map((cpn) => (
              <div
                key={cpn.id}
                className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Tag className="w-3.5 h-3.5 text-orange-600" />
                    <span className="font-mono text-sm font-bold text-zinc-900 dark:text-zinc-100">
                      {cpn.code}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">{cpn.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(cpn.code).catch(() => {});
                    onNotify('info', `Copied coupon code ${cpn.code}`);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 shrink-0"
                >
                  Copy
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Verified Customer Reviews</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {reviews.slice(0, 4).map((rv) => (
              <div
                key={rv.id}
                className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">{rv.userName}</span>
                  <span className="text-orange-600 font-semibold tabular-nums">{rv.rating}.0 ★</span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">{rv.comment}</p>
                <p className="text-[11px] text-zinc-400">{rv.restaurantName}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Clean Footer */}
      <footer className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 border-t border-zinc-200 dark:border-zinc-800">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-400">
          <div className="space-y-1">
            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
              SmartBite AI — {t.tagline}
            </p>
            <p>
              Allergy Notice: Ingredient & allergen data is supplied by partner kitchens; AI recommendations do not replace medical allergen verification.
            </p>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onOpenSupport}
              className="flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-300 hover:text-orange-600"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              Help & Complaints
            </button>
            <span>support@smartbite.local</span>
          </div>
        </div>
      </footer>

      {/* Restaurant Menu Drawer Modal */}
      {activeRestaurant && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl bg-[#FAF7F2] dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
              <div>
                <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">{activeRestaurant.name}</h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {activeRestaurant.cuisine} · {activeRestaurant.address} · {activeRestaurant.deliveryTimeMins} min
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveRestaurant(null)}
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4">
              {restaurantMenu.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-4 pb-4 border-b border-zinc-200/80 dark:border-zinc-800 last:border-0"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className={item.isVeg ? 'text-emerald-600 font-semibold' : 'text-red-600 font-semibold'}>
                        {item.isVeg ? 'Veg' : 'Non-Veg'}
                      </span>
                      <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">{item.name}</span>
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">{item.description}</p>
                    <p className="text-[11px] text-zinc-400">
                      Ingredients: {item.ingredients.join(', ')}
                      {item.allergens.length > 0 && ` · Allergens: ${item.allergens.join(', ')}`}
                    </p>
                  </div>
                  <div className="text-right shrink-0 space-y-1.5">
                    <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">₹{item.price}</p>
                    <button
                      type="button"
                      disabled={!item.isAvailable}
                      onClick={() => openCustomize(item)}
                      className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:bg-zinc-300 text-white text-xs font-semibold"
                    >
                      {item.isAvailable ? 'Add' : 'Unavailable'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Customization Modal */}
      {customizingItem && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">Customize {customizingItem.name}</h3>
              <button type="button" onClick={() => setCustomizingItem(null)} className="text-zinc-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {customizingItem.allergens.length > 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Contains: {customizingItem.allergens.join(', ')}</span>
                </div>
              )}
              <div className="space-y-2">
                <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Optional Add-ons</p>
                {customizingItem.customizations.map((opt) => {
                  const checked = selectedCustoms.includes(opt.name);
                  return (
                    <label
                      key={opt.name}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 cursor-pointer text-sm"
                    >
                      <span className="flex items-center gap-2 text-zinc-800 dark:text-zinc-200">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedCustoms((prev) =>
                              checked ? prev.filter((x) => x !== opt.name) : [...prev, opt.name]
                            )
                          }
                          className="accent-orange-600"
                        />
                        {opt.name}
                      </span>
                      <span className="text-xs font-medium text-zinc-500 tabular-nums">
                        {opt.priceDelta > 0 ? `+₹${opt.priceDelta}` : 'Free'}
                      </span>
                    </label>
                  );
                })}
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Special Kitchen Instructions
                </label>
                <input
                  type="text"
                  value={specialNote}
                  onChange={(e) => setSpecialNote(e.target.value)}
                  placeholder="e.g., Less oil, pack raita separately"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  onAddToCart(
                    {
                      menuItemId: customizingItem.id,
                      quantity: 1,
                      selectedCustomizations: selectedCustoms,
                      specialInstructions: specialNote,
                    },
                    customizingItem
                  );
                  setCustomizingItem(null);
                }}
                className="w-full py-2.5 bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold rounded-lg"
              >
                Add Customized Item to Bag
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
