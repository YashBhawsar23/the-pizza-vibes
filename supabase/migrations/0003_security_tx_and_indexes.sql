-- The Pizza Vibes: Production Security, Atomic Transactions, Distributed Rate Limiting & Indexes

-- 1. CRITICAL SECURITY FIX (C1): Lock down order_live_status from anonymous enumeration
DROP POLICY IF EXISTS "Public can subscribe to live order status projection" ON order_live_status;

CREATE POLICY "Admins can view live order status projection"
  ON order_live_status FOR SELECT
  TO authenticated
  USING (is_active_admin());

-- 2. Missing Performance Indexes
CREATE INDEX IF NOT EXISTS idx_orders_table_placed
  ON orders(table_id, placed_at DESC);

CREATE INDEX IF NOT EXISTS idx_customer_feedback_table
  ON customer_feedback(table_id);

CREATE INDEX IF NOT EXISTS idx_order_items_product
  ON order_items(product_id);

CREATE INDEX IF NOT EXISTS idx_payments_order_status
  ON payments(order_id, status);

-- 3. Distributed Rate Limiting Table & Atomic Check Function (for serverless deployments)
CREATE TABLE IF NOT EXISTS api_rate_limits (
  rate_key TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  request_count INTEGER NOT NULL DEFAULT 1
);

ALTER TABLE api_rate_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION check_api_rate_limit(
  p_key TEXT,
  p_max INTEGER,
  p_window_seconds INTEGER
)
RETURNS TABLE(allowed BOOLEAN, remaining INTEGER, retry_after_seconds INTEGER) AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_rec api_rate_limits%ROWTYPE;
  v_window_end TIMESTAMPTZ;
BEGIN
  INSERT INTO api_rate_limits (rate_key, window_start, request_count)
  VALUES (p_key, v_now, 1)
  ON CONFLICT (rate_key) DO UPDATE SET
    request_count = CASE
      WHEN api_rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now THEN 1
      ELSE api_rate_limits.request_count + 1
    END,
    window_start = CASE
      WHEN api_rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now THEN v_now
      ELSE api_rate_limits.window_start
    END
  RETURNING * INTO v_rec;

  v_window_end := v_rec.window_start + make_interval(secs => p_window_seconds);

  IF v_rec.request_count > p_max THEN
    allowed := FALSE;
    remaining := 0;
    retry_after_seconds := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_window_end - v_now)))::INTEGER);
  ELSE
    allowed := TRUE;
    remaining := GREATEST(0, p_max - v_rec.request_count);
    retry_after_seconds := 0;
  END IF;
  RETURN NEXT;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. Atomic Order Creation Transaction RPC (eliminates partial orders & idempotency race)
CREATE OR REPLACE FUNCTION create_order_tx(
  p_table_id UUID,
  p_table_number_snapshot TEXT,
  p_customer_phone TEXT,
  p_idempotency_key TEXT,
  p_special_instructions TEXT,
  p_payment_method TEXT,
  p_subtotal_paise INTEGER,
  p_discount_paise INTEGER,
  p_tax_paise INTEGER,
  p_gst_percentage NUMERIC,
  p_tax_inclusive BOOLEAN,
  p_total_paise INTEGER,
  p_estimated_prep_minutes INTEGER,
  p_order_prefix TEXT,
  p_invoice_prefix TEXT,
  p_public_access_token TEXT,
  p_payment_provider TEXT,
  p_gateway_order_id TEXT,
  p_is_sandbox BOOLEAN,
  p_currency TEXT,
  p_items JSONB
)
RETURNS TABLE(order_id UUID, deduplicated BOOLEAN) AS $$
DECLARE
  v_existing_id UUID;
  v_session_id UUID;
  v_order_num TEXT;
  v_inv_num TEXT;
  v_order_id UUID;
  v_item JSONB;
  v_order_item_id UUID;
  v_cust JSONB;
