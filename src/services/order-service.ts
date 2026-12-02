import type { SupabaseClient } from "@supabase/supabase-js";
import { getPaymentProvider } from "@/lib/payments";
import { generatePublicAccessToken } from "@/lib/security/tokens";
import { isWithinBusinessHours } from "@/lib/utils";
import {
  calculateAuthoritativeOrderTotals,
  OrderValidationError,
} from "@/services/order-pricing";
import type {
  MenuCategory,
  MenuProduct,
  OrderStatus,
  OrderWithDetails,
  ProductAddon,
  ProductCustomizationGroup,
  ProductCustomizationOption,
  RestaurantSettings,
  RestaurantTable,
} from "@/types/database";

export interface PlaceOrderParams {
  tableCode: string;
  customerPhone: string;
  paymentMethod: "UPI" | "COUNTER";
  specialInstructions?: string;
  idempotencyKey: string;
  items: Array<{
    productId: string;
    quantity: number;
    selectedOptionIds: string[];
    selectedAddonIds: string[];
    specialNote?: string;
  }>;
}

export async function getRestaurantSettings(
  supabase: SupabaseClient
): Promise<RestaurantSettings> {
  const { data, error } = await supabase
    .from("restaurant_settings")
    .select("*")
    .eq("id", 1)
    .single();

  if (error || !data) {
    throw new Error("Restaurant settings have not been initialized.");
  }
  return data as RestaurantSettings;
}

export async function loadProductsWithCustomizations(
  supabase: SupabaseClient,
  onlyActive = true
): Promise<MenuProduct[]> {
  let prodQuery = supabase
    .from("menu_products")
    .select("*")
    .order("display_order", { ascending: true })
    .order("name", { ascending: true });

  if (onlyActive) {
    prodQuery = prodQuery.eq("is_available", true);
  }

  const [productsRes, groupsRes, optionsRes, addonsRes] = await Promise.all([
    prodQuery,
    supabase
      .from("product_customization_groups")
      .select("*")
      .order("display_order", { ascending: true }),
    supabase
      .from("product_customization_options")
      .select("*")
      .order("display_order", { ascending: true }),
    supabase
      .from("product_addons")
      .select("*")
      .order("display_order", { ascending: true }),
  ]);

  if (productsRes.error) throw productsRes.error;

  const optionsByGroup = new Map<string, ProductCustomizationOption[]>();
  for (const opt of (optionsRes.data ?? []) as ProductCustomizationOption[]) {
    const list = optionsByGroup.get(opt.group_id) ?? [];
    list.push(opt);
    optionsByGroup.set(opt.group_id, list);
  }

  const groupsByProduct = new Map<string, ProductCustomizationGroup[]>();
  for (const grp of (groupsRes.data ?? []) as Omit<ProductCustomizationGroup, "options">[]) {
    const list = groupsByProduct.get(grp.product_id) ?? [];
    list.push({
      ...grp,
      options: optionsByGroup.get(grp.id) ?? [],
    });
    groupsByProduct.set(grp.product_id, list);
  }

  const addonsByProduct = new Map<string, ProductAddon[]>();
  for (const addon of (addonsRes.data ?? []) as ProductAddon[]) {
    const list = addonsByProduct.get(addon.product_id) ?? [];
    list.push(addon);
    addonsByProduct.set(addon.product_id, list);
  }

  return ((productsRes.data ?? []) as MenuProduct[]).map((prod) => ({
    ...prod,
    customization_groups: groupsByProduct.get(prod.id) ?? [],
    addons: addonsByProduct.get(prod.id) ?? [],
  }));
}

export async function getMenuContextByTableCode(
  supabase: SupabaseClient,
  tableCode: string
): Promise<{
  table: RestaurantTable | null;
  settings: RestaurantSettings;
  categories: MenuCategory[];
  products: MenuProduct[];
  isStoreOpen: boolean;
}> {
  const [tableRes, settings, categoriesRes, products] = await Promise.all([
    supabase
      .from("restaurant_tables")
      .select("*")
      .eq("qr_token", tableCode)
      .eq("is_active", true)
      .maybeSingle(),
    getRestaurantSettings(supabase),
    supabase
      .from("menu_categories")
      .select("*")
      .eq("is_active", true)
      .order("display_order", { ascending: true }),
    loadProductsWithCustomizations(supabase, true),
  ]);

  const isWithinHours = isWithinBusinessHours(
    settings.opening_time,
    settings.closing_time,
    settings.timezone
  );
  const isStoreOpen = Boolean(settings.ordering_enabled && isWithinHours);

  return {
    table: (tableRes.data as RestaurantTable | null) ?? null,
    settings,
    categories: (categoriesRes.data ?? []) as MenuCategory[],
    products,
    isStoreOpen,
  };
}

