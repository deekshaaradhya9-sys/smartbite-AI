import 'dotenv/config';
import { createServer } from 'node:http';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { db } from './server/db.ts';
import {
  attachOptionalAuth,
  clearFailedLoginAttempts,
  detectMaliciousInput,
  hashPassword,
  isValidEmail,
  logAuditEvent,
  recordFailedLoginAttempt,
  requireAuth,
  requireRole,
  sanitizeText,
  signAuthToken,
  verifyCsrfOrigin,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/security.ts';
import { runBiteBotChat, runSmartAiSearch } from './server/ai.ts';
import { QA_TEST_CATALOG, executeQaSuite } from './server/qaRunner.ts';
import { v2Router } from './server/routesV2.ts';
import { attachWebSocketServer, broadcastToRoom } from './server/ws.ts';
import type { CartItemInput, OrderQuote, OrderStatus, QuotedCartItem, UserRole } from './src/types/index.ts';

const PORT = 3000;
const app = express();
app.set('trust proxy', 1);

// Secure HTTP headers (CSP disabled to keep AI Studio iframe & inline styles compatible)
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    frameguard: false,
  })
);
app.use(express.json({ limit: '4mb' }));
app.use(verifyCsrfOrigin);
app.use(attachOptionalAuth);

// Global API Rate Limiter
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' },
});
app.use('/api/', apiLimiter);

// Strict Rate Limiter for Auth Routes
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Try again shortly.' },
});

// Dedicated Rate-Limit Probe for QA Security Suite
const qaProbeLimiter = rateLimit({
  windowMs: 10 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    logAuditEvent({
      action: 'RATE_LIMIT_TRIGGERED',
      resource: req.originalUrl,
      severity: 'warn',
      ipAddress: req.ip,
      details: 'Rate-limit threshold reached on QA probe',
    });
    res.status(429).json({ error: 'Rate limit exceeded (HTTP 429 verified).' });
  },
});

const PAYMENT_HMAC_SECRET =
  process.env.RAZORPAY_KEY_SECRET || crypto.randomBytes(32).toString('hex');

function mapUserRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    role: String(row.role) as UserRole,
    phone: String(row.phone ?? ''),
    avatarUrl: String(row.avatar_url ?? ''),
    emailVerified: Boolean(row.email_verified),
    loyaltyPoints: Number(row.loyalty_points ?? 0),
    referralCode: String(row.referral_code ?? ''),
    preferredLanguage: (String(row.preferred_language ?? 'en') as 'en' | 'kn' | 'hi'),
    dietaryPrefs: JSON.parse(String(row.dietary_prefs || '[]')) as string[],
    createdAt: String(row.created_at),
  };
}

function mapMenuRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    restaurantId: String(row.restaurant_id),
    restaurantName: row.restaurant_name ? String(row.restaurant_name) : undefined,
    name: String(row.name),
    description: String(row.description),
    category: String(row.category),
    price: Number(row.price),
    isVeg: Number(row.is_veg) === 1,
    isAvailable: Number(row.is_available) === 1,
    rating: Number(row.rating),
    prepTimeMins: Number(row.prep_time_mins),
    calories: Number(row.calories),
    proteinG: Number(row.protein_g ?? 18),
    carbsG: Number(row.carbs_g ?? 48),
    fatG: Number(row.fat_g ?? 16),
    portionSize: String(row.portion_size ?? '320g serving'),
    nutritionVerified: Number(row.nutrition_verified ?? 1) === 1,
    prepStation: String(row.prep_station ?? 'Main Hot Line'),
    arModelType: (String(row.ar_model_type ?? 'bowl') as 'pizza' | 'biryani' | 'burger' | 'dosa' | 'bowl'),
    ingredients: JSON.parse(String(row.ingredients || '[]')) as string[],
    allergens: JSON.parse(String(row.allergens || '[]')) as string[],
    customizations: JSON.parse(String(row.customizations || '[]')),
    imageUrl: String(row.image_url || ''),
    orderCount: Number(row.order_count || 0),
  };
}

function mapRestaurantRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    name: String(row.name),
    cuisine: String(row.cuisine),
    description: String(row.description),
    address: String(row.address),
    city: String(row.city),
    lat: Number(row.lat),
    lng: Number(row.lng),
    rating: Number(row.rating),
    reviewCount: Number(row.review_count),
    deliveryTimeMins: Number(row.delivery_time_mins),
    priceForTwo: Number(row.price_for_two),
    isOpen: Number(row.is_open) === 1,
    isFeatured: Number(row.is_featured) === 1,
    imageUrl: String(row.image_url),
    createdAt: String(row.created_at),
  };
}

// Authoritative server-side order quote calculator
function computeServerQuote(items: CartItemInput[], couponCode?: string | null): OrderQuote {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Cart cannot be empty.');
  }
  if (items.length > 30) {
    throw new Error('Maximum 30 distinct line items allowed per order.');
  }

  let restaurantId = '';
  let restaurantName = '';
  let estimatedMins = 25;
  const quotedItems: QuotedCartItem[] = [];
  let subtotal = 0;

  for (const rawItem of items) {
    if (!rawItem || typeof rawItem.menuItemId !== 'string') {
      throw new Error('Invalid menuItemId.');
    }
    const qty = Number(rawItem.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 25) {
      throw new Error('Quantity must be an integer between 1 and 25.');
    }
    const dbItem = db
      .prepare(
        `SELECT m.*, r.name as r_name, r.delivery_time_mins as r_delivery, r.is_open as r_open
         FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id
         WHERE m.id = ?`
      )
      .get(rawItem.menuItemId) as Record<string, unknown> | undefined;

    if (!dbItem) {
      throw new Error(`Menu item ${sanitizeText(rawItem.menuItemId, 40)} not found.`);
    }
    if (Number(dbItem.is_available) !== 1) {
      throw new Error(`"${String(dbItem.name)}" is currently out of stock.`);
    }
    if (Number(dbItem.r_open) !== 1) {
      throw new Error(`Restaurant "${String(dbItem.r_name)}" is currently closed.`);
    }

    const itemRestId = String(dbItem.restaurant_id);
    if (!restaurantId) {
      restaurantId = itemRestId;
      restaurantName = String(dbItem.r_name);
      estimatedMins = Number(dbItem.r_delivery);
    } else if (restaurantId !== itemRestId) {
      throw new Error('All items in a single order must be from the same restaurant.');
    }

    const availableCustomizations = JSON.parse(String(dbItem.customizations || '[]')) as Array<{
      name: string;
      priceDelta: number;
    }>;
    const selected = Array.isArray(rawItem.selectedCustomizations)
      ? rawItem.selectedCustomizations.filter((c): c is string => typeof c === 'string')
      : [];

    let customizationDelta = 0;
    const validSelected: string[] = [];
    for (const sel of selected) {
      const match = availableCustomizations.find((c) => c.name === sel);
      if (match) {
        customizationDelta += Number(match.priceDelta);
        validSelected.push(match.name);
      }
    }

    const unitPrice = Number(dbItem.price);
    const lineTotal = (unitPrice + customizationDelta) * qty;
    subtotal += lineTotal;

    quotedItems.push({
      menuItemId: String(dbItem.id),
      restaurantId: itemRestId,
      name: String(dbItem.name),
      unitPrice,
      customizationDelta,
      quantity: qty,
      lineTotal,
      selectedCustomizations: validSelected,
      specialInstructions: sanitizeText(rawItem.specialInstructions ?? '', 180),
      isVeg: Number(dbItem.is_veg) === 1,
      imageUrl: String(dbItem.image_url || ''),
    });
  }

  const deliveryFee = subtotal >= 499 ? 0 : 25;
  const tax = Math.round(subtotal * 0.05);

  let discount = 0;
  let couponValid = false;
  let couponMessage = '';
  const normalizedCode = couponCode ? sanitizeText(couponCode, 30).toUpperCase() : null;

  if (normalizedCode) {
    const coupon = db
      .prepare('SELECT * FROM coupons WHERE code = ? AND is_active = 1')
      .get(normalizedCode) as Record<string, unknown> | undefined;
    if (!coupon) {
      couponMessage = `Coupon "${normalizedCode}" is invalid or expired.`;
    } else if (subtotal < Number(coupon.min_order)) {
      couponMessage = `Add ₹${Number(coupon.min_order) - subtotal} more to use ${normalizedCode}.`;
    } else {
      couponValid = true;
      if (coupon.discount_type === 'flat') {
        discount = Math.min(Number(coupon.discount_value), Number(coupon.max_discount));
      } else {
        discount = Math.min(
          Math.round((subtotal * Number(coupon.discount_value)) / 100),
          Number(coupon.max_discount)
        );
      }
      couponMessage = `Coupon ${normalizedCode} applied: saved ₹${discount}!`;
    }
  }

  const totalAmount = Math.max(0, subtotal + deliveryFee + tax - discount);

  return {
    restaurantId,
    restaurantName,
    items: quotedItems,
    subtotal,
    deliveryFee,
    tax,
    discount,
    totalAmount,
    couponCode: normalizedCode,
    couponValid,
    couponMessage,
    estimatedMins,
  };
}