BEGIN
  -- Serialize concurrent identical idempotency keys
  PERFORM pg_advisory_xact_lock(hashtext(p_idempotency_key));

  SELECT id INTO v_existing_id
  FROM orders
  WHERE idempotency_key = p_idempotency_key
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    order_id := v_existing_id;
    deduplicated := TRUE;
    RETURN NEXT;
    RETURN;
  END IF;

  v_session_id := get_or_create_open_table_session(p_table_id);

  SELECT alloc.order_number, alloc.invoice_number
  INTO v_order_num, v_inv_num
  FROM allocate_order_identifiers(p_order_prefix, p_invoice_prefix) AS alloc;

  INSERT INTO orders (
    order_number, invoice_number, public_access_token,
    table_id, table_number_snapshot, table_session_id,
    customer_phone, idempotency_key, special_instructions,
    order_status, payment_method, payment_status,
    subtotal_paise, discount_paise, tax_paise,
    gst_percentage_snapshot, tax_inclusive_snapshot, total_paise,
    estimated_prep_minutes
  ) VALUES (
    v_order_num, v_inv_num, p_public_access_token,
    p_table_id, p_table_number_snapshot, v_session_id,
    p_customer_phone, p_idempotency_key, p_special_instructions,
    'PLACED', p_payment_method, 'PENDING',
    p_subtotal_paise, p_discount_paise, p_tax_paise,
    p_gst_percentage, p_tax_inclusive, p_total_paise,
    p_estimated_prep_minutes
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    INSERT INTO order_items (
      order_id, product_id, product_name_snapshot, food_type_snapshot,
      unit_base_price_paise, customization_total_paise, unit_final_price_paise,
      quantity, line_total_paise, special_note
    ) VALUES (
      v_order_id,
      NULLIF(v_item->>'productId', '')::UUID,
      v_item->>'productNameSnapshot',
      COALESCE(v_item->>'foodTypeSnapshot', 'VEG'),
      (v_item->>'unitBasePricePaise')::INTEGER,
      (v_item->>'customizationTotalPaise')::INTEGER,
      (v_item->>'unitFinalPricePaise')::INTEGER,
      (v_item->>'quantity')::INTEGER,
      (v_item->>'lineTotalPaise')::INTEGER,
      NULLIF(v_item->>'specialNote', '')
    )
    RETURNING id INTO v_order_item_id;

    IF jsonb_typeof(v_item->'customizations') = 'array' THEN
      FOR v_cust IN SELECT * FROM jsonb_array_elements(v_item->'customizations')
      LOOP
        INSERT INTO order_item_customizations (
          order_item_id, customization_type, group_name_snapshot,
          option_name_snapshot, price_paise
        ) VALUES (
          v_order_item_id,
          v_cust->>'customizationType',
          v_cust->>'groupNameSnapshot',
          v_cust->>'optionNameSnapshot',
          (v_cust->>'pricePaise')::INTEGER
        );
      END LOOP;
    END IF;
  END LOOP;

  INSERT INTO order_status_history (order_id, previous_status, new_status, note)
  VALUES (
    v_order_id,
    NULL,
    'PLACED',
    CASE
      WHEN p_payment_method = 'COUNTER' THEN 'Order placed with Pay at Counter'
      ELSE 'Order created, awaiting UPI payment verification'
    END
  );

  INSERT INTO payments (
    order_id, payment_method, payment_provider,
    amount_paise, currency, status, gateway_order_id, is_sandbox
  ) VALUES (
    v_order_id,
    p_payment_method,
    p_payment_provider,
    p_total_paise,
    p_currency,
    'PENDING',
    NULLIF(p_gateway_order_id, ''),
    p_is_sandbox
  );

  order_id := v_order_id;
  deduplicated := FALSE;
  RETURN NEXT;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Atomic Payment Webhook Processing RPC (idempotency + amount check + audit)
CREATE OR REPLACE FUNCTION process_payment_webhook_tx(
  p_provider TEXT,
  p_event_id TEXT,
  p_event_type TEXT,
  p_gateway_order_id TEXT,
  p_gateway_payment_id TEXT,
  p_amount_paise INTEGER,
  p_currency TEXT,
  p_payload JSONB
)
RETURNS TABLE(deduplicated BOOLEAN, updated BOOLEAN, order_id UUID, amount_mismatch BOOLEAN) AS $$
DECLARE
  v_event_pk UUID;
  v_payment payments%ROWTYPE;
  v_next_status TEXT;
BEGIN
  INSERT INTO payment_webhook_events (
    provider, event_id, event_type, gateway_order_id, gateway_payment_id, payload
  ) VALUES (
    p_provider, p_event_id, p_event_type, NULLIF(p_gateway_order_id, ''), NULLIF(p_gateway_payment_id, ''), p_payload
  )
  ON CONFLICT (provider, event_id) DO NOTHING
  RETURNING id INTO v_event_pk;

  IF v_event_pk IS NULL THEN
    deduplicated := TRUE;
    updated := FALSE;
    order_id := NULL;
    amount_mismatch := FALSE;
    RETURN NEXT;
    RETURN;
  END IF;

  IF COALESCE(p_gateway_order_id, '') <> '' THEN
    SELECT * INTO v_payment
    FROM payments
    WHERE gateway_order_id = p_gateway_order_id
    ORDER BY created_at DESC
    LIMIT 1;
  ELSIF COALESCE(p_gateway_payment_id, '') <> '' THEN
    SELECT * INTO v_payment
    FROM payments
    WHERE gateway_payment_id = p_gateway_payment_id
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  IF v_payment.id IS NULL THEN
    deduplicated := FALSE;
    updated := FALSE;
    order_id := NULL;
    amount_mismatch := FALSE;
    RETURN NEXT;
    RETURN;
  END IF;

  v_next_status := CASE
    WHEN p_event_type IN ('payment.captured', 'order.paid') THEN 'PAID'
    WHEN p_event_type = 'payment.failed' THEN 'FAILED'
    WHEN p_event_type = 'refund.processed' THEN 'REFUNDED'
    ELSE NULL
  END;

  IF v_next_status IS NULL OR v_payment.status = v_next_status THEN
    deduplicated := FALSE;
    updated := FALSE;
    order_id := v_payment.order_id;
    amount_mismatch := FALSE;
    RETURN NEXT;
    RETURN;
  END IF;

  -- Enforce amount & currency match when capturing payment
  IF v_next_status = 'PAID' AND p_amount_paise IS NOT NULL AND (
    p_amount_paise <> v_payment.amount_paise OR COALESCE(UPPER(p_currency), 'INR') <> UPPER(v_payment.currency)
  ) THEN
    INSERT INTO payment_audit_logs (
      payment_id, order_id, previous_status, new_status, reason, metadata
    ) VALUES (
      v_payment.id, v_payment.order_id, v_payment.status, v_payment.status,
      'Webhook rejected due to amount or currency mismatch',
      jsonb_build_object('expected_paise', v_payment.amount_paise, 'received_paise', p_amount_paise, 'currency', p_currency)
    );
    deduplicated := FALSE;
    updated := FALSE;
    order_id := v_payment.order_id;
    amount_mismatch := TRUE;
    RETURN NEXT;
    RETURN;
  END IF;

  -- Distinguish partial vs full refund if amount provided
  IF v_next_status = 'REFUNDED' AND p_amount_paise IS NOT NULL AND p_amount_paise < v_payment.amount_paise THEN
    v_next_status := 'PARTIALLY_REFUNDED';
  END IF;

  UPDATE payments
  SET
    status = v_next_status,
    gateway_payment_id = COALESCE(NULLIF(p_gateway_payment_id, ''), gateway_payment_id),
    paid_at = CASE WHEN v_next_status = 'PAID' THEN NOW() ELSE paid_at END,
    raw_gateway_payload = p_payload
  WHERE id = v_payment.id;

  UPDATE orders
  SET payment_status = v_next_status
  WHERE id = v_payment.order_id;

  INSERT INTO payment_audit_logs (
    payment_id, order_id, previous_status, new_status, reason, metadata
  ) VALUES (
    v_payment.id, v_payment.order_id, v_payment.status, v_next_status,
    'Webhook event ' || p_event_type || ' (' || p_event_id || ')',
    jsonb_build_object('event_id', p_event_id)
  );

  deduplicated := FALSE;
  updated := TRUE;
  order_id := v_payment.order_id;
  amount_mismatch := FALSE;
  RETURN NEXT;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
