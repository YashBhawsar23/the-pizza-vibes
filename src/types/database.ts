export type FoodType = "VEG" | "NON_VEG" | "EGG";

export type OrderStatus =
  | "PLACED"
  | "PREPARING"
  | "READY"
  | "COMPLETED"
  | "CANCELLED";

export type PaymentMethod = "UPI" | "COUNTER";

export type PaymentStatus =
  | "PENDING"
  | "PAID"
  | "FAILED"
  | "REFUNDED"
  | "PARTIALLY_REFUNDED";

export type TableSessionStatus = "OPEN" | "CLOSED";

export type AdminRole = "owner" | "manager";

export interface AdminUser {
  id: string;
  email: string;
  full_name: string;
  role: AdminRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface RestaurantSettings {
  id: number;
  restaurant_name: string;
  logo_url: string | null;
  address: string;
  phone: string;
  whatsapp_number: string;
  gstin: string | null;
  gst_percentage: number;
  tax_inclusive: boolean;
  google_review_url: string;
  default_prep_time_minutes: number;
  opening_time: string;
  closing_time: string;
  ordering_enabled: boolean;
  currency: string;
  timezone: string;
  invoice_prefix: string;
  order_prefix: string;
  created_at: string;
  updated_at: string;
}

export interface RestaurantTable {
  id: string;
  table_number: string;
  display_name: string;
  capacity: number;
  qr_token: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TableSession {
  id: string;
  table_id: string;
  status: TableSessionStatus;
  opened_at: string;
  closed_at: string | null;
  closed_by: string | null;
  force_closed: boolean;
  close_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface MenuCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  display_order: number;
  is_active: boolean;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductCustomizationOption {
  id: string;
  group_id: string;
  name: string;
  price_delta_paise: number;
  is_default: boolean;
  is_available: boolean;
  display_order: number;
}

export interface ProductCustomizationGroup {
  id: string;
  product_id: string;
  name: string;
  selection_type: "SINGLE" | "MULTIPLE";
  is_required: boolean;
  min_selections: number;
  max_selections: number;
  display_order: number;
  options: ProductCustomizationOption[];
}

export interface ProductAddon {
  id: string;
  product_id: string;
  name: string;
  price_paise: number;
  is_available: boolean;
  display_order: number;
}

export interface MenuProduct {
  id: string;
  category_id: string;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  base_price_paise: number;
  food_type: FoodType;
  is_available: boolean;
  is_in_stock: boolean;
  is_bestseller: boolean;
  is_new: boolean;
  display_order: number;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  customization_groups?: ProductCustomizationGroup[];
  addons?: ProductAddon[];
}

export interface OrderItemCustomizationSnapshot {
  id: string;
  order_item_id: string;
  customization_type: "OPTION" | "ADDON";
  group_name_snapshot: string;
  option_name_snapshot: string;
  price_paise: number;
}

export interface OrderItemSnapshot {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name_snapshot: string;
  food_type_snapshot: FoodType;
  unit_base_price_paise: number;
  customization_total_paise: number;
  unit_final_price_paise: number;
  quantity: number;
  line_total_paise: number;
  special_note: string | null;
  customizations: OrderItemCustomizationSnapshot[];
}

export interface OrderStatusHistoryEntry {
  id: string;
  order_id: string;
  previous_status: string | null;
  new_status: OrderStatus;
  changed_by: string | null;
  note: string | null;
  changed_at: string;
}

export interface PaymentRecord {
  id: string;
  order_id: string;
  payment_method: PaymentMethod;
  payment_provider: string;
  amount_paise: number;
  currency: string;
  status: PaymentStatus;
  gateway_order_id: string | null;
  gateway_payment_id: string | null;
  gateway_signature: string | null;
  is_sandbox: boolean;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerFeedbackRecord {
  id: string;
  order_id: string;
  table_id: string | null;
  food_rating: number;
  service_rating: number;
  overall_rating: number;
  comment: string | null;
  created_at: string;
}

export interface OrderWithDetails {
  id: string;
  order_number: string;
  invoice_number: string;
  public_access_token: string;
  table_id: string;
  table_number_snapshot: string;
  table_session_id: string;
  customer_phone: string;
  idempotency_key: string | null;
  special_instructions: string | null;
  order_status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  subtotal_paise: number;
  discount_paise: number;
  tax_paise: number;
  gst_percentage_snapshot: number;
  tax_inclusive_snapshot: boolean;
  total_paise: number;
  estimated_prep_minutes: number;
  placed_at: string;
  preparing_at: string | null;
  ready_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  items: OrderItemSnapshot[];
  status_history: OrderStatusHistoryEntry[];
  payments: PaymentRecord[];
  feedback: CustomerFeedbackRecord | null;
}

export interface CartCustomizationSelection {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  priceDeltaPaise: number;
}

export interface CartAddonSelection {
  addonId: string;
  name: string;
  pricePaise: number;
}

export interface CartItem {
  cartItemId: string;
  productId: string;
  productName: string;
  foodType: FoodType;
  imageUrl: string | null;
  basePricePaise: number;
  selectedOptions: CartCustomizationSelection[];
  selectedAddons: CartAddonSelection[];
  unitPricePaise: number;
  quantity: number;
  specialNote?: string;
}
