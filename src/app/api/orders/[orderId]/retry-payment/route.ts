import { NextResponse } from "next/server";
import { z } from "zod";
import {
  checkDistributedRateLimit,
  getClientIp,
} from "@/lib/security/rate-limit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { OrderValidationError } from "@/services/order-pricing";
import { retryOrSwitchOrderPayment } from "@/services/order-service";

export const dynamic = "force-dynamic";

const retrySchema = z.object({
  accessToken: z.string().trim().min(16),
  paymentMethod: z.enum(["UPI", "COUNTER"]),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  const supabase = createServiceRoleClient();
  const ip = getClientIp(request);
  const rl = await checkDistributedRateLimit(
    supabase,
    `retry-pay:${ip}`,
    20,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const { orderId } = await context.params;
    const body = await request.json();
    const parsed = retrySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request." },
        { status: 400 }
      );
    }

    const result = await retryOrSwitchOrderPayment(supabase, {
      orderId,
      accessToken: parsed.data.accessToken,
      paymentMethod: parsed.data.paymentMethod,
    });

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof OrderValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    console.error("POST /api/orders/[orderId]/retry-payment error:", err);
    return NextResponse.json(
      { error: "Unable to process payment retry." },
      { status: 500 }
    );
  }
}
