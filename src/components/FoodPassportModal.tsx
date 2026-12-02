import { useEffect, useState } from 'react';
import { QrCode, ShieldCheck, X, AlertTriangle, ThermometerSnowflake, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type { FoodPassport } from '../types/index.ts';

interface FoodPassportModalProps {
  targetId: string | null;
  onClose: () => void;
}

export function FoodPassportModal({ targetId, onClose }: FoodPassportModalProps) {
  const [passport, setPassport] = useState<FoodPassport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!targetId) return;
    setLoading(true);
    setError('');
    setPassport(null);
    apiRequest<{ passport: FoodPassport }>(`/api/passports/${encodeURIComponent(targetId)}`)
      .then((res) => setPassport(res.passport))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load Food Passport.'))
      .finally(() => setLoading(false));
  }, [targetId]);

  if (!targetId) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Food Freshness Passport"
    >
      <div className="w-full max-w-xl bg-[#FAF7F2] dark:bg-[#141416] border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-2xl max-h-[88vh] flex flex-col">
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-orange-600" />
            <div>
              <h3 className="font-bold text-base text-zinc-900 dark:text-zinc-100">
                Food Freshness & Origin Passport
              </h3>
              <p className="text-[11px] text-zinc-500">Cryptographic SHA-256 record integrity verification</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
            aria-label="Close Food Passport"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          {loading && (
            <div className="py-12 text-center text-zinc-500">Generating SHA-256 Passport & QR certificate...</div>
          )}

          {error && (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {passport && (
            <>
              <div className="flex flex-col sm:flex-row gap-5 items-center bg-white dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800">
                <img
                  src={passport.qrDataUrl}
                  alt={`QR Code for ${passport.title}`}
                  className="w-36 h-36 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white p-1 shrink-0"
                />
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={`font-semibold ${passport.isVeg ? 'text-emerald-600' : 'text-red-600'}`}>
                      {passport.isVeg ? '● Pure Veg' : '▲ Non-Veg'}
                    </span>
                    <span className="text-zinc-400">·</span>
                    <span className="font-mono text-zinc-500">{passport.id}</span>
                  </div>
                  <h4 className="text-base font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                    {passport.title}
                  </h4>
                  <p className="text-zinc-600 dark:text-zinc-400">{passport.restaurantName}</p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Record Timestamp: {new Date(passport.preparedAt).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100">Declared Ingredients</p>
                  <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {passport.ingredients.length > 0 ? passport.ingredients.join(', ') : 'Not specified'}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 space-y-1.5">
                  <p className="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Allergen Disclosures
                  </p>
                  <p className="text-amber-800 dark:text-amber-300 leading-relaxed">
                    {passport.allergens.length > 0 ? passport.allergens.join(', ') : 'No major allergens declared by kitchen'}
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">Kitchen Sourcing & Prep Station</p>
                <p className="text-zinc-600 dark:text-zinc-400">{passport.sourcingNote}</p>
                <p className="font-semibold text-zinc-900 dark:text-zinc-100 pt-2 flex items-center gap-1.5">
                  <ThermometerSnowflake className="w-3.5 h-3.5 text-orange-600" />
                  Storage & Consumption Guidance
                </p>
                <p className="text-zinc-600 dark:text-zinc-400">{passport.storageInstructions}</p>
              </div>

              <div className="p-4 rounded-xl bg-zinc-900 text-zinc-200 space-y-1.5">
                <p className="font-semibold text-orange-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  SHA-256 Record Verification Hash
                </p>
                <p className="font-mono text-[11px] break-all text-zinc-300" data-testid="passport-sha256">
                  {passport.sha256Hash}
                </p>
                <p className="text-[11px] text-zinc-400 pt-1">{passport.integrityNotice}</p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
