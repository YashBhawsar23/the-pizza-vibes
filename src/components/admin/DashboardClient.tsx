"use client";

import {
  ArrowRight,
  Clock,
  CreditCard,
  Flame,
  IndianRupee,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/shared/badges";
import { createClient } from "@/lib/supabase/client";
import { cn, formatBusinessTime, formatINR } from "@/lib/utils";
import type { AnalyticsSummary } from "@/services/analytics-service";
import type { OrderWithDetails } from "@/types/database";

interface Props {
  initialSummary: AnalyticsSummary;
  initialRecentOrders: OrderWithDetails[];
  initialStartDate: string;
  initialEndDate: string;
  timezone: string;
}

export function DashboardClient({
  initialSummary,
  initialRecentOrders,
  initialStartDate,
  initialEndDate,
  timezone,
}: Props) {
  const [summary, setSummary] = useState<AnalyticsSummary>(initialSummary);
  const [recentOrders, setRecentOrders] =
    useState<OrderWithDetails[]>(initialRecentOrders);
  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [loading, setLoading] = useState(false);

  // Keep active query window separate from draft date inputs so Realtime stays mounted while picking dates.
  const appliedRangeRef = useRef({
    startDate: initialStartDate,
    endDate: initialEndDate,
  });
  const refreshRequestIdRef = useRef(0);
  const realtimeDebounceRef = useRef<number | null>(null);

  const refreshData = useCallback(async (sDate?: string, eDate?: string) => {
    const targetStart = sDate ?? appliedRangeRef.current.startDate;
    const targetEnd = eDate ?? appliedRangeRef.current.endDate;
    appliedRangeRef.current = { startDate: targetStart, endDate: targetEnd };

    const reqId = ++refreshRequestIdRef.current;
    setLoading(true);
    try {
      const [repRes, ordRes] = await Promise.all([
        fetch(
          `/api/admin/reports?startDate=${targetStart}&endDate=${targetEnd}`,
          {
            cache: "no-store",
          }
        ),
        fetch(`/api/admin/orders?limit=8`, { cache: "no-store" }),
      ]);

      if (reqId !== refreshRequestIdRef.current) return;

      if (repRes.ok) {
        const repData = await repRes.json();
        if (repData.summary) setSummary(repData.summary);
      }
      if (ordRes.ok) {
        const ordData = await ordRes.json();
        const list: OrderWithDetails[] = ordData.orders ?? [];
        setRecentOrders(list.slice(0, 8));
      }
    } finally {
      if (reqId === refreshRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  const scheduleRealtimeRefresh = useCallback(() => {
    if (realtimeDebounceRef.current !== null) {
      window.clearTimeout(realtimeDebounceRef.current);
    }
    realtimeDebounceRef.current = window.setTimeout(() => {
      realtimeDebounceRef.current = null;
      void refreshData();
    }, 1000);
  }, [refreshData]);

  useEffect(() => {
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null =
      null;
    try {
      const supabase = createClient();
      channel = supabase
        .channel("admin-dashboard-live")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "orders" },
          () => scheduleRealtimeRefresh()
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "payments" },
          () => scheduleRealtimeRefresh()
        )
        .subscribe();
    } catch {
      // ignore if realtime unavailable
    }

    return () => {
      if (realtimeDebounceRef.current !== null) {
        window.clearTimeout(realtimeDebounceRef.current);
        realtimeDebounceRef.current = null;
      }
      if (channel) {
        try {
          const supabase = createClient();
          void supabase.removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  }, [scheduleRealtimeRefresh]);

  const applyPreset = (daysBack: number) => {
    const now = new Date();
    const end = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
    const startDt = new Date(now.getTime() - daysBack * 86400_000);
    const start = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(startDt);

    setStartDate(start);
    setEndDate(end);
    void refreshData(start, end);
  };

  const maxChartSales = Math.max(
    100,
    ...summary.dailySeries.map((d) => d.grossSalesPaise)
  );

  const kpis = [
    {
      label: "Net Sales",
      value: formatINR(summary.netSalesPaise),
      sub: `Collected: ${formatINR(summary.paymentsCollectedPaise)}`,
      icon: IndianRupee,
      tone: "text-[#d9431a] bg-orange-50",
    },
    {
      label: "Orders",
      value: String(summary.totalOrdersCount),
      sub: `${summary.completedOrdersCount} completed • ${summary.cancelledOrdersCount} cancelled`,
      icon: ShoppingBag,
      tone: "text-stone-800 bg-stone-100",
    },
    {
      label: "Pending / Placed",
      value: String(summary.pendingOrdersCount),
      sub: "Awaiting kitchen start",
      icon: Flame,
      tone: "text-amber-800 bg-amber-50",
    },
    {
      label: "Preparing",
      value: String(summary.preparingOrdersCount),
      sub: "Currently in oven / kitchen",
      icon: Clock,
      tone: "text-orange-800 bg-orange-50",
    },
    {
      label: "Ready to Serve",
      value: String(summary.readyOrdersCount),
      sub: "Ready for table service",
      icon: TrendingUp,
      tone: "text-emerald-800 bg-emerald-50",
    },
    {
      label: "Pending Payments",
      value: String(summary.pendingPaymentsCount),
      sub: `Counter due: ${formatINR(summary.outstandingCounterPaise)}`,
      icon: CreditCard,
      tone: "text-red-800 bg-red-50",
    },
    {
      label: "Average Order Value",
      value: formatINR(summary.averageOrderValuePaise),
      sub: "Non-cancelled orders",
      icon: IndianRupee,
      tone: "text-blue-800 bg-blue-50",
    },
    {
      label: "Avg Prep Time",
      value: `${summary.averagePrepTimeMinutes} min`,
      sub: "Placed → Ready average",
      icon: Clock,
      tone: "text-purple-800 bg-purple-50",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1c1917]">
            Restaurant Dashboard
          </h1>
          <p className="text-xs text-[#6b5e54] mt-0.5">
            Live database metrics in {timezone} timezone
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => applyPreset(0)}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white border border-[#e8ded1] hover:bg-[#f5efe6]"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => applyPreset(6)}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white border border-[#e8ded1] hover:bg-[#f5efe6]"
          >
            Last 7 Days
          </button>
          <button
            type="button"
            onClick={() => applyPreset(29)}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white border border-[#e8ded1] hover:bg-[#f5efe6]"
          >
            Last 30 Days
          </button>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl text-xs bg-white border border-[#e8ded1]"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl text-xs bg-white border border-[#e8ded1]"
          />
          <button
            type="button"
            onClick={() => void refreshData(startDate, endDate)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#1c1917] text-white hover:bg-[#292524]"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            Apply
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-white rounded-2xl border border-[#e8ded1] p-4 shadow-2xs flex items-start justify-between gap-3"
            >
              <div>
                <p className="text-xs font-semibold text-[#6b5e54]">
                  {kpi.label}
                </p>
                <p className="text-2xl font-bold font-mono text-[#1c1917] mt-1">
                  {kpi.value}
                </p>
                <p className="text-[11px] text-[#6b5e54] mt-1">{kpi.sub}</p>
              </div>
              <div className={cn("p-2.5 rounded-xl shrink-0", kpi.tone)}>
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Sales Graph & Payment Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-[#e8ded1] p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-bold text-base text-[#1c1917]">
                Sales Trend ({startDate} to {endDate})
              </h2>
              <p className="text-xs text-[#6b5e54]">
                Gross billed orders vs collected payments
              </p>
            </div>
            <Link
              href="/admin/reports"
              className="text-xs font-bold text-[#d9431a] hover:underline flex items-center gap-1"
            >
              Full Reports <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {summary.dailySeries.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-[#6b5e54] bg-[#fffbf5] rounded-xl border border-dashed border-[#e8ded1]">
              No order activity recorded for the selected date range.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="h-48 flex items-end gap-2 pt-4 px-2 border-b border-[#e8ded1]">
                {summary.dailySeries.map((day) => {
                  const grossScale = Math.max(
                    0.04,
                    Math.min(1, day.grossSalesPaise / maxChartSales)
                  );
                  const collScale = Math.max(
                    0.02,
                    Math.min(1, day.collectedPaise / maxChartSales)
                  );
                  return (
                    <div
                      key={day.date}
                      className="flex-1 flex flex-col items-center justify-end h-full group relative"
                      title={`${day.date}: Billed ${formatINR(day.grossSalesPaise)} | Collected ${formatINR(day.collectedPaise)} (${day.orders} orders)`}
                    >
                      <div className="w-full max-w-[38px] flex items-end gap-1 h-full">
                        <div
                          className="flex-1 h-full bg-[#d9431a]/35 rounded-t-md origin-bottom transition-transform duration-200"
                          style={{ transform: `scaleY(${grossScale})` }}
                        />
                        <div
                          className="flex-1 h-full bg-[#d9431a] rounded-t-md origin-bottom transition-transform duration-200"
                          style={{ transform: `scaleY(${collScale})` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex justify-between text-[10px] font-mono text-[#6b5e54] px-1">
                <span>{summary.dailySeries[0]?.date}</span>
                <span>
                  {summary.dailySeries[summary.dailySeries.length - 1]?.date}
                </span>
              </div>
              <div className="flex items-center gap-4 text-xs text-[#6b5e54]">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#d9431a]/35" />
                  Billed Sales
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#d9431a]" />
                  Payments Collected
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-[#e8ded1] p-5 shadow-2xs space-y-4">
          <h2 className="font-bold text-base text-[#1c1917]">
            Payment Summary
          </h2>
          <div className="space-y-3 text-sm">
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex justify-between">
              <span className="text-emerald-900 font-medium">UPI Collected</span>
              <span className="font-mono font-bold text-emerald-900">
                {formatINR(summary.upiCollectedPaise)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex justify-between">
              <span className="text-blue-900 font-medium">
                Counter Collected
              </span>
              <span className="font-mono font-bold text-blue-900">
                {formatINR(summary.counterCollectedPaise)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex justify-between">
              <span className="text-amber-900 font-medium">
                Outstanding Counter
              </span>
              <span className="font-mono font-bold text-amber-900">
                {formatINR(summary.outstandingCounterPaise)}
              </span>
            </div>
            <div className="pt-2 border-t border-[#e8ded1] space-y-1 text-xs text-[#6b5e54]">
              <div className="flex justify-between">
                <span>Gross Sales</span>
                <span className="font-mono">
                  {formatINR(summary.grossSalesPaise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>GST / Taxes</span>
                <span className="font-mono">{formatINR(summary.taxesPaise)}</span>
              </div>
              <div className="flex justify-between">
                <span>Refunds</span>
                <span className="font-mono">
                  {formatINR(summary.refundsPaise)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Live Orders & Popular Products */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-[#e8ded1] p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold text-base text-[#1c1917]">
              Recent Live Orders
            </h2>
            <Link
              href="/admin/orders"
              className="text-xs font-bold bg-[#d9431a] text-white px-3 py-1.5 rounded-xl hover:bg-[#b83612]"
            >
              Open Live Order Board →
            </Link>
          </div>

          {recentOrders.length === 0 ? (
            <p className="text-xs text-[#6b5e54] py-8 text-center">
              No orders placed yet.
            </p>
          ) : (
            <div className="divide-y divide-[#f5efe6]">
              {recentOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-[#1c1917]">
                        {ord.order_number}
                      </span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-[#f5efe6] text-[#1c1917]">
                        {ord.table_number_snapshot}
                      </span>
                      <span className="text-[11px] text-[#6b5e54]">
                        {formatBusinessTime(ord.placed_at, timezone)}
                      </span>
                    </div>
                    <p className="text-xs text-[#6b5e54] mt-0.5">
                      {ord.items.length} item(s) • {ord.customer_phone}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <OrderStatusBadge status={ord.order_status} />
                    <PaymentStatusBadge status={ord.payment_status} />
                    <span className="font-mono font-bold text-sm text-[#1c1917] ml-1">
                      {formatINR(ord.total_paise)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-[#e8ded1] p-5 shadow-2xs">
          <h2 className="font-bold text-base text-[#1c1917] mb-4">
            Popular Products
          </h2>
          {summary.productPerformance.length === 0 ? (
            <p className="text-xs text-[#6b5e54] py-8 text-center">
              No product sales data yet.
            </p>
          ) : (
            <div className="space-y-3">
              {summary.productPerformance.slice(0, 6).map((prod, idx) => (
                <div
                  key={prod.productName}
                  className="flex items-center justify-between text-sm"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="h-6 w-6 rounded-lg bg-[#f5efe6] text-xs font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="truncate">
                      <p className="font-semibold text-[#1c1917] truncate">
                        {prod.productName}
                      </p>
                      <p className="text-[11px] text-[#6b5e54]">
                        {prod.quantitySold} sold
                      </p>
                    </div>
                  </div>
                  <span className="font-mono font-semibold text-xs text-[#1c1917] shrink-0">
                    {formatINR(prod.revenuePaise)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
