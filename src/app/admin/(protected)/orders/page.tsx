import { LiveOrdersClient } from "@/components/admin/LiveOrdersClient";
import { createServiceRoleClient } from "@/lib/supabase/server";
import {
  getOrderWithDetailsById,
  getRestaurantSettings,
} from "@/services/order-service";
import type { OrderWithDetails } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage() {
  const supabase = createServiceRoleClient();
  const [settings, ordersRes, tablesRes] = await Promise.all([
    getRestaurantSettings(supabase),
    supabase
      .from("orders")
      .select("id")
      .order("placed_at", { ascending: true })
      .limit(120),
    supabase
      .from("restaurant_tables")
      .select("table_number")
      .order("table_number", { ascending: true }),
  ]);

  const orders = (
    await Promise.all(
      (ordersRes.data ?? []).map((r) =>
        getOrderWithDetailsById(supabase, r.id)
      )
    )
  ).filter((o): o is OrderWithDetails => o !== null);

  const tableNumbers = (tablesRes.data ?? []).map((t) => t.table_number);

  return (
    <LiveOrdersClient
      initialOrders={orders}
      tableNumbers={tableNumbers}
      timezone={settings.timezone || "Asia/Kolkata"}
    />
  );
}
