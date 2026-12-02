import { NextResponse } from "next/server";
import { getPaymentProvider } from "@/lib/payments";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { OrderValidationError } from "@/services/order-pricing";
import { processPaymentWebhook } from "@/services/order-service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signatureHeader =
      request.headers.get("x-razorpay-signature") ||
      request.headers.get("x-sandbox-signature") ||
      "";

    const payload = JSON.parse(rawBody) as {
      event?: string;
      event_id?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
          };
        };
      };
    };

    const eventType = payload.event || "payment.captured";
    const gatewayOrderId = payload.payload?.payment?.entity?.order_id || "";
    const gatewayPaymentId = payload.payload?.payment?.entity?.id || "";
    const eventId =
      request.headers.get("x-razorpay-event-id") ||
      payload.event_id ||
      `${eventType}:${gatewayOrderId}:${gatewayPaymentId}`;

    if (!gatewayOrderId) {
      return NextResponse.json(
        { error: "Missing gateway order_id in webhook payload." },
        { status: 400 }
      );
    }

    const provider = getPaymentProvider();
    const supabase = createServiceRoleClient();

    const result = await processPaymentWebhook(supabase, {
      providerName: provider.providerName(),
      eventId,
      eventType,
      gatewayOrderId,
      gatewayPaymentId,
      rawBody,
      signatureHeader,
      payload: payload as unknown as Record<string, unknown>,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof OrderValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    console.error("POST /api/webhooks/payments error:", err);
    return NextResponse.json(
      { error: "Webhook processing failed." },
      { status: 500 }
    );
  }
}
