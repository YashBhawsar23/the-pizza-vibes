-- The Pizza Vibes: Initial PostgreSQL Schema
-- All monetary amounts are stored as integer paise (INR * 100) to avoid floating-point errors.
-- All timestamps are stored in UTC (timestamptz) and rendered in Asia/Kolkata on the application layer.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Sequences for human-readable order & invoice numbers
CREATE SEQUENCE IF NOT EXISTS order_number_seq START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS invoice_number_seq START WITH 1001 INCREMENT BY 1;

-- Updated-at trigger helper
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. Admin Users (linked to Supabase Auth users; extensible for future roles)
CREATE TABLE IF NOT EXISTS admin_users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'manager')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_admin_users_updated_at
  BEFORE UPDATE ON admin_users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. Restaurant Settings (singleton row id = 1)
CREATE TABLE IF NOT EXISTS restaurant_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  restaurant_name TEXT NOT NULL DEFAULT 'The Pizza Vibes',
  logo_url TEXT,
  address TEXT NOT NULL DEFAULT 'Shop 12, Artisan Hub, MG Road, Bengaluru, Karnataka 560001',
  phone TEXT NOT NULL DEFAULT '+91 98765 43210',
  whatsapp_number TEXT NOT NULL DEFAULT '919876543210',
  gstin TEXT DEFAULT '',
  gst_percentage NUMERIC(5,2) NOT NULL DEFAULT 5.00 CHECK (gst_percentage >= 0 AND gst_percentage <= 28),
  tax_inclusive BOOLEAN NOT NULL DEFAULT FALSE,
  google_review_url TEXT NOT NULL DEFAULT 'https://g.page/r/the-pizza-vibes/review',
  default_prep_time_minutes INTEGER NOT NULL DEFAULT 20 CHECK (default_prep_time_minutes BETWEEN 5 AND 120),
  opening_time TEXT NOT NULL DEFAULT '11:00',
  closing_time TEXT NOT NULL DEFAULT '23:00',
  ordering_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  currency TEXT NOT NULL DEFAULT 'INR',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  invoice_prefix TEXT NOT NULL DEFAULT 'INV-PV',
  order_prefix TEXT NOT NULL DEFAULT 'PV',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_restaurant_settings_updated_at
  BEFORE UPDATE ON restaurant_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. Restaurant Tables & QR Tokens
CREATE TABLE IF NOT EXISTS restaurant_tables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  table_number TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 4 CHECK (capacity > 0),
  qr_token TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_restaurant_tables_qr_token ON restaurant_tables(qr_token);

