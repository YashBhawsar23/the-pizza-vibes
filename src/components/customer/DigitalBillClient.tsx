"use client";

import {
  ArrowLeft,
  Download,
  MessageCircle,
  Printer,
} from "lucide-react";
import Link from "next/link";
import {
  PaymentStatusBadge,
  PizzaVibesBrand,
} from "@/components/shared/badges";
import {
  calculateTaxBreakdown,
  formatBusinessTime,
  formatINR,
} from "@/lib/utils";
import { buildWhatsAppBillShareUrl } from "@/lib/whatsapp";
import type { OrderWithDetails, RestaurantSettings } from "@/types/database";

interface Props {
  order: OrderWithDetails;
  settings: RestaurantSettings;
  accessToken: string;
}

export function DigitalBillClient({ order, settings, accessToken }: Props) {
  const tax = calculateTaxBreakdown(
    order.subtotal_paise,
    order.discount_paise,
    Number(order.gst_percentage_snapshot),
    order.tax_inclusive_snapshot
  );

  const halfRate = (Number(order.gst_percentage_snapshot) / 2).toFixed(2);
  const billPath = `/order/${order.id}/bill?token=${encodeURIComponent(accessToken)}`;
  const appBase =
    typeof window !== "undefined"
      ? window.location.origin
      : process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const fullBillUrl = `${appBase}${billPath}`;
  const whatsappUrl = buildWhatsAppBillShareUrl(
    order,
    fullBillUrl,
    settings.restaurant_name,
    settings.timezone
  );

  const pdfDownloadUrl = `/api/orders/${order.id}/bill/pdf?token=${encodeURIComponent(accessToken)}`;

  return (
    <div className="min-h-screen bg-[#fffbf5] pb-16">
      <div className="no-print bg-white border-b border-[#e8ded1]">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <Link
            href={`/order/${order.id}/tracking?token=${encodeURIComponent(accessToken)}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1c1917] hover:text-[#d9431a]"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Tracking
          </Link>
          <div className="flex items-center gap-2">
            <a
              href={pdfDownloadUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1c1917] text-white text-xs font-bold hover:bg-[#292524]"
            >
              <Download className="h-3.5 w-3.5" /> Download PDF
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#e8ded1] bg-white text-xs font-bold text-[#1c1917] hover:bg-[#f5efe6]"
            >
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
          </div>
        </div>
      </div>

      <main className="max-w-2xl mx-auto px-4 pt-6 space-y-4">
        <div className="bg-white rounded-3xl border border-[#e8ded1] shadow-sm overflow-hidden">
          {/* Brand Invoice Header */}
          <div className="bg-[#1c1917] text-white p-6 flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <PizzaVibesBrand dark />
              <p className="text-xs text-stone-300 max-w-xs">
                {settings.address}
              </p>
              <p className="text-xs text-stone-300">Phone: {settings.phone}</p>
              {settings.gstin && (
                <p className="text-xs font-mono text-amber-300">
                  GSTIN: {settings.gstin}
                </p>
              )}
            </div>

            <div className="text-left sm:text-right space-y-1">
              <p className="text-xs uppercase tracking-widest text-[#f59e0b] font-bold">
                Tax Invoice
              </p>
              <p className="text-lg font-mono font-bold">
                {order.invoice_number}
              </p>
              <p className="text-xs text-stone-300 font-mono">
                Order: {order.order_number}
              </p>
              <PaymentStatusBadge status={order.payment_status} />
            </div>
          </div>

          {/* Customer & Table Metadata */}
          <div className="p-6 border-b border-[#e8ded1] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-[#fffbf5]">
            <div>
              <p className="text-[#6b5e54]">Table</p>
              <p className="font-bold text-[#1c1917] mt-0.5">
                {order.table_number_snapshot}
              </p>
            </div>
            <div>
              <p className="text-[#6b5e54]">Customer Mobile</p>
              <p className="font-mono font-bold text-[#1c1917] mt-0.5">
                {order.customer_phone}
              </p>
            </div>
            <div>
              <p className="text-[#6b5e54]">Payment Mode</p>
              <p className="font-bold text-[#1c1917] mt-0.5">
                {order.payment_method}
              </p>
            </div>
            <div>
              <p className="text-[#6b5e54]">Date &amp; Time</p>
              <p className="font-semibold text-[#1c1917] mt-0.5">
                {formatBusinessTime(order.placed_at, settings.timezone)}
              </p>
            </div>
          </div>

          {/* Itemized Table */}
          <div className="p-6">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#e8ded1] text-left text-xs text-[#6b5e54]">
                  <th className="pb-2.5 font-semibold">Item</th>
                  <th className="pb-2.5 font-semibold text-right">Qty</th>
                  <th className="pb-2.5 font-semibold text-right">Rate</th>
                  <th className="pb-2.5 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5efe6]">
                {order.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 pr-2">
                      <p className="font-semibold text-[#1c1917]">
                        {item.product_name_snapshot}
                      </p>
                      {item.customizations.length > 0 && (
                        <p className="text-xs text-[#6b5e54]">
                          {item.customizations
                            .map((c) =>
                              c.price_paise > 0
                                ? `${c.option_name_snapshot} (+${formatINR(c.price_paise, false)})`
                                : c.option_name_snapshot
                            )
                            .join(", ")}
                        </p>
                      )}
                    </td>
                    <td className="py-3 text-right font-mono">{item.quantity}</td>
                    <td className="py-3 text-right font-mono">
                      {formatINR(item.unit_final_price_paise)}
                    </td>
                    <td className="py-3 text-right font-mono font-semibold">
                      {formatINR(item.line_total_paise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Tax & Totals */}
            <div className="mt-5 pt-4 border-t border-[#e8ded1] space-y-1.5 text-sm max-w-xs ml-auto">
              <div className="flex justify-between text-[#6b5e54]">
                <span>Subtotal</span>
                <span className="font-mono">{formatINR(order.subtotal_paise)}</span>
              </div>
              {order.discount_paise > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono">
                    -{formatINR(order.discount_paise)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-[#6b5e54]">
                <span>CGST ({halfRate}%)</span>
                <span className="font-mono">{formatINR(tax.cgstPaise)}</span>
              </div>
              <div className="flex justify-between text-[#6b5e54]">
                <span>SGST ({halfRate}%)</span>
                <span className="font-mono">{formatINR(tax.sgstPaise)}</span>
              </div>
              <div className="flex justify-between font-bold text-base text-[#1c1917] pt-2 border-t border-[#e8ded1]">
                <span>Grand Total</span>
                <span className="font-mono">{formatINR(order.total_paise)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* WhatsApp & PDF Share Actions */}
        <div className="no-print bg-white rounded-3xl border border-[#e8ded1] p-5 space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 bg-[#15803d] hover:bg-[#166534] text-white font-bold py-3 px-4 rounded-2xl flex items-center justify-center gap-2 transition"
            >
              <MessageCircle className="h-5 w-5" />
              <span>Share Bill via WhatsApp</span>
            </a>
            <a
              href={pdfDownloadUrl}
              className="flex-1 bg-[#d9431a] hover:bg-[#b83612] text-white font-bold py-3 px-4 rounded-2xl flex items-center justify-center gap-2 transition"
            >
              <Download className="h-5 w-5" />
              <span>Download PDF Invoice</span>
            </a>
          </div>
          <p className="text-[11px] text-[#6b5e54] text-center">
            Note: WhatsApp opens with a pre-filled itemized summary and a link
            to view or download this PDF bill (PDF files are downloaded
            directly above).
          </p>
        </div>
      </main>
    </div>
  );
}
