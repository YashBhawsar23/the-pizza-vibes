import { jsPDF } from "jspdf";
import { calculateTaxBreakdown, formatBusinessTime, formatINR } from "@/lib/utils";
import type { OrderWithDetails, RestaurantSettings } from "@/types/database";

function formatMoneyForPdf(paise: number): string {
  const rupees = (paise / 100).toFixed(2);
  return `INR ${rupees}`;
}

export function generateInvoicePdfBytes(
  order: OrderWithDetails,
  settings: Pick<
    RestaurantSettings,
    "restaurant_name" | "address" | "phone" | "gstin" | "timezone"
  >
): Uint8Array {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 18;

  // Header band
  doc.setFillColor(28, 25, 23);
  doc.rect(0, 0, pageWidth, 34, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text(settings.restaurant_name || "The Pizza Vibes", 14, 15);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(settings.address || "", 14, 21, { maxWidth: 115 });
  doc.text(`Phone: ${settings.phone || ""}`, 14, 28);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("TAX INVOICE", pageWidth - 14, 15, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Invoice #: ${order.invoice_number}`, pageWidth - 14, 21, {
    align: "right",
  });
  if (settings.gstin) {
    doc.text(`GSTIN: ${settings.gstin}`, pageWidth - 14, 27, {
      align: "right",
    });
  }

  y = 44;
  doc.setTextColor(28, 25, 23);
  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.text(`Order #: ${order.order_number}`, 14, y);
  doc.text(`Table: ${order.table_number_snapshot}`, pageWidth - 14, y, {
    align: "right",
  });

  y += 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(
    `Date: ${formatBusinessTime(order.placed_at, settings.timezone || "Asia/Kolkata")}`,
    14,
    y
  );
  doc.text(`Customer: ${order.customer_phone}`, pageWidth - 14, y, {
    align: "right",
  });

  y += 6;
  doc.text(
    `Payment Method: ${order.payment_method} | Payment Status: ${order.payment_status}`,
    14,
    y
  );
  doc.text(`Order Status: ${order.order_status}`, pageWidth - 14, y, {
    align: "right",
  });

  // Table header
  y += 9;
  doc.setFillColor(245, 239, 230);
  doc.rect(14, y - 4, pageWidth - 28, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("Item", 16, y + 1);
  doc.text("Qty", 122, y + 1, { align: "right" });
  doc.text("Unit Price", 155, y + 1, { align: "right" });
  doc.text("Amount", pageWidth - 16, y + 1, { align: "right" });

  y += 9;
  doc.setFont("helvetica", "normal");

  for (const item of order.items) {
    if (y > 260) {
      doc.addPage();
      y = 20;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    const wrappedName = doc.splitTextToSize(item.product_name_snapshot, 96) as string[];
    doc.text(wrappedName, 16, y);
    doc.setFont("helvetica", "normal");
    doc.text(String(item.quantity), 122, y, { align: "right" });
    doc.text(formatMoneyForPdf(item.unit_final_price_paise), 155, y, {
      align: "right",
    });
    doc.text(formatMoneyForPdf(item.line_total_paise), pageWidth - 16, y, {
      align: "right",
    });
    y += Math.max(1, wrappedName.length) * 4.8;

    if (item.customizations.length > 0) {
      doc.setFontSize(8);
      doc.setTextColor(107, 94, 84);
      const custSummary = item.customizations
        .map((c) =>
          c.price_paise > 0
            ? `${c.option_name_snapshot} (+${formatMoneyForPdf(c.price_paise)})`
            : c.option_name_snapshot
        )
        .join(", ");
      const wrapped = doc.splitTextToSize(custSummary, 100);
      doc.text(wrapped, 18, y);
      y += wrapped.length * 4;
      doc.setTextColor(28, 25, 23);
    }

    if (item.special_note) {
      doc.setFontSize(8);
      doc.setTextColor(107, 94, 84);
      doc.text(`Note: ${item.special_note}`, 18, y);
      y += 4;
      doc.setTextColor(28, 25, 23);
    }

    doc.setDrawColor(232, 222, 209);
    doc.line(14, y, pageWidth - 14, y);
    y += 5;
  }

  // Totals breakdown
  y += 4;
  const taxBreakdown = calculateTaxBreakdown(
    order.subtotal_paise,
    order.discount_paise,
    Number(order.gst_percentage_snapshot),
    order.tax_inclusive_snapshot
  );

  const labelX = 130;
  const valX = pageWidth - 16;

  doc.setFontSize(9.5);
  doc.text("Subtotal:", labelX, y);
  doc.text(formatMoneyForPdf(order.subtotal_paise), valX, y, { align: "right" });
  y += 5.5;

  if (order.discount_paise > 0) {
    doc.text("Discount:", labelX, y);
    doc.text(`-${formatMoneyForPdf(order.discount_paise)}`, valX, y, {
      align: "right",
    });
    y += 5.5;
  }

  const halfRate = (Number(order.gst_percentage_snapshot) / 2).toFixed(2);
  doc.text(`CGST (${halfRate}%):`, labelX, y);
  doc.text(formatMoneyForPdf(taxBreakdown.cgstPaise), valX, y, {
    align: "right",
  });
  y += 5.5;

  doc.text(`SGST (${halfRate}%):`, labelX, y);
  doc.text(formatMoneyForPdf(taxBreakdown.sgstPaise), valX, y, {
    align: "right",
  });
  y += 6;

  doc.setDrawColor(28, 25, 23);
  doc.line(labelX, y - 2, valX, y - 2);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.text("Grand Total:", labelX, y + 3);
  doc.text(formatMoneyForPdf(order.total_paise), valX, y + 3, {
    align: "right",
  });

  // Footer
  y += 18;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(107, 94, 84);
  doc.text(
    "Thank you for dining at The Pizza Vibes! This is a computer-generated invoice.",
    pageWidth / 2,
    y,
    { align: "center" }
  );

  const arrayBuffer = doc.output("arraybuffer");
  return new Uint8Array(arrayBuffer);
}

export function getDisplayCurrencyNote(paise: number): string {
  return formatINR(paise);
}
