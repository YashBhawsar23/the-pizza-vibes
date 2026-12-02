import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/supabase/admin-auth";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { markCounterPaymentPaidSchema } from "@/lib/validations/schemas";
import { OrderValidationError } from "@/services/order-pricing";
import { markCounterPaymentPaidAdmin } from "@/services/order-service";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  const { admin, errorResponse } = await requireAdminApi();
  if (errorResponse) return errorResponse;

  try {
    const { orderId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = markCounterPaymentPaidSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request." },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleClient();
    const order = await markCounterPaymentPaidAdmin(supabase, {
      orderId,
      adminUserId: admin.id,
      reason: parsed.data.reason,
    });

    return NextResponse.json({ order });
  } catch (err) {
    if (err instanceof OrderValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    console.error("POST /api/admin/orders/[orderId]/mark-paid error:", err);
    return NextResponse.json(
      { error: "Failed to mark counter payment as paid." },
      { status: 500 }
    );
  }
}
