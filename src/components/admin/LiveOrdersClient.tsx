"use client";

import {
  Bell,
  BellOff,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OrderCard } from "@/components/admin/OrderCard";
import { OrderDetailsModal } from "@/components/admin/OrderDetailsModal";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { createClient } from "@/lib/supabase/client";
import { cn, getBusinessDateKey, safeParseJson } from "@/lib/utils";
import type { OrderStatus, OrderWithDetails } from "@/types/database";

const COMPLETED_VISIBLE_CAP = 20;

interface Props {
  initialOrders: OrderWithDetails[];
  tableNumbers: string[];
  timezone: string;
}

const COLUMNS: Array<{
  status: OrderStatus;
  title: string;
  accent: string;
  nextStatus?: OrderStatus;
  nextLabel?: string;
}> = [
  {
    status: "PLACED",
    title: "New / Placed",
    accent: "border-t-amber-500",
    nextStatus: "PREPARING",
    nextLabel: "Start Preparing",
  },
  {
    status: "PREPARING",
    title: "Preparing",
    accent: "border-t-orange-500",
    nextStatus: "READY",
    nextLabel: "Mark Ready",
  },
  {
    status: "READY",
    title: "Ready to Serve",
    accent: "border-t-emerald-600",
    nextStatus: "COMPLETED",
    nextLabel: "Mark Completed",
  },
  {
    status: "COMPLETED",
    title: "Completed",
    accent: "border-t-stone-500",
  },
];

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

function playNotificationChime(): boolean {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") {
      void ctx.resume();
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
    return ctx.state === "running";
  } catch {
    return false;
  }
}

