import { OrderAccessDenied } from "@/app/(customer)/order/[orderId]/page";
import { FeedbackClient } from "@/components/customer/FeedbackClient";
import { createServiceRoleClient } from "@/lib/supabase/server";
import {
  getOrderByIdAndToken,
  getRestaurantSettings,
} from "@/services/order-service";

export const dynamic = "force-dynamic";

export default async function OrderFeedbackPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { orderId } = await params;
  const { token } = await searchParams;

  if (!token) return <OrderAccessDenied />;

  const supabase = createServiceRoleClient();
  const [order, settings] = await Promise.all([
    getOrderByIdAndToken(supabase, orderId, token),
    getRestaurantSettings(supabase),
  ]);

  if (!order) return <OrderAccessDenied />;

  return (
    <FeedbackClient
      order={order}
      accessToken={token}
      googleReviewUrl={settings.google_review_url}
      restaurantName={settings.restaurant_name}
    />
  );
}
