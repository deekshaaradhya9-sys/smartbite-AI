import { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Flame,
  TrendingUp,
  Plus,
  Cpu,
  CheckCircle2,
  SlidersHorizontal,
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
  CartItemInput,
  MenuItem,
  MoodOption,
  MoodScanResponse,
  PriceComparisonItem,
  UserProfile,
} from '../types/index.ts';

interface AiFoodLabViewProps {
  user: UserProfile | null;
  menuItems: MenuItem[];
  onAddToCart: (item: CartItemInput, itemDetails: MenuItem) => void;
  onOpenPassport: (id: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const MOODS: Array<{ id: MoodOption; subtitle: string }> = [
  { id: 'Happy', subtitle: 'Vibrant flavors & crowd favorites' },
  { id: 'Tired', subtitle: 'Warm, soothing, comforting picks' },
  { id: 'Hungry', subtitle: 'Hearty & protein-rich portions' },
  { id: 'Relaxed', subtitle: 'Balanced bowls & light plates' },
  { id: 'Stressed', subtitle: 'Gentle, nourishing comfort food' },
  { id: 'Celebrating', subtitle: 'Signature feasts & gourmet specials' },
  { id: 'Looking for something new', subtitle: 'Chef discoveries & regional icons' },
];

export function AiFoodLabView({
  user,
  menuItems,
  onAddToCart,
  onOpenPassport,
  onNotify,
}: AiFoodLabViewProps) {
  const [selectedMood, setSelectedMood] = useState<MoodOption>('Hungry');
  const [budget, setBudget] = useState<number>(350);
  const [dietaryPref, setDietaryPref] = useState<'all' | 'veg' | 'high_protein'>('all');
  const [includeHistory, setIncludeHistory] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [moodResult, setMoodResult] = useState<MoodScanResponse | null>(null);

  // Nutrition & Smart Price Intelligence (Web Worker + Server fallback)
  const [catFilter, setCatFilter] = useState('All');
  const [maxCalories, setMaxCalories] = useState<number>(0);
  const [minProtein, setMinProtein] = useState<number>(0);
  const [comparisons, setComparisons] = useState<PriceComparisonItem[]>([]);
  const [workerActive, setWorkerActive] = useState(false);

  useEffect(() => {
    if (menuItems.length === 0) return;

    if (typeof Worker !== 'undefined') {
      try {
        const worker = new Worker(new URL('../workers/nutritionWorker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onmessage = (event: MessageEvent<PriceComparisonItem[]>) => {
          setComparisons(event.data);
          setWorkerActive(true);
        };
        worker.onerror = () => {
          setWorkerActive(false);
          apiRequest<{ items: PriceComparisonItem[] }>(
            `/api/intelligence/price-compare?category=${encodeURIComponent(catFilter)}`
          )
            .then((r) => setComparisons(r.items))
            .catch(() => {});
        };
        worker.postMessage({
          items: menuItems,
          category: catFilter,
          maxCalories,
          minProtein,
        });
        return () => worker.terminate();
      } catch {
        setWorkerActive(false);
      }
    }

    apiRequest<{ items: PriceComparisonItem[] }>(
      `/api/intelligence/price-compare?category=${encodeURIComponent(catFilter)}`
    )
      .then((r) => setComparisons(r.items))
      .catch(() => {});
  }, [menuItems, catFilter, maxCalories, minProtein]);

  const handleMoodScan = async () => {
    setScanning(true);
    try {
      const res = await apiRequest<MoodScanResponse>('/api/ai/mood-scan', {
        method: 'POST',
        body: JSON.stringify({
          mood: selectedMood,
          budget,
          dietaryPref,
          includeOrderHistory: includeHistory && Boolean(user),
        }),
      });
      setMoodResult(res);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Mood Scanner could not complete.');
    } finally {
      setScanning(false);
    }
  };

  const chartData = useMemo(
    () =>
      comparisons.slice(0, 6).map((c) => ({
        name: c.name.length > 16 ? `${c.name.slice(0, 15)}…` : c.name,
        valueScore: c.valueScore,
        proteinPer100Rs: c.proteinPer100Rs,
      })),
    [comparisons]
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-orange-600 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> Food Intelligence Studio
          </p>
          <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
            AI Food Mood Scanner & Nutrition Value Engine
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Every pick is grounded in live partner kitchen records, verified macros, and server-side pricing.
          </p>
        </div>
        <div className="text-xs text-zinc-500 flex items-center gap-1.5">
          <Cpu className="w-4 h-4 text-orange-600" />
          {workerActive ? 'Background Web Worker active for scoring' : 'Server scoring engine active'}
        </div>
      </div>

      {/* Section 1: AI Food Mood Scanner */}
      <section className="grid lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-5">
          <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">1. Select Your Current Mood</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {MOODS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMood(m.id)}
                data-testid={`mood-option-${m.id.toLowerCase().replace(/\s+/g, '-')}`}
                className={`p-3 rounded-xl border text-left transition-all ${
                  selectedMood === m.id
                    ? 'border-orange-600 bg-orange-50/70 dark:bg-orange-950/30 text-zinc-900 dark:text-zinc-100'
                    : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                <p className="text-xs font-bold">{m.id}</p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">{m.subtitle}</p>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs pt-2">
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1">Max Budget (₹)</label>
              <input
                type="number"
                min={100}
                max={2000}
                step={25}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1">Dietary Preference</label>
              <select
                value={dietaryPref}
                onChange={(e) => setDietaryPref(e.target.value as typeof dietaryPref)}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
              >
                <option value="all">Balanced (All)</option>
                <option value="veg">Pure Veg Only</option>
                <option value="high_protein">High Protein (≥20g)</option>
              </select>
            </div>
          </div>

          {user && (
            <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={includeHistory}
                onChange={(e) => setIncludeHistory(e.target.checked)}
                className="accent-orange-600"
              />
              Consent to personalize using my recent order history
            </label>
          )}

          <button
            type="button"
            disabled={scanning}
            onClick={handleMoodScan}
            data-testid="run-mood-scan-btn"
            className="w-full py-3 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            {scanning ? 'Scanning Kitchen Menus...' : `Match Dishes for "${selectedMood}"`}
          </button>
        </div>

        <div className="lg:col-span-7 space-y-4">
          {!moodResult ? (
            <div className="p-10 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 bg-white/60 dark:bg-zinc-900/40 text-center space-y-2">
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                Choose your mood and run the AI Food Mood Scanner
              </p>
              <p className="text-xs text-zinc-500 max-w-md mx-auto">
                Gemini matches real in-stock menu dishes to your mood, dietary preference, and budget without inventing items or prices.
              </p>
            </div>
          ) : (
            <div className="p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-4">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-orange-600">
                  Mood Match · {moodResult.mood}
                </span>
                <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200 mt-1">{moodResult.summary}</p>
              </div>

              <div className="space-y-3">
                {moodResult.recommendations.map((rec) => {
                  const dish = menuItems.find((m) => m.id === rec.menuItemId);
                  if (!dish) return null;
                  return (
                    <div
                      key={dish.id}
                      className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-[#FAF7F2] dark:bg-zinc-950 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <img
                          src={dish.imageUrl}
                          alt={dish.name}
                          className="w-16 h-16 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className={dish.isVeg ? 'text-emerald-600 font-semibold' : 'text-red-600 font-semibold'}>
                              {dish.isVeg ? '● Veg' : '▲ Non-Veg'}
                            </span>
                            <span className="text-zinc-500">{dish.restaurantName}</span>
                          </div>
                          <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 truncate">
                            {dish.name}
                          </h3>
                          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">{rec.reason}</p>
                        </div>
                      </div>
                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                        <span className="font-bold text-sm tabular-nums text-zinc-900 dark:text-zinc-100">
                          ₹{dish.price}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenPassport(dish.id)}
                            className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-[11px] font-medium"
                          >
                            Passport
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onAddToCart({ menuItemId: dish.id, quantity: 1, selectedCustomizations: [] }, dish)
                            }
                            className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-zinc-400">{moodResult.disclaimer}</p>
            </div>
          )}
        </div>
      </section>

      {/* Section 2: Nutrition Insight Engine & Smart Food Price Intelligence */}
      <section className="space-y-5 pt-4 border-t border-zinc-200 dark:border-zinc-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-orange-600" />
              Nutrition Insight & Smart Price Value Matrix
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Compares protein density per ₹100, calorie limits, and rating-adjusted value scores across live kitchens.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400" />
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
            >
              {['All', 'Biryani', 'Pizza', 'South Indian', 'Burgers', 'Healthy Bowls'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={maxCalories}
              onChange={(e) => setMaxCalories(Number(e.target.value))}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
            >
              <option value={0}>Any Calories</option>
              <option value={450}>≤ 450 kcal</option>
              <option value={650}>≤ 650 kcal</option>
            </select>
            <select
              value={minProtein}
              onChange={(e) => setMinProtein(Number(e.target.value))}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
            >
              <option value={0}>Any Protein</option>
              <option value={15}>≥ 15g Protein</option>
              <option value={25}>≥ 25g Protein</option>
            </select>
          </div>
        </div>

        {/* Recharts Value Score Visualization */}
        {chartData.length > 0 && (
          <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3">
            <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Top Dish Value Score (0–100) vs Protein Efficiency (g per ₹100)
            </p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="valueScore" name="Value Score" fill="#EA580C" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="proteinPer100Rs" name="Protein / ₹100" fill="#141416" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Comparison Table */}
        <div className="border border-zinc-200 dark:border-zinc-800 rounded-2xl bg-white dark:bg-zinc-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-500">
                  <th className="py-3 px-4">Dish & Kitchen</th>
                  <th className="py-3 px-4">Price</th>
                  <th className="py-3 px-4">Calories</th>
                  <th className="py-3 px-4">Protein</th>
                  <th className="py-3 px-4">Protein / ₹100</th>
                  <th className="py-3 px-4">Macro Status</th>
                  <th className="py-3 px-4">Value Score</th>
                  <th className="py-3 px-4">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 tabular-nums">
                {comparisons.map((row) => {
                  const fullItem = menuItems.find((m) => m.id === row.menuItemId);
                  return (
                    <tr key={row.menuItemId} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100">{row.name}</p>
                        <p className="text-[11px] text-zinc-500">{row.restaurantName}</p>
                      </td>
                      <td className="py-3 px-4 font-bold">₹{row.price}</td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1">
                          <Flame className="w-3 h-3 text-orange-600" />
                          {row.calories} kcal
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold">{row.proteinG}g</td>
                      <td className="py-3 px-4 font-mono">{row.proteinPer100Rs}g</td>
                      <td className="py-3 px-4">
                        {row.nutritionVerified ? (
                          <span className="text-emerald-600 font-medium inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Partner Verified
                          </span>
                        ) : (
                          <span className="text-zinc-500">Estimated</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-bold text-orange-600">{row.valueScore}/100</td>
                      <td className="py-3 px-4">
                        {fullItem && (
                          <button
                            type="button"
                            onClick={() =>
                              onAddToCart({ menuItemId: fullItem.id, quantity: 1, selectedCustomizations: [] }, fullItem)
                            }
                            className="px-2.5 py-1 rounded bg-orange-600 hover:bg-orange-700 text-white font-semibold"
                          >
                            Add
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
