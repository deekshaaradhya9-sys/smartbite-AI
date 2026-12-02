import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'smartbite.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'customer',
    phone TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    email_verified INTEGER NOT NULL DEFAULT 0,
    loyalty_points INTEGER NOT NULL DEFAULT 150,
    referral_code TEXT NOT NULL DEFAULT '',
    preferred_language TEXT NOT NULL DEFAULT 'en',
    reset_token TEXT,
    reset_expires_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS addresses (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    label TEXT NOT NULL,
    address_line TEXT NOT NULL,
    city TEXT NOT NULL,
    pincode TEXT NOT NULL,
    lat REAL NOT NULL DEFAULT 12.9716,
    lng REAL NOT NULL DEFAULT 77.5946,
    is_default INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS restaurants (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    name TEXT NOT NULL,
    cuisine TEXT NOT NULL,
    description TEXT NOT NULL,
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    rating REAL NOT NULL DEFAULT 4.5,
    review_count INTEGER NOT NULL DEFAULT 0,
    delivery_time_mins INTEGER NOT NULL DEFAULT 30,
    price_for_two INTEGER NOT NULL DEFAULT 400,
    is_open INTEGER NOT NULL DEFAULT 1,
    is_featured INTEGER NOT NULL DEFAULT 0,
    image_url TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS menu_items (
    id TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    price INTEGER NOT NULL,
    is_veg INTEGER NOT NULL DEFAULT 1,
    is_available INTEGER NOT NULL DEFAULT 1,
    rating REAL NOT NULL DEFAULT 4.5,
    prep_time_mins INTEGER NOT NULL DEFAULT 18,
    calories INTEGER NOT NULL DEFAULT 420,
    ingredients TEXT NOT NULL DEFAULT '[]',
    allergens TEXT NOT NULL DEFAULT '[]',
    customizations TEXT NOT NULL DEFAULT '[]',
    image_url TEXT NOT NULL DEFAULT '',
    order_count INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS carts (
    user_id TEXT PRIMARY KEY,
    restaurant_id TEXT,
    items_json TEXT NOT NULL DEFAULT '[]',
    coupon_code TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    restaurant_id TEXT NOT NULL,
    delivery_partner_id TEXT,
    items_json TEXT NOT NULL,
    subtotal INTEGER NOT NULL,
    delivery_fee INTEGER NOT NULL,
    tax INTEGER NOT NULL,
    discount INTEGER NOT NULL,
    total_amount INTEGER NOT NULL,
    coupon_code TEXT,
    status TEXT NOT NULL DEFAULT 'order_placed',
    payment_method TEXT NOT NULL,
    payment_status TEXT NOT NULL DEFAULT 'pending',
    delivery_address_json TEXT NOT NULL,
    special_instructions TEXT NOT NULL DEFAULT '',
    estimated_mins INTEGER NOT NULL DEFAULT 30,
    idempotency_key TEXT UNIQUE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    method TEXT NOT NULL,
    amount INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL,
    transaction_ref TEXT NOT NULL,
    signature TEXT NOT NULL,
    refund_status TEXT NOT NULL DEFAULT 'none',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS delivery_partners (
    id TEXT PRIMARY KEY,
    user_id TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    vehicle_type TEXT NOT NULL,
    vehicle_number TEXT NOT NULL,
    is_available INTEGER NOT NULL DEFAULT 1,
    current_lat REAL NOT NULL DEFAULT 12.9716,
    current_lng REAL NOT NULL DEFAULT 77.5946,
    total_deliveries INTEGER NOT NULL DEFAULT 0,
    total_earnings INTEGER NOT NULL DEFAULT 0,
    rating REAL NOT NULL DEFAULT 4.8
  );

  CREATE TABLE IF NOT EXISTS reviews (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    restaurant_id TEXT NOT NULL,
    order_id TEXT,
    rating INTEGER NOT NULL,
    comment TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS coupons (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    description TEXT NOT NULL,
    discount_type TEXT NOT NULL,
    discount_value INTEGER NOT NULL,
    min_order INTEGER NOT NULL DEFAULT 0,
    max_discount INTEGER NOT NULL DEFAULT 250,
    is_active INTEGER NOT NULL DEFAULT 1,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS favorites (
    user_id TEXT NOT NULL,
    restaurant_id TEXT NOT NULL,
    PRIMARY KEY (user_id, restaurant_id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'order',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS complaints (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    order_id TEXT,
    subject TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    resolution_note TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    user_email TEXT,
    action TEXT NOT NULL,
    resource TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info',
    ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS qa_test_runs (
    id TEXT PRIMARY KEY,
    suite_name TEXT NOT NULL,
    test_case_id TEXT NOT NULL,
    category TEXT NOT NULL,
    execution_mode TEXT NOT NULL,
    status TEXT NOT NULL,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    actual_result TEXT NOT NULL,
    executed_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  -- V2 Next-Generation Intelligent Ecosystem Tables
  CREATE TABLE IF NOT EXISTS inventory (
    id TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL,
    ingredient_name TEXT NOT NULL,
    quantity_kg REAL NOT NULL DEFAULT 10,
    min_threshold_kg REAL NOT NULL DEFAULT 3,
    expires_in_days INTEGER NOT NULL DEFAULT 5,
    status TEXT NOT NULL DEFAULT 'healthy',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS surplus_listings (
    id TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL,
    menu_item_id TEXT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    original_price INTEGER NOT NULL,
    surplus_price INTEGER NOT NULL,
    portions_left INTEGER NOT NULL DEFAULT 1,
    listing_type TEXT NOT NULL DEFAULT 'discounted',
    collection_window TEXT NOT NULL,
    prepared_at TEXT NOT NULL,
    safety_condition TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS group_orders (
    id TEXT PRIMARY KEY,
    invite_code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    restaurant_id TEXT NOT NULL,
    organizer_user_id TEXT NOT NULL,
    organizer_name TEXT NOT NULL,
    deadline_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    finalized_order_id TEXT,
    members_json TEXT NOT NULL DEFAULT '[]',
    items_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS food_passports (
    id TEXT PRIMARY KEY,
    target_type TEXT NOT NULL,
    target_id TEXT UNIQUE NOT NULL,
    restaurant_id TEXT NOT NULL,
    sourcing_note TEXT NOT NULL,
    storage_instructions TEXT NOT NULL,
    prepared_at TEXT NOT NULL,
    sha256_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reward_transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    challenge_key TEXT,
    reason TEXT NOT NULL,
    points_delta INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS security_alerts (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'warn',
    actor_email TEXT,
    ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
    message TEXT NOT NULL,
    resolved INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
`);

// Safe additive column migrations (never lose existing V1 data)
function ensureColumn(table: string, columnDef: string) {
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${columnDef};`);
  } catch {
    // Column already exists
  }
}

ensureColumn('users', `dietary_prefs TEXT NOT NULL DEFAULT '[]'`);
ensureColumn('users', `failed_login_count INTEGER NOT NULL DEFAULT 0`);
ensureColumn('users', `locked_until TEXT`);

ensureColumn('menu_items', `protein_g INTEGER NOT NULL DEFAULT 18`);
ensureColumn('menu_items', `carbs_g INTEGER NOT NULL DEFAULT 48`);
ensureColumn('menu_items', `fat_g INTEGER NOT NULL DEFAULT 16`);
ensureColumn('menu_items', `portion_size TEXT NOT NULL DEFAULT '320g serving'`);
ensureColumn('menu_items', `nutrition_verified INTEGER NOT NULL DEFAULT 1`);
ensureColumn('menu_items', `prep_station TEXT NOT NULL DEFAULT 'Main Hot Line'`);
ensureColumn('menu_items', `ar_model_type TEXT NOT NULL DEFAULT 'bowl'`);

ensureColumn('orders', `handover_code TEXT NOT NULL DEFAULT ''`);
ensureColumn('orders', `handover_verified INTEGER NOT NULL DEFAULT 0`);
ensureColumn('orders', `group_order_id TEXT`);

function hashSeedPass(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function seedDatabaseIfEmpty() {
  const existingRestaurants = db.prepare('SELECT COUNT(*) as count FROM restaurants').get() as { count: number };
  const now = new Date().toISOString();

  if (existingRestaurants.count === 0) {
    const insertUser = db.prepare(`
      INSERT INTO users (id, name, email, password_hash, role, phone, avatar_url, email_verified, loyalty_points, referral_code, preferred_language, dietary_prefs, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertUser.run(
      'usr_cust_1',
      'Aarav Sharma',
      'customer@smartbite.demo',
      hashSeedPass('SmartBite@Customer1'),
      'customer',
      '+91 98450 11223',
      '',
      1,
      340,
      'AARAV340',
      'en',
      JSON.stringify(['High Protein', 'Less Oil']),
      now
    );
    insertUser.run(
      'usr_rest_1',
      'Meera Nair (Spice Route)',
      'kitchen@smartbite.demo',
      hashSeedPass('SmartBite@Kitchen1'),
      'restaurant_admin',
      '+91 98450 33445',
      '',
      1,
      0,
      'KITCHEN01',
      'en',
      '[]',
      now
    );
    insertUser.run(
      'usr_driver_1',
      'Karthik Gowda',
      'driver@smartbite.demo',
      hashSeedPass('SmartBite@Driver1'),
      'delivery_partner',
      '+91 98450 55667',
      '',
      1,
      0,
      'DRIVER01',
      'kn',
      '[]',
      now
    );

    db.prepare(
      `INSERT INTO addresses (id, user_id, label, address_line, city, pincode, lat, lng, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('addr_1', 'usr_cust_1', 'Home', '42, 12th Main Road, Indiranagar', 'Bengaluru', '560038', 12.9784, 77.6408, 1);
    db.prepare(
      `INSERT INTO addresses (id, user_id, label, address_line, city, pincode, lat, lng, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('addr_2', 'usr_cust_1', 'Campus Lab', 'Academic Block B, Koramangala 4th Block', 'Bengaluru', '560034', 12.9352, 77.6245, 0);

    db.prepare(
      `INSERT INTO delivery_partners (id, user_id, name, phone, vehicle_type, vehicle_number, is_available, current_lat, current_lng, total_deliveries, total_earnings, rating)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('dp_1', 'usr_driver_1', 'Karthik Gowda', '+91 98450 55667', 'Electric Scooter', 'KA-01-SB-4092', 1, 12.9716, 77.619, 148, 18420, 4.9);

    const restaurants = [
      {
        id: 'rest_spice_route',
        ownerId: 'usr_rest_1',
        name: 'Spice Route Dum House',
        cuisine: 'Hyderabadi · North Indian',
        description: 'Slow-cooked copper handi biryanis, saffron kebabs, and fresh house-churned raitas.',
        address: '100 Feet Road, Indiranagar',
        city: 'Bengaluru',
        lat: 12.9718,
        lng: 77.6412,
        rating: 4.8,
        reviewCount: 412,
        deliveryTimeMins: 28,
        priceForTwo: 550,
        isOpen: 1,
        isFeatured: 1,
        imageUrl: '/src/assets/images/dish_hyderabadi_biryani_1796101259557.jpg',
      },
      {
        id: 'rest_hearth_crumb',
        ownerId: 'usr_rest_1',
        name: 'Hearth & Crumb Woodfire',
        cuisine: 'Italian · Artisan Pizza',
        description: '48-hour fermented sourdough Neapolitan pies baked at 485°C with San Marzano tomatoes.',
        address: 'Church Street, Ashok Nagar',
        city: 'Bengaluru',
        lat: 12.9756,
        lng: 77.6048,
        rating: 4.7,
        reviewCount: 318,
        deliveryTimeMins: 26,
        priceForTwo: 650,
        isOpen: 1,
        isFeatured: 1,
        imageUrl: '/src/assets/images/dish_neapolitan_pizza_1796101259521.jpg',
      },
      {
        id: 'rest_dakshin_heritage',
        ownerId: 'usr_rest_1',
        name: 'Dakshin Heritage Kitchen',
        cuisine: 'South Indian · Tiffin',
        description: 'Stone-ground heritage batter dosas, ghee podi idlis, and filter coffee roasted daily.',
        address: '11th Cross, Malleswaram',
        city: 'Bengaluru',
        lat: 12.9982,
        lng: 77.5714,
        rating: 4.9,
        reviewCount: 625,
        deliveryTimeMins: 20,
        priceForTwo: 280,
        isOpen: 1,
        isFeatured: 1,
        imageUrl: '/src/assets/images/dish_masala_dosa_1796101260687.jpg',
      },
      {
        id: 'rest_smashhaus',
        ownerId: 'usr_rest_1',
        name: 'SmashHaus Craft Burgers',
        cuisine: 'American · Gourmet Burgers',
        description: 'Double-seared crust burgers on house-baked potato brioche with truffle aioli and hand-cut fries.',
        address: '80 Feet Road, Koramangala',
        city: 'Bengaluru',
        lat: 12.9345,
        lng: 77.6213,
        rating: 4.6,
        reviewCount: 289,
        deliveryTimeMins: 24,
        priceForTwo: 520,
        isOpen: 1,
        isFeatured: 0,
        imageUrl: '/src/assets/images/dish_truffle_burger_1796101258719.jpg',
      },
      {
        id: 'rest_verdant_bowls',
        ownerId: 'usr_rest_1',
        name: 'Verdant Harvest Kitchen',
        cuisine: 'Healthy · Salads & Bowls',
        description: 'Macro-balanced grain bowls, cold-pressed greens, roasted roots, and house miso-tahini dressings.',
        address: 'Lavelle Road, Shanthala Nagar',
        city: 'Bengaluru',
        lat: 12.9712,
        lng: 77.5974,
        rating: 4.7,
        reviewCount: 194,
        deliveryTimeMins: 22,
        priceForTwo: 480,
        isOpen: 1,
        isFeatured: 0,
        imageUrl: '/src/assets/images/dish_harvest_bowl_1796101260589.jpg',
      },
    ];

    const insertRest = db.prepare(`
      INSERT INTO restaurants (id, owner_id, name, cuisine, description, address, city, lat, lng, rating, review_count, delivery_time_mins, price_for_two, is_open, is_featured, image_url, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of restaurants) {
      insertRest.run(r.id, r.ownerId, r.name, r.cuisine, r.description, r.address, r.city, r.lat, r.lng, r.rating, r.reviewCount, r.deliveryTimeMins, r.priceForTwo, r.isOpen, r.isFeatured, r.imageUrl, now);
    }

    const menuItems = [
      {
        id: 'item_biryani_veg',
        restaurantId: 'rest_spice_route',
        name: 'Subz Zafrani Dum Biryani',
        description: 'Aged basmati layered with seasonal vegetables, saffron milk, crispy onions, and mint raita.',
        category: 'Biryani',
        price: 185,
        isVeg: 1,
        isAvailable: 1,
        rating: 4.8,
        prepTimeMins: 20,
        calories: 540,
        proteinG: 16,
        carbsG: 72,
        fatG: 19,
        portionSize: '420g copper handi',
        nutritionVerified: 1,
        prepStation: 'Dum Handi Station',
        arModelType: 'biryani',
        ingredients: ['Basmati Rice', 'Saffron', 'Carrot', 'Beans', 'Paneer', 'Mint', 'Ghee', 'Yogurt'],
        allergens: ['Dairy', 'Tree Nuts (Cashews)'],
        customizations: [
          { name: 'Extra Burani Raita', priceDelta: 30 },
          { name: 'Roasted Cashew Topping', priceDelta: 40 },
          { name: 'Less Spicy', priceDelta: 0 },
        ],
        imageUrl: '/src/assets/images/dish_hyderabadi_biryani_1796101259557.jpg',
        orderCount: 412,
      },
      {
        id: 'item_biryani_chicken',
        restaurantId: 'rest_spice_route',
        name: 'Hyderabadi Chicken Dum Biryani',
        description: 'Bone-in tender chicken marinated in yogurt and whole spices, slow-sealed in a copper handi.',
        category: 'Biryani',
        price: 279,
        isVeg: 0,
        isAvailable: 1,
        rating: 4.9,
        prepTimeMins: 22,
        calories: 690,
        proteinG: 36,
        carbsG: 68,
        fatG: 26,
        portionSize: '480g handi + salan',
        nutritionVerified: 1,
        prepStation: 'Dum Handi Station',
        arModelType: 'biryani',
        ingredients: ['Basmati Rice', 'Chicken', 'Saffron', 'Yogurt', 'Fried Onions', 'Ghee', 'Garam Masala'],
        allergens: ['Dairy', 'Tree Nuts (Cashews)'],
        customizations: [
          { name: 'Extra Chicken Piece', priceDelta: 75 },
          { name: 'Boiled Egg Add-on', priceDelta: 25 },
          { name: 'Double Mirchi Ka Salan', priceDelta: 35 },
        ],
        imageUrl: '/src/assets/images/dish_hyderabadi_biryani_1796101259557.jpg',
        orderCount: 830,
      },
      {
        id: 'item_paneer_tikka',
        restaurantId: 'rest_spice_route',
        name: 'Charred Malai Paneer Tikka',
        description: 'Tandoor-roasted cottage cheese cubes marinated in cardamom cream and kasuri methi.',
        category: 'Biryani',
        price: 195,
        isVeg: 1,
        isAvailable: 1,
        rating: 4.6,
        prepTimeMins: 16,
        calories: 380,
        proteinG: 24,
        carbsG: 14,
        fatG: 24,
        portionSize: '260g skewer',
        nutritionVerified: 1,
        prepStation: 'Charcoal Tandoor',
        arModelType: 'bowl',
        ingredients: ['Paneer', 'Cream', 'Bell Peppers', 'Kasuri Methi', 'Cardamom', 'Lemon'],
        allergens: ['Dairy'],
        customizations: [{ name: 'Extra Mint Chutney', priceDelta: 20 }],
        imageUrl: '/src/assets/images/dish_hyderabadi_biryani_1796101259557.jpg',
        orderCount: 245,
      },
      {
        id: 'item_margherita_pizza',
        restaurantId: 'rest_hearth_crumb',
        name: 'Wood-Fired Margherita DOP',
        description: 'Blistered sourdough crust topped with San Marzano tomato sauce, buffalo mozzarella, and fresh basil.',
        category: 'Pizza',
        price: 299,
        isVeg: 1,
        isAvailable: 1,
        rating: 4.8,
        prepTimeMins: 18,
        calories: 620,
        proteinG: 25,
        carbsG: 78,
        fatG: 21,
        portionSize: '11-inch 6 slices',
        nutritionVerified: 1,
        prepStation: 'Woodfire Oven 485C',
        arModelType: 'pizza',
        ingredients: ['Sourdough Wheat Flour', 'San Marzano Tomato', 'Buffalo Mozzarella', 'Basil', 'Extra Virgin Olive Oil'],
        allergens: ['Gluten (Wheat)', 'Dairy'],
        customizations: [
          { name: 'Extra Buffalo Mozzarella', priceDelta: 65 },
          { name: 'Chili Garlic Oil Drizzle', priceDelta: 25 },
        ],
        imageUrl: '/src/assets/images/dish_neapolitan_pizza_1796101259521.jpg',
        orderCount: 540,
      },
      {
        id: 'item_pepperoni_pizza',
        restaurantId: 'rest_hearth_crumb',
        name: 'Smoked Chicken Pepperoni Pie',
        description: 'Crisp chicken pepperoni cups, aged provolone, oregano, and hot honey drizzle.',
        category: 'Pizza',
        price: 369,
        isVeg: 0,
        isAvailable: 1,
        rating: 4.7,
        prepTimeMins: 19,
        calories: 740,
        proteinG: 34,
        carbsG: 76,
        fatG: 30,
        portionSize: '11-inch 6 slices',
        nutritionVerified: 1,
        prepStation: 'Woodfire Oven 485C',
        arModelType: 'pizza',
        ingredients: ['Sourdough Wheat Flour', 'Tomato Sauce', 'Chicken Pepperoni', 'Mozzarella', 'Hot Honey'],
        allergens: ['Gluten (Wheat)', 'Dairy'],
        customizations: [
          { name: 'Jalapeño & Olives', priceDelta: 45 },
          { name: 'Garlic Dip', priceDelta: 30 },
        ],
        imageUrl: '/src/assets/images/dish_neapolitan_pizza_1796101259521.jpg',
        orderCount: 390,
      },
      {
        id: 'item_truffle_mushroom_pizza',
        restaurantId: 'rest_hearth_crumb',
        name: 'Wild Mushroom & Truffle Flatbread',
        description: 'Roasted cremini mushrooms, thyme cream base, caramelized shallots, and aged parmesan.',
        category: 'Pizza',
        price: 349,
        isVeg: 1,
        isAvailable: 0,
        rating: 4.6,
        prepTimeMins: 20,
        calories: 590,
        proteinG: 21,
        carbsG: 66,
        fatG: 24,
        portionSize: '11-inch flatbread',
        nutritionVerified: 0,
        prepStation: 'Woodfire Oven 485C',
        arModelType: 'pizza',
        ingredients: ['Wheat Flour', 'Cremini Mushrooms', 'Truffle Oil', 'Parmesan', 'Thyme'],
        allergens: ['Gluten (Wheat)', 'Dairy'],
        customizations: [],
        imageUrl: '/src/assets/images/dish_neapolitan_pizza_1796101259521.jpg',
        orderCount: 185,
      },
      {
        id: 'item_masala_dosa',
        restaurantId: 'rest_dakshin_heritage',
        name: 'Mysore Ghee Roast Masala Dosa',
        description: 'Golden crisp fermented rice crepe brushed with pure cow ghee, spiced potato palya, and three chutneys.',
        category: 'South Indian',
        price: 129,
        isVeg: 1,
        isAvailable: 1,
        rating: 4.9,
        prepTimeMins: 12,
        calories: 410,
        proteinG: 11,
        carbsG: 62,
        fatG: 14,
        portionSize: '1 full roast + 3 dips',
        nutritionVerified: 1,
        prepStation: 'Cast-Iron Tawa Line',
        arModelType: 'dosa',
        ingredients: ['Parboiled Rice', 'Urad Dal', 'Potato', 'Cow Ghee', 'Coconut', 'Curry Leaves', 'Toor Dal'],
        allergens: ['Dairy (Ghee)'],
        customizations: [
          { name: 'Extra Coconut Chutney', priceDelta: 15 },
          { name: 'Gunpowder Podi Dusting', priceDelta: 20 },
        ],
        imageUrl: '/src/assets/images/dish_masala_dosa_1796101260687.jpg',
        orderCount: 980,
      },
      {
        id: 'item_thatte_idli',
        restaurantId: 'rest_dakshin_heritage',
        name: 'Ghee Podi Thatte Idli (2 pcs)',
        description: 'Pillow-soft plate idlis tossed in house roasted lentil podi and warm sambar.',
        category: 'South Indian',
        price: 110,
        isVeg: 1,
        isAvailable: 1,
        rating: 4.8,
        prepTimeMins: 10,
        calories: 320,
        proteinG: 12,
        carbsG: 52,
        fatG: 8,
        portionSize: '2 plate idlis + sambar',
        nutritionVerified: 1,
        prepStation: 'Steamer Bay',
        arModelType: 'dosa',
        ingredients: ['Rice', 'Urad Dal', 'Chana Dal', 'Sesame', 'Ghee', 'Drumstick Sambar'],
        allergens: ['Dairy (Ghee)', 'Sesame'],
        customizations: [{ name: 'Filter Coffee Add-on', priceDelta: 45 }],
        imageUrl: '/src/assets/images/dish_masala_dosa_1796101260687.jpg',
        orderCount: 615,
      },
      {
        id: 'item_bisi_bele_bath',
        restaurantId: 'rest_dakshin_heritage',
        name: 'Karnataka Bisi Bele Bath',
        description: 'Traditional spiced lentil and rice medley finished with roasted cashews and crispy boondi.',
        category: 'South Indian',
        price: 145,
        isVeg: 1,
        isAvailable: 1,
        rating: 4.7,
        prepTimeMins: 14,
        calories: 460,
        proteinG: 15,
        carbsG: 66,
        fatG: 14,
        portionSize: '380g warm bowl',
        nutritionVerified: 1,
        prepStation: 'Slow Simmer Kettle',
        arModelType: 'bowl',
        ingredients: ['Sona Masoori Rice', 'Toor Dal', 'Tamarind', 'Byadagi Chilli', 'Cashews', 'Ghee'],
        allergens: ['Dairy (Ghee)', 'Tree Nuts (Cashews)'],
        customizations: [{ name: 'Extra Kara Boondi', priceDelta: 20 }],
        imageUrl: '/src/assets/images/dish_masala_dosa_1796101260687.jpg',
        orderCount: 410,
      },
      {
        id: 'item_smash_burger',
        restaurantId: 'rest_smashhaus',
        name: 'Double Cheddar Smash Burger',
        description: 'Two lacy-edged seared patties, aged cheddar, house pickles, caramelized onions, and toasted brioche.',
        category: 'Burgers',
        price: 249,
        isVeg: 0,
        isAvailable: 1,
        rating: 4.7,
        prepTimeMins: 15,
        calories: 680,
        proteinG: 38,
        carbsG: 48,
        fatG: 36,
        portionSize: '290g double stack',
        nutritionVerified: 1,
        prepStation: 'Flat-Top Grill',
        arModelType: 'burger',
        ingredients: ['Chicken/Lamb Blend Patty', 'Aged Cheddar', 'Brioche Bun', 'Caramelized Onion', 'Dill Pickles', 'Mustard'],
        allergens: ['Gluten (Wheat)', 'Dairy', 'Eggs', 'Mustard'],
        customizations: [
          { name: 'Make it a Meal (Fries + Lemonade)', priceDelta: 90 },
          { name: 'Extra Cheddar Slice', priceDelta: 35 },
        ],
        imageUrl: '/src/assets/images/dish_truffle_burger_1796101258719.jpg',
        orderCount: 520,
      },
      {
        id: 'item_veg_crispy_burger',
        restaurantId: 'rest_smashhaus',
        name: 'Crispy Herb Paneer Burger',
        description: 'Panko-crusted spiced cottage cheese fillet, chipotle slaw, and pickled jalapeños.',
        category: 'Burgers',
        price: 179,
        isVeg: 1,
        isAvailable: 1,
        rating: 4.6,
        prepTimeMins: 14,
        calories: 510,
        proteinG: 22,
        carbsG: 52,
        fatG: 22,
        portionSize: '250g burger',
        nutritionVerified: 1,
        prepStation: 'Flat-Top Grill',
        arModelType: 'burger',
        ingredients: ['Paneer', 'Panko Breadcrumbs', 'Brioche Bun', 'Cabbage Slaw', 'Chipotle Mayo'],
        allergens: ['Gluten (Wheat)', 'Dairy', 'Soy'],
        customizations: [{ name: 'Add Peri-Peri Fries', priceDelta: 75 }],
        imageUrl: '/src/assets/images/dish_truffle_burger_1796101258719.jpg',
        orderCount: 388,
      },
      {
        id: 'item_harvest_bowl',
        restaurantId: 'rest_verdant_bowls',
        name: 'Avocado & Quinoa Harvest Bowl',
        description: 'Tri-color quinoa, roasted sweet potato, shelled edamame, pickled radish, avocado, and tahini miso dressing.',
        category: 'Healthy Bowls',
        price: 229,
        isVeg: 1,
        isAvailable: 1,
        rating: 4.8,
        prepTimeMins: 12,
        calories: 440,
        proteinG: 21,
        carbsG: 48,
        fatG: 18,
        portionSize: '360g macro bowl',
        nutritionVerified: 1,
        prepStation: 'Cold Assembly Bar',
        arModelType: 'bowl',
        ingredients: ['Tri-Color Quinoa', 'Avocado', 'Sweet Potato', 'Edamame', 'Radish', 'Tahini', 'White Miso'],
        allergens: ['Sesame (Tahini)', 'Soy (Edamame & Miso)'],
        customizations: [
          { name: 'Add Grilled Tofu (+18g protein)', priceDelta: 55 },
          { name: 'Extra Tahini Miso Dressing', priceDelta: 25 },
        ],
        imageUrl: '/src/assets/images/dish_harvest_bowl_1796101260589.jpg',
        orderCount: 470,
      },
      {
        id: 'item_protein_chicken_bowl',
        restaurantId: 'rest_verdant_bowls',
        name: 'Herb Grilled Chicken Power Bowl',
        description: 'Lemon-oregano chicken breast over brown rice, avocado, cherry tomatoes, chickpeas, and kale.',
        category: 'Healthy Bowls',
        price: 269,
        isVeg: 0,
        isAvailable: 1,
        rating: 4.7,
        prepTimeMins: 14,
        calories: 520,
        proteinG: 42,
        carbsG: 44,
        fatG: 17,
        portionSize: '390g high-protein bowl',
        nutritionVerified: 1,
        prepStation: 'Cold Assembly Bar',
        arModelType: 'bowl',
        ingredients: ['Chicken Breast', 'Brown Rice', 'Avocado', 'Chickpeas', 'Kale', 'Cherry Tomatoes', 'Olive Oil'],
        allergens: [],
        customizations: [{ name: 'Double Chicken Protein', priceDelta: 85 }],
        imageUrl: '/src/assets/images/dish_harvest_bowl_1796101260589.jpg',
        orderCount: 360,
      },
      {
        id: 'item_nut_free_med_bowl',
        restaurantId: 'rest_verdant_bowls',
        name: 'Mediterranean Falafel & Hummus Bowl',
        description: 'Baked herb falafel, cucumber-tomato salad, roasted chickpeas, and lemon-garlic dressing (100% nut-free).',
        category: 'Healthy Bowls',
        price: 189,
        isVeg: 1,
        isAvailable: 1,
        rating: 4.7,
        prepTimeMins: 13,
        calories: 465,
        proteinG: 19,
        carbsG: 56,
        fatG: 16,
        portionSize: '350g balanced bowl',
        nutritionVerified: 1,
        prepStation: 'Cold Assembly Bar',
        arModelType: 'bowl',
        ingredients: ['Chickpeas', 'Parsley', 'Garlic', 'Cucumber', 'Cherry Tomatoes', 'Olive Oil', 'Lemon'],
        allergens: ['Sesame'],
        customizations: [{ name: 'Warm Pita Bread', priceDelta: 35 }],
        imageUrl: '/src/assets/images/dish_harvest_bowl_1796101260589.jpg',
        orderCount: 295,
      },
    ];

    const insertItem = db.prepare(`
      INSERT INTO menu_items (id, restaurant_id, name, description, category, price, is_veg, is_available, rating, prep_time_mins, calories, protein_g, carbs_g, fat_g, portion_size, nutrition_verified, prep_station, ar_model_type, ingredients, allergens, customizations, image_url, order_count)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of menuItems) {
      insertItem.run(
        item.id, item.restaurantId, item.name, item.description, item.category, item.price,
        item.isVeg, item.isAvailable, item.rating, item.prepTimeMins, item.calories,
        item.proteinG, item.carbsG, item.fatG, item.portionSize, item.nutritionVerified,
        item.prepStation, item.arModelType, JSON.stringify(item.ingredients),
        JSON.stringify(item.allergens), JSON.stringify(item.customizations), item.imageUrl, item.orderCount
      );
    }

    const insertCoupon = db.prepare(`
      INSERT INTO coupons (id, code, description, discount_type, discount_value, min_order, max_discount, is_active, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertCoupon.run('cpn_1', 'WELCOME50', 'Flat ₹50 off on orders above ₹199', 'flat', 50, 199, 50, 1, '2027-12-31T23:59:59Z');
    insertCoupon.run('cpn_2', 'SMARTBITE20', '20% off up to ₹120 on orders above ₹299', 'percent', 20, 299, 120, 1, '2027-12-31T23:59:59Z');
    insertCoupon.run('cpn_3', 'VEGFEAST', '15% off up to ₹80 on orders above ₹150', 'percent', 15, 150, 80, 1, '2027-12-31T23:59:59Z');

    const insertReview = db.prepare(`
      INSERT INTO reviews (id, user_id, user_name, restaurant_id, order_id, rating, comment, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertReview.run('rev_1', 'usr_cust_1', 'Aarav Sharma', 'rest_spice_route', null, 5, 'Copper handi aroma came through intact. Subz Zafrani Biryani under ₹200 is unbeatable value.', now);
    insertReview.run('rev_2', 'usr_cust_1', 'Priya Menon', 'rest_hearth_crumb', null, 5, 'Sourdough crust stayed blistered and airy even on delivery. Clear allergen breakdown helped our group.', now);
    insertReview.run('rev_3', 'usr_cust_1', 'Rohan Kulkarni', 'rest_dakshin_heritage', null, 5, 'Mysore Ghee Roast arrived piping hot in 19 minutes with authentic coconut chutney.', now);

    const sampleItems = [
      {
        menuItemId: 'item_masala_dosa',
        restaurantId: 'rest_dakshin_heritage',
        name: 'Mysore Ghee Roast Masala Dosa',
        unitPrice: 129,
        customizationDelta: 20,
        quantity: 2,
        lineTotal: 298,
        selectedCustomizations: ['Gunpowder Podi Dusting'],
        specialInstructions: 'Pack chutney separately',
        isVeg: true,
        imageUrl: '/src/assets/images/dish_masala_dosa_1796101260687.jpg',
      },
    ];
    db.prepare(`
      INSERT INTO orders (id, user_id, restaurant_id, delivery_partner_id, items_json, subtotal, delivery_fee, tax, discount, total_amount, coupon_code, status, payment_method, payment_status, delivery_address_json, special_instructions, estimated_mins, handover_code, handover_verified, idempotency_key, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'ord_demo_1042', 'usr_cust_1', 'rest_dakshin_heritage', 'dp_1', JSON.stringify(sampleItems),
      298, 25, 15, 50, 288, 'WELCOME50', 'out_for_delivery', 'upi', 'paid',
      JSON.stringify({ label: 'Home', addressLine: '42, 12th Main Road, Indiranagar', city: 'Bengaluru', pincode: '560038', lat: 12.9784, lng: 77.6408 }),
      'Ring bell once on arrival', 14, 'SB-1042-94', 0, 'idem_seed_1042', now, now
    );

    db.prepare(`
      INSERT INTO payments (id, order_id, user_id, provider, method, amount, currency, status, transaction_ref, signature, refund_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('pay_seed_1042', 'ord_demo_1042', 'usr_cust_1', 'razorpay_demo', 'upi', 288, 'INR', 'paid', 'rzp_demo_txn_1042', 'verified_demo_hmac', 'none', now);
  }

  // Ensure V2 enriched nutrition/AR metadata on existing seeded items (if upgraded from V1 DB)
  const itemUpgrades: Array<{ id: string; protein: number; carbs: number; fat: number; portion: string; station: string; ar: string }> = [
    { id: 'item_biryani_veg', protein: 16, carbs: 72, fat: 19, portion: '420g copper handi', station: 'Dum Handi Station', ar: 'biryani' },
    { id: 'item_biryani_chicken', protein: 36, carbs: 68, fat: 26, portion: '480g handi + salan', station: 'Dum Handi Station', ar: 'biryani' },
    { id: 'item_paneer_tikka', protein: 24, carbs: 14, fat: 24, portion: '260g skewer', station: 'Charcoal Tandoor', ar: 'bowl' },
    { id: 'item_margherita_pizza', protein: 25, carbs: 78, fat: 21, portion: '11-inch 6 slices', station: 'Woodfire Oven 485C', ar: 'pizza' },
    { id: 'item_pepperoni_pizza', protein: 34, carbs: 76, fat: 30, portion: '11-inch 6 slices', station: 'Woodfire Oven 485C', ar: 'pizza' },
    { id: 'item_truffle_mushroom_pizza', protein: 21, carbs: 66, fat: 24, portion: '11-inch flatbread', station: 'Woodfire Oven 485C', ar: 'pizza' },
    { id: 'item_masala_dosa', protein: 11, carbs: 62, fat: 14, portion: '1 full roast + 3 dips', station: 'Cast-Iron Tawa Line', ar: 'dosa' },
    { id: 'item_thatte_idli', protein: 12, carbs: 52, fat: 8, portion: '2 plate idlis + sambar', station: 'Steamer Bay', ar: 'dosa' },
    { id: 'item_bisi_bele_bath', protein: 15, carbs: 66, fat: 14, portion: '380g warm bowl', station: 'Slow Simmer Kettle', ar: 'bowl' },
    { id: 'item_smash_burger', protein: 38, carbs: 48, fat: 36, portion: '290g double stack', station: 'Flat-Top Grill', ar: 'burger' },
    { id: 'item_veg_crispy_burger', protein: 22, carbs: 52, fat: 22, portion: '250g burger', station: 'Flat-Top Grill', ar: 'burger' },
    { id: 'item_harvest_bowl', protein: 21, carbs: 48, fat: 18, portion: '360g macro bowl', station: 'Cold Assembly Bar', ar: 'bowl' },
    { id: 'item_protein_chicken_bowl', protein: 42, carbs: 44, fat: 17, portion: '390g high-protein bowl', station: 'Cold Assembly Bar', ar: 'bowl' },
    { id: 'item_nut_free_med_bowl', protein: 19, carbs: 56, fat: 16, portion: '350g balanced bowl', station: 'Cold Assembly Bar', ar: 'bowl' },
  ];
  const updItem = db.prepare(`UPDATE menu_items SET protein_g = ?, carbs_g = ?, fat_g = ?, portion_size = ?, prep_station = ?, ar_model_type = ? WHERE id = ?`);
  for (const u of itemUpgrades) {
    updItem.run(u.protein, u.carbs, u.fat, u.portion, u.station, u.ar, u.id);
  }
  db.prepare(`UPDATE orders SET handover_code = 'SB-1042-94' WHERE id = 'ord_demo_1042' AND (handover_code IS NULL OR handover_code = '')`).run();

  // Seed V2 Inventory if empty
  const invCount = db.prepare('SELECT COUNT(*) as c FROM inventory').get() as { c: number };
  if (invCount.c === 0) {
    const insInv = db.prepare(`
      INSERT INTO inventory (id, restaurant_id, ingredient_name, quantity_kg, min_threshold_kg, expires_in_days, status, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insInv.run('inv_1', 'rest_spice_route', 'Aged Basmati Rice', 24.5, 8, 45, 'healthy', now);
    insInv.run('inv_2', 'rest_spice_route', 'Fresh Mint & Coriander', 2.2, 3, 1, 'near_expiry', now);
    insInv.run('inv_3', 'rest_hearth_crumb', 'Buffalo Mozzarella', 4.0, 5, 2, 'low', now);
    insInv.run('inv_4', 'rest_dakshin_heritage', 'Stone-Ground Dosa Batter', 18.0, 6, 1, 'near_expiry', now);
    insInv.run('inv_5', 'rest_verdant_bowls', 'Hass Avocados', 3.4, 4, 2, 'near_expiry', now);
    insInv.run('inv_6', 'rest_smashhaus', 'Potato Brioche Buns', 12.0, 4, 3, 'healthy', now);
  }

  // Seed V2 Surplus Listings if empty
  const surpCount = db.prepare('SELECT COUNT(*) as c FROM surplus_listings').get() as { c: number };
  if (surpCount.c === 0) {
    const insSurp = db.prepare(`
      INSERT INTO surplus_listings (id, restaurant_id, menu_item_id, title, description, original_price, surplus_price, portions_left, listing_type, collection_window, prepared_at, safety_condition, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    insSurp.run(
      'surp_1', 'rest_dakshin_heritage', 'item_thatte_idli',
      'Evening Tiffin Saver Box (3 Thatte Idlis + Sambar)',
      'Freshly steamed late-afternoon batch offered at 45% surplus discount to prevent kitchen overproduction waste.',
      165, 89, 6, 'discounted', 'Pickup today 6:30 PM – 8:30 PM', now,
      'Prepared same-day at 4:00 PM; kept hot above 63°C; consume within 3 hours.',
    );
    insSurp.run(
      'surp_2', 'rest_verdant_bowls', 'item_harvest_bowl',
      'Fresh Greens & Quinoa Surplus Bowl',
      'Pre-prepped cold-chain harvest bowl portions packed in biodegradable containers before closing.',
      229, 129, 4, 'discounted', 'Pickup today 7:00 PM – 9:00 PM', now,
      'Chilled cold-chain storage at 4°C; consume same evening.',
    );
    insSurp.run(
      'surp_3', 'rest_spice_route', 'item_biryani_veg',
      'Community Kitchen Donation Batch (Subz Dum Biryani)',
      'Verified NGO & student community donation batch sealed fresh from evening copper handi.',
      185, 0, 10, 'donation', 'NGO Partner Pickup 8:30 PM – 9:30 PM', now,
      'Sealed food-grade thermal pack; same-day preparation; allergen label: Dairy & Cashews.',
    );
  }

  // Seed V2 Group Feast Demo Room if empty
  const grpCount = db.prepare('SELECT COUNT(*) as c FROM group_orders').get() as { c: number };
  if (grpCount.c === 0) {
    const deadline = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    db.prepare(`
      INSERT INTO group_orders (id, invite_code, title, restaurant_id, organizer_user_id, organizer_name, deadline_at, status, members_json, items_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)
    `).run(
      'grp_team_feast',
      'FEAST26',
      'Indiranagar Study Group Dinner',
      'rest_spice_route',
      'usr_cust_1',
      'Aarav Sharma',
      deadline,
      JSON.stringify([
        { userId: 'usr_cust_1', name: 'Aarav Sharma', budgetLimit: 350, joinedAt: now },
        { userId: 'usr_guest_kavya', name: 'Kavya Rao', budgetLimit: 250, joinedAt: now },
      ]),
      JSON.stringify([
        { id: 'gi_1', memberUserId: 'usr_cust_1', memberName: 'Aarav Sharma', menuItemId: 'item_biryani_chicken', itemName: 'Hyderabadi Chicken Dum Biryani', unitPrice: 279, quantity: 1, lineTotal: 279 },
        { id: 'gi_2', memberUserId: 'usr_guest_kavya', memberName: 'Kavya Rao', menuItemId: 'item_biryani_veg', itemName: 'Subz Zafrani Dum Biryani', unitPrice: 185, quantity: 1, lineTotal: 185 },
      ]),
      now
    );
  }
}

seedDatabaseIfEmpty();
