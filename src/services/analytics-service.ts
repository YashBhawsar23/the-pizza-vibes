import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getBusinessDateKey,
  getBusinessNowParts,
  getBusinessUtcBounds,
} from "@/lib/utils";
import type { OrderWithDetails } from "@/types/database";

export { getBusinessDateKey };

export interface AnalyticsSummary {
  grossSalesPaise: number;
  discountsPaise: number;
  taxesPaise: number;
  refundsPaise: number;
  netSalesPaise: number;
  paymentsCollectedPaise: number;
  upiCollectedPaise: number;
  counterCollectedPaise: number;
  outstandingCounterPaise: number;
  totalOrdersCount: number;
  completedOrdersCount: number;
  cancelledOrdersCount: number;
  pendingOrdersCount: number;
  preparingOrdersCount: number;
  readyOrdersCount: number;
  pendingPaymentsCount: number;
  averageOrderValuePaise: number;
  averagePrepTimeMinutes: number;
  averageFoodRating: number | null;
  averageServiceRating: number | null;
  averageOverallRating: number | null;
  dailySeries: Array<{
    date: string;
    orders: number;
    grossSalesPaise: number;
    collectedPaise: number;
  }>;
  productPerformance: Array<{
    productName: string;
    categoryName: string;
    quantitySold: number;
    revenuePaise: number;
  }>;
  categoryPerformance: Array<{
    categoryName: string;
    quantitySold: number;
    revenuePaise: number;
  }>;
  peakHours: Array<{
    hourLabel: string;
    hour: number;
    orderCount: number;
    salesPaise: number;
  }>;
}

export function getBusinessHour(
  isoString: string,
  timezone = "Asia/Kolkata"
): number {
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    hour12: false,
  }).format(new Date(isoString));
  return Number(hourStr) % 24;
}

async function fetchOrdersInRange(
  supabase: SupabaseClient,
  startIso: string,
  endIso: string
): Promise<OrderWithDetails[]> {
  const pageSize = 1000;
  let from = 0;
  const collected: OrderWithDetails[] = [];

  while (true) {
    const query = supabase
      .from("orders")
      .select("*")
      .gte("placed_at", startIso)
      .lte("placed_at", endIso)
      .order("placed_at", { ascending: true });

    const paged =
      typeof (query as { range?: unknown }).range === "function"
        ? await (
            query as unknown as {
              range: (
                s: number,
                e: number
              ) => Promise<{ data: OrderWithDetails[] | null; error: unknown }>;
            }
          ).range(from, from + pageSize - 1)
        : await query;

    if (paged.error) throw paged.error;
    const rows = (paged.data ?? []) as OrderWithDetails[];
    collected.push(...rows);

    if (rows.length < pageSize || typeof (query as { range?: unknown }).range !== "function") {
      break;
    }
    from += pageSize;
  }

  return collected;
}

async function fetchByOrderIdChunks<T>(
  supabase: SupabaseClient,
  table: string,
  orderIds: string[]
): Promise<T[]> {
  if (orderIds.length === 0) return [];
  const chunkSize = 200;
  const results: T[] = [];
  for (let i = 0; i < orderIds.length; i += chunkSize) {
    const chunk = orderIds.slice(i, i + chunkSize);
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .in("order_id", chunk);
    if (error) throw error;
    results.push(...((data ?? []) as T[]));
  }
  return results;
}

