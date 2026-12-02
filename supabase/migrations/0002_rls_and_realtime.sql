-- The Pizza Vibes: Row Level Security, Helper Functions & Realtime Publication

-- Helper: check if current authenticated user is an active admin
CREATE OR REPLACE FUNCTION is_active_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM admin_users
    WHERE id = auth.uid() AND is_active = TRUE
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Helper: allocate next human-readable order number and invoice number atomically
CREATE OR REPLACE FUNCTION allocate_order_identifiers(
  p_order_prefix TEXT DEFAULT 'PV',
  p_invoice_prefix TEXT DEFAULT 'INV-PV'
)
RETURNS TABLE(order_number TEXT, invoice_number TEXT) AS $$
DECLARE
  v_order_seq BIGINT;
  v_inv_seq BIGINT;
BEGIN
  v_order_seq := nextval('order_number_seq');
  v_inv_seq := nextval('invoice_number_seq');
  order_number := p_order_prefix || '-' || v_order_seq::TEXT;
  invoice_number := p_invoice_prefix || '-' || v_inv_seq::TEXT;
  RETURN NEXT;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Helper: get or open an active table session atomically
CREATE OR REPLACE FUNCTION get_or_create_open_table_session(p_table_id UUID)
RETURNS UUID AS $$
DECLARE
  v_session_id UUID;
BEGIN
  SELECT id INTO v_session_id
  FROM table_sessions
  WHERE table_id = p_table_id AND status = 'OPEN'
  LIMIT 1;

  IF v_session_id IS NOT NULL THEN
    RETURN v_session_id;
  END IF;

  INSERT INTO table_sessions (table_id, status, opened_at)
  VALUES (p_table_id, 'OPEN', NOW())
  ON CONFLICT (table_id) WHERE status = 'OPEN' DO NOTHING
  RETURNING id INTO v_session_id;

  IF v_session_id IS NULL THEN
    SELECT id INTO v_session_id
    FROM table_sessions
    WHERE table_id = p_table_id AND status = 'OPEN'
    LIMIT 1;
  END IF;

  RETURN v_session_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Enable RLS on all tables
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE table_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_customization_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_customization_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_addons ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_item_customizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_live_status ENABLE ROW LEVEL SECURITY;

-- Public read-only catalog & non-sensitive restaurant config
CREATE POLICY "Public can read restaurant settings"
  ON restaurant_settings FOR SELECT
  TO anon, authenticated
  USING (TRUE);

CREATE POLICY "Public can read active menu categories"
  ON menu_categories FOR SELECT
  TO anon, authenticated
  USING (is_active = TRUE OR is_active_admin());

CREATE POLICY "Public can read available menu products"
  ON menu_products FOR SELECT
  TO anon, authenticated
  USING (is_available = TRUE OR is_active_admin());

CREATE POLICY "Public can read product customization groups"
  ON product_customization_groups FOR SELECT
  TO anon, authenticated
  USING (TRUE);

CREATE POLICY "Public can read product customization options"
  ON product_customization_options FOR SELECT
  TO anon, authenticated
  USING (TRUE);

CREATE POLICY "Public can read product addons"
  ON product_addons FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- Public-safe realtime status projection (contains NO PII, filtered by unguessable 192-bit token)
CREATE POLICY "Public can subscribe to live order status projection"
  ON order_live_status FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- Admin full access policies (restricted strictly to active admin_users)
CREATE POLICY "Admins can read own and other admin profiles"
  ON admin_users FOR SELECT
  TO authenticated
  USING (is_active_admin());

CREATE POLICY "Admins can manage restaurant settings"
  ON restaurant_settings FOR ALL
  TO authenticated
  USING (is_active_admin())
  WITH CHECK (is_active_admin());

CREATE POLICY "Admins can manage tables"
  ON restaurant_tables FOR ALL
  TO authenticated
  USING (is_active_admin())
  WITH CHECK (is_active_admin());

CREATE POLICY "Admins can manage table sessions"
  ON table_sessions FOR ALL
  TO authenticated
  USING (is_active_admin())
  WITH CHECK (is_active_admin());

CREATE POLICY "Admins can manage categories"
  ON menu_categories FOR ALL
  TO authenticated
  USING (is_active_admin())
  WITH CHECK (is_active_admin());

CREATE POLICY "Admins can manage products"
  ON menu_products FOR ALL
  TO authenticated
  USING (is_active_admin())
  WITH CHECK (is_active_admin());

CREATE POLICY "Admins can manage customization groups"
  ON product_customization_groups FOR ALL
  TO authenticated
  USING (is_active_admin())
  WITH CHECK (is_active_admin());

CREATE POLICY "Admins can manage customization options"
  ON product_customization_options FOR ALL
  TO authenticated
  USING (is_active_admin())
  WITH CHECK (is_active_admin());

CREATE POLICY "Admins can manage product addons"
  ON product_addons FOR ALL
  TO authenticated
  USING (is_active_admin())
  WITH CHECK (is_active_admin());

CREATE POLICY "Admins can view and update orders"
  ON orders FOR ALL
  TO authenticated
  USING (is_active_admin())
  WITH CHECK (is_active_admin());

CREATE POLICY "Admins can view order items"
  ON order_items FOR ALL
  TO authenticated
  USING (is_active_admin())
  WITH CHECK (is_active_admin());

CREATE POLICY "Admins can view order item customizations"
  ON order_item_customizations FOR ALL
  TO authenticated
  USING (is_active_admin())
  WITH CHECK (is_active_admin());

CREATE POLICY "Admins can manage payments"
  ON payments FOR ALL
  TO authenticated
  USING (is_active_admin())
  WITH CHECK (is_active_admin());

CREATE POLICY "Admins can view payment audit logs"
  ON payment_audit_logs FOR SELECT
  TO authenticated
  USING (is_active_admin());

CREATE POLICY "Admins can manage order status history"
  ON order_status_history FOR ALL
  TO authenticated
  USING (is_active_admin())
  WITH CHECK (is_active_admin());

CREATE POLICY "Admins can view customer feedback"
  ON customer_feedback FOR SELECT
  TO authenticated
  USING (is_active_admin());

CREATE POLICY "Admins can view admin audit logs"
  ON admin_audit_logs FOR SELECT
  TO authenticated
  USING (is_active_admin());

-- Storage bucket for food images and restaurant logo
INSERT INTO storage.buckets (id, name, public)
VALUES ('menu-assets', 'menu-assets', TRUE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public can view menu assets"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'menu-assets');

CREATE POLICY "Admins can upload menu assets"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'menu-assets' AND is_active_admin());

CREATE POLICY "Admins can update menu assets"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'menu-assets' AND is_active_admin());

CREATE POLICY "Admins can delete menu assets"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'menu-assets' AND is_active_admin());

-- Enable Supabase Realtime on key live tables
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE orders;
    ALTER PUBLICATION supabase_realtime ADD TABLE payments;
    ALTER PUBLICATION supabase_realtime ADD TABLE table_sessions;
    ALTER PUBLICATION supabase_realtime ADD TABLE order_live_status;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