// ---------------- HEALTH & QA PROBE ----------------
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'SmartBite AI', timestamp: new Date().toISOString() });
});

app.get('/api/qa/rate-limit-probe', qaProbeLimiter, (_req, res) => {
  res.json({ ok: true, message: 'Within rate limit.' });
});

// ---------------- AUTHENTICATION & PROFILE ----------------
app.post('/api/auth/register', authLimiter, (req, res) => {
  const { name, email, password, phone, role } = req.body ?? {};
  const check = detectMaliciousInput({ name, email, phone });
  if (check.flagged) {
    logAuditEvent({ action: 'MALICIOUS_INPUT_BLOCKED', resource: '/api/auth/register', severity: 'critical', ipAddress: req.ip, details: check.reason });
    res.status(400).json({ error: check.reason });
    return;
  }
  const cleanName = sanitizeText(name, 80);
  if (!cleanName || cleanName.length < 2) {
    res.status(400).json({ error: 'Name must be at least 2 characters.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }

  // Never allow self-registration as super_admin
  const allowedSelfRoles: UserRole[] = ['customer', 'restaurant_admin', 'delivery_partner'];
  const assignedRole: UserRole = allowedSelfRoles.includes(role) ? role : 'customer';

  const normalizedEmail = email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const userId = `usr_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  const referralCode = `${cleanName.slice(0, 4).toUpperCase().replace(/[^A-Z]/g, 'SB')}${Math.floor(100 + Math.random() * 900)}`;

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, phone, avatar_url, email_verified, loyalty_points, referral_code, preferred_language, created_at)
     VALUES (?, ?, ?, ?, ?, ?, '', 0, 150, ?, 'en', ?)`
  ).run(userId, cleanName, normalizedEmail, hashPassword(password), assignedRole, sanitizeText(phone ?? '', 20), referralCode, now);

  if (assignedRole === 'delivery_partner') {
    db.prepare(
      `INSERT INTO delivery_partners (id, user_id, name, phone, vehicle_type, vehicle_number, is_available, current_lat, current_lng, total_deliveries, total_earnings, rating)
       VALUES (?, ?, ?, ?, 'Two-Wheeler', 'KA-01-NEW', 1, 12.9716, 77.5946, 0, 0, 5.0)`
    ).run(`dp_${crypto.randomUUID().slice(0, 8)}`, userId, cleanName, sanitizeText(phone ?? '+91 90000 00000', 20));
  }

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  const token = signAuthToken({ sub: userId, email: normalizedEmail, role: assignedRole });
  logAuditEvent({ userId, userEmail: normalizedEmail, action: 'USER_REGISTERED', resource: '/api/auth/register', ipAddress: req.ip, details: `Role=${assignedRole}` });
  res.status(201).json({ token, user: mapUserRow(userRow) });
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const { email, password } = req.body ?? {};
  const check = detectMaliciousInput({ email, password });
  if (check.flagged) {
    logAuditEvent({ action: 'INJECTION_ATTEMPT', resource: '/api/auth/login', severity: 'critical', ipAddress: req.ip, details: check.reason });
    res.status(400).json({ error: check.reason });
    return;
  }
  if (!isValidEmail(email) || typeof password !== 'string' || !password) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }
  const normalizedEmail = email.trim().toLowerCase();
  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail) as Record<string, unknown> | undefined;
  if (userRow?.locked_until && new Date(String(userRow.locked_until)).getTime() > Date.now()) {
    res.status(423).json({ error: 'Account temporarily locked due to repeated failed sign-in attempts. Try again in 2 minutes.' });
    return;
  }
  if (!userRow || !verifyPassword(password, String(userRow.password_hash))) {
    const attempt = recordFailedLoginAttempt(normalizedEmail, req.ip);
    logAuditEvent({ userEmail: normalizedEmail, action: 'LOGIN_FAILED', resource: '/api/auth/login', severity: attempt.locked ? 'critical' : 'warn', ipAddress: req.ip, details: `Invalid credentials (attempt #${attempt.attempts})` });
    res.status(attempt.locked ? 423 : 401).json({ error: attempt.locked ? 'Too many failed attempts. Account temporarily locked for 2 minutes.' : 'Invalid email or password.' });
    return;
  }
  clearFailedLoginAttempts(String(userRow.id));
  const user = mapUserRow(userRow);
  const token = signAuthToken({ sub: user.id, email: user.email, role: user.role });
  logAuditEvent({ userId: user.id, userEmail: user.email, action: 'LOGIN_SUCCESS', resource: '/api/auth/login', ipAddress: req.ip });
  res.json({ token, user });
});

// Demo quick sign-in for Customer / Restaurant Admin / Delivery Partner testing roles (never Super Admin)
app.post('/api/auth/demo-role', authLimiter, (req, res) => {
  const { role } = req.body ?? {};
  const emailMap: Record<string, string> = {
    customer: 'customer@smartbite.demo',
    restaurant_admin: 'kitchen@smartbite.demo',
    delivery_partner: 'driver@smartbite.demo',
  };
  const targetEmail = emailMap[String(role)];
  if (!targetEmail) {
    res.status(400).json({ error: 'Demo quick access is only available for customer, restaurant_admin, or delivery_partner.' });
    return;
  }
  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(targetEmail) as Record<string, unknown> | undefined;
  if (!userRow) {
    res.status(404).json({ error: 'Demo profile not found.' });
    return;
  }
  const user = mapUserRow(userRow);
  const token = signAuthToken({ sub: user.id, email: user.email, role: user.role });
  logAuditEvent({ userId: user.id, userEmail: user.email, action: 'DEMO_ROLE_LOGIN', resource: '/api/auth/demo-role', ipAddress: req.ip });
  res.json({ token, user });
});

// First-Run Super Admin Claim / Passcode Verification (per SecureCoder pattern)
app.get('/api/auth/admin-status', (_req, res) => {
  const adminRow = db.prepare("SELECT id, email FROM users WHERE role = 'super_admin' LIMIT 1").get() as { id: string; email: string } | undefined;
  res.json({
    adminClaimed: Boolean(adminRow),
    envPasscodeConfigured: Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0),
  });
});

