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

    const provider = getPaymentProvider();

    // Verify cryptographic webhook signature BEFORE parsing JSON
    if (!provider.verifyWebhookSignature(rawBody, signatureHeader)) {
      return NextResponse.json(
        { error: "Invalid webhook signature." },
        { status: 401 }
      );
    }

    let payload: {
      event?: string;
      event_id?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            amount?: number;
            currency?: string;
          };
        };
        refund?: {
          entity?: {
            id?: string;
            payment_id?: string;
            amount?: number;
            currency?: string;
          };
        };
      };
    };

    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: "Malformed JSON webhook body." },
        { status: 400 }
      );
    }

    const eventType = payload.event;
    if (!eventType) {
      return NextResponse.json(
        { error: "Missing event type in webhook payload." },
        { status: 400 }
      );
    }

    const paymentEntity = payload.payload?.payment?.entity;
    const refundEntity = payload.payload?.refund?.entity;

    const gatewayOrderId = paymentEntity?.order_id || "";
    const gatewayPaymentId =
      paymentEntity?.id || refundEntity?.payment_id || "";
    const amountPaise =
      typeof refundEntity?.amount === "number"
        ? refundEntity.amount
        : typeof paymentEntity?.amount === "number"
          ? paymentEntity.amount
          : undefined;
    const currency =
      refundEntity?.currency || paymentEntity?.currency || "INR";

    const eventId =
      request.headers.get("x-razorpay-event-id") ||
      payload.event_id ||
      `${eventType}:${gatewayOrderId}:${gatewayPaymentId}:${refundEntity?.id || ""}`;

    if (!gatewayOrderId && !gatewayPaymentId) {
      return NextResponse.json(
        { error: "Missing payment/order reference in webhook payload." },
        { status: 400 }
      );
    }

    const supabase = createServiceRoleClient();
    const result = await processPaymentWebhook(supabase, {
      providerName: provider.providerName(),
      eventId,
      eventType,
      gatewayOrderId,
      gatewayPaymentId,
      amountPaise,
      currency,
      rawBody,
      signatureHeader,
      skipSignatureCheck: true, // already verified above
      payload: payload as unknown as Record<string, unknown>,
    });

    if (result.amountMismatch) {
      return NextResponse.json(
        { error: "Payment amount or currency mismatch.", ...result },
        { status: 400 }
      );
    }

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
