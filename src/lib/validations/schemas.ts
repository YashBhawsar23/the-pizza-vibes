import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/utils";

export const indianPhoneSchema = z
  .string()
  .trim()
  .min(10, "Enter a valid 10-digit Indian mobile number")
  .max(16, "Phone number is too long")
  .transform((val, ctx) => {
    const normalized = normalizeIndianPhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Please enter a valid Indian WhatsApp / mobile number (10 digits starting with 6-9)",
      });
      return z.NEVER;
    }
    return normalized;
  });

export const createOrderItemSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().min(1).max(25),
  selectedOptionIds: z.array(z.string().uuid()).default([]),
  selectedAddonIds: z.array(z.string().uuid()).default([]),
  specialNote: z.string().trim().max(250).optional(),
});

export const createOrderSchema = z.object({
  tableCode: z.string().trim().min(4).max(120),
  customerPhone: indianPhoneSchema,
  paymentMethod: z.enum(["UPI", "COUNTER"]),
  specialInstructions: z.string().trim().max(400).optional(),
  idempotencyKey: z.string().trim().min(8).max(120),
  items: z.array(createOrderItemSchema).min(1, "Your cart is empty").max(50),
});

export const verifyPaymentSchema = z.object({
  orderId: z.string().uuid(),
  accessToken: z.string().trim().min(16),
  gatewayOrderId: z.string().trim().min(3),
  gatewayPaymentId: z.string().trim().min(3),
  gatewaySignature: z.string().trim().min(10),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(["PLACED", "PREPARING", "READY", "COMPLETED", "CANCELLED"]),
  note: z.string().trim().max(300).optional(),
  cancellationReason: z.string().trim().max(300).optional(),
});

export const markCounterPaymentPaidSchema = z.object({
  paymentId: z.string().uuid().optional(),
  reason: z.string().trim().min(2).max(250).default("Counter cash/UPI collected by owner"),
});

export const feedbackSchema = z.object({
  accessToken: z.string().trim().min(16),
  foodRating: z.number().int().min(1).max(5),
  serviceRating: z.number().int().min(1).max(5),
  overallRating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().nullable(),
  display_order: z.number().int().min(0).max(999).default(0),
  is_active: z.boolean().default(true),
});

export const productCustomizationOptionInputSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(80),
  price_delta_paise: z.number().int().min(-50000).max(500000).default(0),
  is_default: z.boolean().default(false),
  is_available: z.boolean().default(true),
  display_order: z.number().int().min(0).default(0),
});

export const productCustomizationGroupInputSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(80),
  selection_type: z.enum(["SINGLE", "MULTIPLE"]).default("SINGLE"),
  is_required: z.boolean().default(false),
  min_selections: z.number().int().min(0).max(20).default(0),
  max_selections: z.number().int().min(1).max(20).default(1),
  display_order: z.number().int().min(0).default(0),
  options: z.array(productCustomizationOptionInputSchema).min(1),
});

export const productAddonInputSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(80),
  price_paise: z.number().int().min(0).max(500000),
  is_available: z.boolean().default(true),
  display_order: z.number().int().min(0).default(0),
});

export const productSchema = z.object({
  category_id: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(600).optional().nullable(),
  image_url: z.string().trim().max(500).optional().nullable(),
  base_price_paise: z.number().int().min(0).max(10000000),
  food_type: z.enum(["VEG", "NON_VEG", "EGG"]).default("VEG"),
  is_available: z.boolean().default(true),
  is_in_stock: z.boolean().default(true),
  is_bestseller: z.boolean().default(false),
  is_new: z.boolean().default(false),
  display_order: z.number().int().min(0).default(0),
  customization_groups: z.array(productCustomizationGroupInputSchema).default([]),
  addons: z.array(productAddonInputSchema).default([]),
});

export const tableSchema = z.object({
  table_number: z.string().trim().min(1).max(40),
  display_name: z.string().trim().min(1).max(80),
  capacity: z.number().int().min(1).max(40).default(4),
  is_active: z.boolean().default(true),
});

export const restaurantSettingsSchema = z.object({
  restaurant_name: z.string().trim().min(2).max(120),
  logo_url: z.string().trim().max(500).optional().nullable(),
  address: z.string().trim().min(4).max(300),
  phone: z.string().trim().min(6).max(30),
  whatsapp_number: z.string().trim().min(8).max(20),
  gstin: z.string().trim().max(20).optional().nullable(),
  gst_percentage: z.number().min(0).max(28),
  tax_inclusive: z.boolean(),
  google_review_url: z.string().trim().url().max(500),
  default_prep_time_minutes: z.number().int().min(5).max(120),
  opening_time: z.string().regex(/^\d{2}:\d{2}$/),
  closing_time: z.string().regex(/^\d{2}:\d{2}$/),
  ordering_enabled: z.boolean(),
  currency: z.string().trim().min(3).max(6).default("INR"),
  timezone: z.string().trim().min(3).max(60).default("Asia/Kolkata"),
  invoice_prefix: z.string().trim().min(2).max(16),
  order_prefix: z.string().trim().min(1).max(12),
});
