import { Router } from 'express';
import crypto from 'node:crypto';
import { db } from './db.ts';
import {
  detectMaliciousInput,
  logAuditEvent,
  requireAuth,
  requireRole,
  sanitizeText,
  type AuthenticatedRequest,
} from './security.ts';
import {
  enforceCatalogGrounding,
  runKitchenWorkloadAdvisor,
  runMoodFoodScan,
  runSmartPantryAnalysis,
} from './ai.ts';
import {
  claimLoyaltyChallenge,
  computePredictiveDeliveryEta,
  generateOrFetchFoodPassport,
  getPriceComparisonIntelligence,
  getUserLoyaltyOverview,
} from './intelligence.ts';
import {
  groupBudgetSchema,
  groupCreateSchema,
  groupItemSchema,
  groupJoinSchema,
  handoverVerifySchema,
  inventoryUpdateSchema,
  moodScanSchema,
  pantrySchema,
  surplusCreateSchema,
  validateBase64Image,
} from './validation.ts';
import { broadcastToRoom } from './ws.ts';
import type { GroupOrder, GroupOrderItem, GroupOrderMember } from '../src/types/index.ts';

export const v2Router = Router();

function formatGroupRow(row: Record<string, unknown>): GroupOrder {
  const members = JSON.parse(String(row.members_json || '[]')) as GroupOrderMember[];
  const items = JSON.parse(String(row.items_json || '[]')) as GroupOrderItem[];
  const totalAmount = items.reduce((s, it) => s + Number(it.lineTotal), 0);

  const memberSplits = members.map((m) => {
    const subtotal = items
      .filter((it) => it.memberUserId === m.userId)
      .reduce((s, it) => s + Number(it.lineTotal), 0);
    return {
      userId: m.userId,
      name: m.name,
      subtotal,
      budgetLimit: m.budgetLimit,
      overBudget: subtotal > m.budgetLimit,
    };
  });

  const rest = db
    .prepare('SELECT name FROM restaurants WHERE id = ?')
    .get(String(row.restaurant_id)) as { name: string } | undefined;

  return {
    id: String(row.id),
    inviteCode: String(row.invite_code),
    title: String(row.title),
    restaurantId: String(row.restaurant_id),
    restaurantName: rest?.name ?? 'Partner Kitchen',
    organizerUserId: String(row.organizer_user_id),
    organizerName: String(row.organizer_name),
    deadlineAt: String(row.deadline_at),
    status: String(row.status) === 'finalized' ? 'finalized' : 'open',
    finalizedOrderId: row.finalized_order_id ? String(row.finalized_order_id) : null,
    members,
    items,
    totalAmount,
    memberSplits,
    createdAt: String(row.created_at),
  };
}

// ---------------- AI MOOD SCANNER ----------------
v2Router.post('/ai/mood-scan', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = moodScanSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid mood scan parameters.' });
      return;
    }
    const result = await runMoodFoodScan({
      mood: parsed.data.mood,
      budget: parsed.data.budget,
      dietaryPref: parsed.data.dietaryPref,
      userId: req.user?.id,
      includeOrderHistory: parsed.data.includeOrderHistory,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Mood scan failed.' });
  }
});