app.post('/api/auth/claim-admin', authLimiter, (req, res) => {
  const { email, passcode, name } = req.body ?? {};
  const check = detectMaliciousInput({ email, name });
  if (check.flagged) {
    res.status(400).json({ error: check.reason });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Valid admin email required.' });
    return;
  }
  if (typeof passcode !== 'string' || passcode.length < 6) {
    res.status(400).json({ error: 'Passcode must be at least 6 characters.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  const existingAdmin = db.prepare("SELECT * FROM users WHERE role = 'super_admin' LIMIT 1").get() as Record<string, unknown> | undefined;

  if (envPasscode) {
    if (passcode !== envPasscode) {
      logAuditEvent({ userEmail: normalizedEmail, action: 'ADMIN_CLAIM_DENIED', resource: '/api/auth/claim-admin', severity: 'critical', ipAddress: req.ip });
      res.status(403).json({ error: 'Invalid server ADMIN_PASSCODE.' });
      return;
    }
    if (existingAdmin) {
      const user = mapUserRow(existingAdmin);
      const token = signAuthToken({ sub: user.id, email: user.email, role: 'super_admin' });
      res.json({ token, user });
      return;
    }
  } else if (existingAdmin) {
    // Verify against claimed super admin scrypt hash
    if (String(existingAdmin.email) !== normalizedEmail || !verifyPassword(passcode, String(existingAdmin.password_hash))) {
      logAuditEvent({ userEmail: normalizedEmail, action: 'ADMIN_LOGIN_FAILED', resource: '/api/auth/claim-admin', severity: 'critical', ipAddress: req.ip });
      res.status(403).json({ error: 'Super Admin already claimed. Invalid email or passcode.' });
      return;
    }
    const user = mapUserRow(existingAdmin);
    const token = signAuthToken({ sub: user.id, email: user.email, role: 'super_admin' });
    res.json({ token, user });
    return;
  }

  // Bootstrap first-run Super Admin atomically
  const cleanName = sanitizeText(name || 'Super Admin', 80) || 'Super Admin';
  const adminId = `usr_admin_${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const existingByEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail) as { id: string } | undefined;

  if (existingByEmail) {
    db.prepare("UPDATE users SET role = 'super_admin', password_hash = ?, email_verified = 1 WHERE id = ?")
      .run(hashPassword(passcode), existingByEmail.id);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(existingByEmail.id) as Record<string, unknown>;
    const user = mapUserRow(updated);
    const token = signAuthToken({ sub: user.id, email: user.email, role: 'super_admin' });
    logAuditEvent({ userId: user.id, userEmail: user.email, action: 'SUPER_ADMIN_CLAIMED', resource: '/api/auth/claim-admin', severity: 'warn', ipAddress: req.ip });
    res.status(201).json({ token, user });
    return;
  }

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, phone, avatar_url, email_verified, loyalty_points, referral_code, preferred_language, created_at)
     VALUES (?, ?, ?, ?, 'super_admin', '', '', 1, 0, 'ADMIN01', 'en', ?)`
  ).run(adminId, cleanName, normalizedEmail, hashPassword(passcode), now);

  const adminRow = db.prepare('SELECT * FROM users WHERE id = ?').get(adminId) as Record<string, unknown>;
  const user = mapUserRow(adminRow);
  const token = signAuthToken({ sub: user.id, email: user.email, role: 'super_admin' });
  logAuditEvent({ userId: user.id, userEmail: user.email, action: 'SUPER_ADMIN_CLAIMED', resource: '/api/auth/claim-admin', severity: 'warn', ipAddress: req.ip });
  res.status(201).json({ token, user });
});

app.post('/api/auth/forgot-password', authLimiter, (req, res) => {
  const { email } = req.body ?? {};
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Valid email is required.' });
    return;
  }
  const normalizedEmail = email.trim().toLowerCase();
  const userRow = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail) as { id: string } | undefined;
  if (!userRow) {
    res.json({ message: 'If that email exists, a password reset code has been generated.' });
    return;
  }
  const resetCode = crypto.randomInt(100000, 999999).toString();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  db.prepare('UPDATE users SET reset_token = ?, reset_expires_at = ? WHERE id = ?')
    .run(hashPassword(resetCode), expiresAt, userRow.id);
  logAuditEvent({ userId: userRow.id, userEmail: normalizedEmail, action: 'PASSWORD_RESET_REQUESTED', resource: '/api/auth/forgot-password', ipAddress: req.ip });
  res.json({
    message: 'Reset code generated (preview mode — no external SMTP configured).',
    previewResetCode: resetCode,
  });
});

app.post('/api/auth/reset-password', authLimiter, (req, res) => {
  const { email, resetCode, newPassword } = req.body ?? {};
  if (!isValidEmail(email) || typeof resetCode !== 'string' || typeof newPassword !== 'string' || newPassword.length < 6) {
    res.status(400).json({ error: 'Valid email, reset code, and new password (6+ chars) required.' });
    return;
  }
  const normalizedEmail = email.trim().toLowerCase();
  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail) as Record<string, unknown> | undefined;
  if (!userRow || !userRow.reset_token || !userRow.reset_expires_at) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }
  if (new Date(String(userRow.reset_expires_at)).getTime() < Date.now() || !verifyPassword(resetCode, String(userRow.reset_token))) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ?, reset_token = NULL, reset_expires_at = NULL WHERE id = ?')
    .run(hashPassword(newPassword), String(userRow.id));
  logAuditEvent({ userId: String(userRow.id), userEmail: normalizedEmail, action: 'PASSWORD_RESET_COMPLETED', resource: '/api/auth/reset-password', ipAddress: req.ip });
  res.json({ message: 'Password updated successfully. You may now sign in.' });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as Record<string, unknown> | undefined;
  if (!userRow) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: mapUserRow(userRow) });
});

app.post('/api/auth/verify-email', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(req.user!.id);
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as Record<string, unknown>;
  res.json({ user: mapUserRow(userRow), message: 'Email verified.' });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const { name, phone, preferredLanguage, avatarUrl, dietaryPrefs } = req.body ?? {};
  const check = detectMaliciousInput({ name, phone, avatarUrl, dietaryPrefs });
  if (check.flagged) {
    res.status(400).json({ error: check.reason });
    return;
  }
  const cleanName = sanitizeText(name, 80);
  const cleanPhone = sanitizeText(phone, 24);
  const lang = ['en', 'kn', 'hi'].includes(preferredLanguage) ? preferredLanguage : 'en';
  let safeAvatar = '';
  if (typeof avatarUrl === 'string' && avatarUrl.trim()) {
    if (/^https?:\/\//i.test(avatarUrl.trim()) || avatarUrl.trim().startsWith('/src/assets/')) {
      safeAvatar = avatarUrl.trim().slice(0, 300);
    }
  }
  const safeDietary = Array.isArray(dietaryPrefs)
    ? JSON.stringify(dietaryPrefs.slice(0, 8).map((d) => sanitizeText(String(d), 40)).filter(Boolean))
    : undefined;

  db.prepare(
    `UPDATE users SET name = COALESCE(NULLIF(?, ''), name), phone = ?, preferred_language = ?, avatar_url = ?, dietary_prefs = COALESCE(?, dietary_prefs) WHERE id = ?`
  ).run(cleanName, cleanPhone, lang, safeAvatar, safeDietary ?? null, req.user!.id);
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as Record<string, unknown>;
  res.json({ user: mapUserRow(userRow) });
});

// ---------------- ADDRESSES & FAVORITES & NOTIFICATIONS ----------------
app.get('/api/addresses', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db.prepare('SELECT * FROM addresses WHERE user_id = ?').all(req.user!.id) as Array<Record<string, unknown>>;
  res.json({
    addresses: rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      label: String(r.label),
      addressLine: String(r.address_line),
      city: String(r.city),
      pincode: String(r.pincode),
      lat: Number(r.lat),
      lng: Number(r.lng),
      isDefault: Number(r.is_default) === 1,
    })),
  });
});