export async function computeAnalyticsReport(
  supabase: SupabaseClient,
  params: {
    startDate?: string; // YYYY-MM-DD in business timezone
    endDate?: string; // YYYY-MM-DD in business timezone
    timezone?: string;
  }
): Promise<AnalyticsSummary> {
  const timezone = params.timezone || "Asia/Kolkata";
  const todayKey = getBusinessNowParts(timezone).dateKey;
  const startDate = params.startDate || todayKey;
  const endDate = params.endDate || todayKey;
  const { startIso, endIso } = getBusinessUtcBounds(startDate, endDate, timezone);

  const [ordersInBounds, productsRes, categoriesRes] = await Promise.all([
    fetchOrdersInRange(supabase, startIso, endIso),
    supabase.from("menu_products").select("id, category_id"),
    supabase.from("menu_categories").select("id, name"),
  ]);

  const filteredOrders = ordersInBounds.filter((o) => {
    const dk = getBusinessDateKey(o.placed_at, timezone);
    return dk >= startDate && dk <= endDate;
  });

  const filteredOrderIds = filteredOrders.map((o) => o.id);
  const [itemsRows, feedbackRows] = await Promise.all([
    fetchByOrderIdChunks<{
      order_id: string;
      product_id: string | null;
      product_name_snapshot: string;
      quantity: number;
      line_total_paise: number;
    }>(supabase, "order_items", filteredOrderIds),
    fetchByOrderIdChunks<{
      order_id: string;
      food_rating: number;
      service_rating: number;
      overall_rating: number;
    }>(supabase, "customer_feedback", filteredOrderIds),
  ]);

  const categoryNameById = new Map<string, string>();
  for (const cat of categoriesRes.data ?? []) {
    categoryNameById.set(cat.id, cat.name);
  }
  const categoryByProductId = new Map<string, string>();
  for (const prod of productsRes.data ?? []) {
    categoryByProductId.set(
      prod.id,
      categoryNameById.get(prod.category_id) || "Uncategorized"
    );
  }

  let grossSalesPaise = 0;
  let discountsPaise = 0;
  let taxesPaise = 0;
  let refundsPaise = 0;
  let paymentsCollectedPaise = 0;
  let upiCollectedPaise = 0;
  let counterCollectedPaise = 0;
  let outstandingCounterPaise = 0;

  let completedOrdersCount = 0;
  let cancelledOrdersCount = 0;
  let pendingOrdersCount = 0;
  let preparingOrdersCount = 0;
  let readyOrdersCount = 0;
  let pendingPaymentsCount = 0;

  let totalPrepMinutes = 0;
  let prepCount = 0;

  const dailyMap = new Map<
    string,
    { date: string; orders: number; grossSalesPaise: number; collectedPaise: number }
  >();
  const hourMap = new Map<number, { orderCount: number; salesPaise: number }>();

  for (const order of filteredOrders) {
    const dateKey = getBusinessDateKey(order.placed_at, timezone);
    const hour = getBusinessHour(order.placed_at, timezone);

    if (order.order_status === "PLACED") pendingOrdersCount++;
    if (order.order_status === "PREPARING") preparingOrdersCount++;
    if (order.order_status === "READY") readyOrdersCount++;
    if (order.order_status === "COMPLETED") completedOrdersCount++;
    if (order.order_status === "CANCELLED") cancelledOrdersCount++;

    const dayBucket = dailyMap.get(dateKey) ?? {
      date: dateKey,
      orders: 0,
      grossSalesPaise: 0,
      collectedPaise: 0,
    };
    const hourBucket = hourMap.get(hour) ?? { orderCount: 0, salesPaise: 0 };

    if (order.order_status !== "CANCELLED") {
      grossSalesPaise += order.subtotal_paise;
      discountsPaise += order.discount_paise;
      taxesPaise += order.tax_paise;

      dayBucket.orders += 1;
      dayBucket.grossSalesPaise += order.total_paise;
      hourBucket.orderCount += 1;
      hourBucket.salesPaise += order.total_paise;
    }

    if (order.payment_status === "PAID") {
      paymentsCollectedPaise += order.total_paise;
      dayBucket.collectedPaise += order.total_paise;
      if (order.payment_method === "UPI") {
        upiCollectedPaise += order.total_paise;
      } else {
        counterCollectedPaise += order.total_paise;
      }
    } else if (
      order.payment_status === "PENDING" &&
      order.order_status !== "CANCELLED"
    ) {
      pendingPaymentsCount++;
      if (order.payment_method === "COUNTER") {
        outstandingCounterPaise += order.total_paise;
      }
    } else if (
      order.payment_status === "REFUNDED" ||
      order.payment_status === "PARTIALLY_REFUNDED"
    ) {
      refundsPaise += order.total_paise;
    }

    if (order.placed_at && order.ready_at) {
      const diffMins =
        (new Date(order.ready_at).getTime() - new Date(order.placed_at).getTime()) /
        60000;
      if (diffMins >= 0 && diffMins <= 240) {
        totalPrepMinutes += diffMins;
        prepCount++;
      }
    }

    dailyMap.set(dateKey, dayBucket);
    hourMap.set(hour, hourBucket);
  }

  const netSalesPaise = Math.max(
    0,
    grossSalesPaise - discountsPaise + taxesPaise - refundsPaise
  );

  const nonCancelledCount = filteredOrders.length - cancelledOrdersCount;
  const averageOrderValuePaise =
    nonCancelledCount > 0 ? Math.round(netSalesPaise / nonCancelledCount) : 0;

  const nonCancelledOrderIds = new Set(
    filteredOrders
      .filter((o) => o.order_status !== "CANCELLED")
      .map((o) => o.id)
  );

  const productPerfMap = new Map<
    string,
    { productName: string; categoryName: string; quantitySold: number; revenuePaise: number }
  >();
  const categoryPerfMap = new Map<
    string,
    { categoryName: string; quantitySold: number; revenuePaise: number }
  >();

  for (const item of itemsRows) {
    if (!nonCancelledOrderIds.has(item.order_id)) continue;
    const categoryName =
      (item.product_id && categoryByProductId.get(item.product_id)) || "Menu";

    const existingProd = productPerfMap.get(item.product_name_snapshot) ?? {
      productName: item.product_name_snapshot,
      categoryName,
      quantitySold: 0,
      revenuePaise: 0,
    };
    existingProd.quantitySold += item.quantity;
    existingProd.revenuePaise += item.line_total_paise;
    productPerfMap.set(item.product_name_snapshot, existingProd);

    const existingCat = categoryPerfMap.get(categoryName) ?? {
      categoryName,
      quantitySold: 0,
      revenuePaise: 0,
    };
    existingCat.quantitySold += item.quantity;
    existingCat.revenuePaise += item.line_total_paise;
    categoryPerfMap.set(categoryName, existingCat);
  }

  const avg = (vals: number[]) =>
    vals.length > 0
      ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2))
      : null;

  const peakHours = Array.from({ length: 24 }, (_, hour) => {
    const b = hourMap.get(hour) ?? { orderCount: 0, salesPaise: 0 };
    const h12 = hour % 12 === 0 ? 12 : hour % 12;
    const ampm = hour < 12 ? "AM" : "PM";
    return {
      hour,
      hourLabel: `${h12}:00 ${ampm}`,
      orderCount: b.orderCount,
      salesPaise: b.salesPaise,
    };
  }).filter((h) => h.orderCount > 0 || (h.hour >= 10 && h.hour <= 23));

  return {
    grossSalesPaise,
    discountsPaise,
    taxesPaise,
    refundsPaise,
    netSalesPaise,
    paymentsCollectedPaise,
    upiCollectedPaise,
    counterCollectedPaise,
    outstandingCounterPaise,
    totalOrdersCount: filteredOrders.length,
    completedOrdersCount,
    cancelledOrdersCount,
    pendingOrdersCount,
    preparingOrdersCount,
    readyOrdersCount,
    pendingPaymentsCount,
    averageOrderValuePaise,
    averagePrepTimeMinutes:
      prepCount > 0 ? Math.round(totalPrepMinutes / prepCount) : 0,
    averageFoodRating: avg(feedbackRows.map((f) => f.food_rating)),
    averageServiceRating: avg(feedbackRows.map((f) => f.service_rating)),
    averageOverallRating: avg(feedbackRows.map((f) => f.overall_rating)),
    dailySeries: Array.from(dailyMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    ),
    productPerformance: Array.from(productPerfMap.values()).sort(
      (a, b) => b.quantitySold - a.quantitySold
    ),
    categoryPerformance: Array.from(categoryPerfMap.values()).sort(
      (a, b) => b.revenuePaise - a.revenuePaise
    ),
    peakHours,
  };
}

