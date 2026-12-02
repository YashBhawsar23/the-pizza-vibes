import { RazorpayProvider } from "./razorpay";
import { SandboxPaymentProvider } from "./sandbox";
import type { PaymentProvider } from "./types";

export function getPaymentProvider(): PaymentProvider {
  const mode = process.env.PAYMENT_PROVIDER_MODE || "sandbox";
  const keyId = process.env.RAZORPAY_KEY_ID || "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET || "";
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || "";

  if (mode === "razorpay" && keyId && keySecret) {
    return new RazorpayProvider(keyId, keySecret, webhookSecret);
  }

  return new SandboxPaymentProvider();
}

export * from "./types";
export { SandboxPaymentProvider } from "./sandbox";
export { RazorpayProvider } from "./razorpay";
