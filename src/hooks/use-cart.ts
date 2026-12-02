"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { CartItem } from "@/types/database";

interface CartStorageState {
  items: CartItem[];
  specialInstructions: string;
  customerPhone: string;
}

const EMPTY_STATE: CartStorageState = {
  items: [],
  specialInstructions: "",
  customerPhone: "",
};

const CART_EVENT = "pizza-vibes-cart-change";
const snapshotCache = new Map<
  string,
  { raw: string | null; parsed: CartStorageState }
>();

function getStorageKey(tableCode: string): string {
  return `pizza-vibes-cart:v1:${tableCode}`;
}

function readCartFromStorage(tableCode: string): CartStorageState {
  if (typeof window === "undefined") return EMPTY_STATE;
  const key = getStorageKey(tableCode);
  try {
    const raw = window.localStorage.getItem(key);
    const cached = snapshotCache.get(key);
    if (cached && cached.raw === raw) {
      return cached.parsed;
    }
    if (!raw) {
      snapshotCache.set(key, { raw: null, parsed: EMPTY_STATE });
      return EMPTY_STATE;
    }
    const parsedRaw = JSON.parse(raw) as Partial<CartStorageState>;
    const normalized: CartStorageState = {
      items: Array.isArray(parsedRaw.items) ? parsedRaw.items : [],
      specialInstructions: parsedRaw.specialInstructions || "",
      customerPhone: parsedRaw.customerPhone || "",
    };
    snapshotCache.set(key, { raw, parsed: normalized });
    return normalized;
  } catch {
    return EMPTY_STATE;
  }
}

function writeCartToStorage(
  tableCode: string,
  updater: (prev: CartStorageState) => CartStorageState
) {
  if (typeof window === "undefined") return;
  const key = getStorageKey(tableCode);
  const current = readCartFromStorage(tableCode);
  const next = updater(current);
  try {
    const raw = JSON.stringify(next);
    window.localStorage.setItem(key, raw);
    snapshotCache.set(key, { raw, parsed: next });
    window.dispatchEvent(new CustomEvent(CART_EVENT, { detail: { key } }));
  } catch {
    // Ignore storage quota errors
  }
}

function buildConfigurationSignature(
  item: Omit<CartItem, "cartItemId" | "quantity">
): string {
  const optIds = item.selectedOptions
    .map((o) => o.optionId)
    .sort()
    .join(",");
  const addonIds = item.selectedAddons
    .map((a) => a.addonId)
    .sort()
    .join(",");
  const note = (item.specialNote || "").trim().toLowerCase();
  return `${item.productId}|${optIds}|${addonIds}|${note}`;
}

export function useTableCart(tableCode: string) {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const handleStorage = (e: StorageEvent) => {
        if (!e.key || e.key === getStorageKey(tableCode)) {
          onStoreChange();
        }
      };
      const handleCustom = () => onStoreChange();
      window.addEventListener("storage", handleStorage);
      window.addEventListener(CART_EVENT, handleCustom);
      return () => {
        window.removeEventListener("storage", handleStorage);
        window.removeEventListener(CART_EVENT, handleCustom);
      };
    },
    [tableCode]
  );

  const state = useSyncExternalStore(
    subscribe,
    () => readCartFromStorage(tableCode),
    () => EMPTY_STATE
  );

  const addItem = useCallback(
    (newItem: Omit<CartItem, "cartItemId">, replaceCartItemId?: string) => {
      writeCartToStorage(tableCode, (prev) => {
        if (replaceCartItemId) {
          const updated = prev.items.map((it) =>
            it.cartItemId === replaceCartItemId
              ? { ...newItem, cartItemId: replaceCartItemId }
              : it
          );
          return { ...prev, items: updated };
        }

        const sig = buildConfigurationSignature(newItem);
        const existingIdx = prev.items.findIndex(
          (it) => buildConfigurationSignature(it) === sig
        );

        if (existingIdx >= 0) {
          const updated = [...prev.items];
          updated[existingIdx] = {
            ...updated[existingIdx],
            quantity: Math.min(
              25,
              updated[existingIdx].quantity + newItem.quantity
            ),
          };
          return { ...prev, items: updated };
        }

        const cartItemId =
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

        return {
          ...prev,
          items: [...prev.items, { ...newItem, cartItemId }],
        };
      });
    },
    [tableCode]
  );

  const updateQuantity = useCallback(
    (cartItemId: string, delta: number) => {
      writeCartToStorage(tableCode, (prev) => ({
        ...prev,
        items: prev.items
          .map((it) =>
            it.cartItemId === cartItemId
              ? { ...it, quantity: Math.min(25, it.quantity + delta) }
              : it
          )
          .filter((it) => it.quantity > 0),
      }));
    },
    [tableCode]
  );

  const removeItem = useCallback(
    (cartItemId: string) => {
      writeCartToStorage(tableCode, (prev) => ({
        ...prev,
        items: prev.items.filter((it) => it.cartItemId !== cartItemId),
      }));
    },
    [tableCode]
  );

  const setSpecialInstructions = useCallback(
    (specialInstructions: string) => {
      writeCartToStorage(tableCode, (prev) => ({ ...prev, specialInstructions }));
    },
    [tableCode]
  );

  const setCustomerPhone = useCallback(
    (customerPhone: string) => {
      writeCartToStorage(tableCode, (prev) => ({ ...prev, customerPhone }));
    },
    [tableCode]
  );

  const clearCart = useCallback(() => {
    writeCartToStorage(tableCode, (prev) => ({
      items: [],
      specialInstructions: "",
      customerPhone: prev.customerPhone,
    }));
  }, [tableCode]);

  const totalItemsCount = state.items.reduce((sum, it) => sum + it.quantity, 0);
  const subtotalPaise = state.items.reduce(
    (sum, it) => sum + it.unitPricePaise * it.quantity,
    0
  );

  return {
    items: state.items,
    specialInstructions: state.specialInstructions,
    customerPhone: state.customerPhone,
    totalItemsCount,
    subtotalPaise,
    addItem,
    updateQuantity,
    removeItem,
    setSpecialInstructions,
    setCustomerPhone,
    clearCart,
  };
}
