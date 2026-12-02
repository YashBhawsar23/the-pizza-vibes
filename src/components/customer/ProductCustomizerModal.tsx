"use client";

import { Minus, Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import { FoodTypeBadge } from "@/components/shared/badges";
import { cn, formatINR } from "@/lib/utils";
import type {
  CartAddonSelection,
  CartCustomizationSelection,
  CartItem,
  MenuProduct,
} from "@/types/database";

interface Props {
  product: MenuProduct;
  editingItem?: CartItem | null;
  onClose: () => void;
  onConfirm: (
    item: Omit<CartItem, "cartItemId">,
    replaceCartItemId?: string
  ) => void;
}

export function ProductCustomizerModal({
  product,
  editingItem,
  onClose,
  onConfirm,
}: Props) {
  const groups = useMemo(
    () => product.customization_groups ?? [],
    [product.customization_groups]
  );
  const addons = useMemo(
    () => (product.addons ?? []).filter((a) => a.is_available),
    [product.addons]
  );

  const [selectedOptionsByGroup, setSelectedOptionsByGroup] = useState<
    Record<string, string[]>
  >(() => {
    const init: Record<string, string[]> = {};
    for (const grp of groups) {
      if (editingItem) {
        const preselected = editingItem.selectedOptions
          .filter((o) => o.groupId === grp.id)
          .map((o) => o.optionId);
        if (preselected.length > 0) {
          init[grp.id] = preselected;
          continue;
        }
      }
      const defaults = grp.options
        .filter((o) => o.is_available && o.is_default)
        .map((o) => o.id);
      if (defaults.length > 0) {
        init[grp.id] =
          grp.selection_type === "SINGLE" ? [defaults[0]] : defaults;
      } else if (grp.is_required && grp.options.length > 0) {
        const firstAvail = grp.options.find((o) => o.is_available);
        init[grp.id] = firstAvail ? [firstAvail.id] : [];
      } else {
        init[grp.id] = [];
      }
    }
    return init;
  });

  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>(() =>
    editingItem ? editingItem.selectedAddons.map((a) => a.addonId) : []
  );
  const [quantity, setQuantity] = useState<number>(editingItem?.quantity ?? 1);
  const [specialNote, setSpecialNote] = useState<string>(
    editingItem?.specialNote ?? ""
  );

  const toggleOption = (
    groupId: string,
    optionId: string,
    selectionType: "SINGLE" | "MULTIPLE",
    maxSelections: number
  ) => {
    setSelectedOptionsByGroup((prev) => {
      const current = prev[groupId] ?? [];
      if (selectionType === "SINGLE") {
        return { ...prev, [groupId]: [optionId] };
      }
      if (current.includes(optionId)) {
        return { ...prev, [groupId]: current.filter((id) => id !== optionId) };
      }
      if (current.length >= maxSelections) {
        return prev;
      }
      return { ...prev, [groupId]: [...current, optionId] };
    });
  };

  const toggleAddon = (addonId: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(addonId)
        ? prev.filter((id) => id !== addonId)
        : [...prev, addonId]
    );
  };

  const { selectedOptions, selectedAddons, unitPricePaise, missingGroups } =
    useMemo(() => {
      const opts: CartCustomizationSelection[] = [];
      const missing: string[] = [];

      for (const grp of groups) {
        const chosenIds = selectedOptionsByGroup[grp.id] ?? [];
        const minReq = grp.is_required
          ? Math.max(1, grp.min_selections)
          : grp.min_selections;
        if (chosenIds.length < minReq) {
          missing.push(grp.name);
        }
        for (const opt of grp.options) {
          if (chosenIds.includes(opt.id)) {
            opts.push({
              groupId: grp.id,
              groupName: grp.name,
              optionId: opt.id,
              optionName: opt.name,
              priceDeltaPaise: opt.price_delta_paise,
            });
          }
        }
      }

      const adds: CartAddonSelection[] = addons
        .filter((a) => selectedAddonIds.includes(a.id))
        .map((a) => ({
          addonId: a.id,
          name: a.name,
          pricePaise: a.price_paise,
        }));

      const delta =
        opts.reduce((s, o) => s + o.priceDeltaPaise, 0) +
        adds.reduce((s, a) => s + a.pricePaise, 0);

      return {
        selectedOptions: opts,
        selectedAddons: adds,
        unitPricePaise: Math.max(0, product.base_price_paise + delta),
        missingGroups: missing,
      };
    }, [groups, addons, selectedOptionsByGroup, selectedAddonIds, product.base_price_paise]);

  const handleConfirm = () => {
    if (missingGroups.length > 0) return;
    onConfirm(
      {
        productId: product.id,
        productName: product.name,
        foodType: product.food_type,
        imageUrl: product.image_url,
        basePricePaise: product.base_price_paise,
        selectedOptions,
        selectedAddons,
        unitPricePaise,
        quantity,
        specialNote: specialNote.trim() || undefined,
      },
      editingItem?.cartItemId
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Customize ${product.name}`}
    >
      <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-start justify-between p-5 border-b border-[#e8ded1] bg-[#fffbf5]">
          <div className="flex items-start gap-3">
            <FoodTypeBadge type={product.food_type} />
            <div>
              <h3 className="font-bold text-lg text-[#1c1917] leading-snug">
                {product.name}
              </h3>
              <p className="text-xs text-[#6b5e54] mt-0.5 line-clamp-2">
                {product.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-[#f5efe6] text-[#6b5e54]"
            aria-label="Close customization modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {groups.map((grp) => {
            const chosen = selectedOptionsByGroup[grp.id] ?? [];
            return (
              <div key={grp.id} className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold text-sm text-[#1c1917]">
                    {grp.name}
                  </h4>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#f5efe6] text-[#6b5e54]">
                    {grp.is_required ? "Required" : "Optional"}
                  </span>
                </div>
                <div className="space-y-2">
                  {grp.options
                    .filter((o) => o.is_available)
                    .map((opt) => {
                      const active = chosen.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            toggleOption(
                              grp.id,
                              opt.id,
                              grp.selection_type,
                              grp.max_selections
                            )
                          }
                          className={cn(
                            "w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left transition",
                            active
                              ? "border-[#d9431a] bg-[#fff4ef] text-[#1c1917]"
                              : "border-[#e8ded1] bg-white hover:border-[#d6c7b4]"
                          )}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={cn(
                                "h-4 w-4 rounded-full border flex items-center justify-center",
                                active
                                  ? "border-[#d9431a] bg-[#d9431a]"
                                  : "border-stone-400"
                              )}
                            >
                              {active && (
                                <span className="h-1.5 w-1.5 rounded-full bg-white" />
                              )}
                            </span>
                            <span className="text-sm font-medium">
                              {opt.name}
                            </span>
                          </div>
                          <span className="text-xs font-mono font-semibold text-[#6b5e54]">
                            {opt.price_delta_paise > 0
                              ? `+${formatINR(opt.price_delta_paise, false)}`
                              : opt.price_delta_paise < 0
                                ? `-${formatINR(Math.abs(opt.price_delta_paise), false)}`
                                : "Included"}
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>
            );
          })}

          {addons.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-sm text-[#1c1917]">
                  Extra Toppings &amp; Add-ons
                </h4>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#f5efe6] text-[#6b5e54]">
                  Optional
                </span>
              </div>
              <div className="space-y-2">
                {addons.map((addon) => {
                  const active = selectedAddonIds.includes(addon.id);
                  return (
                    <button
                      key={addon.id}
                      type="button"
                      onClick={() => toggleAddon(addon.id)}
                      className={cn(
                        "w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left transition",
                        active
                          ? "border-[#d9431a] bg-[#fff4ef] text-[#1c1917]"
                          : "border-[#e8ded1] bg-white hover:border-[#d6c7b4]"
                      )}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={cn(
                            "h-4 w-4 rounded-[4px] border flex items-center justify-center text-[10px] font-bold",
                            active
                              ? "border-[#d9431a] bg-[#d9431a] text-white"
                              : "border-stone-400"
                          )}
                        >
                          {active ? "✓" : ""}
                        </span>
                        <span className="text-sm font-medium">{addon.name}</span>
                      </div>
                      <span className="text-xs font-mono font-semibold text-[#6b5e54]">
                        +{formatINR(addon.price_paise, false)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#6b5e54] mb-1.5">
              Item Cooking Note (Optional)
            </label>
            <input
              type="text"
              value={specialNote}
              onChange={(e) => setSpecialNote(e.target.value)}
              maxLength={200}
              placeholder="e.g., Extra crispy crust, no onions"
              className="w-full rounded-xl border border-[#e8ded1] px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#d9431a]/30 focus:border-[#d9431a]"
            />
          </div>
        </div>

        <div className="p-4 border-t border-[#e8ded1] bg-[#fffbf5] flex items-center gap-3">
          <div className="flex items-center border border-[#e8ded1] rounded-xl bg-white">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="p-2.5 text-[#1c1917] hover:bg-[#f5efe6] rounded-l-xl"
              aria-label="Decrease quantity"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="px-3 text-sm font-bold font-mono">{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(25, q + 1))}
              className="p-2.5 text-[#1c1917] hover:bg-[#f5efe6] rounded-r-xl"
              aria-label="Increase quantity"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            disabled={missingGroups.length > 0}
            onClick={handleConfirm}
            className="flex-1 bg-[#d9431a] hover:bg-[#b83612] disabled:bg-stone-300 text-white font-semibold py-3 px-4 rounded-xl shadow-sm transition flex items-center justify-between"
          >
            <span>{editingItem ? "Update Item" : "Add to Cart"}</span>
            <span className="font-mono">
              {formatINR(unitPricePaise * quantity)}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
