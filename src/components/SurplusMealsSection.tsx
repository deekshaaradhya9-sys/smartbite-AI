import { useEffect, useState } from 'react';
import { Leaf, Clock, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type { SurplusListing, UserProfile } from '../types/index.ts';

interface SurplusMealsSectionProps {
  user: UserProfile | null;
  onRequireAuth: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function SurplusMealsSection({ user, onRequireAuth, onNotify }: SurplusMealsSectionProps) {
  const [listings, setListings] = useState<SurplusListing[]>([]);

  const loadSurplus = () => {
    apiRequest<{ listings: SurplusListing[] }>('/api/surplus')
      .then((res) => setListings(res.listings))
      .catch(() => {});
  };

  useEffect(() => {
    loadSurplus();
  }, []);

  const handleClaimSurplus = async (listing: SurplusListing) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiRequest<{ reserved: boolean; portionsLeft: number }>(
        `/api/surplus/${listing.id}/claim`,
        { method: 'POST' }
      );
      onNotify('success', `Reserved "${listing.title}" (${res.portionsLeft} left).`);
      loadSurplus();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to reserve surplus meal.');
    }
  };

  if (listings.length === 0) return null;

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <Leaf className="w-3.5 h-3.5" /> Food Waste Intelligence & Rescue
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 mt-0.5">
            Fresh Surplus Boxes & NGO Donation Batches
          </h2>
        </div>
        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          Same-day kitchen batches with strict collection windows
        </span>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {listings.map((item) => (
          <article
            key={item.id}
            className="p-5 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-zinc-900 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wide">
                  {item.listingType === 'donation' ? 'NGO Community Batch' : 'Surplus Rescue Deal'}
                </span>
                <span className="font-mono text-zinc-500 tabular-nums">{item.portionsLeft} left</span>
              </div>
              <h3 className="font-bold text-base text-zinc-900 dark:text-zinc-100">{item.title}</h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{item.restaurantName}</p>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">{item.description}</p>
              <div className="pt-2 space-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                <p className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                  Pickup Window: {item.collectionWindow}
                </p>
                <p className="flex items-start gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  {item.safetyCondition}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div className="tabular-nums">
                {item.listingType === 'donation' ? (
                  <span className="text-base font-bold text-emerald-600">₹0 (NGO)</span>
                ) : (
                  <>
                    <span className="text-base font-bold text-zinc-900 dark:text-zinc-100">₹{item.surplusPrice}</span>
                    <span className="text-xs text-zinc-400 line-through ml-2">₹{item.originalPrice}</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleClaimSurplus(item)}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                {item.listingType === 'donation' ? 'Reserve Batch' : 'Reserve Rescue'}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