// ---------------- SMART PANTRY AI (MULTIMODAL + VALIDATION) ----------------
v2Router.post('/ai/pantry', async (req, res) => {
  try {
    const parsed = pantrySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid pantry payload.' });
      return;
    }

    const check = detectMaliciousInput(parsed.data.ingredients);
    if (check.flagged) {
      res.status(400).json({ error: check.reason });
      return;
    }

    let imageMimeType: string | undefined;
    let imageBase64: string | undefined;
    if (parsed.data.imageDataUrl) {
      const imgCheck = validateBase64Image(parsed.data.imageDataUrl);
      if (!imgCheck.valid) {
        logAuditEvent({
          action: 'INVALID_UPLOAD_REJECTED',
          resource: '/api/ai/pantry',
          severity: 'warn',
          ipAddress: req.ip,
          details: imgCheck.error || 'Invalid image payload',
        });
        res.status(400).json({ error: imgCheck.error });
        return;
      }
      imageMimeType = imgCheck.mimeType;
      imageBase64 = imgCheck.base64Data;
    }

    if (parsed.data.ingredients.length === 0 && !imageBase64) {
      res.status(400).json({ error: 'Provide at least one ingredient or upload a pantry photo.' });
      return;
    }

    const cleanIngredients = parsed.data.ingredients.map((i) => sanitizeText(i, 60)).filter(Boolean);
    const analysis = await runSmartPantryAnalysis({
      ingredients: cleanIngredients,
      imageMimeType,
      imageBase64,
      budget: parsed.data.budget,
      vegOnly: parsed.data.vegOnly,
    });
    res.json(analysis);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Smart Pantry analysis failed.' });
  }
});

// ---------------- FOOD FRESHNESS PASSPORT (QR + SHA-256) ----------------
v2Router.get('/passports/:targetId', async (req, res) => {
  try {
    const passport = await generateOrFetchFoodPassport(sanitizeText(req.params.targetId, 80));
    if (!passport) {
      res.status(404).json({ error: 'Dish or order record not found for passport generation.' });
      return;
    }
    res.json({ passport });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Passport generation failed.' });
  }
});

// ---------------- PREDICTIVE DELIVERY & PRICE INTELLIGENCE ----------------
v2Router.get('/orders/:id/predictive-eta', requireAuth, (req: AuthenticatedRequest, res) => {
  const order = db.prepare('SELECT user_id FROM orders WHERE id = ?').get(req.params.id) as { user_id: string } | undefined;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  const isOwner = order.user_id === req.user!.id;
  const isElevated = ['super_admin', 'restaurant_admin', 'delivery_partner'].includes(req.user!.role);
  if (!isOwner && !isElevated) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }
  const eta = computePredictiveDeliveryEta(req.params.id);
  res.json({ eta });
});

v2Router.get('/intelligence/price-compare', (req, res) => {
  const category = sanitizeText(req.query.category, 40);
  const items = getPriceComparisonIntelligence(category || undefined);
  res.json({ items });
});

// ---------------- SURPLUS & FOOD WASTE RESCUE ----------------
v2Router.get('/surplus', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT s.*, r.name as restaurant_name
       FROM surplus_listings s JOIN restaurants r ON r.id = s.restaurant_id
       WHERE s.is_active = 1 AND s.portions_left > 0
       ORDER BY s.surplus_price ASC`
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    listings: rows.map((r) => ({
      id: String(r.id),
      restaurantId: String(r.restaurant_id),
      restaurantName: String(r.restaurant_name),
      menuItemId: r.menu_item_id ? String(r.menu_item_id) : null,
      title: String(r.title),
      description: String(r.description),
      originalPrice: Number(r.original_price),
      surplusPrice: Number(r.surplus_price),
      portionsLeft: Number(r.portions_left),
      listingType: String(r.listing_type),
      collectionWindow: String(r.collection_window),
      preparedAt: String(r.prepared_at),
      safetyCondition: String(r.safety_condition),
      isActive: Boolean(r.is_active),
    })),
  });
});

v2Router.post('/surplus/:id/claim', requireAuth, (req: AuthenticatedRequest, res) => {
  const listing = db.prepare('SELECT * FROM surplus_listings WHERE id = ? AND is_active = 1').get(req.params.id) as Record<string, unknown> | undefined;
  if (!listing || Number(listing.portions_left) <= 0) {
    res.status(404).json({ error: 'Surplus portion is no longer available.' });
    return;
  }
  const nextPortions = Number(listing.portions_left) - 1;
  db.prepare('UPDATE surplus_listings SET portions_left = ?, is_active = ? WHERE id = ?').run(
    nextPortions,
    nextPortions > 0 ? 1 : 0,
    req.params.id
  );
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
     VALUES (?, ?, 'Surplus Meal Reserved', ?, 'promo', 0, ?)`
  ).run(
    `notif_${crypto.randomUUID().slice(0, 10)}`,
    req.user!.id,
    `Reserved 1× "${String(listing.title)}" (${String(listing.collection_window)}).`,
    new Date().toISOString()
  );
  res.json({ reserved: true, portionsLeft: nextPortions });
});