export function LiveOrdersClient({
  initialOrders,
  tableNumbers,
  timezone,
}: Props) {
  const [orders, setOrders] = useState<OrderWithDetails[]>(initialOrders);
  const [muted, setMuted] = useState(false);
  const [newOrderBanner, setNewOrderBanner] = useState<string | null>(null);
  const [audioBlockedWarning, setAudioBlockedWarning] = useState(false);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>("ACTIVE_BOARD");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>("ALL");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>("ALL");
  const [tableFilter, setTableFilter] = useState<string>("ALL");
  const [dateFilter, setDateFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [selectedOrder, setSelectedOrder] = useState<OrderWithDetails | null>(
    null
  );
  const [cancelTargetOrder, setCancelTargetOrder] =
    useState<OrderWithDetails | null>(null);
  const [showUnpaidUpi, setShowUnpaidUpi] = useState(true);
  const [showAllCompleted, setShowAllCompleted] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const knownIdsRef = useRef<Set<string>>(new Set(initialOrders.map((o) => o.id)));
  const mutedRef = useRef(muted);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  // Track recent self-initiated mutations so their own Realtime echo doesn't trigger a redundant refetch.
  const recentOrderMutationsRef = useRef<
    Map<string, { updatedAt: string; expiresAt: number }>
  >(new Map());
  const recentPaymentMutationsRef = useRef<Map<string, number>>(new Map());
  const pendingSyncRef = useRef<Map<string, boolean>>(new Map());
  const syncTimerRef = useRef<number | null>(null);

  const announceNewOrders = useCallback((newlyArrived: OrderWithDetails[]) => {
    if (newlyArrived.length === 0) return;
    const latest = newlyArrived[newlyArrived.length - 1];
    setNewOrderBanner(
      `New Order ${latest.order_number} from ${latest.table_number_snapshot}!`
    );
    if (!mutedRef.current) {
      const played = playNotificationChime();
      if (!played) setAudioBlockedWarning(true);
    }
  }, []);

  const mergePatchedOrders = useCallback(
    (incoming: OrderWithDetails[], announceNew: boolean) => {
      if (incoming.length === 0) return;
      if (announceNew) {
        const newlyArrived = incoming.filter(
          (o) => !knownIdsRef.current.has(o.id)
        );
        announceNewOrders(newlyArrived);
      }

      for (const item of incoming) {
        knownIdsRef.current.add(item.id);
      }

      const byId = new Map(incoming.map((o) => [o.id, o]));
      setOrders((prev) => {
        const seen = new Set<string>();
        const updated = prev.map((existing) => {
          const replacement = byId.get(existing.id);
          if (replacement) {
            seen.add(existing.id);
            return replacement;
          }
          return existing;
        });

        const additions = incoming.filter((o) => !seen.has(o.id));
        if (additions.length === 0) return updated;

        return [...additions, ...updated]
          .sort(
            (a, b) =>
              new Date(b.placed_at).getTime() - new Date(a.placed_at).getTime()
          )
          .slice(0, 150);
      });

      setSelectedOrder((curr) => (curr ? byId.get(curr.id) ?? curr : null));
    },
    [announceNewOrders]
  );

  const applyLocalOrderUpdate = useCallback((updatedOrder: OrderWithDetails) => {
    knownIdsRef.current.add(updatedOrder.id);
    recentOrderMutationsRef.current.set(updatedOrder.id, {
      updatedAt: updatedOrder.updated_at,
      expiresAt: Date.now() + 4500,
    });
    setOrders((prev) =>
      prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
    );
    setSelectedOrder((curr) =>
      curr?.id === updatedOrder.id ? updatedOrder : curr
    );
  }, []);

  const shouldIgnoreSelfEvent = useCallback(
    (table: "orders" | "payments", orderId: string, payloadUpdatedAt?: string) => {
      const now = Date.now();
      for (const [id, entry] of recentOrderMutationsRef.current.entries()) {
        if (entry.expiresAt <= now) recentOrderMutationsRef.current.delete(id);
      }
      for (const [id, expiresAt] of recentPaymentMutationsRef.current.entries()) {
        if (expiresAt <= now) recentPaymentMutationsRef.current.delete(id);
      }

      if (table === "payments") {
        const expiresAt = recentPaymentMutationsRef.current.get(orderId);
        return Boolean(expiresAt && expiresAt > now);
      }

      const orderEntry = recentOrderMutationsRef.current.get(orderId);
      const paymentExpiresAt = recentPaymentMutationsRef.current.get(orderId);
      if (paymentExpiresAt && paymentExpiresAt > now) {
        return true;
      }
      if (!orderEntry || orderEntry.expiresAt <= now) return false;
      if (!payloadUpdatedAt) return true;
      return (
        new Date(payloadUpdatedAt).getTime() <=
        new Date(orderEntry.updatedAt).getTime()
      );
    },
    []
  );

  const fetchOrders = useCallback(
    async (announceNew = false) => {
      try {
        const res = await fetch("/api/admin/orders?limit=150", {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await safeParseJson<{ orders?: OrderWithDetails[] }>(res);
        const incoming: OrderWithDetails[] = data?.orders ?? [];

        if (announceNew) {
          const newlyArrived = incoming.filter(
            (o) => !knownIdsRef.current.has(o.id)
          );
          announceNewOrders(newlyArrived);
        }

        knownIdsRef.current = new Set(incoming.map((o) => o.id));
        setOrders(incoming);
        setSelectedOrder((curr) => {
          if (!curr) return null;
          return incoming.find((o) => o.id === curr.id) ?? curr;
        });
      } catch {
        // ignore transient network errors
      }
    },
    [announceNewOrders]
  );

  const flushPendingSync = useCallback(async () => {
    const entries = Array.from(pendingSyncRef.current.entries());
    pendingSyncRef.current.clear();
    if (entries.length === 0) return;

    const anyAnnounce = entries.some(([, announce]) => announce);
    if (entries.length > 5) {
      await fetchOrders(anyAnnounce);
      return;
    }

    const results = await Promise.all(
      entries.map(async ([orderId]) => {
        try {
          const res = await fetch(`/api/admin/orders/${orderId}`, {
            cache: "no-store",
          });
          if (!res.ok) return null;
          const data = await safeParseJson<{ order?: OrderWithDetails }>(res);
          return data?.order ?? null;
        } catch {
          return null;
        }
      })
    );

    const hydrated = results.filter((o): o is OrderWithDetails => o !== null);
    mergePatchedOrders(hydrated, anyAnnounce);
  }, [fetchOrders, mergePatchedOrders]);

  const queueOrderSync = useCallback(
    (orderId: string, announceNew: boolean) => {
      const prevAnnounce = pendingSyncRef.current.get(orderId) ?? false;
      pendingSyncRef.current.set(orderId, prevAnnounce || announceNew);
      if (syncTimerRef.current !== null) return;
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        void flushPendingSync();
      }, 180);
    },
    [flushPendingSync]
  );

  useEffect(() => {
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null =
      null;
    let pollInterval: number | null = null;
    let startupGuardTimer: number | null = null;
    let needsCatchupSync = false;

    const startFallbackPolling = () => {
      if (pollInterval !== null) return;
      pollInterval = window.setInterval(() => {
        void fetchOrders(true);
      }, 15000);
    };

    const stopFallbackPolling = () => {
      if (pollInterval === null) return;
      window.clearInterval(pollInterval);
      pollInterval = null;
    };

    try {
      const supabase = createClient();
      startupGuardTimer = window.setTimeout(() => {
        needsCatchupSync = true;
        startFallbackPolling();
      }, 6000);

      channel = supabase
        .channel("admin-live-orders-board")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "orders" },
          (payload) => {
            const newId = (payload.new as { id?: string } | undefined)?.id;
            if (newId) {
              queueOrderSync(newId, true);
            } else {
              void fetchOrders(true);
            }
          }
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "orders" },
          (payload) => {
            const row = payload.new as
              | { id?: string; updated_at?: string }
              | undefined;
            if (!row?.id) {
              void fetchOrders(false);
              return;
            }
            if (shouldIgnoreSelfEvent("orders", row.id, row.updated_at)) {
              return;
            }
            queueOrderSync(row.id, false);
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "payments" },
          (payload) => {
            const orderId =
              (payload.new as { order_id?: string } | undefined)?.order_id ||
              (payload.old as { order_id?: string } | undefined)?.order_id;
            if (!orderId) {
              void fetchOrders(false);
              return;
            }
            if (shouldIgnoreSelfEvent("payments", orderId)) {
              return;
            }
            queueOrderSync(orderId, false);
          }
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            if (startupGuardTimer !== null) {
              window.clearTimeout(startupGuardTimer);
              startupGuardTimer = null;
            }
            stopFallbackPolling();
            if (needsCatchupSync) {
              needsCatchupSync = false;
              void fetchOrders(true);
            }
          } else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            needsCatchupSync = true;
            startFallbackPolling();
          }
        });
    } catch {
      startFallbackPolling();
    }

    return () => {
      if (startupGuardTimer !== null) window.clearTimeout(startupGuardTimer);
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      stopFallbackPolling();
      if (channel) {
        try {
          const supabase = createClient();
          void supabase.removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  }, [fetchOrders, queueOrderSync, shouldIgnoreSelfEvent]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== "ACTIVE_BOARD" && statusFilter !== "ALL") {
        if (o.order_status !== statusFilter) return false;
      }
      if (paymentStatusFilter !== "ALL" && o.payment_status !== paymentStatusFilter) {
        return false;
      }
      if (paymentMethodFilter !== "ALL" && o.payment_method !== paymentMethodFilter) {
        return false;
      }
      if (tableFilter !== "ALL" && o.table_number_snapshot !== tableFilter) {
        return false;
      }
      if (dateFilter) {
        if (getBusinessDateKey(o.placed_at, timezone) !== dateFilter) return false;
      }
      if (
        !showUnpaidUpi &&
        o.payment_method === "UPI" &&
        (o.payment_status === "PENDING" || o.payment_status === "FAILED")
      ) {
        return false;
      }
      if (q) {
        const matches =
          o.order_number.toLowerCase().includes(q) ||
          o.customer_phone.toLowerCase().includes(q) ||
          o.table_number_snapshot.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [
    orders,
    statusFilter,
    paymentStatusFilter,
    paymentMethodFilter,
    tableFilter,
    dateFilter,
    searchQuery,
    timezone,
    showUnpaidUpi,
  ]);

  const columnBuckets = useMemo(() => {
    const grouped: Record<OrderStatus, OrderWithDetails[]> = {
      PLACED: [],
      PREPARING: [],
      READY: [],
      COMPLETED: [],
      CANCELLED: [],
    };
    for (const order of filteredOrders) {
      grouped[order.order_status]?.push(order);
    }

    const byPlacedAsc = (a: OrderWithDetails, b: OrderWithDetails) =>
      new Date(a.placed_at).getTime() - new Date(b.placed_at).getTime();
    const byPlacedDesc = (a: OrderWithDetails, b: OrderWithDetails) =>
      new Date(b.placed_at).getTime() - new Date(a.placed_at).getTime();

    return {
      PLACED: grouped.PLACED.sort(byPlacedAsc),
      PREPARING: grouped.PREPARING.sort(byPlacedAsc),
      READY: grouped.READY.sort(byPlacedAsc),
      // Completed sorted newest-first for convenience; active columns oldest-first!
      COMPLETED: grouped.COMPLETED.sort(byPlacedDesc),
      CANCELLED: grouped.CANCELLED.sort(byPlacedDesc),
    };
  }, [filteredOrders]);

  const handleStatusChange = useCallback(
    async (
      orderId: string,
      status: OrderStatus,
      cancellationReason?: string
    ) => {
      setBusyOrderId(orderId);
      setActionError(null);
      try {
        const res = await fetch(`/api/admin/orders/${orderId}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status, cancellationReason }),
        });
        const data = await safeParseJson<{
          error?: string;
          order?: OrderWithDetails;
        }>(res);
        if (!res.ok || !data?.order) {
          setActionError(data?.error || "Could not update order status.");
          return;
        }
        applyLocalOrderUpdate(data.order);
      } finally {
        setBusyOrderId(null);
      }
    },
    [applyLocalOrderUpdate]
  );

  const handleMarkCounterPaid = useCallback(
    async (orderId: string) => {
      setBusyOrderId(orderId);
      setActionError(null);
      try {
        const res = await fetch(`/api/admin/orders/${orderId}/mark-paid`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reason: "Counter payment collected by owner on Live Orders board",
          }),
        });
        const data = await safeParseJson<{
          error?: string;
          order?: OrderWithDetails;
        }>(res);
        if (!res.ok || !data?.order) {
          setActionError(data?.error || "Could not mark payment as paid.");
          return;
        }
        recentPaymentMutationsRef.current.set(
          data.order.id,
          Date.now() + 4500
        );
        applyLocalOrderUpdate(data.order);
      } finally {
        setBusyOrderId(null);
      }
    },
    [applyLocalOrderUpdate]
  );

  const handleAdvanceStatus = useCallback(
    (orderId: string, status: OrderStatus) => {
      void handleStatusChange(orderId, status);
    },
    [handleStatusChange]
  );

  const handleMarkPaid = useCallback(
    (orderId: string) => {
      void handleMarkCounterPaid(orderId);
    },
    [handleMarkCounterPaid]
  );

  return (
    <div className="space-y-5">
      {/* Header & Sound Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1c1917]">
            Live Order Management
          </h1>
          <p className="text-xs text-[#6b5e54] mt-0.5">
            Oldest orders appear first so the kitchen serves guests in order.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMuted((m) => !m);
              if (muted) {
                playNotificationChime();
                setAudioBlockedWarning(false);
              }
            }}
            className={cn(
              "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition",
              muted
                ? "bg-stone-100 border-stone-300 text-stone-700"
                : "bg-amber-50 border-amber-300 text-amber-900"
            )}
          >
            {muted ? (
              <>
                <BellOff className="h-4 w-4" /> Sound Muted
              </>
            ) : (
              <>
                <Bell className="h-4 w-4" /> Sound Alerts On
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void fetchOrders(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#1c1917] text-white hover:bg-[#292524]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* Floating New Order Alert Toast (zero layout shift on the Kanban board) */}
      {newOrderBanner && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:bottom-5 sm:max-w-md z-40 bg-[#d9431a] text-white rounded-2xl px-4 py-3 flex items-center justify-between gap-3 shadow-xl border border-white/20"
        >
          <div className="flex items-center gap-2.5 font-bold text-sm">
            <Bell className="h-5 w-5 shrink-0" />
            <div>
              <span>{newOrderBanner}</span>
              {audioBlockedWarning && (
                <span className="block text-[11px] font-normal bg-white/20 px-2 py-0.5 rounded-full mt-1">
                  Browser blocked audio — click Sound Alerts to enable
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setNewOrderBanner(null)}
            className="p-1 rounded-lg hover:bg-white/20 shrink-0"
            aria-label="Dismiss new order alert"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {actionError && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-3 text-xs font-medium flex justify-between items-center">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filters Bar */}
      <div className="bg-white rounded-2xl border border-[#e8ded1] p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        <div className="relative lg:col-span-2">
          <Search className="h-4 w-4 text-[#6b5e54] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search order # or phone..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#e8ded1] text-xs"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#e8ded1] text-xs bg-white"
        >
          <option value="ACTIVE_BOARD">Board View (All Active)</option>
          <option value="PLACED">Only Placed</option>
          <option value="PREPARING">Only Preparing</option>
          <option value="READY">Only Ready</option>
          <option value="COMPLETED">Only Completed</option>
          <option value="CANCELLED">Only Cancelled</option>
        </select>

        <select
          value={paymentStatusFilter}
          onChange={(e) => setPaymentStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#e8ded1] text-xs bg-white"
        >
          <option value="ALL">All Payment Statuses</option>
          <option value="PENDING">Pending</option>
          <option value="PAID">Paid</option>
          <option value="FAILED">Failed</option>
        </select>

        <select
          value={paymentMethodFilter}
          onChange={(e) => setPaymentMethodFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#e8ded1] text-xs bg-white"
        >
          <option value="ALL">All Methods</option>
          <option value="UPI">UPI Online</option>
          <option value="COUNTER">Pay at Counter</option>
        </select>

        <div className="flex gap-2">
          <select
            value={tableFilter}
            onChange={(e) => setTableFilter(e.target.value)}
            className="flex-1 px-2.5 py-2 rounded-xl border border-[#e8ded1] text-xs bg-white"
          >
            <option value="ALL">All Tables</option>
            {tableNumbers.map((tn) => (
              <option key={tn} value={tn}>
                {tn}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-2 py-2 rounded-xl border border-[#e8ded1] text-xs bg-white"
          />
        </div>
        <label className="sm:col-span-2 lg:col-span-6 inline-flex items-center gap-2 text-xs font-semibold text-[#6b5e54] pt-0.5">
          <input
            type="checkbox"
            checked={showUnpaidUpi}
            onChange={(e) => setShowUnpaidUpi(e.target.checked)}
          />
          Show unpaid / awaiting UPI orders on board
        </label>
      </div>

      {/* Kanban Columns or Filtered List */}
      {statusFilter === "CANCELLED" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {columnBuckets.CANCELLED.length === 0 ? (
            <p className="text-xs text-[#6b5e54]">No cancelled orders found.</p>
          ) : (
            columnBuckets.CANCELLED.map((ord) => (
              <OrderCard
                key={ord.id}
                order={ord}
                timezone={timezone}
                isBusy={busyOrderId === ord.id}
                onAdvanceStatus={handleAdvanceStatus}
                onMarkPaid={handleMarkPaid}
                onSelectOrder={setSelectedOrder}
                onRequestCancel={setCancelTargetOrder}
              />
            ))
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {COLUMNS.map((col) => {
            const sorted = columnBuckets[col.status];
            const isCompletedCol = col.status === "COMPLETED";
            const visibleOrders =
              isCompletedCol && !showAllCompleted
                ? sorted.slice(0, COMPLETED_VISIBLE_CAP)
                : sorted;
            const hasHiddenCompleted =
              isCompletedCol && sorted.length > COMPLETED_VISIBLE_CAP;

            return (
              <div
                key={col.status}
                className={cn(
                  "bg-[#f5efe6]/60 rounded-2xl border border-[#e8ded1] border-t-4 p-3 space-y-3",
                  col.accent
                )}
              >
                <div className="flex items-center justify-between px-1">
                  <h2 className="font-bold text-sm text-[#1c1917]">
                    {col.title}
                  </h2>
                  <span className="h-6 min-w-6 px-2 rounded-full bg-white border border-[#e8ded1] text-xs font-bold font-mono flex items-center justify-center">
                    {sorted.length}
                  </span>
                </div>

                {sorted.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#6b5e54] bg-white/50 rounded-xl border border-dashed border-[#e8ded1]">
                    No orders
                  </div>
                ) : (
                  <div className="space-y-3">
                    {visibleOrders.map((ord) => (
                      <OrderCard
                        key={ord.id}
                        order={ord}
                        timezone={timezone}
                        isBusy={busyOrderId === ord.id}
                        nextStatus={col.nextStatus}
                        nextLabel={col.nextLabel}
                        onAdvanceStatus={handleAdvanceStatus}
                        onMarkPaid={handleMarkPaid}
                        onSelectOrder={setSelectedOrder}
                        onRequestCancel={setCancelTargetOrder}
                      />
                    ))}
                    {hasHiddenCompleted && (
                      <button
                        type="button"
                        onClick={() => setShowAllCompleted((v) => !v)}
                        className="w-full py-2 rounded-xl border border-[#e8ded1] bg-white text-xs font-semibold text-[#6b5e54] hover:bg-[#fffbf5]"
                      >
                        {showAllCompleted
                          ? `Show recent ${COMPLETED_VISIBLE_CAP}`
                          : `Show all ${sorted.length} completed`}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <OrderDetailsModal
        order={selectedOrder}
        timezone={timezone}
        onClose={() => setSelectedOrder(null)}
      />

      <ConfirmModal
        open={Boolean(cancelTargetOrder)}
        title={`Cancel ${cancelTargetOrder?.order_number ?? "Order"}`}
        description="Cancelling stops kitchen preparation and updates the customer tracking screen immediately."
        confirmLabel="Cancel Order"
        variant="danger"
        inputLabel="Cancellation Reason *"
        inputPlaceholder="e.g., Item unavailable / Guest requested cancellation"
        initialInputValue="Cancelled by kitchen"
        inputRequired
        busy={Boolean(
          cancelTargetOrder && busyOrderId === cancelTargetOrder.id
        )}
        onCancel={() => setCancelTargetOrder(null)}
        onConfirm={(reason) => {
          if (!cancelTargetOrder) return;
          const id = cancelTargetOrder.id;
          setCancelTargetOrder(null);
          void handleStatusChange(id, "CANCELLED", reason);
        }}
      />
    </div>
  );
}
