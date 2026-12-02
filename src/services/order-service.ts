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

export const ALLOWED_ORDER_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ["PREPARING", "READY", "COMPLETED", "CANCELLED"],
  PREPARING: ["READY", "COMPLETED", "CANCELLED"],
  READY: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

async function broadcastOrderLiveUpdate(
  supabase: SupabaseClient,
  publicAccessToken: string,
  payload: { orderId: string; orderStatus: string; paymentStatus: string }
) {
  try {
    const channelFn = (
      supabase as unknown as {
        channel?: (name: string) => {
          httpSend?: (event: string, data: unknown) => Promise<unknown>;
        };
      }
    ).channel;
    if (typeof channelFn === "function") {
      const ch = channelFn.call(supabase, `tracking:${publicAccessToken}`);
      if (ch && typeof ch.httpSend === "function") {
        await ch.httpSend("order_updated", {
          ...payload,
          updatedAt: new Date().toISOString(),
        });
      }
    }
  } catch {
    // Non-fatal: customer tracking also polls safely & refetches on reconnect
  }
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

  const [productsRes, groupsRes, optionsRes, addonsRes, activeCatsRes] =
    await Promise.all([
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
      onlyActive
        ? supabase.from("menu_categories").select("id").eq("is_active", true)
        : Promise.resolve({ data: null, error: null }),
    ]);

  if (productsRes.error) throw productsRes.error;

  const activeCategoryIds = activeCatsRes.data
    ? new Set((activeCatsRes.data as Array<{ id: string }>).map((c) => c.id))
    : null;

  const optionsByGroup = new Map<string, ProductCustomizationOption[]>();
  for (const opt of (optionsRes.data ?? []) as ProductCustomizationOption[]) {
    const list = optionsByGroup.get(opt.group_id) ?? [];
    list.push(opt);
    optionsByGroup.set(opt.group_id, list);
  }

  const groupsByProduct = new Map<string, ProductCustomizationGroup[]>();
  for (const grp of (groupsRes.data ?? []) as Omit<
    ProductCustomizationGroup,
    "options"
  >[]) {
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

  return ((productsRes.data ?? []) as MenuProduct[])
    .filter((prod) =>
      activeCategoryIds ? activeCategoryIds.has(prod.category_id) : true
    )
    .map((prod) => ({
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

/**
 * Batched hydration helper eliminating N+1 queries across admin orders & dashboard.
 */
export async function hydrateOrdersList(
  supabase: SupabaseClient,
  orderRows: Array<Record<string, unknown>>
): Promise<OrderWithDetails[]> {
  if (orderRows.length === 0) return [];
  const orderIds = orderRows.map((o) => String(o.id));

  const [itemsRes, historyRes, paymentsRes, feedbackRes] = await Promise.all([
    supabase
      .from("order_items")
      .select("*")
      .in("order_id", orderIds)
      .order("created_at", { ascending: true }),
    supabase
      .from("order_status_history")
      .select("*")
      .in("order_id", orderIds)
      .order("changed_at", { ascending: true }),
    supabase
      .from("payments")
      .select("*")
      .in("order_id", orderIds)
      .order("created_at", { ascending: false }),
    supabase.from("customer_feedback").select("*").in("order_id", orderIds),
  ]);

  const itemIds = (itemsRes.data ?? []).map((i: { id: string }) => i.id);
  const custByItem = new Map<
    string,
    OrderWithDetails["items"][number]["customizations"]
  >();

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

  const itemsByOrder = new Map<string, OrderWithDetails["items"]>();
  for (const item of itemsRes.data ?? []) {
    const list = itemsByOrder.get(item.order_id) ?? [];
    list.push({
      ...item,
      customizations: custByItem.get(item.id) ?? [],
    });
    itemsByOrder.set(item.order_id, list);
  }

  const historyByOrder = new Map<string, OrderWithDetails["status_history"]>();
  for (const h of historyRes.data ?? []) {
    const list = historyByOrder.get(h.order_id) ?? [];
    list.push(h);
    historyByOrder.set(h.order_id, list);
  }

  const paymentsByOrder = new Map<string, OrderWithDetails["payments"]>();
  for (const p of paymentsRes.data ?? []) {
    const list = paymentsByOrder.get(p.order_id) ?? [];
    list.push(p);
    paymentsByOrder.set(p.order_id, list);
  }

  const feedbackByOrder = new Map<string, OrderWithDetails["feedback"]>();
  for (const fb of feedbackRes.data ?? []) {
    feedbackByOrder.set(fb.order_id, fb);
  }

  return orderRows.map((row) => {
    const id = String(row.id);
    return {
      ...row,
      items: itemsByOrder.get(id) ?? [],
      status_history: historyByOrder.get(id) ?? [],
      payments: paymentsByOrder.get(id) ?? [],
      feedback: feedbackByOrder.get(id) ?? null,
    } as OrderWithDetails;
  });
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
  const [hydrated] = await hydrateOrdersList(supabase, [orderRow]);
  return hydrated ?? null;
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

function buildGatewayOrderResponse(
  order: OrderWithDetails,
  providerKeyId?: string
) {
  const existingPayment = order.payments[0];
  if (order.payment_method !== "UPI" || !existingPayment) return null;
  return {
    provider: existingPayment.payment_provider,
    gatewayOrderId: existingPayment.gateway_order_id ?? "",
    amountPaise: existingPayment.amount_paise,
    currency: existingPayment.currency,
    keyId:
      providerKeyId ||
      process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
      "rzp_sandbox_local",
    isSandbox: existingPayment.is_sandbox,
  };
}

export async function placeOrder(
  supabase: SupabaseClient,
  params: PlaceOrderParams
) {
  // 1. Fast-path idempotency check
  const { data: existingOrder } = await supabase
    .from("orders")
    .select("id")
    .eq("idempotency_key", params.idempotencyKey)
    .maybeSingle();

  if (existingOrder) {
    const hydrated = await getOrderWithDetailsById(supabase, existingOrder.id);
    if (hydrated) {
      return {
        order: hydrated,
        gatewayOrder: buildGatewayOrderResponse(hydrated),
        deduplicated: true,
      };
    }
  }

  // 2. Validate active table, ordering enabled & business hours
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

  // 3. Load authoritative active catalog & recalculate prices on server
  const [allProducts, activeCatsRes] = await Promise.all([
    loadProductsWithCustomizations(supabase, false),
    supabase.from("menu_categories").select("id").eq("is_active", true),
  ]);
  const activeCatIds = new Set(
    ((activeCatsRes.data ?? []) as Array<{ id: string }>).map((c) => c.id)
  );

  const productsById = new Map<string, MenuProduct>();
  for (const p of allProducts) {
    // Reject ordering products whose category was disabled
    const effective =
      activeCatIds.size > 0 && !activeCatIds.has(p.category_id)
        ? { ...p, is_available: false }
        : p;
    productsById.set(p.id, effective);
  }

  const pricing = calculateAuthoritativeOrderTotals({
    requestedItems: params.items,
    productsById,
    gstPercentage: Number(settings.gst_percentage),
    taxInclusive: settings.tax_inclusive,
  });

  const publicAccessToken = generatePublicAccessToken();
  const provider =
    params.paymentMethod === "UPI" ? getPaymentProvider() : null;

  // 4. Execute atomic PostgreSQL transaction via create_order_tx RPC
  const { data: txRows, error: txErr } = await supabase.rpc(
    "create_order_tx",
    {
      p_table_id: table.id,
      p_table_number_snapshot: table.table_number,
      p_customer_phone: params.customerPhone,
      p_idempotency_key: params.idempotencyKey,
      p_special_instructions: params.specialInstructions?.trim() || null,
      p_payment_method: params.paymentMethod,
      p_subtotal_paise: pricing.subtotalPaise,
      p_discount_paise: pricing.discountPaise,
      p_tax_paise: pricing.taxPaise,
      p_gst_percentage: Number(settings.gst_percentage),
      p_tax_inclusive: settings.tax_inclusive,
      p_total_paise: pricing.totalPaise,
      p_estimated_prep_minutes: settings.default_prep_time_minutes,
      p_order_prefix: settings.order_prefix || "PV",
      p_invoice_prefix: settings.invoice_prefix || "INV-PV",
      p_public_access_token: publicAccessToken,
      p_payment_provider: provider ? provider.providerName() : "counter",
      p_gateway_order_id: null,
      p_is_sandbox: provider ? provider.isSandbox() : false,
      p_currency: settings.currency || "INR",
      p_items: pricing.items,
    }
  );

  if (txErr || !txRows || txRows.length === 0) {
    throw new Error(
      `Failed to create order atomically: ${txErr?.message || "Unknown RPC error"}`
    );
  }

  const { order_id: createdOrderId, deduplicated } = txRows[0] as {
    order_id: string;
    deduplicated: boolean;
  };

  let hydratedOrder = await getOrderWithDetailsById(supabase, createdOrderId);
  if (!hydratedOrder) {
    throw new Error("Order created but could not be hydrated.");
  }

  if (deduplicated) {
    return {
      order: hydratedOrder,
      gatewayOrder: buildGatewayOrderResponse(hydratedOrder),
      deduplicated: true,
    };
  }

  // 5. For UPI orders, initialize gateway order and attach gateway_order_id
  let gatewayOrder = null;
  if (params.paymentMethod === "UPI" && provider) {
    try {
      gatewayOrder = await provider.createGatewayOrder({
        amountPaise: pricing.totalPaise,
        currency: settings.currency || "INR",
        receipt: hydratedOrder.order_number,
        notes: {
          orderId: hydratedOrder.id,
          orderNumber: hydratedOrder.order_number,
          table: table.table_number,
        },
      });

      const pendingPayment = hydratedOrder.payments[0];
      if (pendingPayment) {
        const { error: payUpdErr } = await supabase
          .from("payments")
          .update({ gateway_order_id: gatewayOrder.gatewayOrderId })
          .eq("id", pendingPayment.id);

        if (payUpdErr) throw payUpdErr;
      }

      hydratedOrder =
        (await getOrderWithDetailsById(supabase, hydratedOrder.id)) ??
        hydratedOrder;
    } catch (gwErr) {
      // Mark payment FAILED if gateway order creation fails so customer can retry or switch to Counter
      await supabase
        .from("payments")
        .update({ status: "FAILED" })
        .eq("order_id", hydratedOrder.id);
      await supabase
        .from("orders")
        .update({ payment_status: "FAILED" })
        .eq("id", hydratedOrder.id);
      throw gwErr;
    }
  }

  return {
    order: hydratedOrder,
    gatewayOrder,
    deduplicated: false,
  };
}

/**
 * Allows customer with a valid public_access_token to retry a failed/pending UPI payment
 * or switch an unpaid UPI order to Pay at Counter without creating a duplicate order.
 */
export async function retryOrSwitchOrderPayment(
  supabase: SupabaseClient,
  params: {
    orderId: string;
    accessToken: string;
    paymentMethod: "UPI" | "COUNTER";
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

  if (order.order_status === "CANCELLED") {
    throw new OrderValidationError("Cancelled orders cannot be paid.", 409);
  }

  if (order.payment_status === "PAID") {
    return {
      order,
      gatewayOrder: null,
      alreadyPaid: true,
    };
  }

  if (params.paymentMethod === "COUNTER") {
    const { error: ordErr } = await supabase
      .from("orders")
      .update({ payment_method: "COUNTER", payment_status: "PENDING" })
      .eq("id", order.id);
    if (ordErr) throw ordErr;

    const { error: payErr } = await supabase.from("payments").insert({
      order_id: order.id,
      payment_method: "COUNTER",
      payment_provider: "counter",
      amount_paise: order.total_paise,
      currency: "INR",
      status: "PENDING",
      is_sandbox: false,
    });
    if (payErr) throw payErr;

    const updated = await getOrderWithDetailsById(supabase, order.id);
    await broadcastOrderLiveUpdate(supabase, order.public_access_token, {
      orderId: order.id,
      orderStatus: updated?.order_status ?? order.order_status,
      paymentStatus: "PENDING",
    });

    return { order: updated!, gatewayOrder: null, alreadyPaid: false };
  }

  // Create fresh UPI gateway order on the same order
  const provider = getPaymentProvider();
  const gatewayOrder = await provider.createGatewayOrder({
    amountPaise: order.total_paise,
    currency: "INR",
    receipt: `${order.order_number}-R${order.payments.length + 1}`,
    notes: {
      orderId: order.id,
      orderNumber: order.order_number,
      table: order.table_number_snapshot,
    },
  });

  const { error: ordErr } = await supabase
    .from("orders")
    .update({ payment_method: "UPI", payment_status: "PENDING" })
    .eq("id", order.id);
  if (ordErr) throw ordErr;

  const { error: payErr } = await supabase.from("payments").insert({
    order_id: order.id,
    payment_method: "UPI",
    payment_provider: gatewayOrder.provider,
    amount_paise: order.total_paise,
    currency: gatewayOrder.currency,
    status: "PENDING",
    gateway_order_id: gatewayOrder.gatewayOrderId,
    is_sandbox: gatewayOrder.isSandbox,
  });
  if (payErr) throw payErr;

  const updated = await getOrderWithDetailsById(supabase, order.id);
  return { order: updated!, gatewayOrder, alreadyPaid: false };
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
    const { error: failPayErr } = await supabase
      .from("payments")
      .update({ status: "FAILED" })
      .eq("id", payment.id)
      .eq("status", "PENDING");
    if (failPayErr) throw failPayErr;

    const { error: failOrdErr } = await supabase
      .from("orders")
      .update({ payment_status: "FAILED" })
      .eq("id", order.id)
      .eq("payment_status", "PENDING");
    if (failOrdErr) throw failOrdErr;

    throw new OrderValidationError(
      "Payment signature verification failed. Payment not confirmed.",
      400
    );
  }

  const nowIso = new Date().toISOString();
  const { error: updPayErr } = await supabase
    .from("payments")
    .update({
      status: "PAID",
      gateway_payment_id: params.gatewayPaymentId,
      gateway_signature: params.gatewaySignature,
      paid_at: nowIso,
    })
    .eq("id", payment.id);
  if (updPayErr) throw updPayErr;

  const { error: updOrdErr } = await supabase
    .from("orders")
    .update({ payment_status: "PAID" })
    .eq("id", order.id);
  if (updOrdErr) throw updOrdErr;

  const { error: auditErr } = await supabase.from("payment_audit_logs").insert({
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
  if (auditErr) throw auditErr;

  const updatedOrder = await getOrderWithDetailsById(supabase, order.id);
  await broadcastOrderLiveUpdate(supabase, order.public_access_token, {
    orderId: order.id,
    orderStatus: updatedOrder?.order_status ?? order.order_status,
    paymentStatus: "PAID",
  });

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
    amountPaise?: number;
    currency?: string;
    rawBody: string;
    signatureHeader: string;
    skipSignatureCheck?: boolean;
    payload: Record<string, unknown>;
  }
) {
  if (!params.skipSignatureCheck) {
    const provider = getPaymentProvider();
    if (!provider.verifyWebhookSignature(params.rawBody, params.signatureHeader)) {
      throw new OrderValidationError("Invalid webhook signature.", 401);
    }
  }

  const { data: txRows, error: txErr } = await supabase.rpc(
    "process_payment_webhook_tx",
    {
      p_provider: params.providerName,
      p_event_id: params.eventId,
      p_event_type: params.eventType,
      p_gateway_order_id: params.gatewayOrderId,
      p_gateway_payment_id: params.gatewayPaymentId ?? "",
      p_amount_paise: params.amountPaise ?? null,
      p_currency: params.currency ?? "INR",
      p_payload: params.payload,
    }
  );

  if (txErr || !txRows || txRows.length === 0) {
    throw new Error(
      `Webhook transaction failed: ${txErr?.message || "Unknown RPC error"}`
    );
  }

  const row = txRows[0] as {
    deduplicated: boolean;
    updated: boolean;
    order_id: string | null;
    amount_mismatch: boolean;
  };

  if (row.updated && row.order_id) {
    const { data: ord } = await supabase
      .from("orders")
      .select("public_access_token, order_status, payment_status")
      .eq("id", row.order_id)
      .maybeSingle();

    if (ord) {
      await broadcastOrderLiveUpdate(supabase, ord.public_access_token, {
        orderId: row.order_id,
        orderStatus: ord.order_status,
        paymentStatus: ord.payment_status,
      });
    }
  }

  return {
    deduplicated: row.deduplicated,
    updated: row.updated,
    amountMismatch: row.amount_mismatch,
  };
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

  const currentStatus = existing.order_status as OrderStatus;
  if (currentStatus === params.status) {
    return getOrderWithDetailsById(supabase, params.orderId);
  }

  const allowedNext = ALLOWED_ORDER_STATUS_TRANSITIONS[currentStatus] ?? [];
  if (!allowedNext.includes(params.status)) {
    throw new OrderValidationError(
      `Invalid status transition from "${currentStatus}" to "${params.status}".`,
      409
    );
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

  const { error: histErr } = await supabase.from("order_status_history").insert({
    order_id: params.orderId,
    previous_status: currentStatus,
    new_status: params.status,
    changed_by: params.adminUserId,
    note:
      params.note?.trim() ||
      (params.status === "CANCELLED" ? String(patch.cancellation_reason) : null),
  });
  if (histErr) throw histErr;

  const { error: auditErr } = await supabase.from("admin_audit_logs").insert({
    admin_user_id: params.adminUserId,
    action: "ORDER_STATUS_UPDATED",
    entity_type: "orders",
    entity_id: params.orderId,
    details: {
      order_number: existing.order_number,
      from: currentStatus,
      to: params.status,
    },
  });
  if (auditErr) throw auditErr;

  await broadcastOrderLiveUpdate(supabase, existing.public_access_token, {
    orderId: params.orderId,
    orderStatus: params.status,
    paymentStatus: existing.payment_status,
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
    const { error: payUpdErr } = await supabase
      .from("payments")
      .update({ status: "PAID", paid_at: nowIso })
      .eq("id", payment.id);
    if (payUpdErr) throw payUpdErr;

    const { error: pAuditErr } = await supabase
      .from("payment_audit_logs")
      .insert({
        payment_id: payment.id,
        order_id: order.id,
        previous_status: payment.status,
        new_status: "PAID",
        changed_by: params.adminUserId,
        reason: params.reason,
      });
    if (pAuditErr) throw pAuditErr;
  }

  const { error: ordUpdErr } = await supabase
    .from("orders")
    .update({ payment_status: "PAID" })
    .eq("id", order.id);
  if (ordUpdErr) throw ordUpdErr;

  const { error: adminAuditErr } = await supabase
    .from("admin_audit_logs")
    .insert({
      admin_user_id: params.adminUserId,
      action: "COUNTER_PAYMENT_MARKED_PAID",
      entity_type: "orders",
      entity_id: order.id,
      details: {
        order_number: order.order_number,
        reason: params.reason,
      },
    });
  if (adminAuditErr) throw adminAuditErr;

  await broadcastOrderLiveUpdate(supabase, order.public_access_token, {
    orderId: order.id,
    orderStatus: order.order_status,
    paymentStatus: "PAID",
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

  const { data: sessionOrders, error: sessOrdErr } = await supabase
    .from("orders")
    .select("id, order_number, order_status, payment_status, total_paise")
    .eq("table_session_id", params.sessionId);
  if (sessOrdErr) throw sessOrdErr;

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

  const { error: auditErr } = await supabase.from("admin_audit_logs").insert({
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
  if (auditErr) throw auditErr;

  return updated;
}