export async function getOrderWithDetailsById(
  supabase: SupabaseClient,
  orderId: string
): Promise<OrderWithDetails | null> {
  const { data: orderRow, error } = await supabase
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle();

  if (error || !orderRow) return null;

  const [itemsRes, historyRes, paymentsRes, feedbackRes] = await Promise.all([
    supabase
      .from("order_items")
      .select("*")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true }),
    supabase
      .from("order_status_history")
      .select("*")
      .eq("order_id", orderId)
      .order("changed_at", { ascending: true }),
    supabase
      .from("payments")
      .select("*")
      .eq("order_id", orderId)
      .order("created_at", { ascending: false }),
    supabase
      .from("customer_feedback")
      .select("*")
      .eq("order_id", orderId)
      .maybeSingle(),
  ]);

  const itemIds = (itemsRes.data ?? []).map((i: { id: string }) => i.id);
  const custByItem = new Map<string, OrderWithDetails["items"][number]["customizations"]>();

  if (itemIds.length > 0) {
    const { data: custRows } = await supabase
      .from("order_item_customizations")
      .select("*")
      .in("order_item_id", itemIds);

    for (const row of custRows ?? []) {
      const list = custByItem.get(row.order_item_id) ?? [];
      list.push(row);
      custByItem.set(row.order_item_id, list);
    }
  }

  return {
    ...orderRow,
    items: (itemsRes.data ?? []).map((item: OrderWithDetails["items"][number]) => ({
      ...item,
      customizations: custByItem.get(item.id) ?? [],
    })),
    status_history: historyRes.data ?? [],
    payments: paymentsRes.data ?? [],
    feedback: feedbackRes.data ?? null,
  } as OrderWithDetails;
}

export async function getOrderByIdAndToken(
  supabase: SupabaseClient,
  orderId: string,
  accessToken: string
): Promise<OrderWithDetails | null> {
  const order = await getOrderWithDetailsById(supabase, orderId);
  if (!order) return null;
  if (!accessToken || order.public_access_token !== accessToken) {
    return null;
  }
  return order;
}

