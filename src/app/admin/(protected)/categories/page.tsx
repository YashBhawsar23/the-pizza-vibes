import { CategoriesClient } from "@/components/admin/CategoriesClient";
import { createServiceRoleClient } from "@/lib/supabase/server";
import type { MenuCategory } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminCategoriesPage() {
  const supabase = createServiceRoleClient();
  const { data } = await supabase
    .from("menu_categories")
    .select("*")
    .order("display_order", { ascending: true });

  return (
    <CategoriesClient initialCategories={(data ?? []) as MenuCategory[]} />
  );
}
