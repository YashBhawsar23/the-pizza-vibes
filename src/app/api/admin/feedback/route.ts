import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";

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
    const { data, error } = await supabase
      .from("customer_feedback")
      .select(
        "*, orders(order_number, table_number_snapshot, customer_phone, total_paise, placed_at)"
      )
      .order("created_at", { ascending: false });

    if (error) throw error;

    const rows = (data ?? []).filter((f) => {
      if (f.overall_rating < minRating || f.overall_rating > maxRating) {
        return false;
      }
      const dk = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(f.created_at));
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
