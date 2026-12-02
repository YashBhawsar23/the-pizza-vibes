import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { slugify } from "@/lib/utils";
import { categorySchema } from "@/lib/validations/schemas";

export const dynamic = "force-dynamic";

export async function GET() {
  const { errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const supabase = createServiceRoleClient();
    const { data, error } = await supabase
      .from("menu_categories")
      .select("*")
      .order("display_order", { ascending: true })
      .order("name", { ascending: true });

    if (error) throw error;
    return NextResponse.json({ categories: data ?? [] });
  } catch (err) {
    console.error("GET /api/admin/categories error:", err);
    return NextResponse.json(
      { error: "Unable to load categories." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const { admin, errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const parsed = categorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid category details." },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleClient();
    const baseSlug = slugify(parsed.data.name) || "category";
    const slug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;

    const { data, error } = await supabase
      .from("menu_categories")
      .insert({
        name: parsed.data.name,
        slug,
        description: parsed.data.description || null,
        display_order: parsed.data.display_order,
        is_active: parsed.data.is_active,
        is_demo: false,
      })
      .select("*")
      .single();

    if (error) throw error;

    await supabase.from("admin_audit_logs").insert({
      admin_user_id: admin.id,
      action: "CATEGORY_CREATED",
      entity_type: "menu_categories",
      entity_id: data.id,
      details: { name: data.name },
    });

    return NextResponse.json({ category: data }, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/categories error:", err);
    return NextResponse.json(
      { error: "Unable to create category." },
      { status: 500 }
    );
  }
}