export function buildReportCsv(
  summary: AnalyticsSummary,
  startDate: string,
  endDate: string
): string {
  const toINR = (paise: number) => (paise / 100).toFixed(2);
  const lines: string[] = [
    `The Pizza Vibes - Sales Report (${startDate} to ${endDate})`,
    "",
    "Metric,Amount (INR) / Value",
    `Gross Sales,${toINR(summary.grossSalesPaise)}`,
    `Discounts,${toINR(summary.discountsPaise)}`,
    `Taxes (GST),${toINR(summary.taxesPaise)}`,
    `Refunds,${toINR(summary.refundsPaise)}`,
    `Net Sales,${toINR(summary.netSalesPaise)}`,
    `Payments Collected Total,${toINR(summary.paymentsCollectedPaise)}`,
    `UPI Collected,${toINR(summary.upiCollectedPaise)}`,
    `Counter Collected,${toINR(summary.counterCollectedPaise)}`,
    `Outstanding Counter Payments,${toINR(summary.outstandingCounterPaise)}`,
    `Total Orders,${summary.totalOrdersCount}`,
    `Completed Orders,${summary.completedOrdersCount}`,
    `Cancelled Orders,${summary.cancelledOrdersCount}`,
    `Average Order Value,${toINR(summary.averageOrderValuePaise)}`,
    `Average Prep Time (min),${summary.averagePrepTimeMinutes}`,
    "",
    "Daily Breakdown",
    "Date,Orders,Gross Sales (INR),Collected (INR)",
    ...summary.dailySeries.map(
      (d) =>
        `${d.date},${d.orders},${toINR(d.grossSalesPaise)},${toINR(d.collectedPaise)}`
    ),
    "",
    "Product Performance",
    "Product,Category,Quantity Sold,Revenue (INR)",
    ...summary.productPerformance.map(
      (p) =>
        `"${p.productName.replace(/"/g, '""')}","${p.categoryName.replace(/"/g, '""')}",${p.quantitySold},${toINR(p.revenuePaise)}`
    ),
  ];

  return lines.join("\n");
}
