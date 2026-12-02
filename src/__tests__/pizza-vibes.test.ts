import { describe, expect, it } from "vitest";
import { generateInvoicePdfBytes } from "@/lib/billing/pdf";
import { getPaymentProvider, RazorpayProvider, SandboxPaymentProvider } from "@/lib/payments";
import { buildTableMenuUrl, generateQrDataUrl, generateQrSvgString } from "@/lib/qr";
import { generatePublicAccessToken, generateTableQrToken, hmacSha256Hex } from "@/lib/security/tokens";
import {
  calculateTaxBreakdown,
  getBusinessUtcBounds,
  isWithinBusinessHours,
  normalizeIndianPhone,
} from "@/lib/utils";
import { createOrderSchema, feedbackSchema } from "@/lib/validations/schemas";
import { buildWhatsAppBillShareUrl } from "@/lib/whatsapp";
import { buildReportCsv, computeAnalyticsReport } from "@/services/analytics-service";
import {
  calculateAuthoritativeOrderTotals,
  OrderValidationError,
} from "@/services/order-pricing";
import {
  closeTableSessionAdmin,
  getOrderByIdAndToken,
  loadProductsWithCustomizations,
  markCounterPaymentPaidAdmin,
  placeOrder,
  processPaymentWebhook,
  retryOrSwitchOrderPayment,
  updateOrderStatusAdmin,
  verifyAndCaptureUpiPayment,
} from "@/services/order-service";
import type { MenuProduct, OrderWithDetails, RestaurantSettings } from "@/types/database";

