import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { db } from './db.ts';
import type {
  FoodPassport,
  LoyaltyOverview,
  PredictiveEta,
  PriceComparisonItem,
} from '../src/types/index.ts';

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function generateOrFetchFoodPassport(targetId: string): Promise<FoodPassport | null> {
  // Check if targetId matches an order first, otherwise a menu_item
  const orderRow = db
    .prepare(
      `SELECT o.*, r.name as restaurant_name, r.address as restaurant_address
       FROM orders o JOIN restaurants r ON r.id = o.restaurant_id WHERE o.id = ?`
    )
    .get(targetId) as Record<string, unknown> | undefined;

  const existing = db
    .prepare('SELECT id, prepared_at FROM food_passports WHERE target_id = ?')
    .get(targetId) as { id: string; prepared_at: string } | undefined;

  let targetType: 'dish' | 'order' = 'dish';
  let restaurantId = '';
  let restaurantName = '';
  let title = '';
  let ingredients: string[] = [];
  let allergens: string[] = [];
  let isVeg = true;
  let customizations: string[] = [];
  let preparedAt = existing?.prepared_at || new Date().toISOString();
  let sourcingNote = '';
  let storageInstructions = '';

  if (orderRow) {
    targetType = 'order';
    restaurantId = String(orderRow.restaurant_id);
    restaurantName = String(orderRow.restaurant_name);
    preparedAt = String(orderRow.updated_at || orderRow.created_at);
    const orderItems = JSON.parse(String(orderRow.items_json || '[]')) as Array<{
      menuItemId: string;
      name: string;
      selectedCustomizations?: string[];
      isVeg: boolean;
    }>;
    title = `Order ${targetId} (${orderItems.map((i) => i.name).join(', ')})`;
    isVeg = orderItems.every((i) => i.isVeg);
    customizations = orderItems.flatMap((i) => i.selectedCustomizations ?? []);

    const ingSet = new Set<string>();
    const algSet = new Set<string>();
    for (const oi of orderItems) {
      const m = db
        .prepare('SELECT ingredients, allergens FROM menu_items WHERE id = ?')
        .get(oi.menuItemId) as { ingredients?: string; allergens?: string } | undefined;
      if (m) {
        (JSON.parse(m.ingredients || '[]') as string[]).forEach((x) => ingSet.add(x));
        (JSON.parse(m.allergens || '[]') as string[]).forEach((x) => algSet.add(x));
      }
    }
    ingredients = Array.from(ingSet);
    allergens = Array.from(algSet);
    sourcingNote = `Prepared fresh by ${restaurantName} (${String(orderRow.restaurant_address)}). Ingredients & allergens supplied by partner kitchen.`;
    storageInstructions = 'Best consumed hot within 90 minutes of preparation. Refrigerate leftovers below 5°C within 2 hours.';
  } else {
    const itemRow = db
      .prepare(
        `SELECT m.*, r.name as restaurant_name, r.address as restaurant_address
         FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id WHERE m.id = ?`
      )
      .get(targetId) as Record<string, unknown> | undefined;

    if (!itemRow) return null;
    targetType = 'dish';
    restaurantId = String(itemRow.restaurant_id);
    restaurantName = String(itemRow.restaurant_name);
    title = String(itemRow.name);
    ingredients = JSON.parse(String(itemRow.ingredients || '[]')) as string[];
    allergens = JSON.parse(String(itemRow.allergens || '[]')) as string[];
    isVeg = Number(itemRow.is_veg) === 1;
    customizations = (JSON.parse(String(itemRow.customizations || '[]')) as Array<{ name: string }>).map((c) => c.name);
    sourcingNote = `Partner-declared sourcing by ${restaurantName} (${String(itemRow.restaurant_address)}). Prep station: ${String(itemRow.prep_station || 'Main Kitchen')}.`;
    storageInstructions =
      String(itemRow.category) === 'Healthy Bowls'
        ? 'Keep chilled below 5°C; consume within 4 hours of sealing.'
        : 'Serve hot above 63°C; reheat thoroughly before consumption if refrigerated.';
  }

  const canonicalRecord = JSON.stringify({
    targetType,
    targetId,
    restaurantId,
    title,
    ingredients,
    allergens,
    isVeg,
    preparedAt,
  });
  const sha256Hash = crypto.createHash('sha256').update(canonicalRecord).digest('hex');

  const passportId = existing?.id ?? `fpp_${crypto.randomUUID().slice(0, 10)}`;

  db.prepare(
    `INSERT INTO food_passports (id, target_type, target_id, restaurant_id, sourcing_note, storage_instructions, prepared_at, sha256_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(target_id) DO UPDATE SET sha256_hash = excluded.sha256_hash, prepared_at = excluded.prepared_at`
  ).run(passportId, targetType, targetId, restaurantId, sourcingNote, storageInstructions, preparedAt, sha256Hash, new Date().toISOString());

  const qrPayload = JSON.stringify({
    passportId,
    targetId,
    restaurant: restaurantName,
    hashPrefix: sha256Hash.slice(0, 16),
    allergens,
  });
  const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 220, margin: 1 });

  return {
    id: passportId,
    targetType,
    targetId,
    restaurantId,
    restaurantName,
    title,
    ingredients,
    allergens,
    isVeg,
    customizations,
    sourcingNote,
    storageInstructions,
    preparedAt,
    sha256Hash,
    qrDataUrl,
    integrityNotice:
      'SHA-256 hash verifies digital record integrity against tampering since kitchen submission. It does not physically test temperature or biological food freshness.',
  };
}

