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

    // Diff & upsert customization groups/options preserving existing UUIDs so active carts remain valid
    if (customization_groups !== undefined) {
      const { data: existingGroups } = await supabase
        .from("product_customization_groups")
        .select("id")
        .eq("product_id", productId);

      const existingGroupIds = new Set(
        (existingGroups ?? []).map((g: { id: string }) => g.id)
      );
      const keptGroupIds = new Set<string>();

      for (const [gi, grp] of customization_groups.entries()) {
        let groupId: string;

        if (grp.id && existingGroupIds.has(grp.id)) {
          groupId = grp.id;
          const { error: grpUpdErr } = await supabase
            .from("product_customization_groups")
            .update({
              name: grp.name,
              selection_type: grp.selection_type,
              is_required: grp.is_required,
              min_selections: grp.min_selections,
              max_selections: grp.max_selections,
              display_order: grp.display_order ?? gi + 1,
            })
            .eq("id", groupId);
          if (grpUpdErr) throw grpUpdErr;
        } else {
          const { data: createdGrp, error: grpErr } = await supabase
            .from("product_customization_groups")
            .insert({
              product_id: productId,
              name: grp.name,
              selection_type: grp.selection_type,
              is_required: grp.is_required,
              min_selections: grp.min_selections,
              max_selections: grp.max_selections,
              display_order: grp.display_order ?? gi + 1,
            })
            .select("id")
            .single();
          if (grpErr || !createdGrp) throw grpErr;
          groupId = createdGrp.id;
        }

        keptGroupIds.add(groupId);

        const { data: existingOpts } = await supabase
          .from("product_customization_options")
          .select("id")
          .eq("group_id", groupId);

        const existingOptIds = new Set(
          (existingOpts ?? []).map((o: { id: string }) => o.id)
        );
        const keptOptIds = new Set<string>();

        for (const [oi, opt] of grp.options.entries()) {
          if (opt.id && existingOptIds.has(opt.id)) {
            const { error: optUpdErr } = await supabase
              .from("product_customization_options")
              .update({
                name: opt.name,
                price_delta_paise: opt.price_delta_paise,
                is_default: opt.is_default,
                is_available: opt.is_available,
                display_order: opt.display_order ?? oi + 1,
              })
              .eq("id", opt.id);
            if (optUpdErr) throw optUpdErr;
            keptOptIds.add(opt.id);
          } else {
            const { data: createdOpt, error: optInsErr } = await supabase
              .from("product_customization_options")
              .insert({
                group_id: groupId,
                name: opt.name,
                price_delta_paise: opt.price_delta_paise,
                is_default: opt.is_default,
                is_available: opt.is_available,
                display_order: opt.display_order ?? oi + 1,
              })
              .select("id")
              .single();
            if (optInsErr || !createdOpt) throw optInsErr;
            keptOptIds.add(createdOpt.id);
          }
        }

        const optIdsToDelete = Array.from(existingOptIds).filter(
          (id) => !keptOptIds.has(id)
        );
        if (optIdsToDelete.length > 0) {
          await supabase
            .from("product_customization_options")
            .delete()
            .in("id", optIdsToDelete);
        }
      }

      const groupIdsToDelete = Array.from(existingGroupIds).filter(
        (id) => !keptGroupIds.has(id)
      );
      if (groupIdsToDelete.length > 0) {
        await supabase
          .from("product_customization_groups")
          .delete()
          .in("id", groupIdsToDelete);
      }
    }

    if (addons !== undefined) {
      const { data: existingAddons } = await supabase
        .from("product_addons")
        .select("id")
        .eq("product_id", productId);

      const existingAddonIds = new Set(
        (existingAddons ?? []).map((a: { id: string }) => a.id)
      );
      const keptAddonIds = new Set<string>();

      for (const [ai, addon] of addons.entries()) {
        if (addon.id && existingAddonIds.has(addon.id)) {
          const { error: addUpdErr } = await supabase
            .from("product_addons")
            .update({
              name: addon.name,
              price_paise: addon.price_paise,
              is_available: addon.is_available,
              display_order: addon.display_order ?? ai + 1,
            })
            .eq("id", addon.id);
          if (addUpdErr) throw addUpdErr;
          keptAddonIds.add(addon.id);
        } else {
          const { data: createdAddon, error: addInsErr } = await supabase
            .from("product_addons")
            .insert({
              product_id: productId,
              name: addon.name,
              price_paise: addon.price_paise,
              is_available: addon.is_available,
              display_order: addon.display_order ?? ai + 1,
            })
            .select("id")
            .single();
          if (addInsErr || !createdAddon) throw addInsErr;
          keptAddonIds.add(createdAddon.id);
        }
      }

      const addonIdsToDelete = Array.from(existingAddonIds).filter(
        (id) => !keptAddonIds.has(id)
      );
      if (addonIdsToDelete.length > 0) {
        await supabase
          .from("product_addons")
          .delete()
          .in("id", addonIdsToDelete);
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
