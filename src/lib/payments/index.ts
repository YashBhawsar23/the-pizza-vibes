import { RazorpayProvider } from "./razorpay";
import { SandboxPaymentProvider } from "./sandbox";
import type { PaymentProvider } from "./types";

export function getPaymentProvider(): PaymentProvider {
  const mode = (process.env.PAYMENT_PROVIDER_MODE || "sandbox").trim().toLowerCase();
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || "";
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || "";

  if (mode === "razorpay") {
    if (!keyId || !keySecret) {
      throw new Error(
        "PAYMENT_PROVIDER_MODE is set to 'razorpay' but RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET is missing."
      );
    }
    return new RazorpayProvider(keyId, keySecret, webhookSecret);
  }

  if (mode !== "sandbox") {
    throw new Error(
      `Unsupported PAYMENT_PROVIDER_MODE "${mode}". Expected "razorpay" or "sandbox".`
    );
  }

  return new SandboxPaymentProvider();
}

export * from "./types";
export { SandboxPaymentProvider } from "./sandbox";
export { RazorpayProvider } from "./razorpay";
