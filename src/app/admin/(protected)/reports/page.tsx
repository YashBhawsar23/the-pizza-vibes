import { ReportsClient } from "@/components/admin/ReportsClient";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getBusinessNowParts } from "@/lib/utils";
import { computeAnalyticsReport } from "@/services/analytics-service";
import { getRestaurantSettings } from "@/services/order-service";

export const dynamic = "force-dynamic";

export default async function AdminReportsPage() {
  const supabase = createServiceRoleClient();
  const settings = await getRestaurantSettings(supabase);
  const timezone = settings.timezone || "Asia/Kolkata";
  const today = getBusinessNowParts(timezone).dateKey;

  const summary = await computeAnalyticsReport(supabase, {
    startDate: today,
    endDate: today,
    timezone,
  });

  return (
    <ReportsClient
      initialSummary={summary}
      initialStartDate={today}
      initialEndDate={today}
      timezone={timezone}
    />
  );
}