export async function placeOrder(
  supabase: SupabaseClient,
  params: PlaceOrderParams
) {
  // 1. Check idempotency key first to avoid duplicate orders on double-clicks / retries
  const { data: existingOrder } = await supabase
    .from("orders")
    .select("id")
    .eq("idempotency_key", params.idempotencyKey)
    .maybeSingle();

  if (existingOrder) {
    const hydrated = await getOrderWithDetailsById(supabase, existingOrder.id);
    if (hydrated) {
      const existingPayment = hydrated.payments[0];
      return {
        order: hydrated,
        gatewayOrder:
          hydrated.payment_method === "UPI" && existingPayment
            ? {
                provider: existingPayment.payment_provider,
                gatewayOrderId: existingPayment.gateway_order_id ?? "",
                amountPaise: existingPayment.amount_paise,
                currency: existingPayment.currency,
                keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "rzp_sandbox_local",
                isSandbox: existingPayment.is_sandbox,
              }
            : null,
        deduplicated: true,
      };
    }
  }

  // 2. Validate active table & restaurant ordering hours
  const settings = await getRestaurantSettings(supabase);
  if (!settings.ordering_enabled) {
    throw new OrderValidationError(
      "Online table ordering is currently paused by the restaurant.",
      503
    );
  }
  if (
    !isWithinBusinessHours(
      settings.opening_time,
      settings.closing_time,
      settings.timezone
    )
  ) {
    throw new OrderValidationError(
      `The kitchen is currently closed. Ordering hours are ${settings.opening_time} to ${settings.closing_time}.`,
      503
    );
  }

  const { data: table, error: tableError } = await supabase
    .from("restaurant_tables")
    .select("*")
    .eq("qr_token", params.tableCode)
    .eq("is_active", true)
    .maybeSingle();

  if (tableError || !table) {
    throw new OrderValidationError(
      "This table QR code is inactive or invalid. Please ask restaurant staff for assistance.",
      404
    );
  }

  // 3. Load authoritative product catalog & recalculate prices on server
  const allProducts = await loadProductsWithCustomizations(supabase, false);
  const productsById = new Map<string, MenuProduct>();
  for (const p of allProducts) {
    productsById.set(p.id, p);
  }

  const pricing = calculateAuthoritativeOrderTotals({
    requestedItems: params.items,
    productsById,
    gstPercentage: Number(settings.gst_percentage),
    taxInclusive: settings.tax_inclusive,
  });

  // 4. Get or create OPEN table session (allows multiple separate orders per table visit)
  const { data: sessionId, error: sessionErr } = await supabase.rpc(
    "get_or_create_open_table_session",
    { p_table_id: table.id }
  );

  if (sessionErr || !sessionId) {
    throw new Error(`Failed to resolve table session: ${sessionErr?.message}`);
  }

  // 5. Allocate atomic order_number & invoice_number
  const { data: idRows, error: idErr } = await supabase.rpc(
    "allocate_order_identifiers",
    {
      p_order_prefix: settings.order_prefix || "PV",
      p_invoice_prefix: settings.invoice_prefix || "INV-PV",
    }
  );

  if (idErr || !idRows || idRows.length === 0) {
    throw new Error(`Failed to allocate order numbers: ${idErr?.message}`);
  }

  const { order_number, invoice_number } = idRows[0] as {
    order_number: string;
    invoice_number: string;
  };
  const publicAccessToken = generatePublicAccessToken();

  // 6. Insert order header
  const { data: createdOrder, error: orderInsertErr } = await supabase
    .from("orders")
    .insert({
      order_number,
      invoice_number,
      public_access_token: publicAccessToken,
      table_id: table.id,
      table_number_snapshot: table.table_number,
      table_session_id: sessionId,
      customer_phone: params.customerPhone,
      idempotency_key: params.idempotencyKey,
      special_instructions: params.specialInstructions?.trim() || null,
      order_status: "PLACED",
      payment_method: params.paymentMethod,
      payment_status: "PENDING",
      subtotal_paise: pricing.subtotalPaise,
      discount_paise: pricing.discountPaise,
      tax_paise: pricing.taxPaise,
      gst_percentage_snapshot: settings.gst_percentage,
      tax_inclusive_snapshot: settings.tax_inclusive,
      total_paise: pricing.totalPaise,
      estimated_prep_minutes: settings.default_prep_time_minutes,
    })
    .select("*")
    .single();

  if (orderInsertErr || !createdOrder) {
    throw new Error(`Failed to create order: ${orderInsertErr?.message}`);
  }

  // 7. Insert order items & customization snapshots
  for (const item of pricing.items) {
    const { data: insertedItem, error: itemErr } = await supabase
      .from("order_items")
      .insert({
        order_id: createdOrder.id,
        product_id: item.productId,
        product_name_snapshot: item.productNameSnapshot,
        food_type_snapshot: item.foodTypeSnapshot,
        unit_base_price_paise: item.unitBasePricePaise,
        customization_total_paise: item.customizationTotalPaise,
        unit_final_price_paise: item.unitFinalPricePaise,
        quantity: item.quantity,
        line_total_paise: item.lineTotalPaise,
        special_note: item.specialNote,
      })
      .select("id")
      .single();

    if (itemErr || !insertedItem) {
      throw new Error(`Failed to save order item: ${itemErr?.message}`);
    }

    if (item.customizations.length > 0) {
      const { error: custErr } = await supabase
        .from("order_item_customizations")
        .insert(
          item.customizations.map((c) => ({
            order_item_id: insertedItem.id,
            customization_type: c.customizationType,
            group_name_snapshot: c.groupNameSnapshot,
            option_name_snapshot: c.optionNameSnapshot,
            price_paise: c.pricePaise,
          }))
        );
      if (custErr) {
        throw new Error(`Failed to save item customizations: ${custErr.message}`);
      }
    }
  }

  // 8. Initial status history entry
  await supabase.from("order_status_history").insert({
    order_id: createdOrder.id,
    previous_status: null,
    new_status: "PLACED",
    note:
      params.paymentMethod === "COUNTER"
        ? "Order placed with Pay at Counter"
        : "Order created, awaiting UPI payment verification",
  });

  // 9. Create payment record (COUNTER = PENDING, UPI = gateway order + PENDING)
  let gatewayOrder = null;
  if (params.paymentMethod === "UPI") {
    const provider = getPaymentProvider();
    gatewayOrder = await provider.createGatewayOrder({
      amountPaise: pricing.totalPaise,
      currency: settings.currency || "INR",
      receipt: order_number,
      notes: {
        orderId: createdOrder.id,
        orderNumber: order_number,
        table: table.table_number,
      },
    });

    await supabase.from("payments").insert({
      order_id: createdOrder.id,
      payment_method: "UPI",
      payment_provider: gatewayOrder.provider,
      amount_paise: pricing.totalPaise,
      currency: settings.currency || "INR",
      status: "PENDING",
      gateway_order_id: gatewayOrder.gatewayOrderId,
      is_sandbox: gatewayOrder.isSandbox,
    });
  } else {
    await supabase.from("payments").insert({
      order_id: createdOrder.id,
      payment_method: "COUNTER",
      payment_provider: "counter",
      amount_paise: pricing.totalPaise,
      currency: settings.currency || "INR",
      status: "PENDING",
      is_sandbox: false,
    });
  }

  const hydratedOrder = await getOrderWithDetailsById(supabase, createdOrder.id);
  return {
    order: hydratedOrder!,
    gatewayOrder,
    deduplicated: false,
  };
}