app.post('/api/addresses', requireAuth, (req: AuthenticatedRequest, res) => {
  const { label, addressLine, city, pincode, lat, lng, isDefault } = req.body ?? {};
  const check = detectMaliciousInput({ label, addressLine, city, pincode });
  if (check.flagged) {
    res.status(400).json({ error: check.reason });
    return;
  }
  const cleanLine = sanitizeText(addressLine, 200);
  const cleanCity = sanitizeText(city || 'Bengaluru', 60);
  const cleanPin = sanitizeText(pincode || '560001', 12);
  if (!cleanLine || cleanLine.length < 5) {
    res.status(400).json({ error: 'Address line must be at least 5 characters.' });
    return;
  }
  const id = `addr_${crypto.randomUUID().slice(0, 10)}`;
  if (isDefault) {
    db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(req.user!.id);
  }
  db.prepare(
    `INSERT INTO addresses (id, user_id, label, address_line, city, pincode, lat, lng, is_default)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.user!.id,
    sanitizeText(label || 'Home', 40),
    cleanLine,
    cleanCity,
    cleanPin,
    typeof lat === 'number' ? lat : 12.9716,
    typeof lng === 'number' ? lng : 77.5946,
    isDefault ? 1 : 0
  );
  res.status(201).json({ id, message: 'Address saved.' });
});

app.delete('/api/addresses/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
  res.json({ deleted: true });
});

app.get('/api/favorites', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db.prepare('SELECT restaurant_id FROM favorites WHERE user_id = ?').all(req.user!.id) as Array<{ restaurant_id: string }>;
  res.json({ favoriteIds: rows.map((r) => r.restaurant_id) });
});

app.post('/api/favorites/toggle', requireAuth, (req: AuthenticatedRequest, res) => {
  const { restaurantId } = req.body ?? {};
  if (typeof restaurantId !== 'string') {
    res.status(400).json({ error: 'restaurantId required.' });
    return;
  }
  const existing = db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND restaurant_id = ?').get(req.user!.id, restaurantId);
  if (existing) {
    db.prepare('DELETE FROM favorites WHERE user_id = ? AND restaurant_id = ?').run(req.user!.id, restaurantId);
    res.json({ favorited: false });
  } else {
    db.prepare('INSERT INTO favorites (user_id, restaurant_id) VALUES (?, ?)').run(req.user!.id, restaurantId);
    res.json({ favorited: true });
  }
});

app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 25')
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json({
    notifications: rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      title: String(r.title),
      message: String(r.message),
      type: String(r.type),
      isRead: Number(r.is_read) === 1,
      createdAt: String(r.created_at),
    })),
  });
});

app.patch('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
  res.json({ ok: true });
});

// ---------------- DISCOVERY: RESTAURANTS, MENU, COUPONS, REVIEWS ----------------
app.get('/api/restaurants', (req, res) => {
  const search = sanitizeText(req.query.search, 80).toLowerCase();
  const openOnly = req.query.openOnly === 'true';
  const rows = db.prepare('SELECT * FROM restaurants ORDER BY is_featured DESC, rating DESC').all() as Array<Record<string, unknown>>;
  let list = rows.map(mapRestaurantRow);
  if (openOnly) list = list.filter((r) => r.isOpen);
  if (search) {
    list = list.filter(
      (r) =>
        r.name.toLowerCase().includes(search) ||
        r.cuisine.toLowerCase().includes(search) ||
        r.address.toLowerCase().includes(search)
    );
  }
  res.json({ restaurants: list });
});

app.get('/api/restaurants/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Restaurant not found.' });
    return;
  }
  const items = db
    .prepare('SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY order_count DESC')
    .all(req.params.id) as Array<Record<string, unknown>>;
  const reviews = db
    .prepare('SELECT * FROM reviews WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(req.params.id) as Array<Record<string, unknown>>;
  res.json({
    restaurant: mapRestaurantRow(row),
    menuItems: items.map(mapMenuRow),
    reviews: reviews.map((rv) => ({
      id: String(rv.id),
      userId: String(rv.user_id),
      userName: String(rv.user_name),
      restaurantId: String(rv.restaurant_id),
      orderId: rv.order_id ? String(rv.order_id) : null,
      rating: Number(rv.rating),
      comment: String(rv.comment),
      createdAt: String(rv.created_at),
    })),
  });
});

app.get('/api/menu', (req, res) => {
  const search = sanitizeText(req.query.search, 80).toLowerCase();
  const category = sanitizeText(req.query.category, 40);
  const vegOnly = req.query.vegOnly === 'true';
  const nonVegOnly = req.query.nonVegOnly === 'true';
  const availableOnly = req.query.availableOnly === 'true';
  const maxPrice = Number(req.query.maxPrice) || 0;
  const minRating = Number(req.query.minRating) || 0;
  const maxPrepTime = Number(req.query.maxPrepTime) || 0;
  const sort = sanitizeText(req.query.sort, 30);

  const rows = db
    .prepare(
      `SELECT m.*, r.name as restaurant_name, r.is_open as restaurant_open
       FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id`
    )
    .all() as Array<Record<string, unknown>>;

  let items = rows.map(mapMenuRow);
  if (vegOnly) items = items.filter((i) => i.isVeg);
  if (nonVegOnly) items = items.filter((i) => !i.isVeg);
  if (availableOnly) items = items.filter((i) => i.isAvailable);
  if (category && category !== 'All') items = items.filter((i) => i.category === category);
  if (maxPrice > 0) items = items.filter((i) => i.price <= maxPrice);
  if (minRating > 0) items = items.filter((i) => i.rating >= minRating);
  if (maxPrepTime > 0) items = items.filter((i) => i.prepTimeMins <= maxPrepTime);
  if (search) {
    items = items.filter(
      (i) =>
        i.name.toLowerCase().includes(search) ||
        i.description.toLowerCase().includes(search) ||
        i.category.toLowerCase().includes(search) ||
        (i.restaurantName ?? '').toLowerCase().includes(search) ||
        i.ingredients.some((ing) => ing.toLowerCase().includes(search))
    );
  }

  if (sort === 'price_asc') items.sort((a, b) => a.price - b.price);
  else if (sort === 'price_desc') items.sort((a, b) => b.price - a.price);
  else if (sort === 'rating') items.sort((a, b) => b.rating - a.rating);
  else if (sort === 'fastest') items.sort((a, b) => a.prepTimeMins - b.prepTimeMins);
  else items.sort((a, b) => b.orderCount - a.orderCount);

  res.json({ items });
});

app.get('/api/coupons', (_req, res) => {
  const rows = db.prepare('SELECT * FROM coupons WHERE is_active = 1').all() as Array<Record<string, unknown>>;
  res.json({
    coupons: rows.map((c) => ({
      id: String(c.id),
      code: String(c.code),
      description: String(c.description),
      discountType: String(c.discount_type),
      discountValue: Number(c.discount_value),
      minOrder: Number(c.min_order),
      maxDiscount: Number(c.max_discount),
      isActive: Boolean(c.is_active),
      expiresAt: String(c.expires_at),
    })),
  });
});

app.get('/api/reviews', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT rv.*, r.name as restaurant_name
       FROM reviews rv JOIN restaurants r ON r.id = rv.restaurant_id
       ORDER BY rv.created_at DESC LIMIT 30`
    )
    .all() as Array<Record<string, unknown>>;
  res.json({
    reviews: rows.map((rv) => ({
      id: String(rv.id),
      userId: String(rv.user_id),
      userName: String(rv.user_name),
      restaurantId: String(rv.restaurant_id),
      restaurantName: String(rv.restaurant_name),
      orderId: rv.order_id ? String(rv.order_id) : null,
      rating: Number(rv.rating),
      comment: String(rv.comment),
      createdAt: String(rv.created_at),
    })),
  });
});

