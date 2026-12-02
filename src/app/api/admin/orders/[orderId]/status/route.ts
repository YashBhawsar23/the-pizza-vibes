import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { updateOrderStatusSchema } from "@/lib/validations/schemas";
import { OrderValidationError } from "@/services/order-pricing";
import { updateOrderStatusAdmin } from "@/services/order-service";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  const { admin, errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const { orderId } = await context.params;
    const body = await request.json();
    const parsed = updateOrderStatusSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid status update." },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleClient();
    const updatedOrder = await updateOrderStatusAdmin(supabase, {
      orderId,
      status: parsed.data.status,
      adminUserId: admin.id,
      note: parsed.data.note,
      cancellationReason: parsed.data.cancellationReason,
    });

    return NextResponse.json({ order: updatedOrder });
  } catch (err) {
    if (err instanceof OrderValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    console.error("PATCH /api/admin/orders/[orderId]/status error:", err);
    return NextResponse.json(
      { error: "Failed to update order status." },
      { status: 500 }
    );
  }
}