export async function verifyAndCaptureUpiPayment(
  supabase: SupabaseClient,
  params: {
    orderId: string;
    accessToken: string;
    gatewayOrderId: string;
    gatewayPaymentId: string;
    gatewaySignature: string;
  }
) {
  const order = await getOrderByIdAndToken(
    supabase,
    params.orderId,
    params.accessToken
  );

  if (!order) {
    throw new OrderValidationError("Order not found or access denied.", 403);
  }

  if (order.payment_method !== "UPI") {
    throw new OrderValidationError(
      "This order is not configured for online UPI payment.",
      400
    );
  }

  const payment = order.payments.find(
    (p) => p.gateway_order_id === params.gatewayOrderId
  );

  if (!payment) {
    throw new OrderValidationError("Matching payment record not found.", 404);
  }

  if (payment.status === "PAID" && order.payment_status === "PAID") {
    return { order, alreadyProcessed: true };
  }

  const provider = getPaymentProvider();
  const isValid = provider.verifyPaymentSignature({
    gatewayOrderId: params.gatewayOrderId,
    gatewayPaymentId: params.gatewayPaymentId,
    gatewaySignature: params.gatewaySignature,
  });

  if (!isValid) {
    await supabase
      .from("payments")
      .update({ status: "FAILED" })
      .eq("id", payment.id)
      .eq("status", "PENDING");

    await supabase
      .from("orders")
      .update({ payment_status: "FAILED" })
      .eq("id", order.id)
      .eq("payment_status", "PENDING");

    throw new OrderValidationError(
      "Payment signature verification failed. Payment not confirmed.",
      400
    );
  }

  const nowIso = new Date().toISOString();
  await supabase
    .from("payments")
    .update({
      status: "PAID",
      gateway_payment_id: params.gatewayPaymentId,
      gateway_signature: params.gatewaySignature,
      paid_at: nowIso,
    })
    .eq("id", payment.id);

  await supabase
    .from("orders")
    .update({ payment_status: "PAID" })
    .eq("id", order.id);

  await supabase.from("payment_audit_logs").insert({
    payment_id: payment.id,
    order_id: order.id,
    previous_status: payment.status,
    new_status: "PAID",
    reason: `Verified ${provider.providerName()} UPI payment signature`,
    metadata: {
      gateway_order_id: params.gatewayOrderId,
      gateway_payment_id: params.gatewayPaymentId,
      is_sandbox: provider.isSandbox(),
    },
  });

  const updatedOrder = await getOrderWithDetailsById(supabase, order.id);
  return { order: updatedOrder!, alreadyProcessed: false };
}

