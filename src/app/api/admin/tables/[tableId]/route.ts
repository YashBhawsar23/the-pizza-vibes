import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { tableSchema } from "@/lib/validations/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ tableId: string }> }
) {
  const { admin, errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const { tableId } = await context.params;
    const body = await request.json();
    const parsed = tableSchema.partial().safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid table update." },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleClient();
    const { data, error } = await supabase
      .from("restaurant_tables")
      .update(parsed.data)
      .eq("id", tableId)
      .select("*")
      .single();

    if (error) throw error;

    await supabase.from("admin_audit_logs").insert({
      admin_user_id: admin.id,
      action: "TABLE_UPDATED",
      entity_type: "restaurant_tables",
      entity_id: tableId,
      details: parsed.data,
    });

    return NextResponse.json({ table: data });
  } catch (err) {
    console.error("PATCH /api/admin/tables/[tableId] error:", err);
    return NextResponse.json(
      { error: "Unable to update table." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ tableId: string }> }
) {
  const { admin, errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const { tableId } = await context.params;
    const supabase = createServiceRoleClient();

    const [ordersCountRes, sessionsCountRes] = await Promise.all([
      supabase
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("table_id", tableId),
      supabase
        .from("table_sessions")
        .select("id", { count: "exact", head: true })
        .eq("table_id", tableId),
    ]);

    if ((ordersCountRes.count ?? 0) > 0 || (sessionsCountRes.count ?? 0) > 0) {
      // Soft-deactivate if table has historical orders or sessions so FK integrity is preserved
      const { data, error } = await supabase
        .from("restaurant_tables")
        .update({ is_active: false })
        .eq("id", tableId)
        .select("*")
        .single();

      if (error) throw error;

      await supabase.from("admin_audit_logs").insert({
        admin_user_id: admin.id,
        action: "TABLE_DEACTIVATED",
        entity_type: "restaurant_tables",
        entity_id: tableId,
      });

      return NextResponse.json({ table: data, deactivated: true });
    }

    const { error } = await supabase
      .from("restaurant_tables")
      .delete()
      .eq("id", tableId);

    if (error) throw error;
    return NextResponse.json({ ok: true, deleted: true });
  } catch (err) {
    console.error("DELETE /api/admin/tables/[tableId] error:", err);
    return NextResponse.json(
      { error: "Unable to delete table." },
      { status: 500 }
    );
  }
}
