import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getBusinessDateKey, getBusinessUtcBounds } from "@/lib/utils";
import { hydrateOrdersList } from "@/services/order-service";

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
    const limit = Math.min(
      250,
      Math.max(1, Number(url.searchParams.get("limit") || "150"))
    );

    const supabase = createServiceRoleClient();
    let query = supabase
      .from("orders")
      .select("*")
      .order("placed_at", { ascending: false })
      .limit(limit);

    if (status && status !== "ALL" && status !== "ACTIVE_BOARD") {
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
    if (date) {
      const { startIso, endIso } = getBusinessUtcBounds(date, date, "Asia/Kolkata");
      query = query.gte("placed_at", startIso).lte("placed_at", endIso);
    }

    const { data: orders, error } = await query;
    if (error) throw error;

    let filtered = orders ?? [];

    if (date) {
      filtered = filtered.filter(
        (o) => getBusinessDateKey(o.placed_at, "Asia/Kolkata") === date
      );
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

    const hydrated = await hydrateOrdersList(supabase, filtered);
    return NextResponse.json({ orders: hydrated });
  } catch (err) {
    console.error("GET /api/admin/orders error:", err);
    return NextResponse.json(
      { error: "Unable to load orders." },
      { status: 500 }
    );
  }
}
