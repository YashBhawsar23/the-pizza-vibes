import { NextResponse } from "next/server";
import { generateTableQrToken } from "@/lib/security/tokens";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { tableSchema } from "@/lib/validations/schemas";

export const dynamic = "force-dynamic";

export async function GET() {
  const { errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const supabase = createServiceRoleClient();
    const [tablesRes, sessionsRes, ordersRes] = await Promise.all([
      supabase
        .from("restaurant_tables")
        .select("*")
        .order("table_number", { ascending: true }),
      supabase
        .from("table_sessions")
        .select("*")
        .order("opened_at", { ascending: false }),
      supabase
        .from("orders")
        .select(
          "id, order_number, table_id, table_session_id, order_status, payment_method, payment_status, total_paise, placed_at, customer_phone"
        )
        .order("placed_at", { ascending: false }),
    ]);

    if (tablesRes.error) throw tablesRes.error;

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

    const openSessionByTable = new Map<
      string,
      NonNullable<typeof sessionsRes.data>[number]
    >();
    for (const s of sessionsRes.data ?? []) {
      if (s.status === "OPEN") {
        openSessionByTable.set(s.table_id, s);
      }
    }

    const tables = (tablesRes.data ?? []).map((t) => {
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

    return NextResponse.json({ tables });
  } catch (err) {
    console.error("GET /api/admin/tables error:", err);
    return NextResponse.json(
      { error: "Unable to load tables." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const { admin, errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const parsed = tableSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid table details." },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleClient();
    const qrToken = generateTableQrToken(parsed.data.table_number);

    const { data, error } = await supabase
      .from("restaurant_tables")
      .insert({
        table_number: parsed.data.table_number,
        display_name: parsed.data.display_name,
        capacity: parsed.data.capacity,
        is_active: parsed.data.is_active,
        qr_token: qrToken,
      })
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { error: "A table with that number already exists." },
          { status: 409 }
        );
      }
      throw error;
    }

    await supabase.from("admin_audit_logs").insert({
      admin_user_id: admin.id,
      action: "TABLE_CREATED",
      entity_type: "restaurant_tables",
      entity_id: data.id,
      details: { table_number: data.table_number },
    });

    return NextResponse.json({ table: data }, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/tables error:", err);
    return NextResponse.json(
      { error: "Unable to create table." },
      { status: 500 }
    );
  }
}
