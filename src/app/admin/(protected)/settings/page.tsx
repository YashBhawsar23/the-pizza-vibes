import { SettingsClient } from "@/components/admin/SettingsClient";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getRestaurantSettings } from "@/services/order-service";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const supabase = createServiceRoleClient();
  const settings = await getRestaurantSettings(supabase);

  return <SettingsClient initialSettings={settings} />;
}