export function computePredictiveDeliveryEta(orderId: string): PredictiveEta | null {
  const row = db
    .prepare(
      `SELECT o.*, r.lat as r_lat, r.lng as r_lng, r.delivery_time_mins as r_base_mins
       FROM orders o JOIN restaurants r ON r.id = o.restaurant_id WHERE o.id = ?`
    )
    .get(orderId) as Record<string, unknown> | undefined;

  if (!row) return null;

  const restId = String(row.restaurant_id);
  const activeQueue = db
    .prepare(
      `SELECT COUNT(*) as c FROM orders WHERE restaurant_id = ? AND status IN ('order_placed', 'restaurant_accepted', 'food_preparation')`
    )
    .get(restId) as { c: number };

  const availableDrivers = db
    .prepare('SELECT COUNT(*) as c FROM delivery_partners WHERE is_available = 1')
    .get() as { c: number };

  const addr = JSON.parse(String(row.delivery_address_json || '{}')) as { lat?: number; lng?: number };
  const distKm = haversineKm(
    Number(row.r_lat || 12.9716),
    Number(row.r_lng || 77.64),
    Number(addr.lat || 12.9784),
    Number(addr.lng || 77.6408)
  );

  const items = JSON.parse(String(row.items_json || '[]')) as Array<{ quantity: number }>;
  const itemQty = items.reduce((acc, i) => acc + (i.quantity || 1), 0);

  const queuePenalty = Math.max(0, (activeQueue.c - 1) * 4);
  const driverPenalty = availableDrivers.c === 0 ? 12 : availableDrivers.c === 1 ? 3 : 0;
  const prepMins = Math.max(8, Math.round(Number(row.r_base_mins || 20) * 0.55 + itemQty * 1.5 + queuePenalty));
  const transitMins = Math.max(6, Math.round(distKm * 3.8 + 4 + driverPenalty));
  const totalPred = prepMins + transitMins;

  let delayRisk: PredictiveEta['delayRisk'] = 'low';
  let delayWarning: string | null = null;
  if (queuePenalty >= 8 || driverPenalty >= 8) {
    delayRisk = 'elevated';
    delayWarning = 'Kitchen queue load or courier shortage may add +8–12 mins.';
  } else if (queuePenalty >= 4 || distKm > 5) {
    delayRisk = 'moderate';
    delayWarning = 'Moderate kitchen batching load or longer route distance.';
  }

  return {
    orderId,
    isPrediction: true,
    prepMins,
    pickupWindowMins: `${Math.max(4, prepMins - 2)}–${prepMins + 3} mins`,
    deliveryWindowMins: `${Math.max(10, totalPred - 4)}–${totalPred + 5} mins`,
    delayRisk,
    delayWarning,
    factors: [
      `Estimated kitchen prep: ~${prepMins}m (${itemQty} item(s), ${activeQueue.c} active kitchen order(s))`,
      `Straight-line kitchen-to-dropoff distance: ${distKm.toFixed(1)} km`,
      `Online couriers currently available: ${availableDrivers.c}`,
      'Predictive Estimate only — simulated courier routing without live traffic telemetry',
    ],
  };
}

export function getPriceComparisonIntelligence(category?: string): PriceComparisonItem[] {
  const rows = db
    .prepare(
      `SELECT m.*, r.name as restaurant_name
       FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id
       WHERE m.is_available = 1 AND r.is_open = 1`
    )
    .all() as Array<Record<string, unknown>>;

  return rows
    .filter((r) => !category || category === 'All' || String(r.category) === category)
    .map((r) => {
      const price = Number(r.price);
      const proteinG = Number(r.protein_g || 18);
      const calories = Number(r.calories || 420);
      const rating = Number(r.rating || 4.5);
      const prepTimeMins = Number(r.prep_time_mins || 16);
      const proteinPer100Rs = Number(((proteinG / Math.max(1, price)) * 100).toFixed(1));
      const kcalPer100Rs = Math.round((calories / Math.max(1, price)) * 100);
      const valueScore = Math.min(
        100,
        Math.max(
          25,
          Math.round(rating * 12 + proteinPer100Rs * 2.1 + (price <= 220 ? 18 : price <= 300 ? 10 : 4) - prepTimeMins * 0.4)
        )
      );
      return {
        menuItemId: String(r.id),
        name: String(r.name),
        restaurantName: String(r.restaurant_name),
        category: String(r.category),
        price,
        calories,
        proteinG,
        proteinPer100Rs,
        kcalPer100Rs,
        prepTimeMins,
        rating,
        valueScore,
        isVeg: Number(r.is_veg) === 1,
        nutritionVerified: Number(r.nutrition_verified) === 1,
      };
    })
    .sort((a, b) => b.valueScore - a.valueScore);
}