app.post('/api/reviews', requireAuth, (req: AuthenticatedRequest, res) => {
  const { restaurantId, orderId, rating, comment } = req.body ?? {};
  const check = detectMaliciousInput({ restaurantId, comment });
  if (check.flagged) {
    logAuditEvent({ userId: req.user!.id, userEmail: req.user!.email, action: 'XSS_BLOCKED', resource: '/api/reviews', severity: 'critical', ipAddress: req.ip, details: check.reason });
    res.status(400).json({ error: check.reason });
    return;
  }
  const cleanComment = sanitizeText(comment, 400);
  const numRating = Number(rating);
  if (typeof restaurantId !== 'string' || !cleanComment || numRating < 1 || numRating > 5) {
    res.status(400).json({ error: 'Valid restaurantId, rating (1-5), and comment required.' });
    return;
  }
  const userRow = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user!.id) as { name: string };
  const id = `rev_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO reviews (id, user_id, user_name, restaurant_id, order_id, rating, comment, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, req.user!.id, userRow.name, restaurantId, orderId ?? null, Math.round(numRating), cleanComment, now);
  res.status(201).json({ id, message: 'Review published.' });
});

// ---------------- CART, QUOTE, ORDERS & RAZORPAY DEMO PAYMENTS ----------------
app.get('/api/cart', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db.prepare('SELECT * FROM carts WHERE user_id = ?').get(req.user!.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.json({ items: [], couponCode: null });
    return;
  }
  res.json({
    items: JSON.parse(String(row.items_json || '[]')),
    couponCode: row.coupon_code ? String(row.coupon_code) : null,
  });
});

app.put('/api/cart', requireAuth, (req: AuthenticatedRequest, res) => {
  const { items, couponCode } = req.body ?? {};
  if (!Array.isArray(items)) {
    res.status(400).json({ error: 'items must be an array.' });
    return;
  }
  const cleanItems = items.slice(0, 30);
  const restId = cleanItems[0]?.restaurantId ?? null;
  db.prepare(
    `INSERT INTO carts (user_id, restaurant_id, items_json, coupon_code, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET restaurant_id = excluded.restaurant_id, items_json = excluded.items_json, coupon_code = excluded.coupon_code, updated_at = excluded.updated_at`
  ).run(req.user!.id, restId, JSON.stringify(cleanItems), couponCode ? sanitizeText(couponCode, 30) : null, new Date().toISOString());
  res.json({ saved: true });
});

app.post('/api/orders/quote', (req, res) => {
  try {
    const { items, couponCode } = req.body ?? {};
    const quote = computeServerQuote(items, couponCode);
    res.json(quote);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to compute quote.' });
  }
});

app.post('/api/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const { items, couponCode, paymentMethod, deliveryAddress, specialInstructions, idempotencyKey } = req.body ?? {};
    const check = detectMaliciousInput({ couponCode, deliveryAddress, specialInstructions });
    if (check.flagged) {
      res.status(400).json({ error: check.reason });
      return;
    }

    const cleanIdem = idempotencyKey ? sanitizeText(idempotencyKey, 80) : null;
    if (cleanIdem) {
      const existingOrder = db.prepare('SELECT * FROM orders WHERE idempotency_key = ? AND user_id = ?').get(cleanIdem, req.user!.id) as Record<string, unknown> | undefined;
      if (existingOrder) {
        const rest = db.prepare('SELECT name FROM restaurants WHERE id = ?').get(String(existingOrder.restaurant_id)) as { name: string };
        res.status(200).json({
          deduplicated: true,
          order: {
            id: String(existingOrder.id),
            restaurantName: rest?.name ?? '',
            totalAmount: Number(existingOrder.total_amount),
            status: String(existingOrder.status),
            paymentStatus: String(existingOrder.payment_status),
          },
        });
        return;
      }
    }

    const quote = computeServerQuote(items, couponCode);
    const method = ['upi', 'card', 'cod'].includes(paymentMethod) ? paymentMethod : 'upi';

    if (!deliveryAddress || typeof deliveryAddress.addressLine !== 'string' || deliveryAddress.addressLine.trim().length < 5) {
      res.status(400).json({ error: 'Valid delivery address is required.' });
      return;
    }

    const safeAddress = {
      label: sanitizeText(deliveryAddress.label || 'Delivery', 40),
      addressLine: sanitizeText(deliveryAddress.addressLine, 200),
      city: sanitizeText(deliveryAddress.city || 'Bengaluru', 60),
      pincode: sanitizeText(deliveryAddress.pincode || '560001', 12),
      lat: typeof deliveryAddress.lat === 'number' ? deliveryAddress.lat : 12.9716,
      lng: typeof deliveryAddress.lng === 'number' ? deliveryAddress.lng : 77.5946,
    };

    const orderId = `ord_${crypto.randomUUID().slice(0, 10)}`;
    const handoverCode = `SB-${crypto.randomInt(1000, 9999)}-${crypto.randomInt(10, 99)}`;
    const now = new Date().toISOString();
    const initialPaymentStatus = method === 'cod' ? 'pending' : 'pending';

    db.prepare(
      `INSERT INTO orders (id, user_id, restaurant_id, delivery_partner_id, items_json, subtotal, delivery_fee, tax, discount, total_amount, coupon_code, status, payment_method, payment_status, delivery_address_json, special_instructions, estimated_mins, handover_code, handover_verified, idempotency_key, created_at, updated_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 'order_placed', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    ).run(
      orderId,
      req.user!.id,
      quote.restaurantId,
      JSON.stringify(quote.items),
      quote.subtotal,
      quote.deliveryFee,
      quote.tax,
      quote.discount,
      quote.totalAmount,
      quote.couponValid ? quote.couponCode : null,
      method,
      initialPaymentStatus,
      JSON.stringify(safeAddress),
      sanitizeText(specialInstructions ?? '', 240),
      quote.estimatedMins,
      handoverCode,
      cleanIdem,
      now,
      now
    );

    // Clear saved server cart & award loyalty points
    db.prepare('DELETE FROM carts WHERE user_id = ?').run(req.user!.id);
    db.prepare('UPDATE users SET loyalty_points = loyalty_points + ? WHERE id = ?').run(Math.max(10, Math.round(quote.totalAmount / 20)), req.user!.id);

    // Create notification
    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
       VALUES (?, ?, ?, ?, 'order', 0, ?)`
    ).run(
      `notif_${crypto.randomUUID().slice(0, 10)}`,
      req.user!.id,
      'Order Placed',
      `Order ${orderId} at ${quote.restaurantName} for ₹${quote.totalAmount} has been placed.`,
      now
    );

    // Generate Razorpay Demo/Test payment intent (never storing card numbers or UPI PINs)
    const txRef = `rzp_${process.env.RAZORPAY_KEY_ID ? 'test' : 'demo'}_${crypto.randomUUID().slice(0, 10)}`;
    const demoSignature = crypto
      .createHmac('sha256', PAYMENT_HMAC_SECRET)
      .update(`${orderId}|${txRef}|${quote.totalAmount}`)
      .digest('hex');

    logAuditEvent({
      userId: req.user!.id,
      userEmail: req.user!.email,
      action: 'ORDER_CREATED',
      resource: `/api/orders/${orderId}`,
      ipAddress: req.ip,
      details: `Total=₹${quote.totalAmount}, Method=${method}`,
    });

    res.status(201).json({
      order: {
        id: orderId,
        userId: req.user!.id,
        restaurantId: quote.restaurantId,
        restaurantName: quote.restaurantName,
        items: quote.items,
        subtotal: quote.subtotal,
        deliveryFee: quote.deliveryFee,
        tax: quote.tax,
        discount: quote.discount,
        totalAmount: quote.totalAmount,
        couponCode: quote.couponValid ? quote.couponCode : null,
        status: 'order_placed',
        paymentMethod: method,
        paymentStatus: initialPaymentStatus,
        deliveryAddress: safeAddress,
        specialInstructions: sanitizeText(specialInstructions ?? '', 240),
        estimatedMins: quote.estimatedMins,
        createdAt: now,
        updatedAt: now,
      },
      paymentIntent: {
        mode: process.env.RAZORPAY_KEY_ID ? 'razorpay_test' : 'demo',
        orderId,
        transactionRef: txRef,
        amount: quote.totalAmount,
        currency: 'INR',
        demoSignature,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Order creation failed.' });
  }
});

app.post('/api/payments/verify-demo', requireAuth, (req: AuthenticatedRequest, res) => {
  const { orderId, transactionRef, signature, simulateFailure } = req.body ?? {};
  if (typeof orderId !== 'string' || typeof transactionRef !== 'string' || typeof signature !== 'string') {
    res.status(400).json({ error: 'orderId, transactionRef, and signature are required.' });
    return;
  }

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown> | undefined;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (String(order.user_id) !== req.user!.id && req.user!.role !== 'super_admin') {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }
  // Idempotent duplicate payment protection
  if (String(order.payment_status) === 'paid') {
    res.json({ verified: true, duplicateIgnored: true, order: { id: orderId, paymentStatus: 'paid' } });
    return;
  }

  const expectedSig = crypto
    .createHmac('sha256', PAYMENT_HMAC_SECRET)
    .update(`${orderId}|${transactionRef}|${Number(order.total_amount)}`)
    .digest('hex');

  const sigBufA = Buffer.from(signature);
  const sigBufB = Buffer.from(expectedSig);
  const validSig = sigBufA.length === sigBufB.length && crypto.timingSafeEqual(sigBufA, sigBufB);

  if (!validSig) {
    logAuditEvent({
      userId: req.user!.id,
      userEmail: req.user!.email,
      action: 'PAYMENT_SIGNATURE_MISMATCH',
      resource: `/api/payments/verify-demo`,
      severity: 'critical',
      ipAddress: req.ip,
      details: `Order ${orderId} signature failed verification`,
    });
    res.status(400).json({ error: 'Payment signature verification failed. Order remains unpaid.' });
    return;
  }

  const now = new Date().toISOString();
  if (simulateFailure === true) {
    db.prepare('UPDATE orders SET payment_status = ?, updated_at = ? WHERE id = ?').run('failed', now, orderId);
    db.prepare(
      `INSERT INTO payments (id, order_id, user_id, provider, method, amount, currency, status, transaction_ref, signature, refund_status, created_at)
       VALUES (?, ?, ?, 'razorpay_demo', ?, ?, 'INR', 'failed', ?, ?, 'none', ?)`
    ).run(`pay_${crypto.randomUUID().slice(0, 10)}`, orderId, req.user!.id, String(order.payment_method), Number(order.total_amount), transactionRef, signature, now);
    res.status(402).json({ verified: false, error: 'Simulated payment failure recorded. Retry payment.', order: { id: orderId, paymentStatus: 'failed' } });
    return;
  }

  db.prepare('UPDATE orders SET payment_status = ?, updated_at = ? WHERE id = ?').run('paid', now, orderId);
  db.prepare(
    `INSERT INTO payments (id, order_id, user_id, provider, method, amount, currency, status, transaction_ref, signature, refund_status, created_at)
     VALUES (?, ?, ?, 'razorpay_demo', ?, ?, 'INR', 'paid', ?, ?, 'none', ?)`
  ).run(`pay_${crypto.randomUUID().slice(0, 10)}`, orderId, req.user!.id, String(order.payment_method), Number(order.total_amount), transactionRef, signature, now);

  res.json({
    verified: true,
    mode: process.env.RAZORPAY_KEY_ID ? 'razorpay_test' : 'demo',
    order: { id: orderId, paymentStatus: 'paid' },
  });
});

app.post('/api/payments/:orderId/refund', requireAuth, (req: AuthenticatedRequest, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.orderId) as Record<string, unknown> | undefined;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (String(order.user_id) !== req.user!.id && req.user!.role !== 'super_admin') {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare("UPDATE orders SET payment_status = 'refunded', status = 'cancelled', updated_at = ? WHERE id = ?").run(now, req.params.orderId);
  db.prepare("UPDATE payments SET refund_status = 'processed' WHERE order_id = ?").run(req.params.orderId);
  res.json({ refunded: true, orderId: req.params.orderId, refundStatus: 'processed' });
});

function formatOrderRows(rows: Array<Record<string, unknown>>) {
  return rows.map((o) => ({
    id: String(o.id),
    userId: String(o.user_id),
    customerName: o.customer_name ? String(o.customer_name) : undefined,
    restaurantId: String(o.restaurant_id),
    restaurantName: String(o.restaurant_name ?? ''),
    deliveryPartnerId: o.delivery_partner_id ? String(o.delivery_partner_id) : null,
    deliveryPartnerName: o.dp_name ? String(o.dp_name) : null,
    deliveryPartnerPhone: o.dp_phone ? String(o.dp_phone) : null,
    items: JSON.parse(String(o.items_json || '[]')),
    subtotal: Number(o.subtotal),
    deliveryFee: Number(o.delivery_fee),
    tax: Number(o.tax),
    discount: Number(o.discount),
    totalAmount: Number(o.total_amount),
    couponCode: o.coupon_code ? String(o.coupon_code) : null,
    status: String(o.status) as OrderStatus,
    paymentMethod: String(o.payment_method),
    paymentStatus: String(o.payment_status),
    deliveryAddress: JSON.parse(String(o.delivery_address_json || '{}')),
    specialInstructions: String(o.special_instructions ?? ''),
    estimatedMins: Number(o.estimated_mins ?? 25),
    handoverCode: o.handover_code ? String(o.handover_code) : undefined,
    handoverVerified: Boolean(o.handover_verified),
    groupOrderId: o.group_order_id ? String(o.group_order_id) : null,
    createdAt: String(o.created_at),
    updatedAt: String(o.updated_at),
  }));
}

app.get('/api/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT o.*, r.name as restaurant_name, u.name as customer_name, dp.name as dp_name, dp.phone as dp_phone
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       JOIN users u ON u.id = o.user_id
       LEFT JOIN delivery_partners dp ON dp.id = o.delivery_partner_id
       WHERE o.user_id = ?
       ORDER BY o.created_at DESC`
    )
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json({ orders: formatOrderRows(rows) });
});

