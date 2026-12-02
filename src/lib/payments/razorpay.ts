import { hmacSha256Hex, safeEqualHex } from "@/lib/security/tokens";
import type {
  CreateGatewayOrderInput,
  CreateGatewayOrderOutput,
  PaymentProvider,
  VerifyPaymentSignatureInput,
} from "./types";

export class RazorpayProvider implements PaymentProvider {
  private keyId: string;
  private keySecret: string;
  private webhookSecret: string;

  constructor(keyId: string, keySecret: string, webhookSecret: string) {
    this.keyId = keyId;
    this.keySecret = keySecret;
    this.webhookSecret = webhookSecret;
  }

  providerName(): string {
    return "razorpay";
  }

  isSandbox(): boolean {
    return this.keyId.startsWith("rzp_test_");
  }

  async createGatewayOrder(
    input: CreateGatewayOrderInput
  ): Promise<CreateGatewayOrderOutput> {
    const auth = Buffer.from(`${this.keyId}:${this.keySecret}`).toString("base64");
    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: input.currency,
        receipt: input.receipt,
        notes: input.notes ?? {},
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Razorpay order creation failed: ${errorText}`);
    }

    const data = (await response.json()) as {
      id: string;
      amount: number;
      currency: string;
    };

    return {
      provider: this.providerName(),
      gatewayOrderId: data.id,
      amountPaise: data.amount,
      currency: data.currency,
      keyId: this.keyId,
      isSandbox: this.isSandbox(),
    };
  }

  verifyPaymentSignature(input: VerifyPaymentSignatureInput): boolean {
    const expected = hmacSha256Hex(
      `${input.gatewayOrderId}|${input.gatewayPaymentId}`,
      this.keySecret
    );
    return safeEqualHex(expected, input.gatewaySignature);
  }

  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean {
    if (!this.webhookSecret || !signatureHeader) return false;
    const expected = hmacSha256Hex(rawBody, this.webhookSecret);
    return safeEqualHex(expected, signatureHeader);
  }
}
