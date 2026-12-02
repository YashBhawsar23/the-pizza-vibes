import crypto from "node:crypto";
import { hmacSha256Hex, safeEqualHex } from "@/lib/security/tokens";
import type {
  CreateGatewayOrderInput,
  CreateGatewayOrderOutput,
  PaymentProvider,
  VerifyPaymentSignatureInput,
} from "./types";

function getSandboxSecret(): string {
  return (
    process.env.PAYMENT_SANDBOX_SECRET ||
    "dev-sandbox-secret-change-in-production-pizza-vibes"
  );
}

/**
 * Clearly-labelled Sandbox / Test Payment Provider used when live Razorpay
 * credentials are not yet configured. Still performs real server-side HMAC
 * signature verification so security & idempotency flows are identical.
 */
export class SandboxPaymentProvider implements PaymentProvider {
  providerName(): string {
    return "razorpay-sandbox";
  }

  isSandbox(): boolean {
    return true;
  }

  async createGatewayOrder(
    input: CreateGatewayOrderInput
  ): Promise<CreateGatewayOrderOutput> {
    const gatewayOrderId = `sbx_order_${crypto.randomBytes(8).toString("hex")}`;
    return {
      provider: this.providerName(),
      gatewayOrderId,
      amountPaise: input.amountPaise,
      currency: input.currency,
      keyId: "rzp_sandbox_local",
      isSandbox: true,
    };
  }

  signSandboxPayment(gatewayOrderId: string, gatewayPaymentId: string): string {
    return hmacSha256Hex(
      `${gatewayOrderId}|${gatewayPaymentId}`,
      getSandboxSecret()
    );
  }

  verifyPaymentSignature(input: VerifyPaymentSignatureInput): boolean {
    const expected = hmacSha256Hex(
      `${input.gatewayOrderId}|${input.gatewayPaymentId}`,
      getSandboxSecret()
    );
    return safeEqualHex(expected, input.gatewaySignature);
  }

  signSandboxWebhook(rawBody: string): string {
    return hmacSha256Hex(rawBody, getSandboxSecret());
  }

  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean {
    if (!signatureHeader) return false;
    const expected = hmacSha256Hex(rawBody, getSandboxSecret());
    return safeEqualHex(expected, signatureHeader);
  }
}