// =============================================================================
// Minimal stateful in-memory Supabase double supporting Phase 1-4 RPCs
// =============================================================================
function createInMemorySupabase() {
  let seqOrder = 1001;
  let seqInv = 1001;
  let uuidCounter = 1;
  const nextUuid = () =>
    `00000000-0000-4000-8000-${String(uuidCounter++).padStart(12, "0")}`;

  const db = {
    restaurant_settings: [
      {
        id: 1,
        restaurant_name: "The Pizza Vibes",
        logo_url: null,
        address: "Shop 12, MG Road, Bengaluru",
        phone: "+91 98765 43210",
        whatsapp_number: "919876543210",
        gstin: "29ABCDE1234F1Z5",
        gst_percentage: 5,
        tax_inclusive: false,
        google_review_url: "https://g.page/r/the-pizza-vibes/review",
        default_prep_time_minutes: 20,
        opening_time: "00:00",
        closing_time: "23:59",
        ordering_enabled: true,
        currency: "INR",
        timezone: "Asia/Kolkata",
        invoice_prefix: "INV-PV",
        order_prefix: "PV",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ],
    restaurant_tables: [
      {
        id: "10000000-0000-4000-8000-000000000001",
        table_number: "Table 01",
        display_name: "Window Booth 01",
        capacity: 4,
        qr_token: "TBL01-PV8K3M9X4R",
        is_active: true,
      },
    ],
    table_sessions: [] as Record<string, unknown>[],
    menu_categories: [
      {
        id: "30000000-0000-4000-8000-000000000001",
        name: "Pizzas",
        slug: "pizzas",
        is_active: true,
        display_order: 1,
      },
      {
        id: "30000000-0000-4000-8000-000000000002",
        name: "Hidden Category",
        slug: "hidden",
        is_active: false,
        display_order: 2,
      },
    ] as Record<string, unknown>[],
    menu_products: [
      {
        id: "20000000-0000-4000-8000-000000000001",
        category_id: "30000000-0000-4000-8000-000000000001",
        name: "Farmhouse Pizza",
        slug: "farmhouse-pizza",
        description: "Loaded veggies",
        image_url: null,
        base_price_paise: 32900,
        food_type: "VEG",
        is_available: true,
        is_in_stock: true,
        is_bestseller: true,
        is_new: false,
        display_order: 1,
        is_demo: true,
      },
      {
        id: "20000000-0000-4000-8000-000000000002",
        category_id: "30000000-0000-4000-8000-000000000002",
        name: "Hidden Dish",
        slug: "hidden-dish",
        description: "In inactive category",
        image_url: null,
        base_price_paise: 14900,
        food_type: "VEG",
        is_available: true,
        is_in_stock: true,
        is_bestseller: false,
        is_new: false,
        display_order: 2,
        is_demo: true,
      },
    ] as Record<string, unknown>[],
    product_customization_groups: [
      {
        id: "40000000-0000-4000-8000-000000000001",
        product_id: "20000000-0000-4000-8000-000000000001",
        name: "Size",
        selection_type: "SINGLE",
        is_required: true,
        min_selections: 1,
        max_selections: 1,
        display_order: 1,
      },
    ],
    product_customization_options: [
      {
        id: "50000000-0000-4000-8000-000000000001",
        group_id: "40000000-0000-4000-8000-000000000001",
        name: "Large (12\")",
        price_delta_paise: 22000,
        is_default: false,
        is_available: true,
        display_order: 1,
      },
    ],
    product_addons: [
      {
        id: "60000000-0000-4000-8000-000000000001",
        product_id: "20000000-0000-4000-8000-000000000001",
        name: "Extra Mozzarella",
        price_paise: 5500,
        is_available: true,
        display_order: 1,
      },
    ],
    orders: [] as Record<string, unknown>[],
    order_items: [] as Record<string, unknown>[],
    order_item_customizations: [] as Record<string, unknown>[],
    order_status_history: [] as Record<string, unknown>[],
    payments: [] as Record<string, unknown>[],
    payment_webhook_events: [] as Record<string, unknown>[],
    payment_audit_logs: [] as Record<string, unknown>[],
    customer_feedback: [] as Record<string, unknown>[],
    admin_audit_logs: [] as Record<string, unknown>[],
  };

  function makeQuery(tableName: keyof typeof db) {
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let pendingInsert: Record<string, unknown>[] | null = null;
    let pendingUpdate: Record<string, unknown> | null = null;
    let limitCount: number | null = null;

    const executeSelect = () => {
      let rows = [...(db[tableName] as Record<string, unknown>[])];
      for (const f of filters) rows = rows.filter(f);
      if (limitCount !== null) rows = rows.slice(0, limitCount);
      return rows;
    };

    const builder: Record<string, unknown> = {
      select() {
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      gte(col: string, val: unknown) {
        filters.push((r) => String(r[col] ?? "") >= String(val));
        return builder;
      },
      lte(col: string, val: unknown) {
        filters.push((r) => String(r[col] ?? "") <= String(val));
        return builder;
      },
      in(col: string, vals: unknown[]) {
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      order() {
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      insert(payload: Record<string, unknown> | Record<string, unknown>[]) {
        const arr = Array.isArray(payload) ? payload : [payload];
        const inserted = arr.map((item) => {
          const rec = {
            id: item.id ?? nextUuid(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            placed_at: item.placed_at ?? new Date().toISOString(),
            changed_at: item.changed_at ?? new Date().toISOString(),
            ...item,
          };
          (db[tableName] as Record<string, unknown>[]).push(rec);
          return rec;
        });
        pendingInsert = inserted;
        return builder;
      },
      update(patch: Record<string, unknown>) {
        pendingUpdate = patch;
        return builder;
      },
      async single() {
        if (pendingInsert) {
          return { data: pendingInsert[0] ?? null, error: null };
        }
        if (pendingUpdate) {
          const rows = executeSelect();
          for (const r of rows) Object.assign(r, pendingUpdate);
          return { data: rows[0] ?? null, error: null };
        }
        const rows = executeSelect();
        return {
          data: rows[0] ?? null,
          error: rows[0] ? null : { message: "Not found" },
        };
      },
      async maybeSingle() {
        const rows = executeSelect();
        return { data: rows[0] ?? null, error: null };
      },
      then(resolve: (res: { data: unknown; error: null }) => void) {
        if (pendingInsert) {
          resolve({ data: pendingInsert, error: null });
          return;
        }
        if (pendingUpdate) {
          const rows = executeSelect();
          for (const r of rows) Object.assign(r, pendingUpdate);
          resolve({ data: rows, error: null });
          return;
        }
        resolve({ data: executeSelect(), error: null });
      },
    };
    return builder;
  }

  const client = {
    from: (table: keyof typeof db) => makeQuery(table),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (fn === "create_order_tx") {
        const existing = db.orders.find(
          (o) => o.idempotency_key === args.p_idempotency_key
        );
        if (existing) {
          return {
            data: [{ order_id: existing.id, deduplicated: true }],
            error: null,
          };
        }

        let session = db.table_sessions.find(
          (s) => s.table_id === args.p_table_id && s.status === "OPEN"
        );
        if (!session) {
          session = {
            id: nextUuid(),
            table_id: args.p_table_id,
            status: "OPEN",
            opened_at: new Date().toISOString(),
          };
          db.table_sessions.push(session);
        }

        const orderId = nextUuid();
        const orderRow = {
          id: orderId,
          order_number: `${args.p_order_prefix}-${seqOrder++}`,
          invoice_number: `${args.p_invoice_prefix}-${seqInv++}`,
          public_access_token: args.p_public_access_token,
          table_id: args.p_table_id,
          table_number_snapshot: args.p_table_number_snapshot,
          table_session_id: session.id,
          customer_phone: args.p_customer_phone,
          idempotency_key: args.p_idempotency_key,
          special_instructions: args.p_special_instructions,
          order_status: "PLACED",
          payment_method: args.p_payment_method,
          payment_status: "PENDING",
          subtotal_paise: args.p_subtotal_paise,
          discount_paise: args.p_discount_paise,
          tax_paise: args.p_tax_paise,
          gst_percentage_snapshot: args.p_gst_percentage,
          tax_inclusive_snapshot: args.p_tax_inclusive,
          total_paise: args.p_total_paise,
          estimated_prep_minutes: args.p_estimated_prep_minutes,
          placed_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        db.orders.push(orderRow);

        const items = (args.p_items as Array<Record<string, unknown>>) ?? [];
        for (const it of items) {
          const itemId = nextUuid();
          db.order_items.push({
            id: itemId,
            order_id: orderId,
            product_id: it.productId,
            product_name_snapshot: it.productNameSnapshot,
            food_type_snapshot: it.foodTypeSnapshot,
            unit_base_price_paise: it.unitBasePricePaise,
            customization_total_paise: it.customizationTotalPaise,
            unit_final_price_paise: it.unitFinalPricePaise,
            quantity: it.quantity,
            line_total_paise: it.lineTotalPaise,
            special_note: it.specialNote ?? null,
          });
          for (const c of (it.customizations as Array<Record<string, unknown>>) ?? []) {
            db.order_item_customizations.push({
              id: nextUuid(),
              order_item_id: itemId,
              customization_type: c.customizationType,
              group_name_snapshot: c.groupNameSnapshot,
              option_name_snapshot: c.optionNameSnapshot,
              price_paise: c.pricePaise,
            });
          }
        }

        db.order_status_history.push({
          id: nextUuid(),
          order_id: orderId,
          previous_status: null,
          new_status: "PLACED",
          changed_at: new Date().toISOString(),
        });

        db.payments.push({
          id: nextUuid(),
          order_id: orderId,
          payment_method: args.p_payment_method,
          payment_provider: args.p_payment_provider,
          amount_paise: args.p_total_paise,
          currency: args.p_currency,
          status: "PENDING",
          gateway_order_id: args.p_gateway_order_id,
          is_sandbox: args.p_is_sandbox,
          created_at: new Date().toISOString(),
        });

        return {
          data: [{ order_id: orderId, deduplicated: false }],
          error: null,
        };
      }

      if (fn === "process_payment_webhook_tx") {
        const dup = db.payment_webhook_events.some(
          (e) =>
            e.provider === args.p_provider && e.event_id === args.p_event_id
        );
        if (dup) {
          return {
            data: [
              {
                deduplicated: true,
                updated: false,
                order_id: null,
                amount_mismatch: false,
              },
            ],
            error: null,
          };
        }

        db.payment_webhook_events.push({
          id: nextUuid(),
          provider: args.p_provider,
          event_id: args.p_event_id,
          event_type: args.p_event_type,
        });

        const payment = args.p_gateway_order_id
          ? db.payments.find(
              (p) => p.gateway_order_id === args.p_gateway_order_id
            )
          : db.payments.find(
              (p) => p.gateway_payment_id === args.p_gateway_payment_id
            );

        if (!payment) {
          return {
            data: [
              {
                deduplicated: false,
                updated: false,
                order_id: null,
                amount_mismatch: false,
              },
            ],
            error: null,
          };
        }

        let nextStatus: string | null = null;
        if (
          args.p_event_type === "payment.captured" ||
          args.p_event_type === "order.paid"
        ) {
          nextStatus = "PAID";
        } else if (args.p_event_type === "payment.failed") {
          nextStatus = "FAILED";
        } else if (args.p_event_type === "refund.processed") {
          nextStatus = "REFUNDED";
        }

        if (!nextStatus || payment.status === nextStatus) {
          return {
            data: [
              {
                deduplicated: false,
                updated: false,
                order_id: payment.order_id,
                amount_mismatch: false,
              },
            ],
            error: null,
          };
        }

        if (
          nextStatus === "PAID" &&
          typeof args.p_amount_paise === "number" &&
          args.p_amount_paise !== payment.amount_paise
        ) {
          return {
            data: [
              {
                deduplicated: false,
                updated: false,
                order_id: payment.order_id,
                amount_mismatch: true,
              },
            ],
            error: null,
          };
        }

        if (
          nextStatus === "REFUNDED" &&
          typeof args.p_amount_paise === "number" &&
          args.p_amount_paise < Number(payment.amount_paise)
        ) {
          nextStatus = "PARTIALLY_REFUNDED";
        }

        payment.status = nextStatus;
        if (args.p_gateway_payment_id) {
          payment.gateway_payment_id = args.p_gateway_payment_id;
        }
        const ord = db.orders.find((o) => o.id === payment.order_id);
        if (ord) ord.payment_status = nextStatus;

        return {
          data: [
            {
              deduplicated: false,
              updated: true,
              order_id: payment.order_id,
              amount_mismatch: false,
            },
          ],
          error: null,
        };
      }

      return { data: null, error: { message: "Unknown RPC" } };
    },
  };

  return { client: client as never, db };
}

describe("The Pizza Vibes — Validation, Pricing & Security", () => {
  it("validates and normalizes Indian mobile numbers cleanly", () => {
    expect(normalizeIndianPhone("9876543210")).toBe("+919876543210");
    expect(normalizeIndianPhone("+91 98765 43210")).toBe("+919876543210");
    expect(normalizeIndianPhone("09876543210")).toBe("+919876543210");
    expect(normalizeIndianPhone("1234567890")).toBeNull();
    expect(normalizeIndianPhone("98765")).toBeNull();
  });

  it("rejects invalid order payloads and out-of-range feedback ratings", () => {
    const badOrder = createOrderSchema.safeParse({
      tableCode: "TBL01",
      customerPhone: "12345",
      paymentMethod: "UPI",
      idempotencyKey: "idem_12345678",
      items: [],
    });
    expect(badOrder.success).toBe(false);

    const badFeedback = feedbackSchema.safeParse({
      accessToken: "token_1234567890123456",
      foodRating: 6,
      serviceRating: 5,
      overallRating: 5,
    });
    expect(badFeedback.success).toBe(false);
  });

  it("recalculates prices server-side and rejects out-of-stock products (TEST 8)", () => {
    const product: MenuProduct = {
      id: "p1",
      category_id: "c1",
      name: "Farmhouse Pizza",
      slug: "farmhouse-pizza",
      description: "",
      image_url: null,
      base_price_paise: 32900,
      food_type: "VEG",
      is_available: true,
      is_in_stock: true,
      is_bestseller: true,
      is_new: false,
      display_order: 1,
      is_demo: true,
      created_at: "",
      updated_at: "",
      customization_groups: [
        {
          id: "g1",
          product_id: "p1",
          name: "Size",
          selection_type: "SINGLE",
          is_required: true,
          min_selections: 1,
          max_selections: 1,
          display_order: 1,
          options: [
            {
              id: "o1",
              group_id: "g1",
              name: "Large",
              price_delta_paise: 22000,
              is_default: false,
              is_available: true,
              display_order: 1,
            },
          ],
        },
      ],
      addons: [
        {
          id: "a1",
          product_id: "p1",
          name: "Extra Cheese",
          price_paise: 5500,
          is_available: true,
          display_order: 1,
        },
      ],
    };

    const map = new Map<string, MenuProduct>([["p1", product]]);
    const priced = calculateAuthoritativeOrderTotals({
      requestedItems: [
        {
          productId: "p1",
          quantity: 2,
          selectedOptionIds: ["o1"],
          selectedAddonIds: ["a1"],
        },
      ],
      productsById: map,
      gstPercentage: 5,
      taxInclusive: false,
    });

    expect(priced.subtotalPaise).toBe(120800);
    expect(priced.taxPaise).toBe(6040);
    expect(priced.totalPaise).toBe(126840);

    map.set("p2", { ...product, id: "p2", name: "Cold Coffee", is_in_stock: false });
    expect(() =>
      calculateAuthoritativeOrderTotals({
        requestedItems: [
          {
            productId: "p2",
            quantity: 1,
            selectedOptionIds: [],
            selectedAddonIds: [],
          },
        ],
        productsById: map,
        gstPercentage: 5,
        taxInclusive: false,
      })
    ).toThrow(OrderValidationError);
  });

  it("handles tax-inclusive GST, UTC IST bounds, and business hours cleanly", () => {
    const incl = calculateTaxBreakdown(10500, 0, 5, true);
    expect(incl.totalPaise).toBe(10500);
    expect(incl.taxPaise).toBe(500);
    expect(incl.cgstPaise + incl.sgstPaise).toBe(500);

    const bounds = getBusinessUtcBounds("2026-12-02", "2026-12-02", "Asia/Kolkata");
    expect(bounds.startIso).toBe("2026-12-01T18:30:00.000Z");
    expect(bounds.endIso).toBe("2026-12-02T18:29:59.999Z");

    expect(isWithinBusinessHours("11:00", "23:00", "Asia/Kolkata", "14:30")).toBe(true);
    expect(isWithinBusinessHours("11:00", "23:00", "Asia/Kolkata", "09:00")).toBe(false);
    expect(isWithinBusinessHours("11:00", "01:00", "Asia/Kolkata", "00:30")).toBe(true);
  });

  it("fails fast if PAYMENT_PROVIDER_MODE=razorpay without credentials", () => {
    const prevMode = process.env.PAYMENT_PROVIDER_MODE;
    const prevKey = process.env.RAZORPAY_KEY_ID;
    const prevSec = process.env.RAZORPAY_KEY_SECRET;
    try {
      process.env.PAYMENT_PROVIDER_MODE = "razorpay";
      process.env.RAZORPAY_KEY_ID = "";
      process.env.RAZORPAY_KEY_SECRET = "";
      expect(() => getPaymentProvider()).toThrow(/missing/i);
    } finally {
      if (prevMode === undefined) delete process.env.PAYMENT_PROVIDER_MODE;
      else process.env.PAYMENT_PROVIDER_MODE = prevMode;
      if (prevKey === undefined) delete process.env.RAZORPAY_KEY_ID;
      else process.env.RAZORPAY_KEY_ID = prevKey;
      if (prevSec === undefined) delete process.env.RAZORPAY_KEY_SECRET;
      else process.env.RAZORPAY_KEY_SECRET = prevSec;
    }
  });

  it("generates unguessable QR tokens and QR SVG/DataURL assets", async () => {
    const t1 = generateTableQrToken("Table 01");
    const t2 = generateTableQrToken("Table 01");
    expect(t1).toMatch(/^TABLE01-[A-F0-9]{12}$/);
    expect(t1).not.toBe(t2);
    expect(generatePublicAccessToken().length).toBeGreaterThanOrEqual(24);

    const url = buildTableMenuUrl("https://thepizzavibes.in", t1);
    const svg = await generateQrSvgString(url);
    const dataUrl = await generateQrDataUrl(url);
    expect(svg).toContain("<svg");
    expect(dataUrl.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("verifies Razorpay and Sandbox HMAC payment & webhook signatures", () => {
    const rzp = new RazorpayProvider("rzp_test_123", "secret_abc", "wh_sec_xyz");
    const sig = hmacSha256Hex("order_1|pay_1", "secret_abc");
    expect(
      rzp.verifyPaymentSignature({
        gatewayOrderId: "order_1",
        gatewayPaymentId: "pay_1",
        gatewaySignature: sig,
      })
    ).toBe(true);
    expect(
      rzp.verifyPaymentSignature({
        gatewayOrderId: "order_1",
        gatewayPaymentId: "pay_1",
        gatewaySignature: "0".repeat(sig.length),
      })
    ).toBe(false);

    const sbx = new SandboxPaymentProvider();
    const sbxSig = sbx.signSandboxPayment("sbx_order_1", "sbx_pay_1");
    expect(
      sbx.verifyPaymentSignature({
        gatewayOrderId: "sbx_order_1",
        gatewayPaymentId: "sbx_pay_1",
        gatewaySignature: sbxSig,
      })
    ).toBe(true);
  });
});

describe("The Pizza Vibes — End-to-End Business Journeys & Hardened Rules", () => {
  it("filters out products in inactive categories from public menu", async () => {
    const { client } = createInMemorySupabase();
    const activeProducts = await loadProductsWithCustomizations(client, true);
    expect(activeProducts.map((p) => p.name)).toEqual(["Farmhouse Pizza"]);
  });

  it("covers atomic order creation, state machine, UPI retry/switch, webhook amount check, idempotency, multi-order sessions, snapshots & PDF", async () => {
    const { client, db } = createInMemorySupabase();

    // TEST 1 & 2: Counter order created atomically
    const counterResult = await placeOrder(client, {
      tableCode: "TBL01-PV8K3M9X4R",
      customerPhone: "+919876543210",
      paymentMethod: "COUNTER",
      idempotencyKey: "idem_counter_1",
      items: [
        {
          productId: "20000000-0000-4000-8000-000000000001",
          quantity: 1,
          selectedOptionIds: ["50000000-0000-4000-8000-000000000001"],
          selectedAddonIds: ["60000000-0000-4000-8000-000000000001"],
        },
      ],
    });

    expect(counterResult.order.table_number_snapshot).toBe("Table 01");
    expect(counterResult.order.payment_method).toBe("COUNTER");
    expect(counterResult.order.payment_status).toBe("PENDING");
    expect(counterResult.order.order_number).toBe("PV-1001");

    // Duplicate idempotencyKey returns existing order cleanly without creating a 2nd order
    const dupOrder = await placeOrder(client, {
      tableCode: "TBL01-PV8K3M9X4R",
      customerPhone: "+919876543210",
      paymentMethod: "COUNTER",
      idempotencyKey: "idem_counter_1",
      items: [
        {
          productId: "20000000-0000-4000-8000-000000000001",
          quantity: 1,
          selectedOptionIds: ["50000000-0000-4000-8000-000000000001"],
          selectedAddonIds: ["60000000-0000-4000-8000-000000000001"],
        },
      ],
    });
    expect(dupOrder.deduplicated).toBe(true);
    expect(dupOrder.order.id).toBe(counterResult.order.id);

    // TEST 13: Altered URL / wrong token denies access
    expect(
      await getOrderByIdAndToken(client, counterResult.order.id, "wrong-token")
    ).toBeNull();

    // TEST 7: Second customer at same Table 01 places separate UPI order in same session
    const upiResult = await placeOrder(client, {
      tableCode: "TBL01-PV8K3M9X4R",
      customerPhone: "+919811122233",
      paymentMethod: "UPI",
      idempotencyKey: "idem_upi_2",
      items: [
        {
          productId: "20000000-0000-4000-8000-000000000001",
          quantity: 1,
          selectedOptionIds: ["50000000-0000-4000-8000-000000000001"],
          selectedAddonIds: [],
        },
      ],
    });
    expect(upiResult.order.table_session_id).toBe(
      counterResult.order.table_session_id
    );

    // Reject webhook with mismatched payment amount
    const sbx = new SandboxPaymentProvider();
    const gwOrderId = upiResult.gatewayOrder!.gatewayOrderId;
    const mismatchPayload = JSON.stringify({
      event: "order.paid",
      event_id: "evt_mismatch_1",
      payload: { payment: { entity: { id: "sbx_pay_low", order_id: gwOrderId, amount: 100 } } },
    });
    const mismatchRes = await processPaymentWebhook(client, {
      providerName: "razorpay-sandbox",
      eventId: "evt_mismatch_1",
      eventType: "order.paid",
      gatewayOrderId: gwOrderId,
      gatewayPaymentId: "sbx_pay_low",
      amountPaise: 100,
      currency: "INR",
      rawBody: mismatchPayload,
      signatureHeader: sbx.signSandboxWebhook(mismatchPayload),
      payload: JSON.parse(mismatchPayload),
    });
    expect(mismatchRes.amountMismatch).toBe(true);
    expect(mismatchRes.updated).toBe(false);

    // Retry UPI payment creates a new gateway order on the SAME order
    const retried = await retryOrSwitchOrderPayment(client, {
      orderId: upiResult.order.id,
      accessToken: upiResult.order.public_access_token,
      paymentMethod: "UPI",
    });
    expect(retried.gatewayOrder?.gatewayOrderId).toBeTruthy();

    // TEST 4: Verify retried UPI signature
    const retryGwOrderId = retried.gatewayOrder!.gatewayOrderId;
    const gwPayId = "sbx_pay_test_999";
    const verifiedUpi = await verifyAndCaptureUpiPayment(client, {
      orderId: upiResult.order.id,
      accessToken: upiResult.order.public_access_token,
      gatewayOrderId: retryGwOrderId,
      gatewayPaymentId: gwPayId,
      gatewaySignature: sbx.signSandboxPayment(retryGwOrderId, gwPayId),
    });
    expect(verifiedUpi.order.payment_status).toBe("PAID");

    // TEST 14: Webhook idempotency + refund handling
    const refundBody = JSON.stringify({
      event: "refund.processed",
      event_id: "evt_refund_1",
      payload: { refund: { entity: { id: "rfnd_1", payment_id: gwPayId, amount: 10000 } } },
    });
    const rf1 = await processPaymentWebhook(client, {
      providerName: "razorpay-sandbox",
      eventId: "evt_refund_1",
      eventType: "refund.processed",
      gatewayOrderId: "",
      gatewayPaymentId: gwPayId,
      amountPaise: 10000,
      currency: "INR",
      rawBody: refundBody,
      signatureHeader: sbx.signSandboxWebhook(refundBody),
      payload: JSON.parse(refundBody),
    });
    expect(rf1.updated).toBe(true);

    const rf2 = await processPaymentWebhook(client, {
      providerName: "razorpay-sandbox",
      eventId: "evt_refund_1",
      eventType: "refund.processed",
      gatewayOrderId: "",
      gatewayPaymentId: gwPayId,
      amountPaise: 10000,
      currency: "INR",
      rawBody: refundBody,
      signatureHeader: sbx.signSandboxWebhook(refundBody),
      payload: JSON.parse(refundBody),
    });
    expect(rf2.deduplicated).toBe(true);

    // TEST 3: Mark counter payment PAID
    const paidCounter = await markCounterPaymentPaidAdmin(client, {
      orderId: counterResult.order.id,
      adminUserId: "admin-1",
      reason: "Cash collected",
    });
    expect(paidCounter?.payment_status).toBe("PAID");

    // Close table session succeeds once counter payment is settled
    const closedSession = await closeTableSessionAdmin(client, {
      sessionId: counterResult.order.table_session_id,
      adminUserId: "admin-1",
    });
    expect((closedSession as { status: string }).status).toBe("CLOSED");

    // TEST 5 & 6 + State machine enforcement
    await updateOrderStatusAdmin(client, {
      orderId: counterResult.order.id,
      status: "PREPARING",
      adminUserId: "admin-1",
    });
    await updateOrderStatusAdmin(client, {
      orderId: counterResult.order.id,
      status: "READY",
      adminUserId: "admin-1",
    });
    await updateOrderStatusAdmin(client, {
      orderId: counterResult.order.id,
      status: "COMPLETED",
      adminUserId: "admin-1",
    });
    // Cannot revert COMPLETED -> PREPARING
    await expect(
      updateOrderStatusAdmin(client, {
        orderId: counterResult.order.id,
        status: "PREPARING",
        adminUserId: "admin-1",
      })
    ).rejects.toThrow(/Invalid status transition/i);

    // TEST 9: Price snapshot protection
    db.menu_products[0].base_price_paise = 99900;
    const reloadedOld = await getOrderByIdAndToken(
      client,
      counterResult.order.id,
      counterResult.order.public_access_token
    );
    expect(reloadedOld?.items[0]?.unit_base_price_paise).toBe(32900);

    // Analytics summary respects UTC bounds & counts
    const todayKey = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const report = await computeAnalyticsReport(client, {
      startDate: todayKey,
      endDate: todayKey,
      timezone: "Asia/Kolkata",
    });
    expect(report.totalOrdersCount).toBe(2);
    expect(report.completedOrdersCount).toBe(1);

    // TEST 11: Long dish name wraps cleanly in PDF & produces valid %PDF- bytes
    const settings = db.restaurant_settings[0] as unknown as RestaurantSettings;
    const longOrder: OrderWithDetails = {
      ...(reloadedOld as OrderWithDetails),
      items: [
        {
          ...(reloadedOld as OrderWithDetails).items[0],
          product_name_snapshot:
            "Extra Long Wood-Fired Artisanal Farmhouse Sourdough Special Pizza Deluxe Edition",
        },
      ],
    };
    const pdfBytes = generateInvoicePdfBytes(longOrder, settings);
    expect(Buffer.from(pdfBytes.slice(0, 5)).toString("ascii")).toBe("%PDF-");

    const waUrl = buildWhatsAppBillShareUrl(
      reloadedOld as OrderWithDetails,
      "https://thepizzavibes.in/order/1/bill?token=abc"
    );
    expect(waUrl.startsWith("https://wa.me/919876543210?text=")).toBe(true);

    const csv = buildReportCsv(report, todayKey, todayKey);
    expect(csv).toContain("Gross Sales,");
  });
});
