"use client";

import {
  Check,
  ChefHat,
  Clock,
  CreditCard,
  Eye,
  FileDown,
  MessageCircle,
  Utensils,
  XCircle,
} from "lucide-react";
import { memo, useEffect, useState } from "react";
import {
  FoodTypeBadge,
  PaymentStatusBadge,
} from "@/components/shared/badges";
import {
  formatBusinessTime,
  formatINR,
  getElapsedMinutes,
} from "@/lib/utils";
import { buildWhatsAppCustomerContactUrl } from "@/lib/whatsapp";
import type { OrderStatus, OrderWithDetails } from "@/types/database";

interface OrderCardProps {
  order: OrderWithDetails;
  timezone: string;
  isBusy: boolean;
  nextStatus?: OrderStatus;
  nextLabel?: string;
  onAdvanceStatus: (orderId: string, status: OrderStatus) => void;
  onMarkPaid: (orderId: string) => void;
  onSelectOrder: (order: OrderWithDetails) => void;
  onRequestCancel: (order: OrderWithDetails) => void;
}

function LiveElapsedBadge({ placedAt }: { placedAt: string }) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTick((t) => t + 1);
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const elapsed = getElapsedMinutes(placedAt);

  return (
    <span className="inline-flex items-center gap-0.5 font-semibold text-[#d9431a]">
      <Clock className="h-3 w-3" /> {elapsed}m ago
    </span>
  );
}

/**
 * Memoized Kanban order card so unrelated board updates, search keystrokes,
 * or single-card busy states do not re-render unchanged order cards.
 */
export const OrderCard = memo(function OrderCard({
  order,
  timezone,
  isBusy,
  nextStatus,
  nextLabel,
  onAdvanceStatus,
  onMarkPaid,
  onSelectOrder,
  onRequestCancel,
}: OrderCardProps) {
  const totalQty = order.items.reduce((s, it) => s + it.quantity, 0);
  const isActive =
    order.order_status !== "COMPLETED" && order.order_status !== "CANCELLED";

  return (
    <div className="bg-white rounded-2xl border border-[#e8ded1] p-3.5 shadow-2xs space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono font-bold text-sm text-[#1c1917]">
              {order.order_number}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[#1c1917] text-white text-[11px] font-bold">
              {order.table_number_snapshot}
            </span>
          </div>
          <p className="text-[11px] text-[#6b5e54] mt-1 flex items-center gap-1.5">
            <span>{formatBusinessTime(order.placed_at, timezone)}</span>
            {isActive && <LiveElapsedBadge placedAt={order.placed_at} />}
          </p>
        </div>
        <div className="text-right">
          <span className="font-mono font-bold text-sm text-[#1c1917]">
            {formatINR(order.total_paise)}
          </span>
          <p className="text-[11px] font-mono text-[#6b5e54]">
            {order.customer_phone}
          </p>
        </div>
      </div>

      {/* Payment Badges */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-stone-100 text-stone-800 border border-stone-200">
            {order.payment_method}
          </span>
          <PaymentStatusBadge status={order.payment_status} />
        </div>
        <span className="text-[11px] font-semibold text-[#6b5e54]">
          {totalQty} item{totalQty === 1 ? "" : "s"}
        </span>
      </div>

      {order.payment_method === "UPI" &&
        (order.payment_status === "PENDING" ||
          order.payment_status === "FAILED") &&
        order.order_status !== "CANCELLED" && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-2.5 py-1.5 text-[11px] font-bold text-red-800">
            Awaiting UPI Payment — Verify before preparing
          </div>
        )}

      {/* Items & Customizations */}
      <div className="bg-[#fffbf5] rounded-xl p-2.5 border border-[#f5efe6] space-y-1.5 text-xs">
        {order.items.map((item) => (
          <div key={item.id}>
            <div className="flex items-center gap-1.5 font-semibold text-[#1c1917]">
              <FoodTypeBadge type={item.food_type_snapshot} />
              <span>
                {item.quantity}× {item.product_name_snapshot}
              </span>
            </div>
            {item.customizations.length > 0 && (
              <p className="text-[11px] text-[#6b5e54] pl-5">
                {item.customizations
                  .map((c) => c.option_name_snapshot)
                  .join(", ")}
              </p>
            )}
            {item.special_note && (
              <p className="text-[11px] italic text-amber-800 pl-5">
                Note: {item.special_note}
              </p>
            )}
          </div>
        ))}
        {order.special_instructions && (
          <p className="text-[11px] text-[#d9431a] font-medium pt-1 border-t border-[#e8ded1]">
            Instruction: {order.special_instructions}
          </p>
        )}
      </div>

      {/* Quick Actions */}
      <div className="space-y-2 pt-1">
        {nextStatus && nextLabel && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onAdvanceStatus(order.id, nextStatus)}
            className="w-full py-2.5 px-3 rounded-xl bg-[#d9431a] hover:bg-[#b83612] disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition"
          >
            {nextStatus === "PREPARING" && <ChefHat className="h-4 w-4" />}
            {nextStatus === "READY" && <Utensils className="h-4 w-4" />}
            {nextStatus === "COMPLETED" && <Check className="h-4 w-4" />}
            <span>{isBusy ? "Updating..." : nextLabel}</span>
          </button>
        )}

        {order.payment_method === "COUNTER" &&
          order.payment_status === "PENDING" &&
          order.order_status !== "CANCELLED" && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onMarkPaid(order.id)}
              className="w-full py-2 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition"
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>Mark Counter Payment Paid</span>
            </button>
          )}

        <div className="flex items-center justify-between gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => onSelectOrder(order)}
            className="flex-1 py-1.5 px-2 rounded-lg border border-[#e8ded1] text-[11px] font-semibold text-[#1c1917] hover:bg-[#f5efe6] flex items-center justify-center gap-1"
          >
            <Eye className="h-3 w-3" /> Details
          </button>
          <a
            href={`/api/orders/${order.id}/bill/pdf`}
            className="flex-1 py-1.5 px-2 rounded-lg border border-[#e8ded1] text-[11px] font-semibold text-[#1c1917] hover:bg-[#f5efe6] flex items-center justify-center gap-1"
          >
            <FileDown className="h-3 w-3" /> Bill PDF
          </a>
          <a
            href={buildWhatsAppCustomerContactUrl(
              order.customer_phone,
              order.order_number,
              order.table_number_snapshot
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="py-1.5 px-2 rounded-lg border border-emerald-300 bg-emerald-50 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 flex items-center justify-center"
            title="Message customer on WhatsApp"
          >
            <MessageCircle className="h-3.5 w-3.5" />
          </a>
          {isActive && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onRequestCancel(order)}
              className="py-1.5 px-2 rounded-lg border border-red-200 bg-red-50 text-[11px] font-semibold text-red-700 hover:bg-red-100"
              title="Cancel Order"
            >
              <XCircle className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
