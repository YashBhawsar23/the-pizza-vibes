import QRCode from "qrcode";

export function buildTableMenuUrl(baseUrl: string, qrToken: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return `${cleanBase}/menu/${encodeURIComponent(qrToken)}`;
}

export async function generateQrDataUrl(targetUrl: string): Promise<string> {
  return QRCode.toDataURL(targetUrl, {
    width: 512,
    margin: 2,
    color: {
      dark: "#1C1917",
      light: "#FFFFFF",
    },
    errorCorrectionLevel: "H",
  });
}

export async function generateQrSvgString(targetUrl: string): Promise<string> {
  return QRCode.toString(targetUrl, {
    type: "svg",
    width: 512,
    margin: 2,
    color: {
      dark: "#1C1917",
      light: "#FFFFFF",
    },
    errorCorrectionLevel: "H",
  });
}
