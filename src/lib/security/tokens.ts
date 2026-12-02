import crypto from "node:crypto";

/**
 * Generate a cryptographically random URL-safe token (e.g., for public order access).
 */
export function generatePublicAccessToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

/**
 * Generate an unguessable QR table token prefixed with a sanitized table label.
 */
export function generateTableQrToken(tableNumber: string): string {
  const prefix =
    tableNumber
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 8) || "TBL";
  const randomPart = crypto.randomBytes(6).toString("hex").toUpperCase();
  return `${prefix}-${randomPart}`;
}

/**
 * Constant-time string comparison for HMAC hex signatures.
 */
export function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Compute HMAC-SHA256 hex digest.
 */
export function hmacSha256Hex(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}
