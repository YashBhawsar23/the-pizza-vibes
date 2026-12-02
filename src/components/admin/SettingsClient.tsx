"use client";

import { CheckCircle2, Save, Upload } from "lucide-react";
import { useState } from "react";
import type { RestaurantSettings } from "@/types/database";

export function SettingsClient({
  initialSettings,
}: {
  initialSettings: RestaurantSettings;
}) {
  const [form, setForm] = useState({
    restaurant_name: initialSettings.restaurant_name,
    logo_url: initialSettings.logo_url || "",
    address: initialSettings.address,
    phone: initialSettings.phone,
    whatsapp_number: initialSettings.whatsapp_number,
    gstin: initialSettings.gstin || "",
    gst_percentage: Number(initialSettings.gst_percentage),
    tax_inclusive: initialSettings.tax_inclusive,
    google_review_url: initialSettings.google_review_url,
    default_prep_time_minutes: initialSettings.default_prep_time_minutes,
    opening_time: initialSettings.opening_time,
    closing_time: initialSettings.closing_time,
    ordering_enabled: initialSettings.ordering_enabled,
    currency: initialSettings.currency,
    timezone: initialSettings.timezone,
    invoice_prefix: initialSettings.invoice_prefix,
    order_prefix: initialSettings.order_prefix,
  });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogoUpload = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (res.ok && data.url) {
        setForm((prev) => ({ ...prev, logo_url: data.url }));
      } else {
        setError(data.error || "Logo upload failed.");
      }
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedBanner(false);
    setError(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save settings.");
        return;
      }
      setSavedBanner(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-[#1c1917]">
          Restaurant Settings
        </h1>
        <p className="text-xs text-[#6b5e54] mt-0.5">
          Configure billing info, GST rules, business hours, prep times, and
          your Google Review link.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-3xl border border-[#e8ded1] p-6 space-y-5 shadow-2xs text-sm"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold mb-1">
              Restaurant Name
            </label>
            <input
              required
              value={form.restaurant_name}
              onChange={(e) =>
                setForm((f) => ({ ...f, restaurant_name: e.target.value }))
              }
              className="w-full rounded-xl border border-[#e8ded1] px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">
              Contact Phone
            </label>
            <input
              required
              value={form.phone}
              onChange={(e) =>
                setForm((f) => ({ ...f, phone: e.target.value }))
              }
              className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">
              Restaurant WhatsApp Number
            </label>
            <input
              required
              value={form.whatsapp_number}
              onChange={(e) =>
                setForm((f) => ({ ...f, whatsapp_number: e.target.value }))
              }
              className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">
              GSTIN (Optional)
            </label>
            <input
              value={form.gstin}
              onChange={(e) =>
                setForm((f) => ({ ...f, gstin: e.target.value }))
              }
              placeholder="29ABCDE1234F1Z5"
              className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 font-mono uppercase"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">
            Restaurant Address (Printed on GST Invoices)
          </label>
          <textarea
            rows={2}
            required
            value={form.address}
            onChange={(e) =>
              setForm((f) => ({ ...f, address: e.target.value }))
            }
            className="w-full rounded-xl border border-[#e8ded1] px-3 py-2"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block text-xs font-bold mb-1">Logo URL</label>
            <input
              value={form.logo_url}
              onChange={(e) =>
                setForm((f) => ({ ...f, logo_url: e.target.value }))
              }
              className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#e8ded1] bg-[#fffbf5] text-xs font-bold cursor-pointer hover:bg-[#f5efe6]">
              <Upload className="h-4 w-4 text-[#d9431a]" />
              <span>{uploading ? "Uploading..." : "Upload Logo"}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleLogoUpload(file);
                }}
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-[#e8ded1] pt-4">
          <div>
            <label className="block text-xs font-bold mb-1">GST %</label>
            <input
              type="number"
              step="0.01"
              min="0"
              max="28"
              value={form.gst_percentage}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  gst_percentage: Number(e.target.value),
                }))
              }
              className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">
              Default Prep Time (mins)
            </label>
            <input
              type="number"
              min="5"
              max="120"
              value={form.default_prep_time_minutes}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  default_prep_time_minutes: Number(e.target.value),
                }))
              }
              className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 font-mono"
            />
          </div>

          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={form.tax_inclusive}
                onChange={(e) =>
                  setForm((f) => ({ ...f, tax_inclusive: e.target.checked }))
                }
              />
              Menu prices are GST-inclusive
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 border-t border-[#e8ded1] pt-4">
          <div>
            <label className="block text-xs font-bold mb-1">Opening Time</label>
            <input
              type="time"
              value={form.opening_time}
              onChange={(e) =>
                setForm((f) => ({ ...f, opening_time: e.target.value }))
              }
              className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">Closing Time</label>
            <input
              type="time"
              value={form.closing_time}
              onChange={(e) =>
                setForm((f) => ({ ...f, closing_time: e.target.value }))
              }
              className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">Order Prefix</label>
            <input
              required
              value={form.order_prefix}
              onChange={(e) =>
                setForm((f) => ({ ...f, order_prefix: e.target.value }))
              }
              className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">
              Invoice Prefix
            </label>
            <input
              required
              value={form.invoice_prefix}
              onChange={(e) =>
                setForm((f) => ({ ...f, invoice_prefix: e.target.value }))
              }
              className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold mb-1">
              Google Review URL
            </label>
            <input
              type="url"
              required
              value={form.google_review_url}
              onChange={(e) =>
                setForm((f) => ({ ...f, google_review_url: e.target.value }))
              }
              className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">Timezone</label>
            <input
              required
              value={form.timezone}
              onChange={(e) =>
                setForm((f) => ({ ...f, timezone: e.target.value }))
              }
              className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 font-mono"
            />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#fffbf5] border border-[#e8ded1] flex items-center justify-between">
          <div>
            <p className="font-bold text-sm text-[#1c1917]">
              Accepting QR Table Orders
            </p>
            <p className="text-xs text-[#6b5e54]">
              Turn off to immediately pause new customer orders across all
              tables.
            </p>
          </div>
          <input
            type="checkbox"
            checked={form.ordering_enabled}
            onChange={(e) =>
              setForm((f) => ({ ...f, ordering_enabled: e.target.checked }))
            }
            className="h-5 w-5 accent-[#d9431a]"
          />
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
            {error}
          </div>
        )}

        {savedBanner && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            Restaurant settings updated successfully!
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#d9431a] hover:bg-[#b83612] text-white font-bold text-xs shadow-sm"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </form>
    </div>
  );
}