app.get('/api/orders/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db
    .prepare(
      `SELECT o.*, r.name as restaurant_name, u.name as customer_name, dp.name as dp_name, dp.phone as dp_phone
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       JOIN users u ON u.id = o.user_id
       LEFT JOIN delivery_partners dp ON dp.id = o.delivery_partner_id
       WHERE o.id = ?`
    )
    .get(req.params.id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  const isOwner = String(row.user_id) === req.user!.id;
  const isElevated = ['super_admin', 'restaurant_admin', 'delivery_partner'].includes(req.user!.role);
  if (!isOwner && !isElevated) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }
  res.json({ order: formatOrderRows([row])[0] });
});

// ---------------- COMPLAINTS & SUPPORT ----------------
app.get('/api/complaints', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows =
    req.user!.role === 'super_admin'
      ? (db.prepare('SELECT c.*, u.name as user_name FROM complaints c JOIN users u ON u.id = c.user_id ORDER BY c.created_at DESC').all() as Array<Record<string, unknown>>)
      : (db.prepare('SELECT c.*, u.name as user_name FROM complaints c JOIN users u ON u.id = c.user_id WHERE c.user_id = ? ORDER BY c.created_at DESC').all(req.user!.id) as Array<Record<string, unknown>>);
  res.json({
    complaints: rows.map((c) => ({
      id: String(c.id),
      userId: String(c.user_id),
      userName: String(c.user_name),
      orderId: c.order_id ? String(c.order_id) : null,
      subject: String(c.subject),
      description: String(c.description),
      status: String(c.status),
      resolutionNote: c.resolution_note ? String(c.resolution_note) : null,
      createdAt: String(c.created_at),
    })),
  });
});

app.post('/api/complaints', requireAuth, (req: AuthenticatedRequest, res) => {
  const { orderId, subject, description } = req.body ?? {};
  const check = detectMaliciousInput({ subject, description });
  if (check.flagged) {
    res.status(400).json({ error: check.reason });
    return;
  }
  const cleanSubject = sanitizeText(subject, 120);
  const cleanDesc = sanitizeText(description, 600);
  if (!cleanSubject || !cleanDesc) {
    res.status(400).json({ error: 'Subject and description are required.' });
    return;
  }
  const id = `cmp_${crypto.randomUUID().slice(0, 10)}`;
  db.prepare(
    `INSERT INTO complaints (id, user_id, order_id, subject, description, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'open', ?)`
  ).run(id, req.user!.id, orderId ? sanitizeText(orderId, 40) : null, cleanSubject, cleanDesc, new Date().toISOString());
  res.status(201).json({ id, message: 'Support ticket submitted.' });
});

// ---------------- RESTAURANT ADMIN DASHBOARD ----------------
app.get('/api/restaurant-admin/dashboard', requireAuth, requireRole('restaurant_admin', 'super_admin'), (req: AuthenticatedRequest, res) => {
  const restaurants =
    req.user!.role === 'super_admin'
      ? (db.prepare('SELECT * FROM restaurants').all() as Array<Record<string, unknown>>)
      : (db.prepare('SELECT * FROM restaurants WHERE owner_id = ?').all(req.user!.id) as Array<Record<string, unknown>>);

  const restList = restaurants.map(mapRestaurantRow);
  const restIds = restList.map((r) => r.id);

  let orders: ReturnType<typeof formatOrderRows> = [];
  let menuItems: ReturnType<typeof mapMenuRow>[] = [];
  if (restIds.length > 0) {
    const placeholders = restIds.map(() => '?').join(',');
    const orderRows = db
      .prepare(
        `SELECT o.*, r.name as restaurant_name, u.name as customer_name, dp.name as dp_name, dp.phone as dp_phone
         FROM orders o
         JOIN restaurants r ON r.id = o.restaurant_id
         JOIN users u ON u.id = o.user_id
         LEFT JOIN delivery_partners dp ON dp.id = o.delivery_partner_id
         WHERE o.restaurant_id IN (${placeholders})
         ORDER BY o.created_at DESC`
      )
      .all(...restIds) as Array<Record<string, unknown>>;
    orders = formatOrderRows(orderRows);

    const menuRows = db
      .prepare(`SELECT m.*, r.name as restaurant_name FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id WHERE m.restaurant_id IN (${placeholders})`)
      .all(...restIds) as Array<Record<string, unknown>>;
    menuItems = menuRows.map(mapMenuRow);
  }

  const totalRevenue = orders.filter((o) => o.status !== 'cancelled').reduce((acc, o) => acc + o.totalAmount, 0);
  const pendingOrders = orders.filter((o) => ['order_placed', 'restaurant_accepted', 'food_preparation', 'ready_for_pickup'].includes(o.status)).length;
  const completedOrders = orders.filter((o) => o.status === 'delivered').length;

  res.json({
    analytics: {
      totalOrders: orders.length,
      totalRevenue,
      pendingOrders,
      completedOrders,
    },
    restaurants: restList,
    orders,
    menuItems,
  });
});

app.post('/api/restaurant-admin/menu', requireAuth, requireRole('restaurant_admin', 'super_admin'), (req: AuthenticatedRequest, res) => {
  const { restaurantId, name, description, category, price, isVeg, prepTimeMins, calories, ingredients, allergens, imageUrl } = req.body ?? {};
  const check = detectMaliciousInput({ name, description, category });
  if (check.flagged) {
    res.status(400).json({ error: check.reason });
    return;
  }
  const rest = db.prepare('SELECT owner_id FROM restaurants WHERE id = ?').get(restaurantId) as { owner_id: string } | undefined;
  if (!rest) {
    res.status(404).json({ error: 'Restaurant not found.' });
    return;
  }
  if (req.user!.role !== 'super_admin' && rest.owner_id !== req.user!.id) {
    res.status(403).json({ error: 'You can only manage menu items for your own restaurant.' });
    return;
  }
  const cleanName = sanitizeText(name, 100);
  const numPrice = Number(price);
  if (!cleanName || !Number.isFinite(numPrice) || numPrice <= 0) {
    res.status(400).json({ error: 'Valid item name and positive price required.' });
    return;
  }
  const id = `item_${crypto.randomUUID().slice(0, 10)}`;
  db.prepare(
    `INSERT INTO menu_items (id, restaurant_id, name, description, category, price, is_veg, is_available, rating, prep_time_mins, calories, ingredients, allergens, customizations, image_url, order_count)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, 4.7, ?, ?, ?, ?, '[]', ?, 0)`
  ).run(
    id,
    restaurantId,
    cleanName,
    sanitizeText(description ?? '', 300),
    sanitizeText(category || 'Specials', 40),
    Math.round(numPrice),
    isVeg ? 1 : 0,
    Number(prepTimeMins) || 15,
    Number(calories) || 400,
    JSON.stringify(Array.isArray(ingredients) ? ingredients : []),
    JSON.stringify(Array.isArray(allergens) ? allergens : []),
    typeof imageUrl === 'string' && (imageUrl.startsWith('/src/assets/') || /^https?:\/\//i.test(imageUrl))
      ? imageUrl
      : '/src/assets/images/dish_harvest_bowl_1796101260589.jpg'
  );
  res.status(201).json({ id, message: 'Menu item created.' });
});

app.patch('/api/restaurant-admin/menu/:id', requireAuth, requireRole('restaurant_admin', 'super_admin'), (req: AuthenticatedRequest, res) => {
  const item = db
    .prepare('SELECT m.id, r.owner_id FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id WHERE m.id = ?')
    .get(req.params.id) as { id: string; owner_id: string } | undefined;
  if (!item) {
    res.status(404).json({ error: 'Menu item not found.' });
    return;
  }
  if (req.user!.role !== 'super_admin' && item.owner_id !== req.user!.id) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }
  const { name, price, isAvailable, description } = req.body ?? {};
  if (price !== undefined && Number(price) > 0) {
    db.prepare('UPDATE menu_items SET price = ? WHERE id = ?').run(Math.round(Number(price)), req.params.id);
  }
  if (typeof isAvailable === 'boolean') {
    db.prepare('UPDATE menu_items SET is_available = ? WHERE id = ?').run(isAvailable ? 1 : 0, req.params.id);
  }
  if (typeof name === 'string' && name.trim()) {
    db.prepare('UPDATE menu_items SET name = ? WHERE id = ?').run(sanitizeText(name, 100), req.params.id);
  }
  if (typeof description === 'string') {
    db.prepare('UPDATE menu_items SET description = ? WHERE id = ?').run(sanitizeText(description, 300), req.params.id);
  }
  res.json({ updated: true });
});

