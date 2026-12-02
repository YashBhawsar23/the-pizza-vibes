import crypto from "node:crypto";
import { hmacSha256Hex, safeEqualHex } from "@/lib/security/tokens";
import type {
  CreateGatewayOrderInput,
  CreateGatewayOrderOutput,
  PaymentProvider,
  VerifyPaymentSignatureInput,
} from "./types";

// Ephemeral per-process fallback used ONLY in non-production local dev/tests
// when PAYMENT_SANDBOX_SECRET is not set. Production strictly requires the env var.
let ephemeralDevSecret: string | null = null;

function getSandboxSecret(): string {
  const configured = process.env.PAYMENT_SANDBOX_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "PAYMENT_SANDBOX_SECRET (min 16 characters) must be configured when sandbox payment mode is active in production."
    );
  }

  if (!ephemeralDevSecret) {
    ephemeralDevSecret = crypto.randomBytes(32).toString("hex");
  }
  return ephemeralDevSecret;
}

/**
 * Clearly-labelled Sandbox / Test Payment Provider used before live Razorpay
 * credentials are configured. Performs real server-side HMAC signature checks.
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
    // Validate secret availability upfront before creating a sandbox order
    getSandboxSecret();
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