export async function processPaymentWebhook(
  supabase: SupabaseClient,
  params: {
    providerName: string;
    eventId: string;
    eventType: string;
    gatewayOrderId: string;
    gatewayPaymentId?: string;
    rawBody: string;
    signatureHeader: string;
    payload: Record<string, unknown>;
  }
) {
  const provider = getPaymentProvider();
  if (!provider.verifyWebhookSignature(params.rawBody, params.signatureHeader)) {
    throw new OrderValidationError("Invalid webhook signature.", 401);
  }

  // Idempotency check via unique (provider, event_id)
  const { error: eventErr } = await supabase
    .from("payment_webhook_events")
    .insert({
      provider: params.providerName,
      event_id: params.eventId,
      event_type: params.eventType,
      gateway_order_id: params.gatewayOrderId,
      gateway_payment_id: params.gatewayPaymentId ?? null,
      payload: params.payload,
    });

  if (eventErr) {
    // PostgreSQL unique_violation 23505 -> already processed!
    if (eventErr.code === "23505") {
      return { deduplicated: true, updated: false };
    }
    throw eventErr;
  }

  const { data: payment } = await supabase
    .from("payments")
    .select("*")
    .eq("gateway_order_id", params.gatewayOrderId)
    .maybeSingle();

  if (!payment) {
    return { deduplicated: false, updated: false };
  }

  const nextStatus =
    params.eventType === "payment.captured" || params.eventType === "order.paid"
      ? "PAID"
      : params.eventType === "payment.failed"
        ? "FAILED"
        : params.eventType === "refund.processed"
          ? "REFUNDED"
          : null;

  if (!nextStatus || payment.status === nextStatus) {
    return { deduplicated: false, updated: false };
  }

  const nowIso = new Date().toISOString();
  await supabase
    .from("payments")
    .update({
      status: nextStatus,
      gateway_payment_id: params.gatewayPaymentId ?? payment.gateway_payment_id,
      paid_at: nextStatus === "PAID" ? nowIso : payment.paid_at,
      raw_gateway_payload: params.payload,
    })
    .eq("id", payment.id);

  await supabase
    .from("orders")
    .update({ payment_status: nextStatus })
    .eq("id", payment.order_id);

  await supabase.from("payment_audit_logs").insert({
    payment_id: payment.id,
    order_id: payment.order_id,
    previous_status: payment.status,
    new_status: nextStatus,
    reason: `Webhook event ${params.eventType} (${params.eventId})`,
    metadata: { event_id: params.eventId },
  });

  return { deduplicated: false, updated: true };
}

export async function updateOrderStatusAdmin(
  supabase: SupabaseClient,
  params: {
    orderId: string;
    status: OrderStatus;
    adminUserId: string;
    note?: string;
    cancellationReason?: string;
  }
) {
  const { data: existing, error } = await supabase
    .from("orders")
    .select("*")
    .eq("id", params.orderId)
    .single();

  if (error || !existing) {
    throw new OrderValidationError("Order not found.", 404);
  }

  if (existing.order_status === params.status) {
    return getOrderWithDetailsById(supabase, params.orderId);
  }

  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    order_status: params.status,
  };

  if (params.status === "PREPARING" && !existing.preparing_at) {
    patch.preparing_at = nowIso;
  } else if (params.status === "READY" && !existing.ready_at) {
    patch.ready_at = nowIso;
  } else if (params.status === "COMPLETED" && !existing.completed_at) {
    patch.completed_at = nowIso;
  } else if (params.status === "CANCELLED") {
    patch.cancelled_at = nowIso;
    patch.cancellation_reason =
      params.cancellationReason?.trim() || "Cancelled by restaurant owner";
  }

  const { error: updateErr } = await supabase
    .from("orders")
    .update(patch)
    .eq("id", params.orderId);

  if (updateErr) throw updateErr;

  await supabase.from("order_status_history").insert({
    order_id: params.orderId,
    previous_status: existing.order_status,
    new_status: params.status,
    changed_by: params.adminUserId,
    note:
      params.note?.trim() ||
      (params.status === "CANCELLED" ? String(patch.cancellation_reason) : null),
  });

  await supabase.from("admin_audit_logs").insert({
    admin_user_id: params.adminUserId,
    action: "ORDER_STATUS_UPDATED",
    entity_type: "orders",
    entity_id: params.orderId,
    details: {
      order_number: existing.order_number,
      from: existing.order_status,
      to: params.status,
    },
  });

  return getOrderWithDetailsById(supabase, params.orderId);
}

