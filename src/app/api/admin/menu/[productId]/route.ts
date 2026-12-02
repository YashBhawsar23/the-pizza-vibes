import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { productSchema } from "@/lib/validations/schemas";
import { loadProductsWithCustomizations } from "@/services/order-service";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ productId: string }> }
) {
  const { admin, errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const { productId } = await context.params;
    const body = await request.json();

    // Quick toggle patch (e.g., availability, stock, bestseller, price) vs full edit
    const parsedPartial = productSchema.partial().safeParse(body);
    if (!parsedPartial.success) {
      return NextResponse.json(
        { error: parsedPartial.error.issues[0]?.message || "Invalid product update." },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleClient();
    const { customization_groups, addons, ...productFields } = parsedPartial.data;

    if (Object.keys(productFields).length > 0) {
      const { error: updateErr } = await supabase
        .from("menu_products")
        .update({
          ...productFields,
          is_demo: false,
        })
        .eq("id", productId);

      if (updateErr) throw updateErr;
    }

    // If customization_groups are supplied, replace groups & options cleanly
    if (customization_groups !== undefined) {
      await supabase
        .from("product_customization_groups")
        .delete()
        .eq("product_id", productId);

      for (const grp of customization_groups) {
        const { data: createdGrp, error: grpErr } = await supabase
          .from("product_customization_groups")
          .insert({
            product_id: productId,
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
    }

    if (addons !== undefined) {
      await supabase
        .from("product_addons")
        .delete()
        .eq("product_id", productId);

      if (addons.length > 0) {
        await supabase.from("product_addons").insert(
          addons.map((addon, idx) => ({
            product_id: productId,
            name: addon.name,
            price_paise: addon.price_paise,
            is_available: addon.is_available,
            display_order: addon.display_order ?? idx,
          }))
        );
      }
    }

    await supabase.from("admin_audit_logs").insert({
      admin_user_id: admin.id,
      action: "PRODUCT_UPDATED",
      entity_type: "menu_products",
      entity_id: productId,
      details: productFields,
    });

    const allProducts = await loadProductsWithCustomizations(supabase, false);
    const updated = allProducts.find((p) => p.id === productId);

    return NextResponse.json({ product: updated });
  } catch (err) {
    console.error("PATCH /api/admin/menu/[productId] error:", err);
    return NextResponse.json(
      { error: "Unable to update product." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ productId: string }> }
) {
  const { admin, errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const { productId } = await context.params;
    const supabase = createServiceRoleClient();

    // Historical orders preserve product_name_snapshot & ON DELETE SET NULL on order_items.product_id
    const { error } = await supabase
      .from("menu_products")
      .delete()
      .eq("id", productId);

    if (error) throw error;

    await supabase.from("admin_audit_logs").insert({
      admin_user_id: admin.id,
      action: "PRODUCT_DELETED",
      entity_type: "menu_products",
      entity_id: productId,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/admin/menu/[productId] error:", err);
    return NextResponse.json(
      { error: "Unable to delete product." },
      { status: 500 }
    );
  }
}
