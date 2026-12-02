import { MenuManagerClient } from "@/components/admin/MenuManagerClient";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { loadProductsWithCustomizations } from "@/services/order-service";
import type { MenuCategory } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminMenuPage() {
  const supabase = createServiceRoleClient();
  const [catsRes, products] = await Promise.all([
    supabase
      .from("menu_categories")
      .select("*")
      .order("display_order", { ascending: true }),
    loadProductsWithCustomizations(supabase, false),
  ]);

  return (
    <MenuManagerClient
      initialCategories={(catsRes.data ?? []) as MenuCategory[]}
      initialProducts={products}
    />
  );
}
