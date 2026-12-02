import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { categorySchema } from "@/lib/validations/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ categoryId: string }> }
) {
  const { admin, errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const { categoryId } = await context.params;
    const body = await request.json();
    const parsed = categorySchema.partial().safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid category update." },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleClient();
    const { data, error } = await supabase
      .from("menu_categories")
      .update({
        ...parsed.data,
        is_demo: false,
      })
      .eq("id", categoryId)
      .select("*")
      .single();

    if (error) throw error;

    await supabase.from("admin_audit_logs").insert({
      admin_user_id: admin.id,
      action: "CATEGORY_UPDATED",
      entity_type: "menu_categories",
      entity_id: categoryId,
      details: parsed.data,
    });

    return NextResponse.json({ category: data });
  } catch (err) {
    console.error("PATCH /api/admin/categories/[categoryId] error:", err);
    return NextResponse.json(
      { error: "Unable to update category." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ categoryId: string }> }
) {
  const { admin, errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const { categoryId } = await context.params;
    const supabase = createServiceRoleClient();

    const { count } = await supabase
      .from("menu_products")
      .select("id", { count: "exact", head: true })
      .eq("category_id", categoryId);

    if ((count ?? 0) > 0) {
      return NextResponse.json(
        {
          error:
            "Cannot delete category that still contains products. Move or delete its products first.",
        },
        { status: 409 }
      );
    }

    const { error } = await supabase
      .from("menu_categories")
      .delete()
      .eq("id", categoryId);

    if (error) throw error;

    await supabase.from("admin_audit_logs").insert({
      admin_user_id: admin.id,
      action: "CATEGORY_DELETED",
      entity_type: "menu_categories",
      entity_id: categoryId,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/admin/categories/[categoryId] error:", err);
    return NextResponse.json(
      { error: "Unable to delete category." },
      { status: 500 }
    );
  }
}
