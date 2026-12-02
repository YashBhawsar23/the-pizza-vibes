import { NextResponse } from "next/server";
import {
  checkDistributedRateLimit,
  getClientIp,
} from "@/lib/security/rate-limit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { createOrderSchema } from "@/lib/validations/schemas";
import { OrderValidationError } from "@/services/order-pricing";
import { placeOrder } from "@/services/order-service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = createServiceRoleClient();
  const ip = getClientIp(request);
  const rl = await checkDistributedRateLimit(
    supabase,
    `create-order:${ip}`,
    20,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many order attempts. Please wait a minute." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const body = await request.json();
    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message || "Invalid order details.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const result = await placeOrder(supabase, parsed.data);

    return NextResponse.json(
      {
        order: result.order,
        gatewayOrder: result.gatewayOrder,
        deduplicated: result.deduplicated,
      },
      { status: result.deduplicated ? 200 : 201 }
    );
  } catch (err) {
    if (err instanceof OrderValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    console.error("POST /api/orders error:", err);
    return NextResponse.json(
      { error: "Could not place your order. Please try again." },
      { status: 500 }
    );
  }
}
