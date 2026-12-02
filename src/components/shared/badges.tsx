import { Flame } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FoodType, OrderStatus, PaymentStatus } from "@/types/database";

export function PizzaVibesBrand({
  subtitle,
  dark = false,
}: {
  subtitle?: string;
  dark?: boolean;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#d9431a] to-[#f59e0b] flex items-center justify-center text-white shadow-sm shrink-0">
        <Flame className="h-5 w-5" />
      </div>
      <div>
        <div
          className={cn(
            "font-bold tracking-tight text-lg leading-none",
            dark ? "text-white" : "text-[#1c1917]"
          )}
          style={{ fontFamily: "var(--font-display)" }}
        >
          The Pizza Vibes
        </div>
        {subtitle && (
          <p
            className={cn(
              "text-xs mt-0.5",
              dark ? "text-stone-300" : "text-[#6b5e54]"
            )}
          >
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}

export function FoodTypeBadge({ type }: { type: FoodType }) {
  const config =
    type === "VEG"
      ? { border: "border-green-700", dot: "bg-green-700", label: "Veg" }
      : type === "NON_VEG"
        ? { border: "border-red-700", dot: "bg-red-700", label: "Non-Veg" }
        : { border: "border-amber-700", dot: "bg-amber-700", label: "Egg" };

  return (
    <span
      title={config.label}
      aria-label={config.label}
      className={cn(
        "inline-flex items-center justify-center h-4 w-4 rounded-[3px] border-[1.5px] bg-white shrink-0",
        config.border
      )}
    >
      <span className={cn("h-2 w-2 rounded-full", config.dot)} />
    </span>
  );
}

const ORDER_STATUS_STYLES: Record<
  OrderStatus,
  { bg: string; text: string; label: string }
> = {
  PLACED: {
    bg: "bg-amber-100 border-amber-300",
    text: "text-amber-900",
    label: "Order Placed",
  },
  PREPARING: {
    bg: "bg-orange-100 border-orange-300",
    text: "text-orange-900",
    label: "Preparing",
  },
  READY: {
    bg: "bg-emerald-100 border-emerald-300",
    text: "text-emerald-900",
    label: "Ready to Serve",
  },
  COMPLETED: {
    bg: "bg-stone-200 border-stone-300",
    text: "text-stone-800",
    label: "Completed",
  },
  CANCELLED: {
    bg: "bg-red-100 border-red-300",
    text: "text-red-900",
    label: "Cancelled",
  },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const s = ORDER_STATUS_STYLES[status] ?? ORDER_STATUS_STYLES.PLACED;
  return (
    <span
      className={cn(
        "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border",
        s.bg,
        s.text
      )}
    >
      {s.label}
    </span>
  );
}

const PAYMENT_STATUS_STYLES: Record<
  PaymentStatus,
  { bg: string; text: string; label: string }
> = {
  PENDING: {
    bg: "bg-amber-50 border-amber-300",
    text: "text-amber-800",
    label: "Payment Pending",
  },
  PAID: {
    bg: "bg-emerald-50 border-emerald-300",
    text: "text-emerald-800",
    label: "Paid",
  },
  FAILED: {
    bg: "bg-red-50 border-red-300",
    text: "text-red-800",
    label: "Failed",
  },
  REFUNDED: {
    bg: "bg-purple-50 border-purple-300",
    text: "text-purple-800",
    label: "Refunded",
  },
  PARTIALLY_REFUNDED: {
    bg: "bg-purple-50 border-purple-300",
    text: "text-purple-800",
    label: "Partially Refunded",
  },
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const s = PAYMENT_STATUS_STYLES[status] ?? PAYMENT_STATUS_STYLES.PENDING;
  return (
    <span
      className={cn(
        "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border",
        s.bg,
        s.text
      )}
    >
      {s.label}
    </span>
  );
}
