import { LiveOrdersClient } from "@/components/admin/LiveOrdersClient";
import { createServiceRoleClient } from "@/lib/supabase/server";
import {
  getRestaurantSettings,
  hydrateOrdersList,
} from "@/services/order-service";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage() {
  const supabase = createServiceRoleClient();
  const [settings, ordersRes, tablesRes] = await Promise.all([
    getRestaurantSettings(supabase),
    supabase
      .from("orders")
      .select("*")
      .order("placed_at", { ascending: false })
      .limit(150),
    supabase
      .from("restaurant_tables")
      .select("table_number")
      .order("table_number", { ascending: true }),
  ]);

  const orders = await hydrateOrdersList(supabase, ordersRes.data ?? []);
  const tableNumbers = (tablesRes.data ?? []).map((t) => t.table_number);

  return (
    <LiveOrdersClient
      initialOrders={orders}
      tableNumbers={tableNumbers}
      timezone={settings.timezone || "Asia/Kolkata"}
    />
  );
}