app.delete('/api/restaurant-admin/menu/:id', requireAuth, requireRole('restaurant_admin', 'super_admin'), (req: AuthenticatedRequest, res) => {
  const item = db
    .prepare('SELECT m.id, r.owner_id FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id WHERE m.id = ?')
    .get(req.params.id) as { id: string; owner_id: string } | undefined;
  if (!item) {
    res.status(404).json({ error: 'Menu item not found.' });
    return;
  }
  if (req.user!.role !== 'super_admin' && item.owner_id !== req.user!.id) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }
  db.prepare('DELETE FROM menu_items WHERE id = ?').run(req.params.id);
  res.json({ deleted: true });
});

app.patch('/api/restaurant-admin/orders/:id/status', requireAuth, requireRole('restaurant_admin', 'super_admin'), (req: AuthenticatedRequest, res) => {
  const { status } = req.body ?? {};
  const allowed: OrderStatus[] = ['restaurant_accepted', 'food_preparation', 'ready_for_pickup', 'cancelled'];
  if (!allowed.includes(status)) {
    res.status(400).json({ error: 'Invalid restaurant status transition.' });
    return;
  }
  const order = db
    .prepare('SELECT o.*, r.owner_id FROM orders o JOIN restaurants r ON r.id = o.restaurant_id WHERE o.id = ?')
    .get(req.params.id) as Record<string, unknown> | undefined;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (req.user!.role !== 'super_admin' && String(order.owner_id) !== req.user!.id) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(status, now, req.params.id);
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
     VALUES (?, ?, 'Order Status Updated', ?, 'order', 0, ?)`
  ).run(`notif_${crypto.randomUUID().slice(0, 10)}`, String(order.user_id), `Order ${req.params.id} is now ${status.replace(/_/g, ' ')}.`, now);

  broadcastToRoom(`order:${req.params.id}`, 'order_updated', { orderId: req.params.id, status });
  res.json({ updated: true, status });
});

// ---------------- DELIVERY PARTNER DASHBOARD ----------------
app.get('/api/delivery/dashboard', requireAuth, requireRole('delivery_partner', 'super_admin'), (req: AuthenticatedRequest, res) => {
  const dp = db.prepare('SELECT * FROM delivery_partners WHERE user_id = ?').get(req.user!.id) as Record<string, unknown> | undefined;
  const partnerId = dp ? String(dp.id) : 'dp_1';

  const assignedRows = db
    .prepare(
      `SELECT o.*, r.name as restaurant_name, u.name as customer_name, dp.name as dp_name, dp.phone as dp_phone
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       JOIN users u ON u.id = o.user_id
       LEFT JOIN delivery_partners dp ON dp.id = o.delivery_partner_id
       WHERE o.delivery_partner_id = ? OR (o.delivery_partner_id IS NULL AND o.status IN ('ready_for_pickup', 'restaurant_accepted', 'food_preparation'))
       ORDER BY o.created_at DESC`
    )
    .all(partnerId) as Array<Record<string, unknown>>;

  res.json({
    partner: dp
      ? {
          id: String(dp.id),
          userId: String(dp.user_id),
          name: String(dp.name),
          phone: String(dp.phone),
          vehicleType: String(dp.vehicle_type),
          vehicleNumber: String(dp.vehicle_number),
          isAvailable: Number(dp.is_available) === 1,
          currentLat: Number(dp.current_lat),
          currentLng: Number(dp.current_lng),
          totalDeliveries: Number(dp.total_deliveries),
          totalEarnings: Number(dp.total_earnings),
          rating: Number(dp.rating),
        }
      : null,
    orders: formatOrderRows(assignedRows),
  });
});

app.patch('/api/delivery/availability', requireAuth, requireRole('delivery_partner', 'super_admin'), (req: AuthenticatedRequest, res) => {
  const { isAvailable } = req.body ?? {};
  db.prepare('UPDATE delivery_partners SET is_available = ? WHERE user_id = ?').run(isAvailable ? 1 : 0, req.user!.id);
  res.json({ isAvailable: Boolean(isAvailable) });
});

app.post('/api/delivery/orders/:id/claim', requireAuth, requireRole('delivery_partner', 'super_admin'), (req: AuthenticatedRequest, res) => {
  const dp = db.prepare('SELECT id FROM delivery_partners WHERE user_id = ?').get(req.user!.id) as { id: string } | undefined;
  if (!dp) {
    res.status(404).json({ error: 'Delivery partner profile not found.' });
    return;
  }
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (order.delivery_partner_id && String(order.delivery_partner_id) !== dp.id) {
    res.status(409).json({ error: 'Order already claimed by another partner.' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare("UPDATE orders SET delivery_partner_id = ?, status = 'delivery_partner_assigned', updated_at = ? WHERE id = ?").run(dp.id, now, req.params.id);
  res.json({ claimed: true, status: 'delivery_partner_assigned' });
});

app.patch('/api/delivery/orders/:id/status', requireAuth, requireRole('delivery_partner', 'super_admin'), (req: AuthenticatedRequest, res) => {
  const { status } = req.body ?? {};
  const allowed: OrderStatus[] = ['delivery_partner_assigned', 'picked_up', 'out_for_delivery', 'delivered'];
  if (!allowed.includes(status)) {
    res.status(400).json({ error: 'Invalid delivery status transition.' });
    return;
  }
  const dp = db.prepare('SELECT id FROM delivery_partners WHERE user_id = ?').get(req.user!.id) as { id: string } | undefined;
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (req.user!.role !== 'super_admin' && dp && String(order.delivery_partner_id) !== dp.id) {
    res.status(403).json({ error: 'You can only update orders assigned to you.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(status, now, req.params.id);
  if (status === 'delivered' && dp) {
    db.prepare('UPDATE delivery_partners SET total_deliveries = total_deliveries + 1, total_earnings = total_earnings + 45 WHERE id = ?').run(dp.id);
    if (String(order.payment_method) === 'cod') {
      db.prepare("UPDATE orders SET payment_status = 'paid' WHERE id = ?").run(req.params.id);
    }
  }
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
     VALUES (?, ?, 'Delivery Update', ?, 'order', 0, ?)`
  ).run(`notif_${crypto.randomUUID().slice(0, 10)}`, String(order.user_id), `Order ${req.params.id} status: ${status.replace(/_/g, ' ')}.`, now);

  res.json({ updated: true, status });
});

