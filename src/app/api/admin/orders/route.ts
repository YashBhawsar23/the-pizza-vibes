import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import type { OrderWithDetails } from "@/types/database";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    const paymentStatus = url.searchParams.get("paymentStatus");
    const paymentMethod = url.searchParams.get("paymentMethod");
    const tableNumber = url.searchParams.get("tableNumber");
    const date = url.searchParams.get("date"); // YYYY-MM-DD
    const search = (url.searchParams.get("search") || "").trim().toLowerCase();

    const supabase = createServiceRoleClient();
    let query = supabase
      .from("orders")
      .select("*")
      .order("placed_at", { ascending: true });

    if (status && status !== "ALL") {
      query = query.eq("order_status", status);
    }
    if (paymentStatus && paymentStatus !== "ALL") {
      query = query.eq("payment_status", paymentStatus);
    }
    if (paymentMethod && paymentMethod !== "ALL") {
      query = query.eq("payment_method", paymentMethod);
    }
    if (tableNumber && tableNumber !== "ALL") {
      query = query.eq("table_number_snapshot", tableNumber);
    }

    const { data: orders, error } = await query;
    if (error) throw error;

    let filtered = orders ?? [];

    if (date) {
      filtered = filtered.filter((o) => {
        const dk = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(o.placed_at));
        return dk === date;
      });
    }

    if (search) {
      filtered = filtered.filter(
        (o) =>
          o.order_number.toLowerCase().includes(search) ||
          o.invoice_number.toLowerCase().includes(search) ||
          o.customer_phone.toLowerCase().includes(search) ||
          o.table_number_snapshot.toLowerCase().includes(search)
      );
    }

    const orderIds = filtered.map((o) => o.id);
    if (orderIds.length === 0) {
      return NextResponse.json({ orders: [] });
    }

    const [itemsRes, paymentsRes, historyRes] = await Promise.all([
      supabase.from("order_items").select("*").in("order_id", orderIds),
      supabase.from("payments").select("*").in("order_id", orderIds),
      supabase
        .from("order_status_history")
        .select("*")
        .in("order_id", orderIds)
        .order("changed_at", { ascending: true }),
    ]);

    const itemIds = (itemsRes.data ?? []).map((i) => i.id);
    const custByItem = new Map<string, unknown[]>();
    if (itemIds.length > 0) {
      const { data: custRows } = await supabase
        .from("order_item_customizations")
        .select("*")
        .in("order_item_id", itemIds);
      for (const c of custRows ?? []) {
        const list = custByItem.get(c.order_item_id) ?? [];
        list.push(c);
        custByItem.set(c.order_item_id, list);
      }
    }

    const itemsByOrder = new Map<string, unknown[]>();
    for (const item of itemsRes.data ?? []) {
      const list = itemsByOrder.get(item.order_id) ?? [];
      list.push({
        ...item,
        customizations: custByItem.get(item.id) ?? [],
      });
      itemsByOrder.set(item.order_id, list);
    }

    const paymentsByOrder = new Map<string, unknown[]>();
    for (const p of paymentsRes.data ?? []) {
      const list = paymentsByOrder.get(p.order_id) ?? [];
      list.push(p);
      paymentsByOrder.set(p.order_id, list);
    }

    const historyByOrder = new Map<string, unknown[]>();
    for (const h of historyRes.data ?? []) {
      const list = historyByOrder.get(h.order_id) ?? [];
      list.push(h);
      historyByOrder.set(h.order_id, list);
    }

    const hydrated: OrderWithDetails[] = filtered.map((o) => ({
      ...o,
      items: itemsByOrder.get(o.id) ?? [],
      payments: paymentsByOrder.get(o.id) ?? [],
      status_history: historyByOrder.get(o.id) ?? [],
      feedback: null,
    })) as OrderWithDetails[];

    return NextResponse.json({ orders: hydrated });
  } catch (err) {
    console.error("GET /api/admin/orders error:", err);
    return NextResponse.json(
      { error: "Unable to load orders." },
      { status: 500 }
    );
  }
}
