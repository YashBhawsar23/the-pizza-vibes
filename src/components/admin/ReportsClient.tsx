"use client";

import { Download, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { formatINR } from "@/lib/utils";
import type { AnalyticsSummary } from "@/services/analytics-service";

export function ReportsClient({
  initialSummary,
  initialStartDate,
  initialEndDate,
  timezone,
}: {
  initialSummary: AnalyticsSummary;
  initialStartDate: string;
  initialEndDate: string;
  timezone: string;
}) {
  const [summary, setSummary] = useState<AnalyticsSummary>(initialSummary);
  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [loading, setLoading] = useState(false);

  const loadRange = async (sDate: string, eDate: string) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/admin/reports?startDate=${sDate}&endDate=${eDate}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = await res.json();
        setSummary(data.summary);
      }
    } finally {
      setLoading(false);
    }
  };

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
    void loadRange(start, end);
  };

  const leastPopular = useMemo(
    () =>
      [...summary.productPerformance]
        .sort((a, b) => a.quantitySold - b.quantitySold)
        .slice(0, 5),
    [summary.productPerformance]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1c1917]">
            Sales &amp; Analytics Reports
          </h1>
          <p className="text-xs text-[#6b5e54] mt-0.5">
            Pending counter payments are separated from collected revenue.
            Timezone: {timezone}
          </p>
        </div>

        <a
          href={`/api/admin/reports?startDate=${startDate}&endDate=${endDate}&format=csv`}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1c1917] hover:bg-[#292524] text-white text-xs font-bold"
        >
          <Download className="h-4 w-4 text-[#f59e0b]" /> Export CSV
        </a>
      </div>

      {/* Date Range Controls */}
      <div className="bg-white rounded-2xl border border-[#e8ded1] p-4 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => applyPreset(0)}
          className="px-3 py-1.5 rounded-xl border border-[#e8ded1] text-xs font-semibold hover:bg-[#f5efe6]"
        >
          Daily (Today)
        </button>
        <button
          type="button"
          onClick={() => applyPreset(6)}
          className="px-3 py-1.5 rounded-xl border border-[#e8ded1] text-xs font-semibold hover:bg-[#f5efe6]"
        >
          Weekly (7 Days)
        </button>
        <button
          type="button"
          onClick={() => applyPreset(29)}
          className="px-3 py-1.5 rounded-xl border border-[#e8ded1] text-xs font-semibold hover:bg-[#f5efe6]"
        >
          Monthly (30 Days)
        </button>
        <div className="flex items-center gap-2 ml-auto">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-[#e8ded1] text-xs"
          />
          <span className="text-xs text-[#6b5e54]">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-[#e8ded1] text-xs"
          />
          <button
            type="button"
            onClick={() => void loadRange(startDate, endDate)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#d9431a] text-white text-xs font-bold"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Run Report
          </button>
        </div>
      </div>

      {/* Separated Revenue Accounting Breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: "Gross Sales", val: formatINR(summary.grossSalesPaise) },
          { label: "Discounts", val: formatINR(summary.discountsPaise) },
          { label: "Taxes (GST)", val: formatINR(summary.taxesPaise) },
          { label: "Refunds", val: formatINR(summary.refundsPaise) },
          {
            label: "Net Sales",
            val: formatINR(summary.netSalesPaise),
            highlight: true,
          },
          {
            label: "Collected",
            val: formatINR(summary.paymentsCollectedPaise),
            tone: "text-emerald-700",
          },
          {
            label: "Outstanding Counter",
            val: formatINR(summary.outstandingCounterPaise),
            tone: "text-amber-700",
          },
        ].map((card) => (
          <div
            key={card.label}
            className={`rounded-2xl border p-3.5 ${
              card.highlight
                ? "bg-[#1c1917] text-white border-[#1c1917]"
                : "bg-white border-[#e8ded1]"
            }`}
          >
            <p
              className={`text-[11px] font-semibold ${
                card.highlight ? "text-stone-300" : "text-[#6b5e54]"
              }`}
            >
              {card.label}
            </p>
            <p
              className={`text-lg font-mono font-bold mt-1 ${
                card.tone || (card.highlight ? "text-white" : "text-[#1c1917]")
              }`}
            >
              {card.val}
            </p>
          </div>
        ))}
      </div>

      {/* Operational & Rating Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-[#e8ded1] p-4 space-y-2 text-xs">
          <h2 className="font-bold text-sm text-[#1c1917]">Order Summary</h2>
          <div className="flex justify-between">
            <span>Total Orders</span>
            <span className="font-mono font-bold">{summary.totalOrdersCount}</span>
          </div>
          <div className="flex justify-between">
            <span>Completed</span>
            <span className="font-mono font-bold">
              {summary.completedOrdersCount}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Cancelled</span>
            <span className="font-mono font-bold">
              {summary.cancelledOrdersCount}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Average Order Value</span>
            <span className="font-mono font-bold">
              {formatINR(summary.averageOrderValuePaise)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Average Prep Time</span>
            <span className="font-mono font-bold">
              {summary.averagePrepTimeMinutes} min
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#e8ded1] p-4 space-y-2 text-xs">
          <h2 className="font-bold text-sm text-[#1c1917]">
            Payment Method Distribution
          </h2>
          <div className="flex justify-between">
            <span>UPI Online Collected</span>
            <span className="font-mono font-bold text-emerald-700">
              {formatINR(summary.upiCollectedPaise)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Counter Collected</span>
            <span className="font-mono font-bold text-blue-700">
              {formatINR(summary.counterCollectedPaise)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Counter Outstanding</span>
            <span className="font-mono font-bold text-amber-700">
              {formatINR(summary.outstandingCounterPaise)}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#e8ded1] p-4 space-y-2 text-xs">
          <h2 className="font-bold text-sm text-[#1c1917]">
            Customer Ratings (Period)
          </h2>
          <div className="flex justify-between">
            <span>Avg Food Rating</span>
            <span className="font-mono font-bold">
              {summary.averageFoodRating !== null
                ? `${summary.averageFoodRating} / 5`
                : "—"}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Avg Service Rating</span>
            <span className="font-mono font-bold">
              {summary.averageServiceRating !== null
                ? `${summary.averageServiceRating} / 5`
                : "—"}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Avg Overall Rating</span>
            <span className="font-mono font-bold">
              {summary.averageOverallRating !== null
                ? `${summary.averageOverallRating} / 5`
                : "—"}
            </span>
          </div>
        </div>
      </div>

      {/* Product & Category Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-[#e8ded1] p-5 space-y-3">
          <h2 className="font-bold text-base text-[#1c1917]">
            Most Popular Products
          </h2>
          {summary.productPerformance.length === 0 ? (
            <p className="text-xs text-[#6b5e54]">No product data for period.</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="border-b border-[#e8ded1] text-[#6b5e54] text-left">
                <tr>
                  <th className="pb-2">Product</th>
                  <th className="pb-2 text-right">Qty</th>
                  <th className="pb-2 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5efe6]">
                {summary.productPerformance.slice(0, 10).map((p) => (
                  <tr key={p.productName}>
                    <td className="py-2 font-semibold">
                      {p.productName}
                      <span className="block text-[10px] text-[#6b5e54] font-normal">
                        {p.categoryName}
                      </span>
                    </td>
                    <td className="py-2 text-right font-mono">
                      {p.quantitySold}
                    </td>
                    <td className="py-2 text-right font-mono font-bold">
                      {formatINR(p.revenuePaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#e8ded1] p-5 space-y-3">
            <h2 className="font-bold text-base text-[#1c1917]">
              Category-wise Performance
            </h2>
            {summary.categoryPerformance.length === 0 ? (
              <p className="text-xs text-[#6b5e54]">No category sales yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {summary.categoryPerformance.map((c) => (
                  <div
                    key={c.categoryName}
                    className="flex items-center justify-between py-1.5 border-b border-[#f5efe6] last:border-0"
                  >
                    <span className="font-semibold">{c.categoryName}</span>
                    <span className="font-mono">
                      {c.quantitySold} items •{" "}
                      <strong>{formatINR(c.revenuePaise)}</strong>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#e8ded1] p-5 space-y-3">
            <h2 className="font-bold text-base text-[#1c1917]">
              Least Popular Products
            </h2>
            {leastPopular.length === 0 ? (
              <p className="text-xs text-[#6b5e54]">No data yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {leastPopular.map((p) => (
                  <div
                    key={p.productName}
                    className="flex justify-between py-1 border-b border-[#f5efe6] last:border-0"
                  >
                    <span>{p.productName}</span>
                    <span className="font-mono">
                      {p.quantitySold} sold ({formatINR(p.revenuePaise)})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Peak Ordering Hours */}
      <div className="bg-white rounded-2xl border border-[#e8ded1] p-5 space-y-3">
        <h2 className="font-bold text-base text-[#1c1917]">
          Peak Ordering Hours
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2 text-xs">
          {summary.peakHours.map((h) => (
            <div
              key={h.hour}
              className="p-2.5 rounded-xl bg-[#fffbf5] border border-[#e8ded1] text-center"
            >
              <p className="font-semibold text-[#6b5e54]">{h.hourLabel}</p>
              <p className="font-mono font-bold text-sm text-[#1c1917] mt-0.5">
                {h.orderCount} ord
              </p>
              <p className="font-mono text-[10px] text-[#d9431a]">
                {formatINR(h.salesPaise, false)}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
