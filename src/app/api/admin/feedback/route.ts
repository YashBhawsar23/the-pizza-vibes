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
    const minRating = Number(url.searchParams.get("minRating") || "0");
    const maxRating = Number(url.searchParams.get("maxRating") || "5");
    const startDate = url.searchParams.get("startDate");
    const endDate = url.searchParams.get("endDate");

    const supabase = createServiceRoleClient();
    let query = supabase
      .from("customer_feedback")
      .select(
        "*, orders(order_number, table_number_snapshot, customer_phone, total_paise, placed_at)"
      )
      .gte("overall_rating", minRating)
      .lte("overall_rating", maxRating)
      .order("created_at", { ascending: false })
      .limit(200);

    if (startDate || endDate) {
      const { startIso, endIso } = getBusinessUtcBounds(
        startDate || "2020-01-01",
        endDate || "2099-12-31",
        "Asia/Kolkata"
      );
      if (startDate) query = query.gte("created_at", startIso);
      if (endDate) query = query.lte("created_at", endIso);
    }

    const { data, error } = await query;
    if (error) throw error;

    const rows = (data ?? []).filter((f) => {
      const dk = getBusinessDateKey(f.created_at, "Asia/Kolkata");
      if (startDate && dk < startDate) return false;
      if (endDate && dk > endDate) return false;
      return true;
    });

    const count = rows.length;
    const avg = (fn: (r: (typeof rows)[number]) => number) =>
      count > 0
        ? Number((rows.reduce((s, r) => s + fn(r), 0) / count).toFixed(2))
        : 0;

    return NextResponse.json({
      feedback: rows,
      averages: {
        count,
        food: avg((r) => r.food_rating),
        service: avg((r) => r.service_rating),
        overall: avg((r) => r.overall_rating),
      },
    });
  } catch (err) {
    console.error("GET /api/admin/feedback error:", err);
    return NextResponse.json(
      { error: "Unable to load customer feedback." },
      { status: 500 }
    );
  }
}
