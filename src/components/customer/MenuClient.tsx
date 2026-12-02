"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  Minus,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { ProductCustomizerModal } from "@/components/customer/ProductCustomizerModal";
import { FoodTypeBadge, PizzaVibesBrand } from "@/components/shared/badges";
import { useTableCart } from "@/hooks/use-cart";
import {
  calculateTaxBreakdown,
  cn,
  formatINR,
  normalizeIndianPhone,
  safeParseJson,
} from "@/lib/utils";
import type {
  CartItem,
  MenuCategory,
  MenuProduct,
  OrderWithDetails,
  RestaurantSettings,
  RestaurantTable,
} from "@/types/database";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

interface MenuClientProps {
  tableCode: string;
  table: RestaurantTable;
  settings: RestaurantSettings;
  categories: MenuCategory[];
  products: MenuProduct[];
  isStoreOpen: boolean;
}

interface SandboxCheckoutState {
  order: OrderWithDetails;
  gatewayOrderId: string;
  amountPaise: number;
}

export function MenuClient({
  tableCode,
  table,
  settings,
  categories,
  products,
  isStoreOpen,
}: MenuClientProps) {
  const router = useRouter();
  const cart = useTableCart(tableCode);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [customizingProduct, setCustomizingProduct] =
    useState<MenuProduct | null>(null);
  const [editingCartItem, setEditingCartItem] = useState<CartItem | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);

  // Checkout state
  const [paymentMethod, setPaymentMethod] = useState<"UPI" | "COUNTER">("UPI");
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [sandboxCheckout, setSandboxCheckout] =
    useState<SandboxCheckoutState | null>(null);
  const [sandboxProcessing, setSandboxProcessing] = useState(false);
  const idempotencyRef = useRef<{ sig: string; key: string } | null>(null);

  const productsById = useMemo(() => {
    const map = new Map<string, MenuProduct>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const unavailableCartItems = useMemo(() => {
    return cart.items.filter((it) => {
      const live = productsById.get(it.productId);
      return !live || !live.is_available || !live.is_in_stock;
    });
  }, [cart.items, productsById]);

  const getStableIdempotencyKey = () => {
    const sig = JSON.stringify({
      items: cart.items.map((i) => ({
        p: i.productId,
        q: i.quantity,
        o: i.selectedOptions.map((x) => x.optionId),
        a: i.selectedAddons.map((x) => x.addonId),
        n: i.specialNote || "",
      })),
      note: cart.specialInstructions,
      pm: paymentMethod,
    });
    if (idempotencyRef.current && idempotencyRef.current.sig === sig) {
      return idempotencyRef.current.key;
    }
    const key =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? `ord_${crypto.randomUUID()}`
        : `ord_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    idempotencyRef.current = { sig, key };
    return key;
  };

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategoryId !== "ALL" && p.category_id !== selectedCategoryId) {
        return false;
      }
      if (vegOnly && p.food_type !== "VEG") {
        return false;
      }
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          (p.description || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, selectedCategoryId, vegOnly, searchQuery]);

  const taxPreview = useMemo(
    () =>
      calculateTaxBreakdown(
        cart.subtotalPaise,
        0,
        Number(settings.gst_percentage),
        settings.tax_inclusive
      ),
    [cart.subtotalPaise, settings.gst_percentage, settings.tax_inclusive]
  );

  const handleProductAddClick = (product: MenuProduct) => {
    if (!isStoreOpen || !product.is_in_stock || !product.is_available) return;
    const hasCustomizations =
      (product.customization_groups?.length ?? 0) > 0 ||
      (product.addons?.filter((a) => a.is_available).length ?? 0) > 0;

    if (hasCustomizations) {
      setEditingCartItem(null);
      setCustomizingProduct(product);
    } else {
      cart.addItem({
        productId: product.id,
        productName: product.name,
        foodType: product.food_type,
        imageUrl: product.image_url,
        basePricePaise: product.base_price_paise,
        selectedOptions: [],
        selectedAddons: [],
        unitPricePaise: product.base_price_paise,
        quantity: 1,
      });
    }
  };

  const handleEditCartItem = (item: CartItem) => {
    const product = productsById.get(item.productId);
    if (!product) return;
    setEditingCartItem(item);
    setCustomizingProduct(product);
  };

  const openLiveRazorpayCheckout = async (
    order: OrderWithDetails,
    gatewayOrder: {
      gatewayOrderId: string;
      amountPaise: number;
      currency: string;
      keyId: string;
    }
  ) => {
    if (!window.Razorpay) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("Failed to load Razorpay SDK."));
        document.body.appendChild(script);
      });
    }

    const rzp = new window.Razorpay!({
      key: gatewayOrder.keyId,
      amount: gatewayOrder.amountPaise,
      currency: gatewayOrder.currency,
      name: settings.restaurant_name,
      description: `Order ${order.order_number} (${order.table_number_snapshot})`,
      order_id: gatewayOrder.gatewayOrderId,
      prefill: {
        contact: order.customer_phone,
      },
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
            accessToken: order.public_access_token,
            gatewayOrderId: response.razorpay_order_id,
            gatewayPaymentId: response.razorpay_payment_id,
            gatewaySignature: response.razorpay_signature,
          }),
        });
        if (!verifyRes.ok) {
          const data = await safeParseJson<{ error?: string }>(verifyRes);
          setCheckoutError(data?.error || "Payment verification failed.");
          return;
        }
        cart.clearCart();
        idempotencyRef.current = null;
        router.push(
          `/order/${order.id}/tracking?token=${encodeURIComponent(order.public_access_token)}`
        );
      },
      modal: {
        ondismiss: () => {
          cart.clearCart();
          idempotencyRef.current = null;
          router.push(
            `/order/${order.id}/tracking?token=${encodeURIComponent(order.public_access_token)}`
          );
        },
      },
    });
    rzp.open();
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);

    if (!isStoreOpen) {
      setCheckoutError("Ordering is currently closed.");
      return;
    }

    if (unavailableCartItems.length > 0) {
      setCheckoutError(
        `"${unavailableCartItems[0].productName}" is no longer available. Please remove it from your cart before ordering.`
      );
      return;
    }

    const normalizedPhone = normalizeIndianPhone(cart.customerPhone);
    if (!normalizedPhone) {
      setCheckoutError(
        "Please enter a valid 10-digit Indian WhatsApp / mobile number."
      );
      return;
    }

    if (cart.items.length === 0) {
      setCheckoutError("Your cart is empty.");
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = getStableIdempotencyKey();

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableCode,
          customerPhone: normalizedPhone,
          paymentMethod,
          specialInstructions: cart.specialInstructions,
          idempotencyKey,
          items: cart.items.map((it) => ({
            productId: it.productId,
            quantity: it.quantity,
            selectedOptionIds: it.selectedOptions.map((o) => o.optionId),
            selectedAddonIds: it.selectedAddons.map((a) => a.addonId),
            specialNote: it.specialNote,
          })),
        }),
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
        } | null;
      }>(res);
      if (!res.ok || !data?.order) {
        setCheckoutError(data?.error || "Could not place order.");
        return;
      }

      const createdOrder: OrderWithDetails = data.order;

      if (paymentMethod === "COUNTER") {
        cart.clearCart();
        idempotencyRef.current = null;
        router.push(
          `/order/${createdOrder.id}/tracking?token=${encodeURIComponent(createdOrder.public_access_token)}`
        );
        return;
      }

      // UPI payment flow
      const gw = data.gatewayOrder;
      if (!gw) {
        setCheckoutError("Payment gateway order could not be initialized.");
        return;
      }

      if (gw.provider === "razorpay-sandbox") {
        setSandboxCheckout({
          order: createdOrder,
          gatewayOrderId: gw.gatewayOrderId,
          amountPaise: gw.amountPaise,
        });
      } else {
        await openLiveRazorpayCheckout(createdOrder, gw);
      }
    } catch {
      setCheckoutError("Network error while placing order. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSandboxOutcome = async (outcome: "SUCCESS" | "FAILED") => {
    if (!sandboxCheckout) return;
    setSandboxProcessing(true);
    setCheckoutError(null);
    try {
      const res = await fetch("/api/payments/sandbox-authorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: sandboxCheckout.order.id,
          accessToken: sandboxCheckout.order.public_access_token,
          gatewayOrderId: sandboxCheckout.gatewayOrderId,
          outcome,
        }),
      });
      const data = await safeParseJson<{ error?: string }>(res);
      if (!res.ok) {
        setCheckoutError(data?.error || "Sandbox authorization failed.");
        return;
      }
      cart.clearCart();
      idempotencyRef.current = null;
      const targetOrder = sandboxCheckout.order;
      setSandboxCheckout(null);
      router.push(
        `/order/${targetOrder.id}/tracking?token=${encodeURIComponent(targetOrder.public_access_token)}`
      );
    } catch {
      setCheckoutError("Network error during sandbox payment.");
    } finally {
      setSandboxProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fffbf5] pb-28">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 bg-[#fffbf5]/95 backdrop-blur-md border-b border-[#e8ded1]">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <PizzaVibesBrand subtitle="Wood-Fired Pizzas & Café" />
          <div className="flex items-center gap-2 bg-[#1c1917] text-white px-3.5 py-1.5 rounded-full shadow-xs">
            <UtensilsCrossed className="h-3.5 w-3.5 text-[#f59e0b]" />
            <span className="text-xs font-bold tracking-wide">
              {table.table_number}
            </span>
          </div>
        </div>

        {/* Search & Veg Filter */}
        <div className="max-w-3xl mx-auto px-4 pb-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-[#6b5e54] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search pizzas, pasta, cold coffee..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-[#e8ded1] bg-white focus:outline-none focus:ring-2 focus:ring-[#d9431a]/25 focus:border-[#d9431a]"
            />
          </div>
          <button
            type="button"
            onClick={() => setVegOnly((v) => !v)}
            className={cn(
              "px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition shrink-0",
              vegOnly
                ? "bg-green-50 border-green-600 text-green-800"
                : "bg-white border-[#e8ded1] text-[#6b5e54]"
            )}
          >
            <FoodTypeBadge type="VEG" />
            <span>Veg Only</span>
          </button>
        </div>

        {/* Category Pills */}
        <div className="max-w-3xl mx-auto px-4 pb-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedCategoryId("ALL")}
            className={cn(
              "px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition",
              selectedCategoryId === "ALL"
                ? "bg-[#d9431a] text-white shadow-xs"
                : "bg-[#f5efe6] text-[#6b5e54] hover:bg-[#ebe1d3]"
            )}
          >
            All Menu
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategoryId(cat.id)}
              className={cn(
                "px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition",
                selectedCategoryId === cat.id
                  ? "bg-[#d9431a] text-white shadow-xs"
                  : "bg-[#f5efe6] text-[#6b5e54] hover:bg-[#ebe1d3]"
              )}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-4 space-y-5">
        {/* Table & Estimated Time Banner */}
        <div className="bg-gradient-to-r from-[#1c1917] to-[#292524] text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#f59e0b] font-semibold">
              Ordering For {table.table_number} • {table.display_name}
            </p>
            <h1
              className="text-lg sm:text-xl font-bold mt-0.5"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Freshly baked, served hot to your table
            </h1>
          </div>
          <div className="flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-xl text-xs">
            <Clock className="h-3.5 w-3.5 text-[#f59e0b]" />
            <span>Est. prep ~{settings.default_prep_time_minutes} mins</span>
          </div>
        </div>

        {/* Store Closed Warning */}
        {!isStoreOpen && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-start gap-3 text-red-900">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-bold text-sm">
                Ordering is currently unavailable
              </h2>
              <p className="text-xs text-red-800 mt-0.5">
                {!settings.ordering_enabled
                  ? "We have temporarily paused QR table ordering. Please ask our staff for assistance."
                  : `Our kitchen hours are ${settings.opening_time} to ${settings.closing_time} (${settings.timezone}).`}
              </p>
            </div>
          </div>
        )}

        {/* Product List */}
        {filteredProducts.length === 0 ? (
          <div className="text-center py-14 bg-white rounded-2xl border border-[#e8ded1]">
            <p className="text-sm font-semibold text-[#1c1917]">
              No matching dishes found
            </p>
            <p className="text-xs text-[#6b5e54] mt-1">
              Try clearing your search or switching categories.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {filteredProducts.map((product) => {
              const outOfStock = !product.is_in_stock;
              const hasCustomizations =
                (product.customization_groups?.length ?? 0) > 0 ||
                (product.addons?.filter((a) => a.is_available).length ?? 0) > 0;
              const qtyInCart = cart.items
                .filter((it) => it.productId === product.id)
                .reduce((sum, it) => sum + it.quantity, 0);

              return (
                <article
                  key={product.id}
                  className={cn(
                    "bg-white rounded-2xl border border-[#e8ded1] p-3.5 flex gap-3.5 shadow-2xs transition",
                    outOfStock && "opacity-70"
                  )}
                >
                  <div className="relative w-24 h-24 rounded-xl overflow-hidden bg-[#f5efe6] shrink-0">
                    {product.image_url ? (
                      <img
                        src={product.image_url}
                        alt={product.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-[#6b5e54]">
                        Pizza Vibes
                      </div>
                    )}
                    {outOfStock && (
                      <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-white bg-red-600 px-2 py-0.5 rounded">
                          Out of Stock
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 flex flex-col justify-between min-w-0">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <FoodTypeBadge type={product.food_type} />
                        {product.is_bestseller && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                            <Sparkles className="h-2.5 w-2.5" /> Bestseller
                          </span>
                        )}
                        {product.is_new && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-orange-100 text-[#d9431a]">
                            New
                          </span>
                        )}
                      </div>
                      <h3 className="font-bold text-sm text-[#1c1917] mt-1 leading-snug">
                        {product.name}
                      </h3>
                      {product.description && (
                        <p className="text-xs text-[#6b5e54] mt-0.5 line-clamp-2">
                          {product.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-[#f5efe6]">
                      <div>
                        <span className="font-mono font-bold text-sm text-[#1c1917]">
                          {formatINR(product.base_price_paise, false)}
                        </span>
                        {hasCustomizations && (
                          <span className="block text-[10px] text-[#6b5e54]">
                            Customizable
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={outOfStock || !isStoreOpen}
                        onClick={() => handleProductAddClick(product)}
                        className={cn(
                          "px-3.5 py-1.5 rounded-xl text-xs font-bold transition shadow-2xs",
                          outOfStock || !isStoreOpen
                            ? "bg-stone-200 text-stone-500 cursor-not-allowed"
                            : "bg-[#fff4ef] border border-[#d9431a] text-[#d9431a] hover:bg-[#d9431a] hover:text-white"
                        )}
                      >
                        {outOfStock
                          ? "Unavailable"
                          : qtyInCart > 0
                            ? `Add + (${qtyInCart})`
                            : hasCustomizations
                              ? "Customize +"
                              : "Add +"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Floating Bottom Cart Bar */}
      {cart.totalItemsCount > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-40 p-3 bg-gradient-to-t from-[#fffbf5] via-[#fffbf5]/95 to-transparent">
          <div className="max-w-3xl mx-auto">
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="w-full bg-[#d9431a] hover:bg-[#b83612] text-white rounded-2xl px-4 py-3.5 shadow-xl flex items-center justify-between transition"
            >
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-white/15 flex items-center justify-center">
                  <ShoppingBag className="h-5 w-5" />
                </div>
                <div className="text-left">
                  <p className="text-xs font-semibold text-orange-100">
                    {cart.totalItemsCount}{" "}
                    {cart.totalItemsCount === 1 ? "item" : "items"} •{" "}
                    {table.table_number}
                  </p>
                  <p className="text-base font-bold font-mono">
                    {formatINR(taxPreview.totalPaise)}
                    <span className="text-[11px] font-sans font-normal text-orange-100 ml-1">
                      (incl. GST)
                    </span>
                  </p>
                </div>
              </div>
              <span className="text-sm font-bold bg-white text-[#d9431a] px-3.5 py-1.5 rounded-xl">
                View Cart &amp; Pay →
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Customization Modal */}
      {customizingProduct && (
        <ProductCustomizerModal
          product={customizingProduct}
          editingItem={editingCartItem}
          onClose={() => {
            setCustomizingProduct(null);
            setEditingCartItem(null);
          }}
          onConfirm={(item, replaceId) => {
            cart.addItem(item, replaceId);
            setCustomizingProduct(null);
            setEditingCartItem(null);
          }}
        />
      )}

      {/* Cart & Checkout Drawer */}
      {isCartOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Cart and Checkout"
        >
          <div className="bg-white w-full max-w-xl rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#e8ded1] bg-[#fffbf5] flex items-center justify-between">
              <div>
                <h2 className="font-bold text-lg text-[#1c1917]">
                  Your Order • {table.table_number}
                </h2>
                <p className="text-xs text-[#6b5e54]">
                  No account or OTP needed — review items &amp; pay below
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                className="p-2 rounded-full hover:bg-[#f5efe6] text-[#6b5e54]"
                aria-label="Close cart"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleCheckoutSubmit}
              className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5"
            >
              {cart.items.length === 0 ? (
                <div className="text-center py-10">
                  <p className="text-sm text-[#6b5e54]">Your cart is empty.</p>
                </div>
              ) : (
                <>
                  {unavailableCartItems.length > 0 && (
                    <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-900 font-medium">
                      Some items in your cart are now out of stock or
                      unavailable (
                      {unavailableCartItems.map((i) => i.productName).join(", ")}
                      ). Please remove them before placing your order.
                    </div>
                  )}

                  {/* Cart Items */}
                  <div className="space-y-3">
                    {cart.items.map((item) => {
                      const customizable =
                        (productsById.get(item.productId)?.customization_groups
                          ?.length ?? 0) > 0 ||
                        (productsById.get(item.productId)?.addons?.length ?? 0) >
                          0;
                      return (
                        <div
                          key={item.cartItemId}
                          className="border border-[#e8ded1] rounded-2xl p-3.5 bg-[#fffbf5]/60 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2">
                              <FoodTypeBadge type={item.foodType} />
                              <div>
                                <p className="font-semibold text-sm text-[#1c1917]">
                                  {item.productName}
                                </p>
                                {(item.selectedOptions.length > 0 ||
                                  item.selectedAddons.length > 0) && (
                                  <p className="text-xs text-[#6b5e54] mt-0.5">
                                    {[
                                      ...item.selectedOptions.map(
                                        (o) => o.optionName
                                      ),
                                      ...item.selectedAddons.map(
                                        (a) => `+ ${a.name}`
                                      ),
                                    ].join(" • ")}
                                  </p>
                                )}
                                {item.specialNote && (
                                  <p className="text-[11px] italic text-[#6b5e54] mt-0.5">
                                    Note: {item.specialNote}
                                  </p>
                                )}
                              </div>
                            </div>
                            <span className="font-mono font-bold text-sm text-[#1c1917]">
                              {formatINR(item.unitPricePaise * item.quantity)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between pt-1">
                            <div className="flex items-center gap-2">
                              {customizable && (
                                <button
                                  type="button"
                                  onClick={() => handleEditCartItem(item)}
                                  className="text-xs font-semibold text-[#d9431a] flex items-center gap-1 hover:underline"
                                >
                                  <Edit3 className="h-3 w-3" /> Edit
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => cart.removeItem(item.cartItemId)}
                                className="text-xs text-[#6b5e54] hover:text-red-600 flex items-center gap-1"
                              >
                                <Trash2 className="h-3 w-3" /> Remove
                              </button>
                            </div>

                            <div className="flex items-center border border-[#e8ded1] rounded-lg bg-white">
                              <button
                                type="button"
                                onClick={() =>
                                  cart.updateQuantity(item.cartItemId, -1)
                                }
                                className="p-1.5 hover:bg-[#f5efe6]"
                                aria-label="Decrease quantity"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="px-2.5 text-xs font-bold font-mono">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  cart.updateQuantity(item.cartItemId, 1)
                                }
                                className="p-1.5 hover:bg-[#f5efe6]"
                                aria-label="Increase quantity"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Special Instructions */}
                  <div>
                    <label className="block text-xs font-semibold text-[#1c1917] mb-1">
                      Kitchen / Order Instructions (Optional)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={350}
                      value={cart.specialInstructions}
                      onChange={(e) =>
                        cart.setSpecialInstructions(e.target.value)
                      }
                      placeholder="e.g., Less spicy, please serve drinks together"
                      className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#d9431a]/25 focus:border-[#d9431a]"
                    />
                  </div>

                  {/* Bill Summary */}
                  <div className="bg-[#f5efe6]/70 rounded-2xl p-4 space-y-1.5 text-sm">
                    <div className="flex justify-between text-[#6b5e54]">
                      <span>Item Subtotal</span>
                      <span className="font-mono">
                        {formatINR(cart.subtotalPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[#6b5e54]">
                      <span>
                        GST ({Number(settings.gst_percentage)}%{" "}
                        {settings.tax_inclusive ? "incl." : "excl."})
                      </span>
                      <span className="font-mono">
                        {formatINR(taxPreview.taxPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between font-bold text-base text-[#1c1917] pt-2 border-t border-[#e8ded1]">
                      <span>Total Payable</span>
                      <span className="font-mono">
                        {formatINR(taxPreview.totalPaise)}
                      </span>
                    </div>
                  </div>

                  {/* WhatsApp / Mobile Number */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-[#1c1917]">
                      WhatsApp / Mobile Number *
                    </label>
                    <div className="relative">
                      <Phone className="h-4 w-4 text-[#6b5e54] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        value={cart.customerPhone}
                        onChange={(e) => cart.setCustomerPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#e8ded1] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#d9431a]/25 focus:border-[#d9431a]"
                      />
                    </div>
                    <p className="text-[11px] text-[#6b5e54] flex items-start gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-green-700 shrink-0 mt-0.5" />
                      <span>
                        Used only to share your digital GST bill on WhatsApp and
                        order updates. No signup or OTP required.
                      </span>
                    </p>
                  </div>

                  {/* Payment Method Selection */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-[#1c1917]">
                      Choose Payment Method *
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod("UPI")}
                        className={cn(
                          "p-3.5 rounded-2xl border text-left transition flex items-start gap-3",
                          paymentMethod === "UPI"
                            ? "border-[#d9431a] bg-[#fff4ef]"
                            : "border-[#e8ded1] bg-white"
                        )}
                      >
                        <CreditCard className="h-5 w-5 text-[#d9431a] shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold text-sm text-[#1c1917]">
                            Pay Online (UPI)
                          </p>
                          <p className="text-[11px] text-[#6b5e54] mt-0.5">
                            GPay, PhonePe, Paytm &amp; UPI Apps
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPaymentMethod("COUNTER")}
                        className={cn(
                          "p-3.5 rounded-2xl border text-left transition flex items-start gap-3",
                          paymentMethod === "COUNTER"
                            ? "border-[#d9431a] bg-[#fff4ef]"
                            : "border-[#e8ded1] bg-white"
                        )}
                      >
                        <Store className="h-5 w-5 text-[#1c1917] shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold text-sm text-[#1c1917]">
                            Pay at Counter
                          </p>
                          <p className="text-[11px] text-[#6b5e54] mt-0.5">
                            Cash or UPI QR at the cash counter
                          </p>
                        </div>
                      </button>
                    </div>
                  </div>

                  {checkoutError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                      {checkoutError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !isStoreOpen}
                    className="w-full bg-[#d9431a] hover:bg-[#b83612] disabled:bg-stone-300 text-white font-bold py-3.5 px-5 rounded-2xl shadow-md transition flex items-center justify-center gap-2"
                  >
                    {submitting
                      ? "Processing Order..."
                      : paymentMethod === "UPI"
                        ? `Pay ${formatINR(taxPreview.totalPaise)} via UPI`
                        : `Confirm Order • Pay ${formatINR(taxPreview.totalPaise)} at Counter`}
                  </button>
                </>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Clearly Labelled Sandbox UPI Payment Modal (when live Razorpay keys are not set) */}
      {sandboxCheckout && (
        <div
          className="fixed inset-0 z-[60] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Sandbox Test UPI Payment"
        >
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-[#e8ded1]">
            <div className="bg-amber-50 border-b border-amber-200 px-5 py-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-900">
                Sandbox / Test Payment Mode
              </span>
              <span className="text-[11px] font-mono text-amber-800">
                {sandboxCheckout.order.order_number}
              </span>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <h3 className="font-bold text-lg text-[#1c1917]">
                  Authorize Test UPI Payment
                </h3>
                <p className="text-xs text-[#6b5e54] mt-1">
                  Live Razorpay credentials are not configured yet. This test
                  modal verifies a cryptographic HMAC signature server-side
                  without charging real money.
                </p>
              </div>

              <div className="bg-[#f5efe6] rounded-2xl p-4 flex items-center justify-between">
                <span className="text-sm font-medium text-[#6b5e54]">
                  Payable Amount
                </span>
                <span className="text-xl font-bold font-mono text-[#1c1917]">
                  {formatINR(sandboxCheckout.amountPaise)}
                </span>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={sandboxProcessing}
                  onClick={() => handleSandboxOutcome("SUCCESS")}
                  className="w-full bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {sandboxProcessing
                      ? "Verifying..."
                      : "Complete Test UPI Payment (PAID)"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={sandboxProcessing}
                  onClick={() => handleSandboxOutcome("FAILED")}
                  className="w-full bg-white border border-red-300 text-red-700 hover:bg-red-50 font-semibold py-2.5 px-4 rounded-xl text-sm transition"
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
