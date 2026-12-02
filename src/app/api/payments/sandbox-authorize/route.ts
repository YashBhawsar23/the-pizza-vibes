import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getPaymentProvider, SandboxPaymentProvider } from "@/lib/payments";
import { createServiceRoleClient } from "@/lib/supabase/server";
import {
  getOrderByIdAndToken,
  verifyAndCaptureUpiPayment,
} from "@/services/order-service";

export const dynamic = "force-dynamic";

const sandboxActionSchema = z.object({
  orderId: z.string().uuid(),
  accessToken: z.string().trim().min(16),
  gatewayOrderId: z.string().trim().min(5),
  outcome: z.enum(["SUCCESS", "FAILED"]),
});

/**
 * Sandbox-only test payment completion endpoint.
 * Explicitly disabled whenever live Razorpay mode is active.
 */
export async function POST(request: Request) {
  const provider = getPaymentProvider();
  if (!(provider instanceof SandboxPaymentProvider)) {
    return NextResponse.json(
      { error: "Sandbox checkout is disabled in live payment mode." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const parsed = sandboxActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid sandbox request." },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleClient();
    const order = await getOrderByIdAndToken(
      supabase,
      parsed.data.orderId,
      parsed.data.accessToken
    );

    if (!order) {
      return NextResponse.json(
        { error: "Order not found or access denied." },
        { status: 403 }
      );
    }

    if (parsed.data.outcome === "FAILED") {
      await supabase
        .from("payments")
        .update({ status: "FAILED" })
        .eq("order_id", order.id)
        .eq("gateway_order_id", parsed.data.gatewayOrderId)
        .eq("status", "PENDING");

      await supabase
        .from("orders")
        .update({ payment_status: "FAILED" })
        .eq("id", order.id)
        .eq("payment_status", "PENDING");

      return NextResponse.json({
        status: "FAILED",
        message: "Sandbox test payment marked as FAILED.",
      });
    }

    const gatewayPaymentId = `sbx_pay_${crypto.randomBytes(6).toString("hex")}`;
    const gatewaySignature = provider.signSandboxPayment(
      parsed.data.gatewayOrderId,
      gatewayPaymentId
    );

    const result = await verifyAndCaptureUpiPayment(supabase, {
      orderId: parsed.data.orderId,
      accessToken: parsed.data.accessToken,
      gatewayOrderId: parsed.data.gatewayOrderId,
      gatewayPaymentId,
      gatewaySignature,
    });

    return NextResponse.json({
      status: "PAID",
      isSandbox: true,
      gatewayPaymentId,
      order: result.order,
    });
  } catch (err) {
    console.error("POST /api/payments/sandbox-authorize error:", err);
    return NextResponse.json(
      { error: "Sandbox payment processing failed." },
      { status: 500 }
    );
  }
}
