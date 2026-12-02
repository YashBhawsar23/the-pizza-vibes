import { NextResponse } from "next/server";
import {
  checkDistributedRateLimit,
  getClientIp,
} from "@/lib/security/rate-limit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { verifyPaymentSchema } from "@/lib/validations/schemas";
import { OrderValidationError } from "@/services/order-pricing";
import { verifyAndCaptureUpiPayment } from "@/services/order-service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = createServiceRoleClient();
  const ip = getClientIp(request);
  const rl = await checkDistributedRateLimit(
    supabase,
    `verify-payment:${ip}`,
    30,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded." }, { status: 429 });
  }

  try {
    const body = await request.json();
    const parsed = verifyPaymentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid verification payload." },
        { status: 400 }
      );
    }

    const result = await verifyAndCaptureUpiPayment(supabase, parsed.data);

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof OrderValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    console.error("POST /api/payments/verify error:", err);
    return NextResponse.json(
      { error: "Unable to verify payment." },
      { status: 500 }
    );
  }
}
