import { NextResponse } from "next/server";
import { generateTableQrToken } from "@/lib/security/tokens";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ tableId: string }> }
) {
  const { admin, errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const { tableId } = await context.params;
    const supabase = createServiceRoleClient();

    const { data: existing, error: findErr } = await supabase
      .from("restaurant_tables")
      .select("id, table_number, qr_token")
      .eq("id", tableId)
      .single();

    if (findErr || !existing) {
      return NextResponse.json({ error: "Table not found." }, { status: 404 });
    }

    const newQrToken = generateTableQrToken(existing.table_number);
    const { data: updated, error } = await supabase
      .from("restaurant_tables")
      .update({ qr_token: newQrToken })
      .eq("id", tableId)
      .select("*")
      .single();

    if (error) throw error;

    await supabase.from("admin_audit_logs").insert({
      admin_user_id: admin.id,
      action: "TABLE_QR_REGENERATED",
      entity_type: "restaurant_tables",
      entity_id: tableId,
      details: { table_number: existing.table_number },
    });

    return NextResponse.json({ table: updated });
  } catch (err) {
    console.error("POST /api/admin/tables/[tableId]/regenerate-qr error:", err);
    return NextResponse.json(
      { error: "Unable to regenerate QR token." },
      { status: 500 }
    );
  }
}
