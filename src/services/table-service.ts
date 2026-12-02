import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  RestaurantTable,
  TableSession,
} from "@/types/database";

export interface TableOrderSummaryRow {
  id: string;
  order_number: string;
  table_id: string;
  table_session_id: string;
  order_status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  total_paise: number;
  placed_at: string;
  customer_phone: string;
}

export interface AdminHydratedTable extends RestaurantTable {
  open_session: TableSession | null;
  session_orders: TableOrderSummaryRow[];
  outstanding_paise: number;
  recent_orders: TableOrderSummaryRow[];
}

const ORDER_SUMMARY_SELECT =
  "id, order_number, table_id, table_session_id, order_status, payment_method, payment_status, total_paise, placed_at, customer_phone";

/**
 * Loads tables with open dining sessions and bounded recent orders per table
 * without scanning the entire historical orders/sessions archive.
 */
export async function loadAdminTablesWithSessions(
  supabase: SupabaseClient
): Promise<AdminHydratedTable[]> {
  const [tablesRes, openSessionsRes, recentOrdersRes] = await Promise.all([
    supabase
      .from("restaurant_tables")
      .select("*")
      .order("table_number", { ascending: true }),
    supabase.from("table_sessions").select("*").eq("status", "OPEN"),
    supabase
      .from("orders")
      .select(ORDER_SUMMARY_SELECT)
      .order("placed_at", { ascending: false })
      .limit(200),
  ]);

  if (tablesRes.error) throw tablesRes.error;
  if (openSessionsRes.error) throw openSessionsRes.error;
  if (recentOrdersRes.error) throw recentOrdersRes.error;

  const openSessions = (openSessionsRes.data ?? []) as TableSession[];
  const openSessionIds = openSessions.map((s) => s.id);

  // Guarantee complete accuracy for currently open sessions even if >200 orders exist overall.
  let openSessionOrders: TableOrderSummaryRow[] = [];
  if (openSessionIds.length > 0) {
    const openOrdersRes = await supabase
      .from("orders")
      .select(ORDER_SUMMARY_SELECT)
      .in("table_session_id", openSessionIds)
      .order("placed_at", { ascending: false });
    if (openOrdersRes.error) throw openOrdersRes.error;
    openSessionOrders = (openOrdersRes.data ?? []) as TableOrderSummaryRow[];
  }

  const orderMap = new Map<string, TableOrderSummaryRow>();
  for (const row of openSessionOrders) {
    orderMap.set(row.id, row);
  }
  for (const row of (recentOrdersRes.data ?? []) as TableOrderSummaryRow[]) {
    if (!orderMap.has(row.id)) {
      orderMap.set(row.id, row);
    }
  }

  const combinedOrders = Array.from(orderMap.values()).sort(
    (a, b) => new Date(b.placed_at).getTime() - new Date(a.placed_at).getTime()
  );

  const openSessionByTable = new Map<string, TableSession>();
  for (const session of openSessions) {
    openSessionByTable.set(session.table_id, session);
  }

  const ordersBySession = new Map<string, TableOrderSummaryRow[]>();
  const ordersByTable = new Map<string, TableOrderSummaryRow[]>();
  for (const order of combinedOrders) {
    const sessionList = ordersBySession.get(order.table_session_id) ?? [];
    sessionList.push(order);
    ordersBySession.set(order.table_session_id, sessionList);

    const tableList = ordersByTable.get(order.table_id) ?? [];
    if (tableList.length < 15) {
      tableList.push(order);
      ordersByTable.set(order.table_id, tableList);
    }
  }

  return ((tablesRes.data ?? []) as RestaurantTable[]).map((table) => {
    const openSession = openSessionByTable.get(table.id) ?? null;
    const sessionOrders = openSession
      ? ordersBySession.get(openSession.id) ?? []
      : [];
    const outstandingPaise = sessionOrders
      .filter(
        (o) => o.order_status !== "CANCELLED" && o.payment_status === "PENDING"
      )
      .reduce((sum, o) => sum + o.total_paise, 0);

    return {
      ...table,
      open_session: openSession,
      session_orders: sessionOrders,
      outstanding_paise: outstandingPaise,
      recent_orders: ordersByTable.get(table.id) ?? [],
    };
  });
}
