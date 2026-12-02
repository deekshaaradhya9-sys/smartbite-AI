export type UserRole = 'customer' | 'restaurant_admin' | 'delivery_partner' | 'super_admin';

export type LanguageCode = 'en' | 'kn' | 'hi';

export type OrderStatus =
  | 'order_placed'
  | 'restaurant_accepted'
  | 'food_preparation'
  | 'ready_for_pickup'
  | 'delivery_partner_assigned'
  | 'picked_up'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type PaymentMethod = 'upi' | 'card' | 'cod';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export type ArDishType = 'pizza' | 'biryani' | 'burger' | 'dosa' | 'bowl';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  avatarUrl: string;
  emailVerified: boolean;
  loyaltyPoints: number;
  referralCode: string;
  preferredLanguage: LanguageCode;
  dietaryPrefs: string[];
  createdAt: string;
}

export interface DeliveryAddress {
  id: string;
  userId: string;
  label: string;
  addressLine: string;
  city: string;
  pincode: string;
  lat: number;
  lng: number;
  isDefault: boolean;
}

export interface Restaurant {
  id: string;
  ownerId: string;
  name: string;
  cuisine: string;
  description: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  rating: number;
  reviewCount: number;
  deliveryTimeMins: number;
  priceForTwo: number;
  isOpen: boolean;
  isFeatured: boolean;
  imageUrl: string;
  createdAt: string;
}

export interface CustomizationOption {
  name: string;
  priceDelta: number;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  restaurantName?: string;
  name: string;
  description: string;
  category: string;
  price: number;
  isVeg: boolean;
  isAvailable: boolean;
  rating: number;
  prepTimeMins: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  portionSize: string;
  nutritionVerified: boolean;
  prepStation: string;
  arModelType: ArDishType;
  ingredients: string[];
  allergens: string[];
  customizations: CustomizationOption[];
  imageUrl: string;
  orderCount: number;
}

export interface CartItemInput {
  menuItemId: string;
  quantity: number;
  selectedCustomizations: string[];
  specialInstructions?: string;
}

export interface QuotedCartItem {
  menuItemId: string;
  restaurantId: string;
  name: string;
  unitPrice: number;
  customizationDelta: number;
  quantity: number;
  lineTotal: number;
  selectedCustomizations: string[];
  specialInstructions: string;
  isVeg: boolean;
  imageUrl: string;
}

export interface OrderQuote {
  restaurantId: string;
  restaurantName: string;
  items: QuotedCartItem[];
  subtotal: number;
  deliveryFee: number;
  tax: number;
  discount: number;
  totalAmount: number;
  couponCode: string | null;
  couponValid: boolean;
  couponMessage: string;
  estimatedMins: number;
}

