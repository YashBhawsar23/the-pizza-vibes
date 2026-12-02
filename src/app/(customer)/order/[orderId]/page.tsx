import { ShieldAlert } from "lucide-react";
import { redirect } from "next/navigation";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getOrderByIdAndToken } from "@/services/order-service";

export const dynamic = "force-dynamic";

export default async function OrderRootPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { orderId } = await params;
  const { token } = await searchParams;

  if (!token) {
    return <OrderAccessDenied />;
  }

  const supabase = createServiceRoleClient();
  const order = await getOrderByIdAndToken(supabase, orderId, token);

  if (!order) {
    return <OrderAccessDenied />;
  }

  redirect(`/order/${orderId}/tracking?token=${encodeURIComponent(token)}`);
}

export function OrderAccessDenied() {
  return (
    <div className="min-h-screen bg-[#fffbf5] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-3xl border border-[#e8ded1] p-7 text-center space-y-3 shadow-sm">
        <div className="mx-auto h-12 w-12 rounded-2xl bg-red-100 text-red-700 flex items-center justify-center">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold text-[#1c1917]">Access Denied</h1>
        <p className="text-sm text-[#6b5e54]">
          We could not verify access to this order. Please open the tracking or
          bill link directly from your order confirmation screen.
        </p>
      </div>
    </div>
  );
}
