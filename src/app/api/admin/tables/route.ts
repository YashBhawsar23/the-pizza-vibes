import { NextResponse } from "next/server";
import { generateTableQrToken } from "@/lib/security/tokens";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { tableSchema } from "@/lib/validations/schemas";
import { loadAdminTablesWithSessions } from "@/services/table-service";

export const dynamic = "force-dynamic";

export async function GET() {
  const { errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const supabase = createServiceRoleClient();
    const tables = await loadAdminTablesWithSessions(supabase);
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
