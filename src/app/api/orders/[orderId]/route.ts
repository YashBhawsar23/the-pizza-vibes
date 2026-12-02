import { NextResponse } from "next/server";
import {
  checkDistributedRateLimit,
  getClientIp,
} from "@/lib/security/rate-limit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import {
  getOrderByIdAndToken,
  getRestaurantSettings,
} from "@/services/order-service";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  const supabase = createServiceRoleClient();
  const ip = getClientIp(request);
  const rl = await checkDistributedRateLimit(
    supabase,
    `get-order:${ip}`,
    120,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded." }, { status: 429 });
  }

  try {
    const { orderId } = await context.params;
    const url = new URL(request.url);
    const token = url.searchParams.get("token") || "";

    if (!token) {
      return NextResponse.json(
        { error: "Access denied. Valid order access token is required." },
        { status: 403 }
      );
    }

    const [order, settings] = await Promise.all([
      getOrderByIdAndToken(supabase, orderId, token),
      getRestaurantSettings(supabase),
    ]);

    if (!order) {
      return NextResponse.json(
        { error: "Order not found or access denied." },
        { status: 403 }
      );
    }

    return NextResponse.json({
      order,
      settings: {
        restaurant_name: settings.restaurant_name,
        logo_url: settings.logo_url,
        address: settings.address,
        phone: settings.phone,
        whatsapp_number: settings.whatsapp_number,
        gstin: settings.gstin,
        google_review_url: settings.google_review_url,
        timezone: settings.timezone,
      },
    });
  } catch (err) {
    console.error("GET /api/orders/[orderId] error:", err);
    return NextResponse.json(
      { error: "Unable to load order details." },
      { status: 500 }
    );
  }
}
