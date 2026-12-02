import { AlertTriangle } from "lucide-react";
import { MenuClient } from "@/components/customer/MenuClient";
import { PizzaVibesBrand } from "@/components/shared/badges";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getMenuContextByTableCode } from "@/services/order-service";

export const dynamic = "force-dynamic";

export default async function TableMenuPage({
  params,
}: {
  params: Promise<{ tableCode: string }>;
}) {
  const { tableCode } = await params;

  let menuData: Awaited<ReturnType<typeof getMenuContextByTableCode>> | null =
    null;
  let configError = false;

  try {
    const supabase = createServiceRoleClient();
    menuData = await getMenuContextByTableCode(supabase, tableCode);
  } catch {
    configError = true;
  }

  if (configError) {
    return (
      <div className="min-h-screen bg-[#fffbf5] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-[#e8ded1] p-7 text-center space-y-4 shadow-sm">
          <div className="flex justify-center">
            <PizzaVibesBrand />
          </div>
          <h1 className="text-lg font-bold text-[#1c1917]">
            System Configuration Pending
          </h1>
          <p className="text-sm text-[#6b5e54]">
            Supabase environment variables or database migrations have not been
            configured yet. Please check your <code>.env.local</code> setup.
          </p>
        </div>
      </div>
    );
  }

  if (!menuData || !menuData.table) {
    return (
      <div className="min-h-screen bg-[#fffbf5] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-[#e8ded1] p-7 text-center space-y-4 shadow-sm">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1
            className="text-xl font-bold text-[#1c1917]"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Table Ordering Link Unavailable
          </h1>
          <p className="text-sm text-[#6b5e54] leading-relaxed">
            This table QR code is inactive, expired, or invalid. Please ask a
            member of <strong>The Pizza Vibes</strong> staff to assist you or
            provide a refreshed QR code for your table.
          </p>
        </div>
      </div>
    );
  }

  return (
    <MenuClient
      tableCode={tableCode}
      table={menuData.table}
      settings={menuData.settings}
      categories={menuData.categories}
      products={menuData.products}
      isStoreOpen={menuData.isStoreOpen}
    />
  );
}
