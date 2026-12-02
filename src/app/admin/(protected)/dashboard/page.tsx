import { DashboardClient } from "@/components/admin/DashboardClient";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getBusinessNowParts } from "@/lib/utils";
import { computeAnalyticsReport } from "@/services/analytics-service";
import {
  getOrderWithDetailsById,
  getRestaurantSettings,
} from "@/services/order-service";
import type { OrderWithDetails } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const supabase = createServiceRoleClient();
  const settings = await getRestaurantSettings(supabase);
  const timezone = settings.timezone || "Asia/Kolkata";
  const today = getBusinessNowParts(timezone).dateKey;

  const [summary, recentRowsRes] = await Promise.all([
    computeAnalyticsReport(supabase, {
      startDate: today,
      endDate: today,
      timezone,
    }),
    supabase
      .from("orders")
      .select("id")
      .order("placed_at", { ascending: false })
      .limit(8),
  ]);

  const recentOrders = (
    await Promise.all(
      (recentRowsRes.data ?? []).map((r) =>
        getOrderWithDetailsById(supabase, r.id)
      )
    )
  ).filter((o): o is OrderWithDetails => o !== null);

  return (
    <DashboardClient
      initialSummary={summary}
      initialRecentOrders={recentOrders}
      initialStartDate={today}
      initialEndDate={today}
      timezone={timezone}
    />
  );
}