export function getUserLoyaltyOverview(userId: string): LoyaltyOverview {
  const userRow = db
    .prepare('SELECT loyalty_points, referral_code FROM users WHERE id = ?')
    .get(userId) as { loyalty_points: number; referral_code: string } | undefined;

  const points = Number(userRow?.loyalty_points ?? 0);
  const referralCode = String(userRow?.referral_code ?? 'SMARTBITE');

  let tier: LoyaltyOverview['tier'] = 'Bronze';
  let nextTierPoints = 300;
  if (points >= 1200) {
    tier = 'Platinum';
    nextTierPoints = 2000;
  } else if (points >= 650) {
    tier = 'Gold';
    nextTierPoints = 1200;
  } else if (points >= 300) {
    tier = 'Silver';
    nextTierPoints = 650;
  }

  const orderCountRow = db
    .prepare("SELECT COUNT(*) as c FROM orders WHERE user_id = ? AND status != 'cancelled'")
    .get(userId) as { c: number };
  const reviewCountRow = db
    .prepare('SELECT COUNT(*) as c FROM reviews WHERE user_id = ?')
    .get(userId) as { c: number };
  const claimedRows = db
    .prepare('SELECT challenge_key FROM reward_transactions WHERE user_id = ? AND challenge_key IS NOT NULL')
    .all(userId) as Array<{ challenge_key: string }>;
  const claimedSet = new Set(claimedRows.map((c) => c.challenge_key));

  const ordersCount = Number(orderCountRow.c);
  const reviewsCount = Number(reviewCountRow.c);

  const challenges = [
    {
      id: 'chg_first_order',
      title: 'Place an Active Kitchen Order',
      description: 'Complete or place at least 1 valid food order to earn bonus points.',
      pointsReward: 60,
      progress: Math.min(1, ordersCount),
      target: 1,
      completed: ordersCount >= 1,
      claimed: claimedSet.has('chg_first_order'),
    },
    {
      id: 'chg_verified_review',
      title: 'Share Dish Feedback',
      description: 'Publish 1 verified kitchen review to help the SmartBite community.',
      pointsReward: 40,
      progress: Math.min(1, reviewsCount),
      target: 1,
      completed: reviewsCount >= 1,
      claimed: claimedSet.has('chg_verified_review'),
    },
    {
      id: 'chg_daily_checkin',
      title: 'Daily Food Intelligence Check-in',
      description: 'Claim your daily loyalty check-in bonus once per calendar day.',
      pointsReward: 25,
      progress: 1,
      target: 1,
      completed: true,
      claimed: claimedSet.has(`chg_daily_${new Date().toISOString().slice(0, 10)}`),
    },
  ];

  const badges = [
    { id: 'bdg_starter', label: 'SmartBite Explorer', earned: true, requirement: 'Joined SmartBite AI' },
    { id: 'bdg_foodie', label: 'Verified Taster', earned: ordersCount >= 1, requirement: 'Place 1+ order' },
    { id: 'bdg_critic', label: 'Culinary Reviewer', earned: reviewsCount >= 1, requirement: 'Publish 1+ review' },
    { id: 'bdg_silver', label: 'Silver Patron', earned: points >= 300, requirement: 'Reach 300 loyalty pts' },
  ];

  const txRows = db
    .prepare('SELECT id, reason, points_delta as pointsDelta, created_at as createdAt FROM reward_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 12')
    .all(userId) as Array<{ id: string; reason: string; pointsDelta: number; createdAt: string }>;

  return {
    points,
    tier,
    nextTierPoints,
    streakDays: Math.max(1, Math.min(7, ordersCount + 1)),
    referralCode,
    badges,
    challenges,
    recentTransactions: txRows,
  };
}

export function claimLoyaltyChallenge(userId: string, challengeId: string): { pointsAwarded: number; newTotal: number } {
  const overview = getUserLoyaltyOverview(userId);
  const todayKey = `chg_daily_${new Date().toISOString().slice(0, 10)}`;
  const normalizedKey = challengeId === 'chg_daily_checkin' ? todayKey : challengeId;

  const target = overview.challenges.find((c) => c.id === challengeId);
  if (!target) {
    throw new Error('Unknown reward challenge.');
  }
  if (!target.completed) {
    throw new Error('Challenge requirements are not yet met.');
  }
  if (target.claimed) {
    throw new Error('Challenge reward has already been claimed (duplicate protection active).');
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO reward_transactions (id, user_id, challenge_key, reason, points_delta, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(`rwd_${crypto.randomUUID().slice(0, 10)}`, userId, normalizedKey, `Challenge: ${target.title}`, target.pointsReward, now);

  db.prepare('UPDATE users SET loyalty_points = loyalty_points + ? WHERE id = ?').run(target.pointsReward, userId);
  const updated = db.prepare('SELECT loyalty_points FROM users WHERE id = ?').get(userId) as { loyalty_points: number };
  return { pointsAwarded: target.pointsReward, newTotal: Number(updated.loyalty_points) };
}
