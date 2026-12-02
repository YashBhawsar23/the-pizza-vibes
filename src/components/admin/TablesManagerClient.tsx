"use client";

import {
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  History,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import {
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/shared/badges";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { buildTableMenuUrl } from "@/lib/qr";
import { cn, formatBusinessTime, formatINR, safeParseJson } from "@/lib/utils";
import type {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  RestaurantTable,
  TableSession,
} from "@/types/database";

interface TableSessionOrderSummary {
  id: string;
  order_number: string;
  order_status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  total_paise: number;
  placed_at: string;
  customer_phone: string;
}

export interface HydratedTable extends RestaurantTable {
  open_session: TableSession | null;
  session_orders: TableSessionOrderSummary[];
  outstanding_paise: number;
  recent_orders: TableSessionOrderSummary[];
}

export function TablesManagerClient({
  initialTables,
  timezone,
}: {
  initialTables: HydratedTable[];
  timezone: string;
}) {
  const [tables, setTables] = useState<HydratedTable[]>(initialTables);
  const [tableNumber, setTableNumber] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [capacity, setCapacity] = useState("4");
  const [editingTable, setEditingTable] = useState<HydratedTable | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [qrPreviewTable, setQrPreviewTable] = useState<HydratedTable | null>(
    null
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [qrSvgString, setQrSvgString] = useState<string>("");
  const [historyTable, setHistoryTable] = useState<HydratedTable | null>(null);
  const [regenTarget, setRegenTarget] = useState<HydratedTable | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<HydratedTable | null>(null);
  const [forceClosePrompt, setForceClosePrompt] = useState<{
    table: HydratedTable;
    message: string;
  } | null>(null);

  const appOrigin =
    typeof window !== "undefined"
      ? window.location.origin
      : process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  useEffect(() => {
    if (!qrPreviewTable) return;
    const targetUrl = buildTableMenuUrl(appOrigin, qrPreviewTable.qr_token);
    void QRCode.toDataURL(targetUrl, {
      width: 512,
      margin: 2,
      color: { dark: "#1C1917", light: "#FFFFFF" },
      errorCorrectionLevel: "H",
    }).then(setQrDataUrl);
    void QRCode.toString(targetUrl, {
      type: "svg",
      width: 512,
      margin: 2,
      color: { dark: "#1C1917", light: "#FFFFFF" },
      errorCorrectionLevel: "H",
    }).then(setQrSvgString);
  }, [qrPreviewTable, appOrigin]);

  const reloadTables = async () => {
    const res = await fetch("/api/admin/tables", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setTables(data.tables ?? []);
    }
  };

  const handleSaveTable = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        table_number: tableNumber,
        display_name: displayName,
        capacity: Number(capacity) || 4,
        is_active: true,
      };
      const res = await fetch(
        editingTable
          ? `/api/admin/tables/${editingTable.id}`
          : "/api/admin/tables",
        {
          method: editingTable ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save table.");
        return;
      }
      setTableNumber("");
      setDisplayName("");
      setCapacity("4");
      setEditingTable(null);
      await reloadTables();
    } finally {
      setSaving(false);
    }
  };

  const confirmRegenerateQr = async (table: HydratedTable) => {
    setError(null);
    const res = await fetch(`/api/admin/tables/${table.id}/regenerate-qr`, {
      method: "POST",
    });
    const data = await safeParseJson<{
      error?: string;
      table?: RestaurantTable;
    }>(res);
    if (!res.ok) {
      setError(data?.error || "Could not regenerate QR token.");
      return;
    }
    await reloadTables();
    if (qrPreviewTable?.id === table.id && data?.table) {
      setQrPreviewTable({ ...table, qr_token: data.table.qr_token });
    }
  };

  const handleToggleActive = async (table: HydratedTable) => {
    setError(null);
    const res = await fetch(`/api/admin/tables/${table.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !table.is_active }),
    });
    const data = await safeParseJson<{ error?: string }>(res);
    if (!res.ok) {
      setError(data?.error || "Could not update table status.");
      return;
    }
    await reloadTables();
  };

  const confirmDeleteTable = async (table: HydratedTable) => {
    setError(null);
    const res = await fetch(`/api/admin/tables/${table.id}`, {
      method: "DELETE",
    });
    const data = await safeParseJson<{ error?: string }>(res);
    if (!res.ok) {
      setError(data?.error || "Could not delete table.");
      return;
    }
    await reloadTables();
  };

  const handleCloseSession = async (table: HydratedTable) => {
    if (!table.open_session) return;
    setError(null);
    const res = await fetch(
      `/api/admin/tables/sessions/${table.open_session.id}/close`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceClose: false }),
      }
    );

    if (res.ok) {
      await reloadTables();
      return;
    }

    const data = await safeParseJson<{ error?: string }>(res);
    if (res.status === 409) {
      setForceClosePrompt({
        table,
        message:
          data?.error ||
          "Pending payments remain on this table session. Enter an authorization note to force-close.",
      });
    } else {
      setError(data?.error || "Could not close table session.");
    }
  };

  const confirmForceCloseSession = async (
    table: HydratedTable,
    closeNote: string
  ) => {
    if (!table.open_session) return;
    setError(null);
    const forceRes = await fetch(
      `/api/admin/tables/sessions/${table.open_session.id}/close`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceClose: true, closeNote }),
      }
    );
    const data = await safeParseJson<{ error?: string }>(forceRes);
    if (!forceRes.ok) {
      setError(data?.error || "Could not force-close session.");
      return;
    }
    await reloadTables();
  };

  const downloadSvg = () => {
    if (!qrPreviewTable || !qrSvgString) return;
    const blob = new Blob([qrSvgString], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${qrPreviewTable.table_number.replace(/\s+/g, "-")}-QR.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1c1917]">
          Tables, Sessions &amp; QR Codes
        </h1>
        <p className="text-xs text-[#6b5e54] mt-0.5">
          Manage dining tables, generate unguessable QR codes, and monitor
          active multi-order table sessions.
        </p>
      </div>

      {/* Add / Edit Table Form */}
      <form
        onSubmit={handleSaveTable}
        className="bg-white rounded-2xl border border-[#e8ded1] p-4 flex flex-wrap gap-3 items-end"
      >
        <div className="min-w-[150px] flex-1">
          <label className="block text-xs font-bold mb-1">Table Number *</label>
          <input
            required
            value={tableNumber}
            onChange={(e) => setTableNumber(e.target.value)}
            placeholder="e.g. Table 07"
            className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 text-sm"
          />
        </div>
        <div className="min-w-[180px] flex-1">
          <label className="block text-xs font-bold mb-1">Display Name *</label>
          <input
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="e.g. Rooftop Corner 07"
            className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 text-sm"
          />
        </div>
        <div className="w-28">
          <label className="block text-xs font-bold mb-1">Seats</label>
          <input
            type="number"
            min="1"
            max="40"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 text-sm font-mono"
          />
        </div>
        <div className="flex gap-2">
          {editingTable && (
            <button
              type="button"
              onClick={() => {
                setEditingTable(null);
                setTableNumber("");
                setDisplayName("");
                setCapacity("4");
              }}
              className="px-3 py-2 rounded-xl border border-[#e8ded1] text-xs font-bold"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#d9431a] hover:bg-[#b83612] text-white text-xs font-bold"
          >
            <Plus className="h-4 w-4" />
            {editingTable ? "Update Table" : "Add Table"}
          </button>
        </div>
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Tables Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {tables.map((t) => {
          const menuUrl = buildTableMenuUrl(appOrigin, t.qr_token);
          return (
            <div
              key={t.id}
              className={cn(
                "bg-white rounded-2xl border border-[#e8ded1] p-4 space-y-3.5 shadow-2xs",
                !t.is_active && "opacity-65"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-bold text-base text-[#1c1917]">
                      {t.table_number}
                    </h2>
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(t)}
                      className={cn(
                        "px-2 py-0.5 rounded-full text-[10px] font-bold border",
                        t.is_active
                          ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                          : "bg-stone-100 border-stone-300 text-stone-600"
                      )}
                    >
                      {t.is_active ? "Active" : "Inactive"}
                    </button>
                  </div>
                  <p className="text-xs text-[#6b5e54]">
                    {t.display_name} • {t.capacity} seats
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTable(t);
                      setTableNumber(t.table_number);
                      setDisplayName(t.display_name);
                      setCapacity(String(t.capacity));
                    }}
                    className="p-1.5 rounded-lg border border-[#e8ded1] hover:bg-[#f5efe6]"
                    title="Edit table"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(t)}
                    className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                    title="Delete / Deactivate table"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Active Session Summary */}
              {t.open_session ? (
                <div className="bg-[#fffbf5] border border-[#e8ded1] rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#d9431a]">
                      Active Session ({t.session_orders.length} order
                      {t.session_orders.length === 1 ? "" : "s"})
                    </span>
                    <span className="font-mono font-bold text-[#1c1917]">
                      Due: {formatINR(t.outstanding_paise)}
                    </span>
                  </div>

                  {t.session_orders.length > 0 && (
                    <div className="space-y-1 max-h-28 overflow-y-auto">
                      {t.session_orders.map((so) => (
                        <div
                          key={so.id}
                          className="flex items-center justify-between text-[11px] bg-white px-2 py-1 rounded border border-[#f5efe6]"
                        >
                          <span className="font-mono font-semibold">
                            {so.order_number}
                          </span>
                          <span>{so.order_status}</span>
                          <span
                            className={cn(
                              "font-bold",
                              so.payment_status === "PAID"
                                ? "text-emerald-700"
                                : "text-amber-700"
                            )}
                          >
                            {so.payment_status} ({formatINR(so.total_paise, false)})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleCloseSession(t)}
                    className="w-full py-1.5 rounded-lg bg-[#1c1917] hover:bg-[#292524] text-white text-xs font-bold flex items-center justify-center gap-1"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#f59e0b]" />
                    Close Table Session
                  </button>
                </div>
              ) : (
                <div className="bg-stone-50 border border-dashed border-[#e8ded1] rounded-xl p-3 text-xs text-[#6b5e54]">
                  No active dining session right now.
                </div>
              )}

              {/* QR Actions */}
              <div className="pt-1 border-t border-[#f5efe6] space-y-2">
                <p className="text-[11px] font-mono text-[#6b5e54] truncate">
                  Token: {t.qr_token}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQrPreviewTable(t)}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-[#d9431a] hover:bg-[#b83612] text-white text-xs font-bold"
                  >
                    <QrCode className="h-3.5 w-3.5" /> QR &amp; Print
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegenTarget(t)}
                    className="px-2.5 py-2 rounded-xl border border-[#e8ded1] text-xs font-semibold hover:bg-[#f5efe6]"
                    title="Regenerate QR Token"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryTable(t)}
                    className="px-2.5 py-2 rounded-xl border border-[#e8ded1] text-xs font-semibold hover:bg-[#f5efe6]"
                    title="Order History"
                  >
                    <History className="h-3.5 w-3.5" />
                  </button>
                  <a
                    href={menuUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-2 rounded-xl border border-[#e8ded1] text-xs font-semibold hover:bg-[#f5efe6]"
                    title="Open Customer Menu"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* QR Preview / Download / Print Modal */}
      {qrPreviewTable && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
            <div className="no-print p-4 border-b border-[#e8ded1] flex items-center justify-between bg-[#fffbf5]">
              <h3 className="font-bold text-base">
                {qrPreviewTable.table_number} QR Code
              </h3>
              <button
                type="button"
                onClick={() => setQrPreviewTable(null)}
                className="p-1.5 rounded-full hover:bg-[#f5efe6]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 text-center space-y-4">
              <div className="border-2 border-[#1c1917] rounded-3xl p-6 bg-[#fffbf5] space-y-2">
                <p
                  className="font-bold text-xl text-[#1c1917]"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  The Pizza Vibes
                </p>
                <p className="text-xs font-bold uppercase tracking-widest text-[#d9431a]">
                  Scan to Order • {qrPreviewTable.table_number}
                </p>
                {qrDataUrl && (
                  <img
                    src={qrDataUrl}
                    alt={`QR code for ${qrPreviewTable.table_number}`}
                    className="w-56 h-56 mx-auto rounded-xl bg-white p-2 border border-[#e8ded1]"
                  />
                )}
                <p className="text-[11px] font-mono text-[#6b5e54] break-all">
                  {buildTableMenuUrl(appOrigin, qrPreviewTable.qr_token)}
                </p>
              </div>

              <div className="no-print flex flex-wrap gap-2">
                {qrDataUrl && (
                  <a
                    href={qrDataUrl}
                    download={`${qrPreviewTable.table_number.replace(/\s+/g, "-")}-QR.png`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#1c1917] text-white text-xs font-bold"
                  >
                    <Download className="h-3.5 w-3.5" /> PNG
                  </a>
                )}
                <button
                  type="button"
                  onClick={downloadSvg}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-[#e8ded1] text-xs font-bold hover:bg-[#f5efe6]"
                >
                  <Download className="h-3.5 w-3.5" /> SVG
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#d9431a] text-white text-xs font-bold"
                >
                  <Printer className="h-3.5 w-3.5" /> Print Card
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Table Order History Modal */}
      {historyTable && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="p-4 border-b border-[#e8ded1] flex items-center justify-between bg-[#fffbf5]">
              <h3 className="font-bold text-base">
                {historyTable.table_number} — Recent Order History
              </h3>
              <button
                type="button"
                onClick={() => setHistoryTable(null)}
                className="p-1.5 rounded-full hover:bg-[#f5efe6]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto divide-y divide-[#f5efe6]">
              {historyTable.recent_orders.length === 0 ? (
                <p className="text-xs text-[#6b5e54] py-8 text-center">
                  No orders recorded for this table yet.
                </p>
              ) : (
                historyTable.recent_orders.map((o) => (
                  <div
                    key={o.id}
                    className="py-3 flex items-center justify-between text-xs gap-2"
                  >
                    <div>
                      <p className="font-mono font-bold text-[#1c1917]">
                        {o.order_number}
                      </p>
                      <p className="text-[#6b5e54]">
                        {formatBusinessTime(o.placed_at, timezone)} •{" "}
                        {o.customer_phone}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <OrderStatusBadge status={o.order_status} />
                      <PaymentStatusBadge status={o.payment_status} />
                      <span className="font-mono font-bold">
                        {formatINR(o.total_paise)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(regenTarget)}
        title={`Regenerate QR for ${regenTarget?.table_number ?? "Table"}?`}
        description="The previous printed QR code will become invalid immediately. Print or display the newly generated QR code right away."
        confirmLabel="Regenerate QR"
        variant="danger"
        onCancel={() => setRegenTarget(null)}
        onConfirm={() => {
          if (!regenTarget) return;
          const target = regenTarget;
          setRegenTarget(null);
          void confirmRegenerateQr(target);
        }}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Remove ${deleteTarget?.table_number ?? "Table"}?`}
        description="If this table has existing orders or dining sessions, it will be deactivated safely to preserve historical records; otherwise it will be deleted."
        confirmLabel="Confirm"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          void confirmDeleteTable(target);
        }}
      />

      <ConfirmModal
        open={Boolean(forceClosePrompt)}
        title={`Force-Close ${forceClosePrompt?.table.table_number ?? "Table"} Session?`}
        description={forceClosePrompt?.message || ""}
        confirmLabel="Authorize Force-Close"
        variant="danger"
        inputLabel="Owner Authorization Reason *"
        inputPlaceholder="e.g., Settled via direct cash / guest walked out"
        inputRequired
        onCancel={() => setForceClosePrompt(null)}
        onConfirm={(note) => {
          if (!forceClosePrompt) return;
          const target = forceClosePrompt.table;
          setForceClosePrompt(null);
          void confirmForceCloseSession(target, note);
        }}
      />
    </div>
  );
}
