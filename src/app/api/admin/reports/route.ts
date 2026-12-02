import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getBusinessNowParts } from "@/lib/utils";
import {
  buildReportCsv,
  computeAnalyticsReport,
} from "@/services/analytics-service";
import { getRestaurantSettings } from "@/services/order-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const url = new URL(request.url);
    const supabase = createServiceRoleClient();
    const settings = await getRestaurantSettings(supabase);
    const timezone = settings.timezone || "Asia/Kolkata";
    const today = getBusinessNowParts(timezone).dateKey;

    const startDate = url.searchParams.get("startDate") || today;
    const endDate = url.searchParams.get("endDate") || today;
    const format = url.searchParams.get("format");

    const summary = await computeAnalyticsReport(supabase, {
      startDate,
      endDate,
      timezone,
    });

    if (format === "csv") {
      const csv = buildReportCsv(summary, startDate, endDate);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="pizza-vibes-report-${startDate}-to-${endDate}.csv"`,
        },
      });
    }

    return NextResponse.json({
      startDate,
      endDate,
      timezone,
      summary,
    });
  } catch (err) {
    console.error("GET /api/admin/reports error:", err);
    return NextResponse.json(
      { error: "Unable to generate sales report." },
      { status: 500 }
    );
  }
}
