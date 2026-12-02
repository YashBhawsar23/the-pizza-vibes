"use client";

import {
  CheckCircle2,
  ChefHat,
  Clock,
  FileText,
  RefreshCw,
  Star,
  Utensils,
  Wifi,
  WifiOff,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import {
  FoodTypeBadge,
  OrderStatusBadge,
  PaymentStatusBadge,
  PizzaVibesBrand,
} from "@/components/shared/badges";
import { createClient } from "@/lib/supabase/client";
import { cn, formatBusinessTime, formatINR } from "@/lib/utils";
import type { OrderStatus, OrderWithDetails } from "@/types/database";

interface Props {
  initialOrder: OrderWithDetails;
  accessToken: string;
  restaurantName: string;
  googleReviewUrl: string;
  timezone: string;
}

const TIMELINE_STEPS: Array<{
  status: OrderStatus;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    status: "PLACED",
    title: "Order Placed",
    subtitle: "Your order has been received successfully.",
    icon: CheckCircle2,
  },
  {
    status: "PREPARING",
    title: "Preparing",
    subtitle: "Our kitchen has started preparing your food.",
    icon: ChefHat,
  },
  {
    status: "READY",
    title: "Ready",
    subtitle: "Your order is ready! Please wait for it to be served.",
    icon: Utensils,
  },
  {
    status: "COMPLETED",
    title: "Completed",
    subtitle: "Enjoy your meal. Thank you for visiting The Pizza Vibes!",
    icon: Star,
  },
];

const STATUS_INDEX: Record<OrderStatus, number> = {
  PLACED: 0,
  PREPARING: 1,
  READY: 2,
  COMPLETED: 3,
  CANCELLED: -1,
};

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine;
}

function getServerOnlineSnapshot() {
  return true;
}