export interface Order {
  id: string;
  userId: string;
  customerName?: string;
  restaurantId: string;
  restaurantName: string;
  deliveryPartnerId: string | null;
  deliveryPartnerName?: string | null;
  deliveryPartnerPhone?: string | null;
  items: QuotedCartItem[];
  subtotal: number;
  deliveryFee: number;
  tax: number;
  discount: number;
  totalAmount: number;
  couponCode: string | null;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  deliveryAddress: {
    label: string;
    addressLine: string;
    city: string;
    pincode: string;
    lat: number;
    lng: number;
  };
  specialInstructions: string;
  estimatedMins: number;
  handoverCode?: string;
  handoverVerified?: boolean;
  groupOrderId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Coupon {
  id: string;
  code: string;
  description: string;
  discountType: 'percent' | 'flat';
  discountValue: number;
  minOrder: number;
  maxDiscount: number;
  isActive: boolean;
  expiresAt: string;
}

export interface Review {
  id: string;
  userId: string;
  userName: string;
  restaurantId: string;
  restaurantName?: string;
  orderId: string | null;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'order' | 'promo' | 'security' | 'system';
  isRead: boolean;
  createdAt: string;
}

export interface Complaint {
  id: string;
  userId: string;
  userName?: string;
  orderId: string | null;
  subject: string;
  description: string;
  status: 'open' | 'in_review' | 'resolved';
  resolutionNote: string | null;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  userId: string | null;
  userEmail: string | null;
  action: string;
  resource: string;
  severity: 'info' | 'warn' | 'critical';
  ipAddress: string;
  details: string;
  createdAt: string;
}

export interface SecurityAlert {
  id: string;
  type: string;
  severity: 'warn' | 'critical';
  actorEmail: string | null;
  ipAddress: string;
  message: string;
  resolved: boolean;
  createdAt: string;
}

export interface DeliveryPartnerProfile {
  id: string;
  userId: string;
  name: string;
  phone: string;
  vehicleType: string;
  vehicleNumber: string;
  isAvailable: boolean;
  currentLat: number;
  currentLng: number;
  totalDeliveries: number;
  totalEarnings: number;
  rating: number;
}

// ---------- V2 INTELLIGENT FOOD ECOSYSTEM TYPES ----------

export type MoodOption =
  | 'Happy'
  | 'Tired'
  | 'Hungry'
  | 'Relaxed'
  | 'Stressed'
  | 'Celebrating'
  | 'Looking for something new';

export interface MoodRecommendation {
  menuItemId: string;
  reason: string;
}

export interface MoodScanResponse {
  mood: MoodOption;
  summary: string;
  recommendations: MoodRecommendation[];
  disclaimer: string;
}

export interface PantryHomeRecipe {
  title: string;
  prepMins: number;
  stepsSummary: string;
  missingIngredients: string[];
}

export interface PantryRestaurantMatch {
  menuItemId: string;
  matchReason: string;
  budgetAlternativeId?: string;
}

export interface PantryAnalysisResponse {
  detectedIngredients: string[];
  homeRecipes: PantryHomeRecipe[];
  restaurantMatches: PantryRestaurantMatch[];
  missingSuggestions: string[];
  disclaimer: string;
}

export interface FoodPassport {
  id: string;
  targetType: 'dish' | 'order';
  targetId: string;
  restaurantId: string;
  restaurantName: string;
  title: string;
  ingredients: string[];
  allergens: string[];
  isVeg: boolean;
  customizations: string[];
  sourcingNote: string;
  storageInstructions: string;
  preparedAt: string;
  sha256Hash: string;
  qrDataUrl: string;
  integrityNotice: string;
}

export interface PredictiveEta {
  orderId: string;
  isPrediction: true;
  prepMins: number;
  pickupWindowMins: string;
  deliveryWindowMins: string;
  delayRisk: 'low' | 'moderate' | 'elevated';
  delayWarning: string | null;
  factors: string[];
}

export interface PriceComparisonItem {
  menuItemId: string;
  name: string;
  restaurantName: string;
  category: string;
  price: number;
  calories: number;
  proteinG: number;
  proteinPer100Rs: number;
  kcalPer100Rs: number;
  prepTimeMins: number;
  rating: number;
  valueScore: number;
  isVeg: boolean;
  nutritionVerified: boolean;
}

export interface InventoryItem {
  id: string;
  restaurantId: string;
  ingredientName: string;
  quantityKg: number;
  minThresholdKg: number;
  expiresInDays: number;
  status: 'healthy' | 'low' | 'near_expiry';
  updatedAt: string;
}

export interface SurplusListing {
  id: string;
  restaurantId: string;
  restaurantName?: string;
  menuItemId: string | null;
  title: string;
  description: string;
  originalPrice: number;
  surplusPrice: number;
  portionsLeft: number;
  listingType: 'discounted' | 'donation';
  collectionWindow: string;
  preparedAt: string;
  safetyCondition: string;
  isActive: boolean;
}

export interface GroupOrderMember {
  userId: string;
  name: string;
  budgetLimit: number;
  joinedAt: string;
}

export interface GroupOrderItem {
  id: string;
  memberUserId: string;
  memberName: string;
  menuItemId: string;
  itemName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface GroupOrder {
  id: string;
  inviteCode: string;
  title: string;
  restaurantId: string;
  restaurantName: string;
  organizerUserId: string;
  organizerName: string;
  deadlineAt: string;
  status: 'open' | 'finalized';
  finalizedOrderId: string | null;
  members: GroupOrderMember[];
  items: GroupOrderItem[];
  totalAmount: number;
  memberSplits: Array<{
    userId: string;
    name: string;
    subtotal: number;
    budgetLimit: number;
    overBudget: boolean;
  }>;
  createdAt: string;
}

export interface RewardChallenge {
  id: string;
  title: string;
  description: string;
  pointsReward: number;
  progress: number;
  target: number;
  completed: boolean;
  claimed: boolean;
}

export interface LoyaltyOverview {
  points: number;
  tier: 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
  nextTierPoints: number;
  streakDays: number;
  referralCode: string;
  badges: Array<{ id: string; label: string; earned: boolean; requirement: string }>;
  challenges: RewardChallenge[];
  recentTransactions: Array<{ id: string; reason: string; pointsDelta: number; createdAt: string }>;
}

export interface KitchenBatchSuggestion {
  station: string;
  orderIds: string[];
  dishSummary: string;
  recommendedSequence: string;
  estimatedTimeSavedMins: number;
}

export type QaCategory =
  | 'functional'
  | 'negative'
  | 'security'
  | 'performance'
  | 'ai'
  | 'voice'
  | 'usability';

export type QaExecutionMode = 'executed' | 'simulated' | 'planned';
export type QaStatus = 'passed' | 'failed' | 'planned' | 'not_run';

export interface QaTestCaseDefinition {
  id: string;
  suiteName: string;
  category: QaCategory;
  title: string;
  preconditions: string;
  steps: string[];
  testData: string;
  expectedResult: string;
  automatable: boolean;
  defaultMode: QaExecutionMode;
}

export interface QaTestRunResult {
  id: string;
  suiteName: string;
  testCaseId: string;
  category: QaCategory;
  executionMode: QaExecutionMode;
  status: QaStatus;
  durationMs: number;
  actualResult: string;
  executedBy: string;
  createdAt: string;
}

export interface BiteBotResponse {
  reply: string;
  recommendedItemIds: string[];
  suggestedAction:
    | 'none'
    | 'filter_veg'
    | 'search'
    | 'add_to_cart'
    | 'track_order'
    | 'open_group_feast'
    | 'explain_ingredients';
  suggestedQuery?: string;
  language: LanguageCode;
  toolTrace?: string[];
}
