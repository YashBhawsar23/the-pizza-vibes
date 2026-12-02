import {
  FeedbackManagerClient,
  type FeedbackRow,
} from "@/components/admin/FeedbackManagerClient";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getRestaurantSettings } from "@/services/order-service";

export const dynamic = "force-dynamic";

export default async function AdminFeedbackPage() {
  const supabase = createServiceRoleClient();
  const [settings, feedbackRes] = await Promise.all([
    getRestaurantSettings(supabase),
    supabase
      .from("customer_feedback")
      .select(
        "*, orders(order_number, table_number_snapshot, customer_phone, total_paise, placed_at)"
      )
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  return (
    <FeedbackManagerClient
      initialFeedback={(feedbackRes.data ?? []) as FeedbackRow[]}
      timezone={settings.timezone || "Asia/Kolkata"}
    />
  );
}