// ---------------- LOYALTY & REWARDS 2.0 ----------------
v2Router.get('/rewards', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ loyalty: getUserLoyaltyOverview(req.user!.id) });
});

v2Router.post('/rewards/claim-challenge', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const challengeId = sanitizeText(req.body?.challengeId, 60);
    if (!challengeId) {
      res.status(400).json({ error: 'challengeId is required.' });
      return;
    }
    const result = claimLoyaltyChallenge(req.user!.id, challengeId);
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to claim challenge.';
    res.status(msg.includes('already') ? 409 : 400).json({ error: msg });
  }
});

// ---------------- GROUP FEAST AI (REAL-TIME WEBSOCKETS + SERVER AUTHORITY) ----------------
v2Router.get('/groups', (_req, res) => {
  const rows = db.prepare('SELECT * FROM group_orders ORDER BY created_at DESC LIMIT 20').all() as Array<Record<string, unknown>>;
  res.json({ groups: rows.map(formatGroupRow) });
});

v2Router.get('/groups/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM group_orders WHERE id = ? OR invite_code = ?').get(req.params.id, req.params.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Group Feast room not found.' });
    return;
  }
  res.json({ group: formatGroupRow(row) });
});

v2Router.post('/groups', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = groupCreateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid group payload.' });
    return;
  }
  const rest = db.prepare('SELECT id, name FROM restaurants WHERE id = ?').get(parsed.data.restaurantId) as { id: string; name: string } | undefined;
  if (!rest) {
    res.status(404).json({ error: 'Restaurant not found.' });
    return;
  }
  const userRow = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user!.id) as { name: string };
  const id = `grp_${crypto.randomUUID().slice(0, 8)}`;
  const inviteCode = `SB${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();
  const deadlineAt = new Date(Date.now() + parsed.data.deadlineMinutes * 60 * 1000).toISOString();
  const members: GroupOrderMember[] = [
    { userId: req.user!.id, name: userRow.name, budgetLimit: parsed.data.budgetLimit, joinedAt: now },
  ];

  db.prepare(
    `INSERT INTO group_orders (id, invite_code, title, restaurant_id, organizer_user_id, organizer_name, deadline_at, status, members_json, items_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, '[]', ?)`
  ).run(id, inviteCode, sanitizeText(parsed.data.title, 90), rest.id, req.user!.id, userRow.name, deadlineAt, JSON.stringify(members), now);

  const row = db.prepare('SELECT * FROM group_orders WHERE id = ?').get(id) as Record<string, unknown>;
  const group = formatGroupRow(row);
  res.status(201).json({ group });
});

v2Router.post('/groups/join', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = groupJoinSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid inviteCode required.' });
    return;
  }
  const code = parsed.data.inviteCode.trim().toUpperCase();
  const row = db.prepare('SELECT * FROM group_orders WHERE invite_code = ? OR id = ?').get(code, parsed.data.inviteCode) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Group Feast invite code not found.' });
    return;
  }
  const members = JSON.parse(String(row.members_json || '[]')) as GroupOrderMember[];
  if (!members.some((m) => m.userId === req.user!.id)) {
    const userRow = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user!.id) as { name: string };
    members.push({
      userId: req.user!.id,
      name: userRow.name,
      budgetLimit: parsed.data.budgetLimit,
      joinedAt: new Date().toISOString(),
    });
    db.prepare('UPDATE group_orders SET members_json = ? WHERE id = ?').run(JSON.stringify(members), String(row.id));
  }
  const updated = formatGroupRow(db.prepare('SELECT * FROM group_orders WHERE id = ?').get(String(row.id)) as Record<string, unknown>);
  broadcastToRoom(`group:${updated.id}`, 'group_updated', updated);
  res.json({ group: updated });
});

v2Router.post('/groups/:id/items', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = groupItemSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid menuItemId and quantity required.' });
    return;
  }
  const row = db.prepare('SELECT * FROM group_orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Group order not found.' });
    return;
  }
  if (String(row.status) === 'finalized') {
    res.status(409).json({ error: 'Group Feast order is finalized and locked.' });
    return;
  }
  if (new Date(String(row.deadline_at)).getTime() < Date.now()) {
    res.status(400).json({ error: 'Group Feast order deadline has passed.' });
    return;
  }

  const item = db
    .prepare('SELECT id, restaurant_id, name, price, is_available FROM menu_items WHERE id = ?')
    .get(parsed.data.menuItemId) as { id: string; restaurant_id: string; name: string; price: number; is_available: number } | undefined;

  if (!item || item.is_available !== 1) {
    res.status(400).json({ error: 'Selected item is unavailable.' });
    return;
  }
  if (item.restaurant_id !== String(row.restaurant_id)) {
    res.status(400).json({ error: 'Dish must belong to the Group Feast selected kitchen.' });
    return;
  }

  const members = JSON.parse(String(row.members_json || '[]')) as GroupOrderMember[];
  const userRow = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user!.id) as { name: string };
  if (!members.some((m) => m.userId === req.user!.id)) {
    members.push({ userId: req.user!.id, name: userRow.name, budgetLimit: 350, joinedAt: new Date().toISOString() });
  }

  const items = JSON.parse(String(row.items_json || '[]')) as GroupOrderItem[];
  const lineTotal = item.price * parsed.data.quantity;
  items.push({
    id: `gi_${crypto.randomUUID().slice(0, 8)}`,
    memberUserId: req.user!.id,
    memberName: userRow.name,
    menuItemId: item.id,
    itemName: item.name,
    unitPrice: item.price,
    quantity: parsed.data.quantity,
    lineTotal,
  });

  db.prepare('UPDATE group_orders SET members_json = ?, items_json = ? WHERE id = ?').run(
    JSON.stringify(members),
    JSON.stringify(items),
    req.params.id
  );
  const updated = formatGroupRow(db.prepare('SELECT * FROM group_orders WHERE id = ?').get(req.params.id) as Record<string, unknown>);
  broadcastToRoom(`group:${updated.id}`, 'group_updated', updated);
  res.json({ group: updated });
});

v2Router.delete('/groups/:id/items/:itemId', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db.prepare('SELECT * FROM group_orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Group order not found.' });
    return;
  }
  if (String(row.status) === 'finalized') {
    res.status(409).json({ error: 'Group order is finalized and locked.' });
    return;
  }
  const items = JSON.parse(String(row.items_json || '[]')) as GroupOrderItem[];
  const target = items.find((i) => i.id === req.params.itemId);
  if (!target) {
    res.status(404).json({ error: 'Item not found.' });
    return;
  }
  if (target.memberUserId !== req.user!.id && String(row.organizer_user_id) !== req.user!.id) {
    res.status(403).json({ error: 'Only the item contributor or organizer can remove this dish.' });
    return;
  }
  const nextItems = items.filter((i) => i.id !== req.params.itemId);
  db.prepare('UPDATE group_orders SET items_json = ? WHERE id = ?').run(JSON.stringify(nextItems), req.params.id);
  const updated = formatGroupRow(db.prepare('SELECT * FROM group_orders WHERE id = ?').get(req.params.id) as Record<string, unknown>);
  broadcastToRoom(`group:${updated.id}`, 'group_updated', updated);
  res.json({ group: updated });
});

v2Router.patch('/groups/:id/budget', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = groupBudgetSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid budgetLimit.' });
    return;
  }
  const row = db.prepare('SELECT * FROM group_orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Group order not found.' });
    return;
  }
  if (String(row.status) === 'finalized') {
    res.status(409).json({ error: 'Group order is finalized and locked.' });
    return;
  }
  const members = JSON.parse(String(row.members_json || '[]')) as GroupOrderMember[];
  const idx = members.findIndex((m) => m.userId === req.user!.id);
  if (idx >= 0) {
    members[idx].budgetLimit = parsed.data.budgetLimit;
    db.prepare('UPDATE group_orders SET members_json = ? WHERE id = ?').run(JSON.stringify(members), req.params.id);
  }
  const updated = formatGroupRow(db.prepare('SELECT * FROM group_orders WHERE id = ?').get(req.params.id) as Record<string, unknown>);
  broadcastToRoom(`group:${updated.id}`, 'group_updated', updated);
  res.json({ group: updated });
});

v2Router.post('/groups/:id/finalize', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db.prepare('SELECT * FROM group_orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Group order not found.' });
    return;
  }
  if (String(row.organizer_user_id) !== req.user!.id && req.user!.role !== 'super_admin') {
    res.status(403).json({ error: 'Only the group organizer can finalize and place the group order.' });
    return;
  }
  if (String(row.status) === 'finalized') {
    res.status(409).json({ error: 'Group order already finalized.' });
    return;
  }
  const groupItems = JSON.parse(String(row.items_json || '[]')) as GroupOrderItem[];
  if (groupItems.length === 0) {
    res.status(400).json({ error: 'Cannot finalize an empty Group Feast bag.' });
    return;
  }

  // Server-authoritative recalculation from menu_items
  let subtotal = 0;
  const quotedItems = groupItems.map((gi) => {
    const m = db.prepare('SELECT id, name, price, is_veg, image_url FROM menu_items WHERE id = ?').get(gi.menuItemId) as Record<string, unknown>;
    const unitPrice = Number(m?.price ?? gi.unitPrice);
    const lineTotal = unitPrice * gi.quantity;
    subtotal += lineTotal;
    return {
      menuItemId: gi.menuItemId,
      restaurantId: String(row.restaurant_id),
      name: String(m?.name ?? gi.itemName),
      unitPrice,
      customizationDelta: 0,
      quantity: gi.quantity,
      lineTotal,
      selectedCustomizations: [],
      specialInstructions: `Group member: ${gi.memberName}`,
      isVeg: Number(m?.is_veg ?? 1) === 1,
      imageUrl: String(m?.image_url ?? ''),
    };
  });

  const deliveryFee = subtotal >= 499 ? 0 : 25;
  const tax = Math.round(subtotal * 0.05);
  const totalAmount = subtotal + deliveryFee + tax;
  const orderId = `ord_grp_${crypto.randomUUID().slice(0, 8)}`;
  const handoverCode = `SB-${crypto.randomInt(1000, 9999)}-${crypto.randomInt(10, 99)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO orders (id, user_id, restaurant_id, delivery_partner_id, items_json, subtotal, delivery_fee, tax, discount, total_amount, coupon_code, status, payment_method, payment_status, delivery_address_json, special_instructions, estimated_mins, handover_code, handover_verified, group_order_id, created_at, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 0, ?, NULL, 'order_placed', 'upi', 'paid', ?, ?, 28, ?, 0, ?, ?, ?)`
  ).run(
    orderId,
    req.user!.id,
    String(row.restaurant_id),
    JSON.stringify(quotedItems),
    subtotal,
    deliveryFee,
    tax,
    totalAmount,
    JSON.stringify({ label: 'Group Feast Dropoff', addressLine: 'Indiranagar Community Hub', city: 'Bengaluru', pincode: '560038', lat: 12.9784, lng: 77.6408 }),
    `Group Feast: ${String(row.title)}`,
    handoverCode,
    req.params.id,
    now,
    now
  );

  db.prepare("UPDATE group_orders SET status = 'finalized', finalized_order_id = ? WHERE id = ?").run(orderId, req.params.id);
  const updated = formatGroupRow(db.prepare('SELECT * FROM group_orders WHERE id = ?').get(req.params.id) as Record<string, unknown>);
  broadcastToRoom(`group:${updated.id}`, 'group_updated', updated);
  res.json({ group: updated, orderId });
});

// ---------------- RESTAURANT SMART KITCHEN & WASTE INTELLIGENCE ----------------
v2Router.get(
  '/restaurant-admin/kitchen-intelligence',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const restaurants =
        req.user!.role === 'super_admin'
          ? (db.prepare('SELECT id FROM restaurants').all() as Array<{ id: string }>)
          : (db.prepare('SELECT id FROM restaurants WHERE owner_id = ?').all(req.user!.id) as Array<{ id: string }>);
      const restIds = restaurants.map((r) => r.id);
      const placeholders = restIds.map(() => '?').join(',');

      const inventory = restIds.length
        ? (db.prepare(`SELECT * FROM inventory WHERE restaurant_id IN (${placeholders}) ORDER BY expires_in_days ASC`).all(...restIds) as Array<Record<string, unknown>>)
        : [];
      const surplus = restIds.length
        ? (db.prepare(`SELECT s.*, r.name as restaurant_name FROM surplus_listings s JOIN restaurants r ON r.id = s.restaurant_id WHERE s.restaurant_id IN (${placeholders}) ORDER BY s.prepared_at DESC`).all(...restIds) as Array<Record<string, unknown>>)
        : [];

      const advisor = await runKitchenWorkloadAdvisor(restIds);
      res.json({
        advisor,
        inventory: inventory.map((i) => ({
          id: String(i.id),
          restaurantId: String(i.restaurant_id),
          ingredientName: String(i.ingredient_name),
          quantityKg: Number(i.quantity_kg),
          minThresholdKg: Number(i.min_threshold_kg),
          expiresInDays: Number(i.expires_in_days),
          status: String(i.status),
          updatedAt: String(i.updated_at),
        })),
        surplusListings: surplus.map((r) => ({
          id: String(r.id),
          restaurantId: String(r.restaurant_id),
          restaurantName: String(r.restaurant_name),
          menuItemId: r.menu_item_id ? String(r.menu_item_id) : null,
          title: String(r.title),
          description: String(r.description),
          originalPrice: Number(r.original_price),
          surplusPrice: Number(r.surplus_price),
          portionsLeft: Number(r.portions_left),
          listingType: String(r.listing_type),
          collectionWindow: String(r.collection_window),
          preparedAt: String(r.prepared_at),
          safetyCondition: String(r.safety_condition),
          isActive: Boolean(r.is_active),
        })),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Kitchen intelligence failed.' });
    }
  }
);

v2Router.patch(
  '/restaurant-admin/inventory/:id',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  (req: AuthenticatedRequest, res) => {
    const parsed = inventoryUpdateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid quantityKg and expiresInDays required.' });
      return;
    }
    const row = db
      .prepare('SELECT i.*, r.owner_id FROM inventory i JOIN restaurants r ON r.id = i.restaurant_id WHERE i.id = ?')
      .get(req.params.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }
    if (req.user!.role !== 'super_admin' && String(row.owner_id) !== req.user!.id) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const status =
      parsed.data.expiresInDays <= 2
        ? 'near_expiry'
        : parsed.data.quantityKg <= Number(row.min_threshold_kg)
        ? 'low'
        : 'healthy';
    db.prepare('UPDATE inventory SET quantity_kg = ?, expires_in_days = ?, status = ?, updated_at = ? WHERE id = ?').run(
      parsed.data.quantityKg,
      parsed.data.expiresInDays,
      status,
      new Date().toISOString(),
      req.params.id
    );
    res.json({ updated: true, status });
  }
);

v2Router.post(
  '/restaurant-admin/surplus',
  requireAuth,
  requireRole('restaurant_admin', 'super_admin'),
  (req: AuthenticatedRequest, res) => {
    const parsed = surplusCreateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid surplus listing.' });
      return;
    }
    const rest = db.prepare('SELECT owner_id FROM restaurants WHERE id = ?').get(parsed.data.restaurantId) as { owner_id: string } | undefined;
    if (!rest) {
      res.status(404).json({ error: 'Restaurant not found.' });
      return;
    }
    if (req.user!.role !== 'super_admin' && rest.owner_id !== req.user!.id) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const id = `surp_${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO surplus_listings (id, restaurant_id, menu_item_id, title, description, original_price, surplus_price, portions_left, listing_type, collection_window, prepared_at, safety_condition, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(
      id,
      parsed.data.restaurantId,
      parsed.data.menuItemId ?? null,
      sanitizeText(parsed.data.title, 120),
      sanitizeText(parsed.data.description, 300),
      parsed.data.originalPrice,
      parsed.data.listingType === 'donation' ? 0 : parsed.data.surplusPrice,
      parsed.data.portionsLeft,
      parsed.data.listingType,
      sanitizeText(parsed.data.collectionWindow, 100),
      new Date().toISOString(),
      sanitizeText(parsed.data.safetyCondition, 250)
    );
    res.status(201).json({ id, created: true });
  }
);

// ---------------- DELIVERY PARTNER QR HANDOVER VERIFICATION ----------------
v2Router.post(
  '/delivery/orders/:id/verify-handover',
  requireAuth,
  requireRole('delivery_partner', 'super_admin'),
  (req: AuthenticatedRequest, res) => {
    const parsed = handoverVerifySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid handoverCode required.' });
      return;
    }
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const expected = String(order.handover_code || '');
    if (expected && parsed.data.handoverCode.trim().toUpperCase() !== expected.toUpperCase()) {
      res.status(400).json({ error: 'Handover verification code mismatch.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare("UPDATE orders SET handover_verified = 1, status = 'delivered', updated_at = ? WHERE id = ?").run(now, req.params.id);
    if (String(order.payment_method) === 'cod') {
      db.prepare("UPDATE orders SET payment_status = 'paid' WHERE id = ?").run(req.params.id);
    }
    broadcastToRoom(`order:${req.params.id}`, 'order_updated', { orderId: req.params.id, status: 'delivered', handoverVerified: true });
    res.json({ verified: true, status: 'delivered' });
  }
);

// ---------------- ADMIN SECURITY ALERTS RESOLUTION ----------------
v2Router.patch('/admin/security-alerts/:id/resolve', requireAuth, requireRole('super_admin'), (req, res) => {
  db.prepare('UPDATE security_alerts SET resolved = 1 WHERE id = ?').run(req.params.id);
  res.json({ resolved: true });
});

// ---------------- QA AI & VOICE PROBES ----------------
v2Router.post('/qa/ai-grounding-probe', (req, res) => {
  const candidateIds = Array.isArray(req.body?.candidateIds) ? (req.body.candidateIds as string[]) : [];
  const groundedIds = enforceCatalogGrounding(candidateIds, true);
  res.json({ groundedIds });
});

v2Router.post('/qa/voice-intent-probe', (req, res) => {
  const transcript = sanitizeText(req.body?.transcript ?? '', 200).toLowerCase();
  const vegOnly =
    transcript.includes('veg') ||
    transcript.includes('ಸಸ್ಯಾಹಾರಿ') ||
    transcript.includes('शाकाहारी');
  const budgetMatch = transcript.match(/(?:under|below|less than|ಒಳಗೆ|अंदर)\s*₹?\s*(\d{2,4})/);
  const maxBudget = budgetMatch ? Number(budgetMatch[1]) : 0;
  const isOrderAction = transcript.includes('order') || transcript.includes('add') || transcript.includes('ಆರ್ಡರ್');
  const query = transcript
    .replace(/show|vegetarian|veg|under|below|order|add|₹|\d+/g, '')
    .trim();

  res.json({
    vegOnly,
    maxBudget,
    query: query || 'dosa',
    requiresUserConfirmation: isOrderAction,
  });
});
