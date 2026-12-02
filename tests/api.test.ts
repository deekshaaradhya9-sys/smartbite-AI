import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';

test('Health & Catalog API responds within 500ms', async () => {
  const start = performance.now();
  const res = await fetch(`${BASE_URL}/api/restaurants`);
  const elapsed = performance.now() - start;
  assert.equal(res.status, 200);
  const data = (await res.json()) as { restaurants: unknown[] };
  assert.ok(Array.isArray(data.restaurants) && data.restaurants.length >= 5);
  assert.ok(elapsed < 500, `Expected < 500ms, got ${elapsed}ms`);
});

test('Server-side quote ignores client-forged prices and applies WELCOME50', async () => {
  const res = await fetch(`${BASE_URL}/api/orders/quote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: [{ menuItemId: 'item_biryani_chicken', quantity: 1, unitPrice: 1, selectedCustomizations: [] }],
      couponCode: 'WELCOME50',
    }),
  });
  assert.equal(res.status, 200);
  const quote = (await res.json()) as { subtotal: number; discount: number; couponValid: boolean };
  assert.equal(quote.subtotal, 279);
  assert.equal(quote.couponValid, true);
  assert.equal(quote.discount, 50);
});

test('Unauthenticated order history access returns 401', async () => {
  const res = await fetch(`${BASE_URL}/api/orders`);
  assert.equal(res.status, 401);
});

test('NoSQL injection payload in login is rejected with 400', async () => {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: { $gt: '' }, password: 'test' }),
  });
  assert.equal(res.status, 400);
});

test('Food Freshness Passport generates deterministic SHA-256 hash and QR code', async () => {
  const r1 = await fetch(`${BASE_URL}/api/passports/item_biryani_chicken`);
  const r2 = await fetch(`${BASE_URL}/api/passports/item_biryani_chicken`);
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  const d1 = (await r1.json()) as { passport: { sha256Hash: string; qrDataUrl: string } };
  const d2 = (await r2.json()) as { passport: { sha256Hash: string; qrDataUrl: string } };
  assert.match(d1.passport.sha256Hash, /^[a-f0-9]{64}$/);
  assert.equal(d1.passport.sha256Hash, d2.passport.sha256Hash);
  assert.ok(d1.passport.qrDataUrl.startsWith('data:image/png;base64,'));
});

test('AI grounding probe strips fabricated menuItemIds', async () => {
  const res = await fetch(`${BASE_URL}/api/qa/ai-grounding-probe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      candidateIds: ['item_masala_dosa', 'fake_dish_999', 'item_biryani_chicken'],
    }),
  });
  assert.equal(res.status, 200);
  const data = (await res.json()) as { groundedIds: string[] };
  assert.deepEqual(data.groundedIds, ['item_masala_dosa', 'item_biryani_chicken']);
});

test('Smart Pantry rejects non-image MIME upload payloads with 400', async () => {
  const res = await fetch(`${BASE_URL}/api/ai/pantry`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ingredients: ['tomato'],
      imageDataUrl: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
    }),
  });
  assert.equal(res.status, 400);
});