CREATE TRIGGER trg_restaurant_tables_updated_at
  BEFORE UPDATE ON restaurant_tables
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. Table Sessions (supports multiple independent orders from the same table visit)
CREATE TABLE IF NOT EXISTS table_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  table_id UUID NOT NULL REFERENCES restaurant_tables(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  closed_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  force_closed BOOLEAN NOT NULL DEFAULT FALSE,
  close_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- At most one OPEN session per table at any time
CREATE UNIQUE INDEX IF NOT EXISTS uniq_open_table_session
  ON table_sessions(table_id)
  WHERE status = 'OPEN';

CREATE INDEX IF NOT EXISTS idx_table_sessions_table_status ON table_sessions(table_id, status);

CREATE TRIGGER trg_table_sessions_updated_at
  BEFORE UPDATE ON table_sessions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. Menu Categories
CREATE TABLE IF NOT EXISTS menu_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_menu_categories_order ON menu_categories(display_order, is_active);

CREATE TRIGGER trg_menu_categories_updated_at
  BEFORE UPDATE ON menu_categories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. Menu Products
CREATE TABLE IF NOT EXISTS menu_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES menu_categories(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  image_url TEXT,
  base_price_paise INTEGER NOT NULL CHECK (base_price_paise >= 0),
  food_type TEXT NOT NULL DEFAULT 'VEG' CHECK (food_type IN ('VEG', 'NON_VEG', 'EGG')),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_in_stock BOOLEAN NOT NULL DEFAULT TRUE,
  is_bestseller BOOLEAN NOT NULL DEFAULT FALSE,
  is_new BOOLEAN NOT NULL DEFAULT FALSE,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_menu_products_category ON menu_products(category_id, display_order);
CREATE INDEX IF NOT EXISTS idx_menu_products_availability ON menu_products(is_available, is_in_stock);

CREATE TRIGGER trg_menu_products_updated_at
  BEFORE UPDATE ON menu_products
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 7. Product Customization Groups (e.g., Size, Crust)
CREATE TABLE IF NOT EXISTS product_customization_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES menu_products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  selection_type TEXT NOT NULL DEFAULT 'SINGLE' CHECK (selection_type IN ('SINGLE', 'MULTIPLE')),
  is_required BOOLEAN NOT NULL DEFAULT FALSE,
  min_selections INTEGER NOT NULL DEFAULT 0,
  max_selections INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_custom_groups_product ON product_customization_groups(product_id, display_order);

CREATE TRIGGER trg_product_customization_groups_updated_at
  BEFORE UPDATE ON product_customization_groups
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 8. Product Customization Options (e.g., Regular, Medium, Large; Cheese Burst)
CREATE TABLE IF NOT EXISTS product_customization_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES product_customization_groups(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price_delta_paise INTEGER NOT NULL DEFAULT 0,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_custom_options_group ON product_customization_options(group_id, display_order);

CREATE TRIGGER trg_product_customization_options_updated_at
  BEFORE UPDATE ON product_customization_options
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 9. Product Add-ons / Extra Toppings
CREATE TABLE IF NOT EXISTS product_addons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES menu_products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_addons_product ON product_addons(product_id, display_order);

CREATE TRIGGER trg_product_addons_updated_at
  BEFORE UPDATE ON product_addons
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 10. Orders
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,
  invoice_number TEXT NOT NULL UNIQUE,
  public_access_token TEXT NOT NULL UNIQUE,
  table_id UUID NOT NULL REFERENCES restaurant_tables(id) ON DELETE RESTRICT,
  table_number_snapshot TEXT NOT NULL,
  table_session_id UUID NOT NULL REFERENCES table_sessions(id) ON DELETE RESTRICT,
  customer_phone TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  special_instructions TEXT,
  order_status TEXT NOT NULL DEFAULT 'PLACED' CHECK (order_status IN ('PLACED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED')),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('UPI', 'COUNTER')),
  payment_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (payment_status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED')),
  subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  tax_paise INTEGER NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  gst_percentage_snapshot NUMERIC(5,2) NOT NULL DEFAULT 5.00,
  tax_inclusive_snapshot BOOLEAN NOT NULL DEFAULT FALSE,
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  estimated_prep_minutes INTEGER NOT NULL DEFAULT 20,
  placed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  preparing_at TIMESTAMPTZ,
  ready_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancellation_reason TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_status_placed ON orders(order_status, placed_at ASC);
CREATE INDEX IF NOT EXISTS idx_orders_table_session ON orders(table_session_id, placed_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders(payment_status, payment_method);
CREATE INDEX IF NOT EXISTS idx_orders_placed_at ON orders(placed_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_token ON orders(public_access_token);

CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 11. Order Items (historical price & name snapshots)
CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES menu_products(id) ON DELETE SET NULL,
  product_name_snapshot TEXT NOT NULL,
  food_type_snapshot TEXT NOT NULL DEFAULT 'VEG',
  unit_base_price_paise INTEGER NOT NULL CHECK (unit_base_price_paise >= 0),
  customization_total_paise INTEGER NOT NULL DEFAULT 0,
  unit_final_price_paise INTEGER NOT NULL CHECK (unit_final_price_paise >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  line_total_paise INTEGER NOT NULL CHECK (line_total_paise >= 0),
  special_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

-- 12. Order Item Customizations (historical snapshot of selected options & add-ons)
CREATE TABLE IF NOT EXISTS order_item_customizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id UUID NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  customization_type TEXT NOT NULL CHECK (customization_type IN ('OPTION', 'ADDON')),
  group_name_snapshot TEXT NOT NULL,
  option_name_snapshot TEXT NOT NULL,
  price_paise INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_item_cust_item ON order_item_customizations(order_item_id);

-- 13. Payments
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('UPI', 'COUNTER')),
  payment_provider TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED')),
  gateway_order_id TEXT,
  gateway_payment_id TEXT,
  gateway_signature TEXT,
  is_sandbox BOOLEAN NOT NULL DEFAULT FALSE,
  raw_gateway_payload JSONB,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_gateway_order ON payments(gateway_order_id);
CREATE INDEX IF NOT EXISTS idx_payments_status_created ON payments(status, created_at DESC);

CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 14. Webhook Events (strict idempotency log)
CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  gateway_order_id TEXT,
  gateway_payment_id TEXT,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, event_id)
);

-- 15. Payment Audit Logs (tracks manual & gateway payment transitions)
CREATE TABLE IF NOT EXISTS payment_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  changed_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  reason TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_audit_order ON payment_audit_logs(order_id, created_at DESC);

-- 16. Order Status History
CREATE TABLE IF NOT EXISTS order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL CHECK (new_status IN ('PLACED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED')),
  changed_by UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  note TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order ON order_status_history(order_id, changed_at ASC);

-- 17. Customer Feedback
CREATE TABLE IF NOT EXISTS customer_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  table_id UUID REFERENCES restaurant_tables(id) ON DELETE SET NULL,
  food_rating INTEGER NOT NULL CHECK (food_rating BETWEEN 1 AND 5),
  service_rating INTEGER NOT NULL CHECK (service_rating BETWEEN 1 AND 5),
  overall_rating INTEGER NOT NULL CHECK (overall_rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_feedback_created ON customer_feedback(created_at DESC);

-- 18. Admin Audit Logs
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(created_at DESC);

-- 19. Public-safe Realtime Status Projection (NO PII)
CREATE TABLE IF NOT EXISTS order_live_status (
  order_id UUID PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  public_access_token TEXT NOT NULL UNIQUE,
  order_status TEXT NOT NULL,
  payment_status TEXT NOT NULL,
  placed_at TIMESTAMPTZ NOT NULL,
  preparing_at TIMESTAMPTZ,
  ready_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION sync_order_live_status()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO order_live_status (
    order_id, public_access_token, order_status, payment_status,
    placed_at, preparing_at, ready_at, completed_at, cancelled_at, updated_at
  )
  VALUES (
    NEW.id, NEW.public_access_token, NEW.order_status, NEW.payment_status,
    NEW.placed_at, NEW.preparing_at, NEW.ready_at, NEW.completed_at, NEW.cancelled_at, NOW()
  )
  ON CONFLICT (order_id) DO UPDATE SET
    order_status = EXCLUDED.order_status,
    payment_status = EXCLUDED.payment_status,
    preparing_at = EXCLUDED.preparing_at,
    ready_at = EXCLUDED.ready_at,
    completed_at = EXCLUDED.completed_at,
    cancelled_at = EXCLUDED.cancelled_at,
    updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER trg_sync_order_live_status
  AFTER INSERT OR UPDATE OF order_status, payment_status, preparing_at, ready_at, completed_at, cancelled_at
  ON orders
  FOR EACH ROW EXECUTE FUNCTION sync_order_live_status();
