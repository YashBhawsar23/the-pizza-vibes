export interface CreateGatewayOrderInput {
  amountPaise: number;
  currency: string;
  receipt: string;
  notes?: Record<string, string>;
}

export interface CreateGatewayOrderOutput {
  provider: string;
  gatewayOrderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  isSandbox: boolean;
}

export interface VerifyPaymentSignatureInput {
  gatewayOrderId: string;
  gatewayPaymentId: string;
  gatewaySignature: string;
}

export interface PaymentProvider {
  providerName(): string;
  isSandbox(): boolean;
  createGatewayOrder(
    input: CreateGatewayOrderInput
  ): Promise<CreateGatewayOrderOutput>;
  verifyPaymentSignature(input: VerifyPaymentSignatureInput): boolean;
  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean;
}
