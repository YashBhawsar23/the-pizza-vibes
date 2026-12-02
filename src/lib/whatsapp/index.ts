import { formatBusinessTime, formatINR } from "@/lib/utils";
import type { OrderWithDetails } from "@/types/database";

/**
 * Build a WhatsApp-compatible wa.me share link for the digital bill summary.
 * Note: wa.me links pre-fill a message and link to the digital bill page;
 * they do NOT auto-attach a PDF binary without WhatsApp Business Platform API.
 */
export function buildWhatsAppBillShareUrl(
  order: OrderWithDetails,
  billUrl: string,
  restaurantName = "The Pizza Vibes",
  timezone = "Asia/Kolkata"
): string {
  const phoneDigits = order.customer_phone.replace(/\D/g, "");
  const itemsLines = order.items
    .map((item) => {
      const custText =
        item.customizations.length > 0
          ? ` (${item.customizations.map((c) => c.option_name_snapshot).join(", ")})`
          : "";
      return `• ${item.product_name_snapshot}${custText} × ${item.quantity} = ${formatINR(item.line_total_paise)}`;
    })
    .join("\n");

  const message = [
    `*${restaurantName} — Digital Bill*`,
    `Invoice: ${order.invoice_number}`,
    `Order: ${order.order_number} | ${order.table_number_snapshot}`,
    `Date: ${formatBusinessTime(order.placed_at, timezone)}`,
    ``,
    `*Items:*`,
    itemsLines,
    ``,
    `Subtotal: ${formatINR(order.subtotal_paise)}`,
    order.discount_paise > 0
      ? `Discount: -${formatINR(order.discount_paise)}`
      : null,
    `GST (${order.gst_percentage_snapshot}%): ${formatINR(order.tax_paise)}`,
    `*Total: ${formatINR(order.total_paise)}*`,
    `Payment: ${order.payment_method} (${order.payment_status})`,
    ``,
    `View & download PDF bill: ${billUrl}`,
  ]
    .filter((line) => line !== null)
    .join("\n");

  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;
}

export function buildWhatsAppCustomerContactUrl(
  customerPhone: string,
  orderNumber: string,
  tableNumber: string
): string {
  const phoneDigits = customerPhone.replace(/\D/g, "");
  const msg = `Hello from The Pizza Vibes! Regarding your order ${orderNumber} at ${tableNumber}: `;
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(msg)}`;
}
