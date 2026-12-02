"use client";

import {
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  FileText,
  RefreshCw,
  Star,
  Store,
  Utensils,
  Wifi,
  WifiOff,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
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
import { cn, formatBusinessTime, formatINR, safeParseJson } from "@/lib/utils";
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

  // Payment retry / switch state for unpaid UPI orders
  const [retryBusy, setRetryBusy] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [sandboxGatewayOrderId, setSandboxGatewayOrderId] = useState<
    string | null
  >(null);

  const orderStatusRef = useRef<OrderStatus>(order.order_status);
  useEffect(() => {
    orderStatusRef.current = order.order_status;
  }, [order.order_status]);

  const refetchLatestOrder = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await fetch(
        `/api/orders/${order.id}?token=${encodeURIComponent(accessToken)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = await safeParseJson<{ order?: OrderWithDetails }>(res);
        if (data?.order) {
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
      // Subscribe via unguessable Broadcast channel (no anonymous table SELECT needed)
      channel = supabase
        .channel(`tracking:${accessToken}`)
        .on("broadcast", { event: "order_updated" }, () => {
          void refetchLatestOrder();
        })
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

    const intervalId = window.setInterval(() => {
      if (
        navigator.onLine &&
        orderStatusRef.current !== "COMPLETED" &&
        orderStatusRef.current !== "CANCELLED"
      ) {
        void refetchLatestOrder();
      }
    }, 20000);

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
  }, [accessToken, refetchLatestOrder]);

  const handleRetryPayment = async (method: "UPI" | "COUNTER") => {
    setRetryBusy(true);
    setPaymentError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/retry-payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken, paymentMethod: method }),
      });
      const data = await safeParseJson<{
        error?: string;
        order?: OrderWithDetails;
        gatewayOrder?: {
          provider: string;
          gatewayOrderId: string;
          amountPaise: number;
          currency: string;
          keyId: string;
        };
      }>(res);

      if (!res.ok || !data?.order) {
        setPaymentError(data?.error || "Unable to update payment method.");
        return;
      }

      setOrder(data.order);
      if (method === "COUNTER" || !data.gatewayOrder) {
        return;
      }

      if (data.gatewayOrder.provider === "razorpay-sandbox") {
        setSandboxGatewayOrderId(data.gatewayOrder.gatewayOrderId);
        return;
      }

      // Live Razorpay checkout
      if (!window.Razorpay) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://checkout.razorpay.com/v1/checkout.js";
          script.onload = () => resolve();
          script.onerror = () =>
            reject(new Error("Failed to load Razorpay SDK."));
          document.body.appendChild(script);
        });
      }

      const rzp = new window.Razorpay!({
        key: data.gatewayOrder.keyId,
        amount: data.gatewayOrder.amountPaise,
        currency: data.gatewayOrder.currency,
        name: restaurantName,
        description: `Order ${order.order_number} (${order.table_number_snapshot})`,
        order_id: data.gatewayOrder.gatewayOrderId,
        prefill: { contact: order.customer_phone },
        theme: { color: "#d9431a" },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          const verifyRes = await fetch("/api/payments/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderId: order.id,
              accessToken,
              gatewayOrderId: response.razorpay_order_id,
              gatewayPaymentId: response.razorpay_payment_id,
              gatewaySignature: response.razorpay_signature,
            }),
          });
          const vData = await safeParseJson<{
            error?: string;
            order?: OrderWithDetails;
          }>(verifyRes);
          if (!verifyRes.ok) {
            setPaymentError(vData?.error || "Payment verification failed.");
            return;
          }
          if (vData?.order) setOrder(vData.order);
        },
      });
      rzp.open();
    } catch {
      setPaymentError("Network error while retrying payment.");
    } finally {
      setRetryBusy(false);
    }
  };

  const handleSandboxAuthorize = async (outcome: "SUCCESS" | "FAILED") => {
    if (!sandboxGatewayOrderId) return;
    setRetryBusy(true);
    setPaymentError(null);
    try {
      const res = await fetch("/api/payments/sandbox-authorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          accessToken,
          gatewayOrderId: sandboxGatewayOrderId,
          outcome,
        }),
      });
      const data = await safeParseJson<{
        error?: string;
        order?: OrderWithDetails;
      }>(res);
      setSandboxGatewayOrderId(null);
      if (!res.ok) {
        setPaymentError(data?.error || "Sandbox payment failed.");
        return;
      }
      if (outcome === "FAILED") {
        setPaymentError("Simulated UPI failure. You can retry or pay at counter.");
        await refetchLatestOrder();
        return;
      }
      if (data?.order) setOrder(data.order);
    } finally {
      setRetryBusy(false);
    }
  };

  const currentIdx = STATUS_INDEX[order.order_status];

  const getTimestampForStep = (status: OrderStatus): string | null => {
    if (status === "PLACED") return order.placed_at;
    if (status === "PREPARING") return order.preparing_at;
    if (status === "READY") return order.ready_at;
    if (status === "COMPLETED") return order.completed_at;
    return null;
  };

  const showUpiRetryBanner =
    order.payment_method === "UPI" &&
    (order.payment_status === "PENDING" || order.payment_status === "FAILED") &&
    order.order_status !== "CANCELLED";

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

          {showUpiRetryBanner && (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 space-y-3">
              <div>
                <p className="font-bold text-sm text-red-900">
                  UPI Payment Not Completed Yet
                </p>
                <p className="text-xs text-red-800 mt-0.5">
                  Complete your UPI payment below or switch to Pay at Counter so
                  our kitchen can confirm your order.
                </p>
              </div>
              {paymentError && (
                <p className="text-xs font-medium text-red-900 bg-white/80 rounded-lg p-2">
                  {paymentError}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={retryBusy}
                  onClick={() => void handleRetryPayment("UPI")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#d9431a] hover:bg-[#b83612] text-white text-xs font-bold disabled:opacity-50"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  {retryBusy ? "Opening..." : "Retry UPI Payment"}
                </button>
                <button
                  type="button"
                  disabled={retryBusy}
                  onClick={() => void handleRetryPayment("COUNTER")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#e8ded1] text-[#1c1917] text-xs font-bold hover:bg-[#f5efe6] disabled:opacity-50"
                >
                  <Store className="h-3.5 w-3.5" />
                  Switch to Pay at Counter
                </button>
              </div>
            </div>
          )}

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
              <div
                key={item.id}
                className="py-3 flex items-start justify-between gap-3"
              >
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

      {sandboxGatewayOrderId && (
        <div
          className="fixed inset-0 z-[60] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-[#e8ded1]">
            <div className="bg-amber-50 border-b border-amber-200 px-5 py-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-900">
                Sandbox / Test Payment Mode
              </span>
              <span className="text-[11px] font-mono text-amber-800">
                {order.order_number}
              </span>
            </div>
            <div className="p-5 space-y-4">
              <h3 className="font-bold text-lg text-[#1c1917]">
                Retry Test UPI Payment
              </h3>
              <div className="bg-[#f5efe6] rounded-2xl p-4 flex items-center justify-between">
                <span className="text-sm font-medium text-[#6b5e54]">
                  Payable Amount
                </span>
                <span className="text-xl font-bold font-mono text-[#1c1917]">
                  {formatINR(order.total_paise)}
                </span>
              </div>
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={retryBusy}
                  onClick={() => void handleSandboxAuthorize("SUCCESS")}
                  className="w-full bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold py-3 px-4 rounded-xl"
                >
                  Complete Test UPI Payment (PAID)
                </button>
                <button
                  type="button"
                  disabled={retryBusy}
                  onClick={() => void handleSandboxAuthorize("FAILED")}
                  className="w-full bg-white border border-red-300 text-red-700 hover:bg-red-50 font-semibold py-2.5 px-4 rounded-xl text-sm"
                >
                  Simulate Payment Failure
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