// ---------------- SUPER ADMIN DASHBOARD ----------------
app.get('/api/admin/overview', requireAuth, requireRole('super_admin'), (_req, res) => {
  const users = db.prepare('SELECT * FROM users ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
  const restaurants = db.prepare('SELECT * FROM restaurants').all() as Array<Record<string, unknown>>;
  const partners = db.prepare('SELECT * FROM delivery_partners').all() as Array<Record<string, unknown>>;
  const orders = db
    .prepare(
      `SELECT o.*, r.name as restaurant_name, u.name as customer_name, dp.name as dp_name, dp.phone as dp_phone
       FROM orders o JOIN restaurants r ON r.id = o.restaurant_id JOIN users u ON u.id = o.user_id
       LEFT JOIN delivery_partners dp ON dp.id = o.delivery_partner_id
       ORDER BY o.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;
  const coupons = db.prepare('SELECT * FROM coupons').all() as Array<Record<string, unknown>>;
  const complaints = db
    .prepare('SELECT c.*, u.name as user_name FROM complaints c JOIN users u ON u.id = c.user_id ORDER BY c.created_at DESC')
    .all() as Array<Record<string, unknown>>;
  const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 60').all() as Array<Record<string, unknown>>;
  const securityAlerts = db.prepare('SELECT * FROM security_alerts ORDER BY created_at DESC LIMIT 40').all() as Array<Record<string, unknown>>;

  const formattedOrders = formatOrderRows(orders);
  const totalRevenue = formattedOrders.filter((o) => o.status !== 'cancelled').reduce((acc, o) => acc + o.totalAmount, 0);

  res.json({
    metrics: {
      totalUsers: users.length,
      totalRestaurants: restaurants.length,
      totalOrders: formattedOrders.length,
      totalRevenue,
    },
    users: users.map(mapUserRow),
    restaurants: restaurants.map(mapRestaurantRow),
    partners: partners.map((dp) => ({
      id: String(dp.id),
      userId: String(dp.user_id),
      name: String(dp.name),
      phone: String(dp.phone),
      vehicleType: String(dp.vehicle_type),
      vehicleNumber: String(dp.vehicle_number),
      isAvailable: Number(dp.is_available) === 1,
      totalDeliveries: Number(dp.total_deliveries),
      totalEarnings: Number(dp.total_earnings),
      rating: Number(dp.rating),
    })),
    orders: formattedOrders,
    coupons: coupons.map((c) => ({
      id: String(c.id),
      code: String(c.code),
      description: String(c.description),
      discountType: String(c.discount_type),
      discountValue: Number(c.discount_value),
      minOrder: Number(c.min_order),
      maxDiscount: Number(c.max_discount),
      isActive: Boolean(c.is_active),
      expiresAt: String(c.expires_at),
    })),
    complaints: complaints.map((c) => ({
      id: String(c.id),
      userId: String(c.user_id),
      userName: String(c.user_name),
      orderId: c.order_id ? String(c.order_id) : null,
      subject: String(c.subject),
      description: String(c.description),
      status: String(c.status),
      resolutionNote: c.resolution_note ? String(c.resolution_note) : null,
      createdAt: String(c.created_at),
    })),
    auditLogs: auditLogs.map((a) => ({
      id: String(a.id),
      userId: a.user_id ? String(a.user_id) : null,
      userEmail: a.user_email ? String(a.user_email) : null,
      action: String(a.action),
      resource: String(a.resource),
      severity: String(a.severity),
      ipAddress: String(a.ip_address),
      details: String(a.details),
      createdAt: String(a.created_at),
    })),
    securityAlerts: securityAlerts.map((sa) => ({
      id: String(sa.id),
      type: String(sa.type),
      severity: String(sa.severity),
      actorEmail: sa.actor_email ? String(sa.actor_email) : null,
      ipAddress: String(sa.ip_address),
      message: String(sa.message),
      resolved: Boolean(sa.resolved),
      createdAt: String(sa.created_at),
    })),
  });
});

app.patch('/api/admin/users/:id/role', requireAuth, requireRole('super_admin'), (req: AuthenticatedRequest, res) => {
  const { role } = req.body ?? {};
  const allowed: UserRole[] = ['customer', 'restaurant_admin', 'delivery_partner', 'super_admin'];
  if (!allowed.includes(role)) {
    res.status(400).json({ error: 'Invalid role.' });
    return;
  }
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, req.params.id);
  logAuditEvent({ userId: req.user!.id, userEmail: req.user!.email, action: 'ADMIN_ROLE_CHANGED', resource: `/api/admin/users/${req.params.id}`, severity: 'warn', ipAddress: req.ip, details: `New role=${role}` });
  res.json({ updated: true });
});

app.patch('/api/admin/restaurants/:id', requireAuth, requireRole('super_admin'), (req, res) => {
  const { isOpen, isFeatured } = req.body ?? {};
  if (typeof isOpen === 'boolean') {
    db.prepare('UPDATE restaurants SET is_open = ? WHERE id = ?').run(isOpen ? 1 : 0, req.params.id);
  }
  if (typeof isFeatured === 'boolean') {
    db.prepare('UPDATE restaurants SET is_featured = ? WHERE id = ?').run(isFeatured ? 1 : 0, req.params.id);
  }
  res.json({ updated: true });
});

app.post('/api/admin/coupons', requireAuth, requireRole('super_admin'), (req, res) => {
  const { code, description, discountType, discountValue, minOrder, maxDiscount } = req.body ?? {};
  const cleanCode = sanitizeText(code, 24).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleanCode || Number(discountValue) <= 0) {
    res.status(400).json({ error: 'Valid alphanumeric code and positive discountValue required.' });
    return;
  }
  const id = `cpn_${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO coupons (id, code, description, discount_type, discount_value, min_order, max_discount, is_active, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, '2027-12-31T23:59:59Z')`
  ).run(
    id,
    cleanCode,
    sanitizeText(description || `${cleanCode} promotional offer`, 120),
    discountType === 'flat' ? 'flat' : 'percent',
    Math.round(Number(discountValue)),
    Math.round(Number(minOrder) || 0),
    Math.round(Number(maxDiscount) || 200)
  );
  res.status(201).json({ id, code: cleanCode });
});

app.patch('/api/admin/complaints/:id', requireAuth, requireRole('super_admin'), (req, res) => {
  const { status, resolutionNote } = req.body ?? {};
  const allowed = ['open', 'in_review', 'resolved'];
  if (!allowed.includes(status)) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  db.prepare('UPDATE complaints SET status = ?, resolution_note = ? WHERE id = ?').run(status, sanitizeText(resolutionNote ?? '', 300), req.params.id);
  res.json({ updated: true });
});

// ---------------- GEMINI AI (BITEBOT & SMART SEARCH) ----------------
app.post('/api/ai/bitebot', async (req: AuthenticatedRequest, res) => {
  try {
    const { message, language, includeOrderHistory } = req.body ?? {};
    const check = detectMaliciousInput({ message });
    if (check.flagged) {
      res.status(400).json({ error: check.reason });
      return;
    }
    const cleanMessage = sanitizeText(message, 500);
    if (!cleanMessage) {
      res.status(400).json({ error: 'Message is required.' });
      return;
    }
    const lang = ['en', 'kn', 'hi'].includes(language) ? language : 'en';
    const result = await runBiteBotChat({
      message: cleanMessage,
      language: lang,
      userId: req.user?.id,
      includeOrderHistory: Boolean(includeOrderHistory),
    });
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini AI request failed.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/ai/smart-search', async (req, res) => {
  try {
    const { query } = req.body ?? {};
    const cleanQuery = sanitizeText(query, 200);
    if (!cleanQuery) {
      res.status(400).json({ error: 'Query is required.' });
      return;
    }
    const result = await runSmartAiSearch(cleanQuery);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'AI search failed.' });
  }
});

// ---------------- SOFTWARE TESTING & QA LAB ----------------
app.get('/api/qa/catalog', (_req, res) => {
  const runs = db.prepare('SELECT * FROM qa_test_runs ORDER BY created_at DESC LIMIT 120').all() as Array<Record<string, unknown>>;
  res.json({
    testCases: QA_TEST_CATALOG,
    runs: runs.map((r) => ({
      id: String(r.id),
      suiteName: String(r.suite_name),
      testCaseId: String(r.test_case_id),
      category: String(r.category),
      executionMode: String(r.execution_mode),
      status: String(r.status),
      durationMs: Number(r.duration_ms),
      actualResult: String(r.actual_result),
      executedBy: String(r.executed_by),
      createdAt: String(r.created_at),
    })),
  });
});

app.post('/api/qa/run-suite', async (req: AuthenticatedRequest, res) => {
  const { category } = req.body ?? {};
  const validCategories = ['all', 'functional', 'negative', 'security', 'performance', 'ai', 'voice', 'usability'];
  const selected = validCategories.includes(category) ? category : 'all';
  const baseUrl = `http://127.0.0.1:${PORT}`;
  const executedBy = req.user?.email ?? 'Interactive QA Lab Runner';
  const results = await executeQaSuite({ baseUrl, category: selected, executedBy });
  res.json({ results });
});

// Mount V2 Intelligent Food Ecosystem API Routes
app.use('/api', v2Router);

// ---------------- VITE / STATIC SPA HOSTING + WEBSOCKETS ----------------
async function startServer() {
  const httpServer = createServer(app);
  attachWebSocketServer(httpServer);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartBite AI V2 server + WebSocket running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
