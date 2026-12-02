import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { getOrderWithDetailsById } from "@/services/order-service";

export const dynamic = "force-dynamic";

const orderIdSchema = z.string().uuid();

/**
 * Fetches a single fully-hydrated order for incremental admin live-board sync.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  const { errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const { orderId } = await context.params;
    if (!orderIdSchema.safeParse(orderId).success) {
      return NextResponse.json({ error: "Invalid order ID." }, { status: 400 });
    }

    const supabase = createServiceRoleClient();
    const order = await getOrderWithDetailsById(supabase, orderId);
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    return NextResponse.json({ order });
  } catch (err) {
    console.error("GET /api/admin/orders/[orderId] error:", err);
    return NextResponse.json(
      { error: "Unable to load order details." },
      { status: 500 }
    );
  }
}
