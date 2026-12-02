"use client";

import { CheckCircle2, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { PaymentStatusBadge } from "@/components/shared/badges";
import {
  formatBusinessTime,
  formatINR,
  getBusinessDateKey,
  safeParseJson,
} from "@/lib/utils";
import type { PaymentMethod, PaymentStatus } from "@/types/database";

export interface HydratedPaymentRow {
  id: string;
  order_id: string;
  payment_method: PaymentMethod;
  payment_provider: string;
  amount_paise: number;
  status: PaymentStatus;
  gateway_order_id: string | null;
  gateway_payment_id: string | null;
  is_sandbox: boolean;
  paid_at: string | null;
  created_at: string;
  orders: {
    id: string;
    order_number: string;
    invoice_number: string;
    table_number_snapshot: string;
    customer_phone: string;
    order_status: string;
  } | null;
}

export interface PaymentAuditRow {
  id: string;
  payment_id: string;
  order_id: string;
  previous_status: string;
  new_status: string;
  reason: string | null;
  created_at: string;
}

export function PaymentsClient({
  initialPayments,
  initialAuditLogs,
  timezone,
}: {
  initialPayments: HydratedPaymentRow[];
  initialAuditLogs: PaymentAuditRow[];
  timezone: string;
}) {
  const [payments, setPayments] =
    useState<HydratedPaymentRow[]>(initialPayments);
  const [auditLogs, setAuditLogs] =
    useState<PaymentAuditRow[]>(initialAuditLogs);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [methodFilter, setMethodFilter] = useState("ALL");
  const [dateFilter, setDateFilter] = useState("");
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = async () => {
    const res = await fetch("/api/admin/payments", { cache: "no-store" });
    if (res.ok) {
      const data = await safeParseJson<{
        payments?: HydratedPaymentRow[];
        auditLogs?: PaymentAuditRow[];
      }>(res);
      if (data) {
        setPayments(data.payments ?? []);
        setAuditLogs(data.auditLogs ?? []);
      }
    }
  };

  const filtered = useMemo(() => {
    return payments.filter((p) => {
      if (statusFilter !== "ALL" && p.status !== statusFilter) return false;
      if (methodFilter !== "ALL" && p.payment_method !== methodFilter)
        return false;
      if (dateFilter) {
        if (getBusinessDateKey(p.created_at, timezone) !== dateFilter) {
          return false;
        }
      }
      return true;
    });
  }, [payments, statusFilter, methodFilter, dateFilter, timezone]);

  const recentAuditLogs = useMemo(() => auditLogs.slice(0, 20), [auditLogs]);

  const handleMarkCounterPaid = async (orderId: string) => {
    setBusyOrderId(orderId);
    setError(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/mark-paid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: "Counter payment verified & marked paid from Payments module",
        }),
      });
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        setError(data?.error || "Could not mark payment as paid.");
        return;
      }
      await reload();
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1c1917]">
            Payment Management
          </h1>
          <p className="text-xs text-[#6b5e54] mt-0.5">
            Track UPI transactions, collect counter payments with full audit
            trails, and verify gateway references.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void reload()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1c1917] text-white text-xs font-bold"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-[#e8ded1] p-3.5 flex flex-wrap gap-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#e8ded1] text-xs bg-white"
        >
          <option value="ALL">All Statuses</option>
          <option value="PENDING">Pending</option>
          <option value="PAID">Paid</option>
          <option value="FAILED">Failed</option>
          <option value="REFUNDED">Refunded</option>
        </select>

        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#e8ded1] text-xs bg-white"
        >
          <option value="ALL">All Methods</option>
          <option value="UPI">UPI</option>
          <option value="COUNTER">Counter</option>
        </select>

        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#e8ded1] text-xs bg-white"
        />
      </div>

      {/* Payments Table */}
      <div className="bg-white rounded-2xl border border-[#e8ded1] overflow-x-auto shadow-2xs">
        <table className="w-full text-xs">
          <thead className="bg-[#fffbf5] border-b border-[#e8ded1] text-[#6b5e54] text-left">
            <tr>
              <th className="p-3.5 font-semibold">Order / Table</th>
              <th className="p-3.5 font-semibold">Customer</th>
              <th className="p-3.5 font-semibold">Method / Provider</th>
              <th className="p-3.5 font-semibold">Amount</th>
              <th className="p-3.5 font-semibold">Status</th>
              <th className="p-3.5 font-semibold">Gateway Ref</th>
              <th className="p-3.5 font-semibold">Timestamp</th>
              <th className="p-3.5 font-semibold text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f5efe6]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-[#6b5e54]">
                  No matching payment records found.
                </td>
              </tr>
            ) : (
              filtered.map((p) => (
                <tr key={p.id}>
                  <td className="p-3.5">
                    <p className="font-mono font-bold text-[#1c1917]">
                      {p.orders?.order_number || p.order_id.slice(0, 8)}
                    </p>
                    <p className="text-[#6b5e54]">
                      {p.orders?.table_number_snapshot}
                    </p>
                  </td>
                  <td className="p-3.5 font-mono">
                    {p.orders?.customer_phone || "—"}
                  </td>
                  <td className="p-3.5">
                    <span className="font-bold">{p.payment_method}</span>
                    <span className="block text-[#6b5e54]">
                      {p.payment_provider}
                      {p.is_sandbox ? " (Sandbox)" : ""}
                    </span>
                  </td>
                  <td className="p-3.5 font-mono font-bold text-sm">
                    {formatINR(p.amount_paise)}
                  </td>
                  <td className="p-3.5">
                    <PaymentStatusBadge status={p.status} />
                  </td>
                  <td className="p-3.5 font-mono text-[11px] text-[#6b5e54]">
                    {p.gateway_payment_id || p.gateway_order_id || "—"}
                  </td>
                  <td className="p-3.5 text-[#6b5e54]">
                    {formatBusinessTime(p.paid_at || p.created_at, timezone)}
                  </td>
                  <td className="p-3.5 text-right">
                    {p.payment_method === "COUNTER" &&
                    p.status === "PENDING" &&
                    p.orders?.order_status !== "CANCELLED" ? (
                      <button
                        type="button"
                        disabled={busyOrderId === p.order_id}
                        onClick={() => void handleMarkCounterPaid(p.order_id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark Paid
                      </button>
                    ) : (
                      <span className="text-[#6b5e54]">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Payment Audit Trail */}
      <div className="bg-white rounded-2xl border border-[#e8ded1] p-5 space-y-3">
        <h2 className="font-bold text-base text-[#1c1917]">
          Recent Payment Audit Trail
        </h2>
        {recentAuditLogs.length === 0 ? (
          <p className="text-xs text-[#6b5e54]">No audit entries yet.</p>
        ) : (
          <div className="divide-y divide-[#f5efe6] text-xs">
            {recentAuditLogs.map((log) => (
              <div
                key={log.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-mono font-bold">
                    {log.previous_status} → {log.new_status}
                  </span>
                  {log.reason && (
                    <span className="text-[#6b5e54] ml-2">({log.reason})</span>
                  )}
                </div>
                <span className="font-mono text-[#6b5e54]">
                  {formatBusinessTime(log.created_at, timezone)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
