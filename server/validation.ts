import { z } from 'zod';

export const cartItemInputSchema = z.object({
  menuItemId: z.string().min(2).max(64),
  quantity: z.number().int().min(1).max(25),
  selectedCustomizations: z.array(z.string().max(80)).max(10).default([]),
  specialInstructions: z.string().max(240).optional(),
});

export const quoteSchema = z.object({
  items: z.array(cartItemInputSchema).min(1).max(30),
  couponCode: z.string().max(40).nullable().optional(),
});

export const orderCreateSchema = z.object({
  items: z.array(cartItemInputSchema).min(1).max(30),
  couponCode: z.string().max(40).nullable().optional(),
  paymentMethod: z.enum(['upi', 'card', 'cod']).default('upi'),
  deliveryAddress: z.object({
    label: z.string().max(40).optional(),
    addressLine: z.string().min(5).max(200),
    city: z.string().max(60).optional(),
    pincode: z.string().max(12).optional(),
    lat: z.number().optional(),
    lng: z.number().optional(),
  }),
  specialInstructions: z.string().max(240).optional(),
  idempotencyKey: z.string().max(80).optional(),
});

export const moodScanSchema = z.object({
  mood: z.enum([
    'Happy',
    'Tired',
    'Hungry',
    'Relaxed',
    'Stressed',
    'Celebrating',
    'Looking for something new',
  ]),
  budget: z.number().min(50).max(5000).optional(),
  dietaryPref: z.enum(['all', 'veg', 'nonveg', 'high_protein']).default('all'),
  includeOrderHistory: z.boolean().default(false),
});

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2MB strict limit

export function validateBase64Image(dataUrl: unknown): {
  valid: boolean;
  mimeType?: string;
  base64Data?: string;
  error?: string;
} {
  if (typeof dataUrl !== 'string' || !dataUrl.trim()) {
    return { valid: false, error: 'Empty image payload.' };
  }
  const match = dataUrl.match(/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return { valid: false, error: 'Invalid image data URL format. Must be base64 JPEG, PNG, or WebP.' };
  }
  const mimeType = match[1].toLowerCase();
  const base64Data = match[2];
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    return { valid: false, error: `Unsupported image MIME type "${mimeType}". Allowed: image/jpeg, image/png, image/webp.` };
  }
  const approxBytes = Math.floor((base64Data.length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES) {
    return { valid: false, error: 'Image size exceeds maximum allowed 2MB limit.' };
  }
  return { valid: true, mimeType, base64Data };
}

export const pantrySchema = z.object({
  ingredients: z.array(z.string().min(1).max(60)).max(25).default([]),
  imageDataUrl: z.string().max(3_200_000).optional(),
  budget: z.number().min(50).max(2000).optional(),
  vegOnly: z.boolean().default(false),
});

export const groupCreateSchema = z.object({
  title: z.string().min(3).max(90),
  restaurantId: z.string().min(3).max(64),
  deadlineMinutes: z.number().int().min(10).max(480).default(90),
  budgetLimit: z.number().min(50).max(5000).default(400),
});

export const groupJoinSchema = z.object({
  inviteCode: z.string().min(3).max(20),
  budgetLimit: z.number().min(50).max(5000).default(350),
});

export const groupItemSchema = z.object({
  menuItemId: z.string().min(2).max(64),
  quantity: z.number().int().min(1).max(15).default(1),
});

export const groupBudgetSchema = z.object({
  budgetLimit: z.number().min(50).max(5000),
});

export const inventoryUpdateSchema = z.object({
  quantityKg: z.number().min(0).max(5000),
  expiresInDays: z.number().int().min(0).max(365),
});

export const surplusCreateSchema = z.object({
  restaurantId: z.string().min(3).max(64),
  menuItemId: z.string().nullable().optional(),
  title: z.string().min(3).max(120),
  description: z.string().min(5).max(300),
  originalPrice: z.number().int().min(10).max(5000),
  surplusPrice: z.number().int().min(0).max(5000),
  portionsLeft: z.number().int().min(1).max(100),
  listingType: z.enum(['discounted', 'donation']),
  collectionWindow: z.string().min(3).max(100),
  safetyCondition: z.string().min(5).max(250),
});

export const handoverVerifySchema = z.object({
  handoverCode: z.string().min(4).max(32),
});
