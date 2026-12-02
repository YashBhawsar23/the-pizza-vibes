import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getBusinessDateKey, getBusinessUtcBounds } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    const method = url.searchParams.get("method");
    const startDate = url.searchParams.get("startDate");
    const endDate = url.searchParams.get("endDate");
    const limit = Math.min(300, Math.max(20, Number(url.searchParams.get("limit") || "200")));

    const supabase = createServiceRoleClient();
    let query = supabase
      .from("payments")
      .select(
        "*, orders(id, order_number, invoice_number, table_number_snapshot, customer_phone, order_status)"
      )
      .order("created_at", { ascending: false })
      .limit(limit);

    if (status && status !== "ALL") query = query.eq("status", status);
    if (method && method !== "ALL") query = query.eq("payment_method", method);
    if (startDate || endDate) {
      const { startIso, endIso } = getBusinessUtcBounds(
        startDate || "2020-01-01",
        endDate || "2099-12-31",
        "Asia/Kolkata"
      );
      if (startDate) query = query.gte("created_at", startIso);
      if (endDate) query = query.lte("created_at", endIso);
    }

    const [paymentsRes, auditRes] = await Promise.all([
      query,
      supabase
        .from("payment_audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

    if (paymentsRes.error) throw paymentsRes.error;

    let rows = paymentsRes.data ?? [];
    if (startDate || endDate) {
      rows = rows.filter((r) => {
        const dk = getBusinessDateKey(r.created_at, "Asia/Kolkata");
        if (startDate && dk < startDate) return false;
        if (endDate && dk > endDate) return false;
        return true;
      });
    }

    return NextResponse.json({
      payments: rows,
      auditLogs: auditRes.data ?? [],
    });
  } catch (err) {
    console.error("GET /api/admin/payments error:", err);
    return NextResponse.json(
      { error: "Unable to load payments." },
      { status: 500 }
    );
  }
}
