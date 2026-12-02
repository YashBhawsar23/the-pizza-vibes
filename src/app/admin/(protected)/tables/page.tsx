import { TablesManagerClient } from "@/components/admin/TablesManagerClient";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getRestaurantSettings } from "@/services/order-service";
import { loadAdminTablesWithSessions } from "@/services/table-service";

export const dynamic = "force-dynamic";

export default async function AdminTablesPage() {
  const supabase = createServiceRoleClient();
  const [settings, hydrated] = await Promise.all([
    getRestaurantSettings(supabase),
    loadAdminTablesWithSessions(supabase),
  ]);

  return (
    <TablesManagerClient
      initialTables={hydrated}
      timezone={settings.timezone || "Asia/Kolkata"}
    />
  );
}