export async function markCounterPaymentPaidAdmin(
  supabase: SupabaseClient,
  params: {
    orderId: string;
    adminUserId: string;
    reason: string;
  }
) {
  const { data: order, error } = await supabase
    .from("orders")
    .select("*")
    .eq("id", params.orderId)
    .single();

  if (error || !order) {
    throw new OrderValidationError("Order not found.", 404);
  }

  if (order.payment_method !== "COUNTER") {
    throw new OrderValidationError(
      "Online UPI payments cannot be manually marked as paid without verified gateway evidence.",
      403
    );
  }

  if (order.payment_status === "PAID") {
    return getOrderWithDetailsById(supabase, params.orderId);
  }

  const { data: payment } = await supabase
    .from("payments")
    .select("*")
    .eq("order_id", params.orderId)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();

  const nowIso = new Date().toISOString();

  if (payment) {
    await supabase
      .from("payments")
      .update({ status: "PAID", paid_at: nowIso })
      .eq("id", payment.id);

    await supabase.from("payment_audit_logs").insert({
      payment_id: payment.id,
      order_id: order.id,
      previous_status: payment.status,
      new_status: "PAID",
      changed_by: params.adminUserId,
      reason: params.reason,
    });
  }

  await supabase
    .from("orders")
    .update({ payment_status: "PAID" })
    .eq("id", order.id);

  await supabase.from("admin_audit_logs").insert({
    admin_user_id: params.adminUserId,
    action: "COUNTER_PAYMENT_MARKED_PAID",
    entity_type: "orders",
    entity_id: order.id,
    details: {
      order_number: order.order_number,
      reason: params.reason,
    },
  });

  return getOrderWithDetailsById(supabase, order.id);
}

export async function closeTableSessionAdmin(
  supabase: SupabaseClient,
  params: {
    sessionId: string;
    adminUserId: string;
    forceClose?: boolean;
    closeNote?: string;
  }
) {
  const { data: session, error } = await supabase
    .from("table_sessions")
    .select("*")
    .eq("id", params.sessionId)
    .single();

  if (error || !session) {
    throw new OrderValidationError("Table session not found.", 404);
  }

  if (session.status === "CLOSED") {
    return session;
  }

  const { data: sessionOrders } = await supabase
    .from("orders")
    .select("id, order_number, order_status, payment_status, total_paise")
    .eq("table_session_id", params.sessionId);

  const unpaidOrders = (sessionOrders ?? []).filter(
    (o) => o.order_status !== "CANCELLED" && o.payment_status === "PENDING"
  );

  if (unpaidOrders.length > 0 && !params.forceClose) {
    const outstandingPaise = unpaidOrders.reduce(
      (sum, o) => sum + o.total_paise,
      0
    );
    throw new OrderValidationError(
      `Cannot close table session: ${unpaidOrders.length} order(s) still have pending payments (₹${(outstandingPaise / 100).toFixed(2)}). Collect payments or use authorized force-close.`,
      409
    );
  }

  const { data: updated, error: updateErr } = await supabase
    .from("table_sessions")
    .update({
      status: "CLOSED",
      closed_at: new Date().toISOString(),
      closed_by: params.adminUserId,
      force_closed: Boolean(unpaidOrders.length > 0 && params.forceClose),
      close_note: params.closeNote?.trim() || null,
    })
    .eq("id", params.sessionId)
    .select("*")
    .single();

  if (updateErr) throw updateErr;

  await supabase.from("admin_audit_logs").insert({
    admin_user_id: params.adminUserId,
    action: params.forceClose
      ? "TABLE_SESSION_FORCE_CLOSED"
      : "TABLE_SESSION_CLOSED",
    entity_type: "table_sessions",
    entity_id: params.sessionId,
    details: {
      unpaid_count: unpaidOrders.length,
      close_note: params.closeNote ?? null,
    },
  });

  return updated;
}
