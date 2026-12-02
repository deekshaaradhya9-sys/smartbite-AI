import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Copy, Flame, Gift, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type { LoyaltyOverview, UserProfile } from '../types/index.ts';

interface RewardsViewProps {
  user: UserProfile | null;
  onRequireAuth: () => void;
  onRefreshUserPoints: (newTotal: number) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function RewardsView({
  user,
  onRequireAuth,
  onRefreshUserPoints,
  onNotify,
}: RewardsViewProps) {
  const [loyalty, setLoyalty] = useState<LoyaltyOverview | null>(null);
  const [loading, setLoading] = useState(false);

  const loadRewards = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await apiRequest<{ loyalty: LoyaltyOverview }>('/api/rewards');
      setLoyalty(res.loyalty);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load rewards.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRewards();
  }, [user?.id]);

  const handleClaim = async (challengeId: string) => {
    try {
      const res = await apiRequest<{ pointsAwarded: number; newTotal: number }>('/api/rewards/claim-challenge', {
        method: 'POST',
        body: JSON.stringify({ challengeId }),
      });
      onNotify('success', `Claimed +${res.pointsAwarded} SmartBite points!`);
      onRefreshUserPoints(res.newTotal);
      loadRewards();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to claim challenge.');
    }
  };

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <Award className="w-10 h-10 text-orange-600 mx-auto" />
        <h2 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Loyalty & Rewards 2.0</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Sign in to unlock Bronze-to-Platinum tiers, daily SmartBite challenges, referral rewards, and verified achievement badges.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-5 py-2.5 bg-orange-600 text-white text-sm font-semibold rounded-lg"
        >
          Sign In to View Rewards
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="pb-6 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-orange-600">SmartBite Loyalty 2.0</p>
          <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
            Tiers, Daily Challenges & Badges
          </h1>
        </div>
        {loyalty && (
          <div className="flex items-center gap-3 text-xs">
            <span className="font-mono px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
              Referral: <strong>{loyalty.referralCode}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(loyalty.referralCode).catch(() => {});
                onNotify('info', `Copied referral code ${loyalty.referralCode}`);
              }}
              className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-orange-600 text-white font-semibold flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5" /> Share
            </button>
          </div>
        )}
      </div>

      {loading || !loyalty ? (
        <p className="text-xs text-zinc-500">Loading your loyalty wallet...</p>
      ) : (
        <>
          {/* Tier Banner */}
          <div className="p-6 rounded-2xl bg-[#141416] text-white grid sm:grid-cols-3 gap-6 items-center">
            <div>
              <p className="text-xs text-zinc-400">Current Tier</p>
              <p className="text-3xl font-bold text-orange-500 mt-0.5">{loyalty.tier}</p>
              <p className="text-xs text-zinc-400 mt-1">
                {Math.max(0, loyalty.nextTierPoints - loyalty.points)} pts to next tier
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-400">Verified Points Balance</p>
              <p className="text-3xl font-bold tabular-nums mt-0.5">{loyalty.points} pts</p>
              <div className="h-2 rounded-full bg-zinc-800 mt-2 overflow-hidden">
                <div
                  className="h-full bg-orange-500 rounded-full"
                  style={{ width: `${Math.min(100, Math.round((loyalty.points / loyalty.nextTierPoints) * 100))}%` }}
                />
              </div>
            </div>
            <div className="flex items-center gap-3 sm:justify-end">
              <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 text-center">
                <Flame className="w-5 h-5 text-orange-500 mx-auto" />
                <p className="text-lg font-bold tabular-nums mt-0.5">{loyalty.streakDays}d</p>
                <p className="text-[11px] text-zinc-400">Active Streak</p>
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-8">
            {/* Daily Challenges */}
            <div className="lg:col-span-7 space-y-4">
              <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Gift className="w-4 h-4 text-orange-600" />
                Server-Verified Challenges
              </h2>
              <div className="space-y-3">
                {loyalty.challenges.map((ch) => (
                  <div
                    key={ch.id}
                    className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                  >
                    <div className="space-y-1">
                      <p className="font-bold text-sm text-zinc-900 dark:text-zinc-100">{ch.title}</p>
                      <p className="text-zinc-500 dark:text-zinc-400">{ch.description}</p>
                      <p className="font-mono text-[11px] text-orange-600">
                        Reward: +{ch.pointsReward} pts · Progress: {ch.progress}/{ch.target}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!ch.completed || ch.claimed}
                      onClick={() => handleClaim(ch.id)}
                      data-testid={`claim-challenge-${ch.id}`}
                      className={`px-4 py-2 rounded-lg font-semibold shrink-0 ${
                        ch.claimed
                          ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                          : ch.completed
                          ? 'bg-orange-600 hover:bg-orange-700 text-white'
                          : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500 cursor-not-allowed'
                      }`}
                    >
                      {ch.claimed ? 'Claimed' : ch.completed ? 'Claim Reward' : 'In Progress'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Badges & Ledger */}
            <div className="lg:col-span-5 space-y-6">
              <div className="space-y-3">
                <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-orange-600" />
                  Achievement Badges
                </h2>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  {loyalty.badges.map((b) => (
                    <div
                      key={b.id}
                      className={`p-3.5 rounded-xl border ${
                        b.earned
                          ? 'border-orange-300 dark:border-orange-900 bg-orange-50/50 dark:bg-orange-950/20'
                          : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold text-zinc-900 dark:text-zinc-100">
                        <CheckCircle2 className={`w-3.5 h-3.5 ${b.earned ? 'text-orange-600' : 'text-zinc-400'}`} />
                        {b.label}
                      </div>
                      <p className="text-[11px] text-zinc-500 mt-1">{b.requirement}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">Recent Points Ledger</h3>
                {loyalty.recentTransactions.length === 0 ? (
                  <p className="text-zinc-500">Claim a challenge or place an order to earn points.</p>
                ) : (
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-900">
                    {loyalty.recentTransactions.map((tx) => (
                      <div key={tx.id} className="px-3.5 py-2.5 flex justify-between items-center gap-2">
                        <span className="text-zinc-700 dark:text-zinc-300 truncate">{tx.reason}</span>
                        <span className="font-mono font-bold text-emerald-600 shrink-0">+{tx.pointsDelta}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
