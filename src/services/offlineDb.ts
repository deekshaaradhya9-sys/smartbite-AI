import type { CartItemInput, MenuItem, Restaurant } from '../types/index.ts';

const DB_NAME = 'smartbite_offline_v2';
const DB_VERSION = 1;

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) {
        db.createObjectStore('kv');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Graceful no-op in restricted browser contexts
  }
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openOfflineDb();
    const result = await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction('kv', 'readonly');
      const req = tx.objectStore('kv').get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function cacheCatalogSnapshot(restaurants: Restaurant[], menuItems: MenuItem[]) {
  await Promise.all([
    idbSet('restaurants', restaurants),
    idbSet('menuItems', menuItems),
    idbSet('cachedAt', new Date().toISOString()),
  ]);
}

export async function loadCachedCatalogSnapshot(): Promise<{
  restaurants: Restaurant[];
  menuItems: MenuItem[];
  cachedAt: string | null;
}> {
  const [restaurants, menuItems, cachedAt] = await Promise.all([
    idbGet<Restaurant[]>('restaurants'),
    idbGet<MenuItem[]>('menuItems'),
    idbGet<string>('cachedAt'),
  ]);
  return {
    restaurants: restaurants ?? [],
    menuItems: menuItems ?? [],
    cachedAt,
  };
}

export async function saveOfflineCart(cart: CartItemInput[]) {
  await idbSet('pendingCart', cart);
}

export async function loadOfflineCart(): Promise<CartItemInput[]> {
  return (await idbGet<CartItemInput[]>('pendingCart')) ?? [];
}
