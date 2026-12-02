"use client";

import { X } from "lucide-react";
import {
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/shared/badges";
import { formatBusinessTime, formatINR } from "@/lib/utils";
import type { OrderWithDetails } from "@/types/database";

interface OrderDetailsModalProps {
  order: OrderWithDetails | null;
  timezone: string;
  onClose: () => void;
}

/**
 * Isolated order breakdown modal for inspecting items, taxes, and status timeline.
 */
export function OrderDetailsModal({
  order,
  timezone,
  onClose,
}: OrderDetailsModalProps) {
  if (!order) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="p-5 border-b border-[#e8ded1] flex items-center justify-between bg-[#fffbf5]">
          <div>
            <h3 className="font-mono font-bold text-lg text-[#1c1917]">
              {order.order_number} • {order.table_number_snapshot}
            </h3>
            <p className="text-xs text-[#6b5e54]">
              Invoice: {order.invoice_number} • {order.customer_phone}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-[#f5efe6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-sm">
          <div className="flex items-center gap-2">
            <OrderStatusBadge status={order.order_status} />
            <PaymentStatusBadge status={order.payment_status} />
            <span className="text-xs font-mono bg-[#f5efe6] px-2 py-0.5 rounded">
              {order.payment_method}
            </span>
          </div>

          <div className="divide-y divide-[#f5efe6] border border-[#e8ded1] rounded-2xl p-3">
            {order.items.map((it) => (
              <div key={it.id} className="py-2 flex justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {it.quantity}× {it.product_name_snapshot}
                  </p>
                  {it.customizations.length > 0 && (
                    <p className="text-xs text-[#6b5e54]">
                      {it.customizations
                        .map((c) => c.option_name_snapshot)
                        .join(", ")}
                    </p>
                  )}
                </div>
                <span className="font-mono font-semibold">
                  {formatINR(it.line_total_paise)}
                </span>
              </div>
            ))}
          </div>

          <div className="bg-[#f5efe6] rounded-2xl p-3.5 space-y-1 text-xs">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="font-mono">
                {formatINR(order.subtotal_paise)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>GST ({Number(order.gst_percentage_snapshot)}%)</span>
              <span className="font-mono">{formatINR(order.tax_paise)}</span>
            </div>
            <div className="flex justify-between font-bold text-sm pt-1 border-t border-[#e8ded1]">
              <span>Total</span>
              <span className="font-mono">{formatINR(order.total_paise)}</span>
            </div>
          </div>

          <div>
            <h4 className="font-bold text-xs uppercase tracking-wider text-[#6b5e54] mb-2">
              Status Timeline
            </h4>
            <div className="space-y-1.5 text-xs">
              {order.status_history.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between bg-[#fffbf5] px-3 py-2 rounded-xl border border-[#f5efe6]"
                >
                  <span className="font-semibold">
                    {h.new_status}
                    {h.note ? ` — ${h.note}` : ""}
                  </span>
                  <span className="font-mono text-[#6b5e54]">
                    {formatBusinessTime(h.changed_at, timezone)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
