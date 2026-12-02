import {
  TablesManagerClient,
  type HydratedTable,
} from "@/components/admin/TablesManagerClient";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getRestaurantSettings } from "@/services/order-service";

export const dynamic = "force-dynamic";

export default async function AdminTablesPage() {
  const supabase = createServiceRoleClient();
  const [settings, tablesRes, sessionsRes, ordersRes] = await Promise.all([
    getRestaurantSettings(supabase),
    supabase
      .from("restaurant_tables")
      .select("*")
      .order("table_number", { ascending: true }),
    supabase.from("table_sessions").select("*").eq("status", "OPEN"),
    supabase
      .from("orders")
      .select(
        "id, order_number, table_id, table_session_id, order_status, payment_method, payment_status, total_paise, placed_at, customer_phone"
      )
      .order("placed_at", { ascending: false }),
  ]);

  const openSessionByTable = new Map<
    string,
    NonNullable<typeof sessionsRes.data>[number]
  >();
  for (const s of sessionsRes.data ?? []) {
    openSessionByTable.set(s.table_id, s);
  }

  const ordersBySession = new Map<string, typeof ordersRes.data>();
  const ordersByTable = new Map<string, typeof ordersRes.data>();
  for (const o of ordersRes.data ?? []) {
    const sList = ordersBySession.get(o.table_session_id) ?? [];
    sList.push(o);
    ordersBySession.set(o.table_session_id, sList);

    const tList = ordersByTable.get(o.table_id) ?? [];
    tList.push(o);
    ordersByTable.set(o.table_id, tList);
  }

  const hydrated: HydratedTable[] = (tablesRes.data ?? []).map((t) => {
    const openSession = openSessionByTable.get(t.id) ?? null;
    const sessionOrders = openSession
      ? ordersBySession.get(openSession.id) ?? []
      : [];
    const outstandingPaise = sessionOrders
      .filter(
        (o) => o.order_status !== "CANCELLED" && o.payment_status === "PENDING"
      )
      .reduce((sum, o) => sum + o.total_paise, 0);

    return {
      ...t,
      open_session: openSession,
      session_orders: sessionOrders,
      outstanding_paise: outstandingPaise,
      recent_orders: (ordersByTable.get(t.id) ?? []).slice(0, 15),
    };
  });

  return (
    <TablesManagerClient
      initialTables={hydrated}
      timezone={settings.timezone || "Asia/Kolkata"}
    />
  );
}
