import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { slugify } from "@/lib/utils";
import { productSchema } from "@/lib/validations/schemas";
import { loadProductsWithCustomizations } from "@/services/order-service";

export const dynamic = "force-dynamic";

export async function GET() {
  const { errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const supabase = createServiceRoleClient();
    const [categoriesRes, products] = await Promise.all([
      supabase
        .from("menu_categories")
        .select("*")
        .order("display_order", { ascending: true }),
      loadProductsWithCustomizations(supabase, false),
    ]);

    return NextResponse.json({
      categories: categoriesRes.data ?? [],
      products,
    });
  } catch (err) {
    console.error("GET /api/admin/menu error:", err);
    return NextResponse.json(
      { error: "Unable to load menu catalog." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const { admin, errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const parsed = productSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid product details." },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleClient();
    const slug = `${slugify(parsed.data.name) || "item"}-${Date.now().toString(36).slice(-4)}`;

    const { data: product, error } = await supabase
      .from("menu_products")
      .insert({
        category_id: parsed.data.category_id,
        name: parsed.data.name,
        slug,
        description: parsed.data.description || null,
        image_url: parsed.data.image_url || null,
        base_price_paise: parsed.data.base_price_paise,
        food_type: parsed.data.food_type,
        is_available: parsed.data.is_available,
        is_in_stock: parsed.data.is_in_stock,
        is_bestseller: parsed.data.is_bestseller,
        is_new: parsed.data.is_new,
        display_order: parsed.data.display_order,
        is_demo: false,
      })
      .select("*")
      .single();

    if (error || !product) throw error;

    // Insert customization groups & options
    for (const grp of parsed.data.customization_groups) {
      const { data: createdGrp, error: grpErr } = await supabase
        .from("product_customization_groups")
        .insert({
          product_id: product.id,
          name: grp.name,
          selection_type: grp.selection_type,
          is_required: grp.is_required,
          min_selections: grp.min_selections,
          max_selections: grp.max_selections,
          display_order: grp.display_order,
        })
        .select("*")
        .single();

      if (grpErr || !createdGrp) throw grpErr;

      if (grp.options.length > 0) {
        await supabase.from("product_customization_options").insert(
          grp.options.map((opt, idx) => ({
            group_id: createdGrp.id,
            name: opt.name,
            price_delta_paise: opt.price_delta_paise,
            is_default: opt.is_default,
            is_available: opt.is_available,
            display_order: opt.display_order ?? idx,
          }))
        );
      }
    }

    if (parsed.data.addons.length > 0) {
      await supabase.from("product_addons").insert(
        parsed.data.addons.map((addon, idx) => ({
          product_id: product.id,
          name: addon.name,
          price_paise: addon.price_paise,
          is_available: addon.is_available,
          display_order: addon.display_order ?? idx,
        }))
      );
    }

    await supabase.from("admin_audit_logs").insert({
      admin_user_id: admin.id,
      action: "PRODUCT_CREATED",
      entity_type: "menu_products",
      entity_id: product.id,
      details: { name: product.name, base_price_paise: product.base_price_paise },
    });

    const allProducts = await loadProductsWithCustomizations(supabase, false);
    const createdFull = allProducts.find((p) => p.id === product.id) ?? product;

    return NextResponse.json({ product: createdFull }, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/menu error:", err);
    return NextResponse.json(
      { error: "Unable to create product." },
      { status: 500 }
    );
  }
}