export function OrderTrackingClient({
  initialOrder,
  accessToken,
  restaurantName,
  googleReviewUrl,
  timezone,
}: Props) {
  const [order, setOrder] = useState<OrderWithDetails>(initialOrder);
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getServerOnlineSnapshot
  );
  const [realtimeState, setRealtimeState] = useState<
    "CONNECTING" | "LIVE" | "RECONNECTING"
  >("CONNECTING");
  const [syncing, setSyncing] = useState(false);

  const refetchLatestOrder = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await fetch(
        `/api/orders/${order.id}?token=${encodeURIComponent(accessToken)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.order) {
          setOrder(data.order);
        }
      }
    } catch {
      // Ignore transient offline errors; next reconnect will refetch
    } finally {
      setSyncing(false);
    }
  }, [order.id, accessToken]);

  useEffect(() => {
    const handleOnline = () => {
      setRealtimeState("RECONNECTING");
      void refetchLatestOrder();
    };
    const handleOffline = () => {
      setRealtimeState("RECONNECTING");
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void refetchLatestOrder();
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);

    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null =
      null;

    try {
      const supabase = createClient();
      channel = supabase
        .channel(`order-live-${accessToken}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "order_live_status",
            filter: `public_access_token=eq.${accessToken}`,
          },
          () => {
            void refetchLatestOrder();
          }
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            setRealtimeState("LIVE");
            void refetchLatestOrder();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            setRealtimeState("RECONNECTING");
          }
        });
    } catch {
      queueMicrotask(() => setRealtimeState("RECONNECTING"));
    }

    // Gentle safety sync every 25s in case WebSocket was silently dropped
    const intervalId = window.setInterval(() => {
      if (navigator.onLine && order.order_status !== "COMPLETED" && order.order_status !== "CANCELLED") {
        void refetchLatestOrder();
      }
    }, 25000);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(intervalId);
      if (channel) {
        try {
          const supabase = createClient();
          void supabase.removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  }, [accessToken, refetchLatestOrder, order.order_status]);

  const currentIdx = STATUS_INDEX[order.order_status];

  const getTimestampForStep = (status: OrderStatus): string | null => {
    if (status === "PLACED") return order.placed_at;
    if (status === "PREPARING") return order.preparing_at;
    if (status === "READY") return order.ready_at;
    if (status === "COMPLETED") return order.completed_at;
    return null;
  };

  return (
    <div className="min-h-screen bg-[#fffbf5] pb-16">
      <header className="bg-white border-b border-[#e8ded1] sticky top-0 z-20">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <PizzaVibesBrand subtitle={restaurantName} />
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border",
                !isOnline
                  ? "bg-red-50 border-red-200 text-red-700"
                  : realtimeState === "LIVE"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                    : "bg-amber-50 border-amber-200 text-amber-800"
              )}
            >
              {!isOnline ? (
                <>
                  <WifiOff className="h-3 w-3" /> Offline
                </>
              ) : realtimeState === "LIVE" ? (
                <>
                  <Wifi className="h-3 w-3" /> Live Updates
                </>
              ) : (
                <>
                  <RefreshCw className="h-3 w-3 animate-spin" /> Syncing
                </>
              )}
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-5 space-y-5">
        {/* Order Header Card */}
        <section className="bg-white rounded-3xl border border-[#e8ded1] p-5 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#6b5e54]">
                {order.table_number_snapshot} •{" "}
                {formatBusinessTime(order.placed_at, timezone)}
              </p>
              <h1 className="text-2xl font-bold font-mono text-[#1c1917] mt-0.5">
                {order.order_number}
              </h1>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <OrderStatusBadge status={order.order_status} />
              <PaymentStatusBadge status={order.payment_status} />
            </div>
          </div>

          {order.order_status !== "COMPLETED" &&
            order.order_status !== "CANCELLED" && (
              <div className="bg-[#fff4ef] border border-[#f8d3c5] rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Clock className="h-5 w-5 text-[#d9431a] shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-[#1c1917]">
                      Estimated Prep Time: ~{order.estimated_prep_minutes} mins
                    </p>
                    <p className="text-[11px] text-[#6b5e54]">
                      This is an estimate based on kitchen load and not a
                      guaranteed completion time.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void refetchLatestOrder()}
                  className="p-2 rounded-xl bg-white border border-[#e8ded1] text-[#6b5e54] hover:text-[#1c1917]"
                  title="Refresh order status"
                  aria-label="Refresh order status"
                >
                  <RefreshCw
                    className={cn("h-4 w-4", syncing && "animate-spin")}
                  />
                </button>
              </div>
            )}

          {order.payment_method === "COUNTER" &&
            order.payment_status === "PENDING" &&
            order.order_status !== "CANCELLED" && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs text-amber-900">
                <strong>Pay at Counter selected:</strong> Please pay{" "}
                <span className="font-mono font-bold">
                  {formatINR(order.total_paise)}
                </span>{" "}
                at the cash counter. The owner will mark your payment as Paid
                once collected.
              </div>
            )}
        </section>

        {/* Progress Timeline */}
        <section className="bg-white rounded-3xl border border-[#e8ded1] p-5 shadow-2xs">
          <h2 className="font-bold text-base text-[#1c1917] mb-4">
            Live Order Progress
          </h2>

          {order.order_status === "CANCELLED" ? (
            <div className="p-4 rounded-2xl bg-red-50 border border-red-200 flex items-start gap-3 text-red-900">
              <XCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-sm">Order Cancelled</p>
                <p className="text-xs text-red-800 mt-0.5">
                  {order.cancellation_reason ||
                    "This order was cancelled by the restaurant."}
                </p>
                {order.cancelled_at && (
                  <p className="text-[11px] text-red-700 mt-1">
                    {formatBusinessTime(order.cancelled_at, timezone)}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {TIMELINE_STEPS.map((step, idx) => {
                const isDone = currentIdx >= idx;
                const isCurrent = currentIdx === idx;
                const StepIcon = step.icon;
                const ts = getTimestampForStep(step.status);

                return (
                  <div key={step.status} className="flex items-start gap-3.5">
                    <div className="flex flex-col items-center">
                      <div
                        className={cn(
                          "h-9 w-9 rounded-full flex items-center justify-center border-2 transition",
                          isDone
                            ? "bg-[#d9431a] border-[#d9431a] text-white"
                            : "bg-[#f5efe6] border-[#e8ded1] text-[#6b5e54]",
                          isCurrent && "ring-4 ring-[#d9431a]/20"
                        )}
                      >
                        <StepIcon className="h-4 w-4" />
                      </div>
                      {idx < TIMELINE_STEPS.length - 1 && (
                        <div
                          className={cn(
                            "w-0.5 h-7 mt-1 rounded-full",
                            currentIdx > idx ? "bg-[#d9431a]" : "bg-[#e8ded1]"
                          )}
                        />
                      )}
                    </div>

                    <div className="flex-1 pt-1">
                      <div className="flex items-center justify-between gap-2">
                        <p
                          className={cn(
                            "font-bold text-sm",
                            isDone ? "text-[#1c1917]" : "text-[#6b5e54]"
                          )}
                        >
                          {step.title}
                        </p>
                        {ts && (
                          <span className="text-[11px] font-mono text-[#6b5e54]">
                            {formatBusinessTime(ts, timezone, {
                              hour: "2-digit",
                              minute: "2-digit",
                              hour12: true,
                            })}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#6b5e54] mt-0.5">
                        {step.subtitle}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Actions: Digital Bill & Feedback */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Link
            href={`/order/${order.id}/bill?token=${encodeURIComponent(accessToken)}`}
            className="bg-[#1c1917] hover:bg-[#292524] text-white rounded-2xl p-4 flex items-center justify-between shadow-sm transition"
          >
            <div className="flex items-center gap-3">
              <FileText className="h-5 w-5 text-[#f59e0b]" />
              <div>
                <p className="font-bold text-sm">Digital Bill &amp; PDF</p>
                <p className="text-[11px] text-stone-300">
                  Download PDF or share on WhatsApp
                </p>
              </div>
            </div>
            <span className="text-sm font-bold">→</span>
          </Link>

          {order.order_status === "COMPLETED" ? (
            <Link
              href={`/order/${order.id}/feedback?token=${encodeURIComponent(accessToken)}`}
              className="bg-[#d9431a] hover:bg-[#b83612] text-white rounded-2xl p-4 flex items-center justify-between shadow-sm transition"
            >
              <div className="flex items-center gap-3">
                <Star className="h-5 w-5 text-amber-200" />
                <div>
                  <p className="font-bold text-sm">
                    {order.feedback ? "Feedback Submitted" : "Rate Your Experience"}
                  </p>
                  <p className="text-[11px] text-orange-100">
                    Share feedback &amp; Google Review
                  </p>
                </div>
              </div>
              <span className="text-sm font-bold">→</span>
            </Link>
          ) : (
            <a
              href={googleReviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-white hover:bg-[#f5efe6] border border-[#e8ded1] text-[#1c1917] rounded-2xl p-4 flex items-center justify-between transition"
            >
              <div className="flex items-center gap-3">
                <Star className="h-5 w-5 text-amber-500" />
                <div>
                  <p className="font-bold text-sm">Google Review</p>
                  <p className="text-[11px] text-[#6b5e54]">
                    Enjoyed your visit? Rate us on Google
                  </p>
                </div>
              </div>
              <span className="text-sm font-bold">↗</span>
            </a>
          )}
        </section>

        {/* Order Items Summary */}
        <section className="bg-white rounded-3xl border border-[#e8ded1] p-5 shadow-2xs space-y-3">
          <h2 className="font-bold text-base text-[#1c1917]">
            Order Summary ({order.items.length}{" "}
            {order.items.length === 1 ? "item" : "items"})
          </h2>
          <div className="divide-y divide-[#f5efe6]">
            {order.items.map((item) => (
              <div key={item.id} className="py-3 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <FoodTypeBadge type={item.food_type_snapshot} />
                  <div>
                    <p className="font-semibold text-sm text-[#1c1917]">
                      {item.product_name_snapshot} × {item.quantity}
                    </p>
                    {item.customizations.length > 0 && (
                      <p className="text-xs text-[#6b5e54] mt-0.5">
                        {item.customizations
                          .map((c) => c.option_name_snapshot)
                          .join(" • ")}
                      </p>
                    )}
                    {item.special_note && (
                      <p className="text-[11px] italic text-[#6b5e54]">
                        Note: {item.special_note}
                      </p>
                    )}
                  </div>
                </div>
                <span className="font-mono font-semibold text-sm text-[#1c1917]">
                  {formatINR(item.line_total_paise)}
                </span>
              </div>
            ))}
          </div>

          {order.special_instructions && (
            <div className="bg-[#f5efe6] rounded-xl p-3 text-xs text-[#6b5e54]">
              <strong>Special Instructions:</strong> {order.special_instructions}
            </div>
          )}

          <div className="pt-3 border-t border-[#e8ded1] space-y-1 text-sm">
            <div className="flex justify-between text-[#6b5e54]">
              <span>Subtotal</span>
              <span className="font-mono">{formatINR(order.subtotal_paise)}</span>
            </div>
            <div className="flex justify-between text-[#6b5e54]">
              <span>GST ({Number(order.gst_percentage_snapshot)}%)</span>
              <span className="font-mono">{formatINR(order.tax_paise)}</span>
            </div>
            <div className="flex justify-between font-bold text-base text-[#1c1917] pt-1">
              <span>Total</span>
              <span className="font-mono">{formatINR(order.total_paise)}</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
