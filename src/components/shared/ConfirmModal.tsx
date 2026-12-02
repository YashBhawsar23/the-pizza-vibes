"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "default";
  inputLabel?: string;
  inputPlaceholder?: string;
  initialInputValue?: string;
  inputRequired?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (inputValue: string) => void;
}

function ConfirmModalDialog({
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "default",
  inputLabel,
  inputPlaceholder,
  initialInputValue = "",
  inputRequired = false,
  busy = false,
  onCancel,
  onConfirm,
}: Omit<ConfirmModalProps, "open">) {
  const [inputValue, setInputValue] = useState(initialInputValue);
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (inputLabel && inputRequired && !trimmed) {
      setValidationError("Please enter a reason to continue.");
      return;
    }
    setValidationError(null);
    onConfirm(trimmed);
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-[#e8ded1] overflow-hidden"
      >
        <div className="p-4 sm:p-5 border-b border-[#e8ded1] bg-[#fffbf5] flex items-center justify-between">
          <h3 className="font-bold text-base text-[#1c1917]">{title}</h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="p-1.5 rounded-full hover:bg-[#f5efe6] text-[#6b5e54]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-[#6b5e54] leading-relaxed">{description}</p>

          {inputLabel && (
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#1c1917]">
                {inputLabel}
              </label>
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={inputPlaceholder}
                autoFocus
                className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#d9431a]/30 focus:border-[#d9431a]"
              />
              {validationError && (
                <p className="text-xs text-red-700 font-medium">
                  {validationError}
                </p>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="px-4 py-2 rounded-xl border border-[#e8ded1] text-xs font-bold text-[#1c1917] hover:bg-[#f5efe6]"
            >
              {cancelLabel}
            </button>
            <button
              type="submit"
              disabled={busy}
              className={cn(
                "px-4 py-2 rounded-xl text-xs font-bold text-white transition disabled:opacity-50",
                variant === "danger"
                  ? "bg-red-600 hover:bg-red-700"
                  : "bg-[#d9431a] hover:bg-[#b83612]"
              )}
            >
              {busy ? "Please wait..." : confirmLabel}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

/**
 * Confirmation modal whose internal form state remounts cleanly on each open.
 */
export function ConfirmModal({ open, ...props }: ConfirmModalProps) {
  if (!open) return null;
  return <ConfirmModalDialog {...props} />;
}
