"use client";

import {
  Edit3,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { FoodTypeBadge } from "@/components/shared/badges";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { cn, formatINR, safeParseJson } from "@/lib/utils";
import type { FoodType, MenuCategory, MenuProduct } from "@/types/database";

interface Props {
  initialCategories: MenuCategory[];
  initialProducts: MenuProduct[];
}

interface EditableOption {
  clientKey: string;
  id?: string;
  name: string;
  priceDeltaRupees: string;
  is_default: boolean;
  is_available: boolean;
}

interface EditableGroup {
  clientKey: string;
  id?: string;
  name: string;
  selection_type: "SINGLE" | "MULTIPLE";
  is_required: boolean;
  options: EditableOption[];
}

interface EditableAddon {
  clientKey: string;
  id?: string;
  name: string;
  priceRupees: string;
  is_available: boolean;
}

let draftKeySeq = 0;
function nextDraftKey(prefix: string): string {
  draftKeySeq += 1;
  return `${prefix}-${draftKeySeq}`;
}

export function MenuManagerClient({
  initialCategories,
  initialProducts,
}: Props) {
  const [products, setProducts] = useState<MenuProduct[]>(initialProducts);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("ALL");
  const [error, setError] = useState<string | null>(null);

  // Modal state
  const [editingProduct, setEditingProduct] = useState<MenuProduct | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MenuProduct | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Form fields
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState(
    initialCategories[0]?.id ?? ""
  );
  const [description, setDescription] = useState("");
  const [basePriceRupees, setBasePriceRupees] = useState("249");
  const [foodType, setFoodType] = useState<FoodType>("VEG");
  const [imageUrl, setImageUrl] = useState("");
  const [isAvailable, setIsAvailable] = useState(true);
  const [isInStock, setIsInStock] = useState(true);
  const [isBestseller, setIsBestseller] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const [groups, setGroups] = useState<EditableGroup[]>([]);
  const [addons, setAddons] = useState<EditableAddon[]>([]);

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of initialCategories) map.set(c.id, c.name);
    return map;
  }, [initialCategories]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== "ALL" && p.category_id !== catFilter) return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, search, catFilter]);

  const openNewModal = () => {
    setEditingProduct(null);
    setName("");
    setCategoryId(initialCategories[0]?.id ?? "");
    setDescription("");
    setBasePriceRupees("199");
    setFoodType("VEG");
    setImageUrl("");
    setIsAvailable(true);
    setIsInStock(true);
    setIsBestseller(false);
    setIsNew(false);
    setGroups([]);
    setAddons([]);
    setIsModalOpen(true);
  };

  const openEditModal = (prod: MenuProduct) => {
    setEditingProduct(prod);
    setName(prod.name);
    setCategoryId(prod.category_id);
    setDescription(prod.description || "");
    setBasePriceRupees((prod.base_price_paise / 100).toFixed(2));
    setFoodType(prod.food_type);
    setImageUrl(prod.image_url || "");
    setIsAvailable(prod.is_available);
    setIsInStock(prod.is_in_stock);
    setIsBestseller(prod.is_bestseller);
    setIsNew(prod.is_new);
    setGroups(
      (prod.customization_groups ?? []).map((g) => ({
        clientKey: g.id || nextDraftKey("grp"),
        id: g.id,
        name: g.name,
        selection_type: g.selection_type,
        is_required: g.is_required,
        options: g.options.map((o) => ({
          clientKey: o.id || nextDraftKey("opt"),
          id: o.id,
          name: o.name,
          priceDeltaRupees: (o.price_delta_paise / 100).toFixed(2),
          is_default: o.is_default,
          is_available: o.is_available,
        })),
      }))
    );
    setAddons(
      (prod.addons ?? []).map((a) => ({
        clientKey: a.id || nextDraftKey("addon"),
        id: a.id,
        name: a.name,
        priceRupees: (a.price_paise / 100).toFixed(2),
        is_available: a.is_available,
      }))
    );
    setIsModalOpen(true);
  };

  const handleImageUpload = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Image upload failed.");
        return;
      }
      setImageUrl(data.url);
    } finally {
      setUploading(false);
    }
  };

  const handleQuickPatch = async (
    productId: string,
    patch: Partial<MenuProduct>
  ) => {
    setError(null);
    const res = await fetch(`/api/admin/menu/${productId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not update product.");
      return;
    }
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? data.product : p))
    );
  };

  const confirmDelete = async (product: MenuProduct) => {
    setError(null);
    const res = await fetch(`/api/admin/menu/${product.id}`, {
      method: "DELETE",
    });
    const data = await safeParseJson<{ error?: string }>(res);
    if (!res.ok) {
      setError(data?.error || "Unable to delete product.");
      return;
    }
    setProducts((prev) => prev.filter((p) => p.id !== product.id));
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        category_id: categoryId,
        name,
        description: description || null,
        image_url: imageUrl || null,
        base_price_paise: Math.max(0, Math.round(Number(basePriceRupees) * 100)),
        food_type: foodType,
        is_available: isAvailable,
        is_in_stock: isInStock,
        is_bestseller: isBestseller,
        is_new: isNew,
        customization_groups: groups
          .filter((g) => g.name.trim() && g.options.length > 0)
          .map((g, gi) => ({
            id: g.id,
            name: g.name.trim(),
            selection_type: g.selection_type,
            is_required: g.is_required,
            min_selections: g.is_required ? 1 : 0,
            max_selections:
              g.selection_type === "SINGLE" ? 1 : g.options.length,
            display_order: gi + 1,
            options: g.options
              .filter((o) => o.name.trim())
              .map((o, oi) => ({
                id: o.id,
                name: o.name.trim(),
                price_delta_paise: Math.round(
                  Number(o.priceDeltaRupees || 0) * 100
                ),
                is_default: o.is_default,
                is_available: o.is_available,
                display_order: oi + 1,
              })),
          })),
        addons: addons
          .filter((a) => a.name.trim())
          .map((a, ai) => ({
            id: a.id,
            name: a.name.trim(),
            price_paise: Math.max(0, Math.round(Number(a.priceRupees || 0) * 100)),
            is_available: a.is_available,
            display_order: ai + 1,
          })),
      };

      const url = editingProduct
        ? `/api/admin/menu/${editingProduct.id}`
        : "/api/admin/menu";
      const method = editingProduct ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save product.");
        return;
      }

      if (editingProduct) {
        setProducts((prev) =>
          prev.map((p) => (p.id === editingProduct.id ? data.product : p))
        );
      } else {
        setProducts((prev) => [...prev, data.product]);
      }
      setIsModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1c1917]">Menu Management</h1>
          <p className="text-xs text-[#6b5e54] mt-0.5">
            Update prices, customizations, and stock availability in real time.
            Existing orders retain historical price snapshots.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#d9431a] hover:bg-[#b83612] text-white text-xs font-bold shadow-sm transition"
        >
          <Plus className="h-4 w-4" /> Add Dish
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Search & Category Filter */}
      <div className="bg-white rounded-2xl border border-[#e8ded1] p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-[#6b5e54] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search menu items..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#e8ded1] text-xs"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#e8ded1] text-xs bg-white"
        >
          <option value="ALL">All Categories</option>
          {initialCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Product Table */}
      <div className="bg-white rounded-2xl border border-[#e8ded1] overflow-x-auto shadow-2xs">
        <table className="w-full text-sm">
          <thead className="bg-[#fffbf5] border-b border-[#e8ded1] text-xs text-[#6b5e54] text-left">
            <tr>
              <th className="p-3.5 font-semibold">Dish</th>
              <th className="p-3.5 font-semibold">Category</th>
              <th className="p-3.5 font-semibold">Price</th>
              <th className="p-3.5 font-semibold">In Stock</th>
              <th className="p-3.5 font-semibold">Visible</th>
              <th className="p-3.5 font-semibold">Bestseller</th>
              <th className="p-3.5 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f5efe6]">
            {filteredProducts.map((prod) => (
              <tr key={prod.id} className="hover:bg-[#fffbf5]/60">
                <td className="p-3.5">
                  <div className="flex items-center gap-3">
                    <div className="h-11 w-11 rounded-xl bg-[#f5efe6] overflow-hidden shrink-0">
                      {prod.image_url && (
                        <img
                          src={prod.image_url}
                          alt={prod.name}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <FoodTypeBadge type={prod.food_type} />
                        <span className="font-bold text-[#1c1917]">
                          {prod.name}
                        </span>
                        {prod.is_demo && (
                          <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 text-[10px] font-semibold">
                            Demo
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#6b5e54]">
                        {(prod.customization_groups?.length ?? 0)} groups •{" "}
                        {(prod.addons?.length ?? 0)} add-ons
                      </p>
                    </div>
                  </div>
                </td>
                <td className="p-3.5 text-xs text-[#6b5e54]">
                  {categoryNameById.get(prod.category_id) || "—"}
                </td>
                <td className="p-3.5 font-mono font-bold">
                  {formatINR(prod.base_price_paise)}
                </td>
                <td className="p-3.5">
                  <button
                    type="button"
                    onClick={() =>
                      void handleQuickPatch(prod.id, {
                        is_in_stock: !prod.is_in_stock,
                      })
                    }
                    className={cn(
                      "px-2.5 py-1 rounded-full text-[11px] font-bold border transition",
                      prod.is_in_stock
                        ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                        : "bg-red-50 border-red-300 text-red-800"
                    )}
                  >
                    {prod.is_in_stock ? "In Stock" : "Out of Stock"}
                  </button>
                </td>
                <td className="p-3.5">
                  <button
                    type="button"
                    onClick={() =>
                      void handleQuickPatch(prod.id, {
                        is_available: !prod.is_available,
                      })
                    }
                    className={cn(
                      "px-2.5 py-1 rounded-full text-[11px] font-bold border transition",
                      prod.is_available
                        ? "bg-blue-50 border-blue-300 text-blue-800"
                        : "bg-stone-100 border-stone-300 text-stone-600"
                    )}
                  >
                    {prod.is_available ? "Active" : "Hidden"}
                  </button>
                </td>
                <td className="p-3.5">
                  <button
                    type="button"
                    onClick={() =>
                      void handleQuickPatch(prod.id, {
                        is_bestseller: !prod.is_bestseller,
                      })
                    }
                    className={cn(
                      "px-2.5 py-1 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 transition",
                      prod.is_bestseller
                        ? "bg-amber-100 border-amber-300 text-amber-900"
                        : "bg-white border-[#e8ded1] text-[#6b5e54]"
                    )}
                  >
                    <Sparkles className="h-3 w-3" />
                    {prod.is_bestseller ? "Featured" : "No"}
                  </button>
                </td>
                <td className="p-3.5 text-right space-x-1.5">
                  <button
                    type="button"
                    onClick={() => openEditModal(prod)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e8ded1] text-xs font-semibold hover:bg-[#f5efe6]"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(prod)}
                    className="inline-flex items-center p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                    aria-label={`Delete ${prod.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Product Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="p-5 border-b border-[#e8ded1] bg-[#fffbf5] flex items-center justify-between">
              <h2 className="font-bold text-lg text-[#1c1917]">
                {editingProduct ? `Edit ${editingProduct.name}` : "Add New Dish"}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-full hover:bg-[#f5efe6]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveProduct}
              className="flex-1 overflow-y-auto p-5 space-y-5 text-sm"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold mb-1">
                    Dish Name *
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-[#e8ded1] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">
                    Category *
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 bg-white"
                  >
                    {initialCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">
                    Base Price (INR ₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={basePriceRupees}
                    onChange={(e) => setBasePriceRupees(e.target.value)}
                    className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">
                    Food Type
                  </label>
                  <select
                    value={foodType}
                    onChange={(e) => setFoodType(e.target.value as FoodType)}
                    className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 bg-white"
                  >
                    <option value="VEG">Veg</option>
                    <option value="NON_VEG">Non-Veg</option>
                    <option value="EGG">Egg</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-[#e8ded1] px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label className="block text-xs font-bold mb-1">
                    Image URL
                  </label>
                  <input
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="/images/menu/margherita.svg or https://..."
                    className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#e8ded1] bg-[#fffbf5] text-xs font-bold cursor-pointer hover:bg-[#f5efe6]">
                    <Upload className="h-4 w-4 text-[#d9431a]" />
                    <span>
                      {uploading ? "Uploading..." : "Upload Image to Storage"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleImageUpload(f);
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={isAvailable}
                    onChange={(e) => setIsAvailable(e.target.checked)}
                  />
                  Visible on Menu
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={isInStock}
                    onChange={(e) => setIsInStock(e.target.checked)}
                  />
                  In Stock
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={isBestseller}
                    onChange={(e) => setIsBestseller(e.target.checked)}
                  />
                  Bestseller Badge
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={isNew}
                    onChange={(e) => setIsNew(e.target.checked)}
                  />
                  New Badge
                </label>
              </div>

              {/* Customization Groups */}
              <div className="border-t border-[#e8ded1] pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm">
                    Customization Groups (e.g. Size, Crust)
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setGroups((prev) => [
                        ...prev,
                        {
                          clientKey: nextDraftKey("grp"),
                          name: "Size",
                          selection_type: "SINGLE",
                          is_required: true,
                          options: [
                            {
                              clientKey: nextDraftKey("opt"),
                              name: "Regular",
                              priceDeltaRupees: "0",
                              is_default: true,
                              is_available: true,
                            },
                          ],
                        },
                      ])
                    }
                    className="text-xs font-bold text-[#d9431a] hover:underline"
                  >
                    + Add Group
                  </button>
                </div>

                {groups.map((grp) => (
                  <div
                    key={grp.clientKey}
                    className="p-3.5 rounded-2xl border border-[#e8ded1] bg-[#fffbf5] space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={grp.name}
                        onChange={(e) => {
                          const value = e.target.value;
                          setGroups((prev) =>
                            prev.map((g) =>
                              g.clientKey === grp.clientKey
                                ? { ...g, name: value }
                                : g
                            )
                          );
                        }}
                        placeholder="Group name (e.g. Size)"
                        className="flex-1 rounded-lg border border-[#e8ded1] px-2.5 py-1.5 text-xs bg-white"
                      />
                      <select
                        value={grp.selection_type}
                        onChange={(e) => {
                          const value = e.target.value as "SINGLE" | "MULTIPLE";
                          setGroups((prev) =>
                            prev.map((g) =>
                              g.clientKey === grp.clientKey
                                ? { ...g, selection_type: value }
                                : g
                            )
                          );
                        }}
                        className="rounded-lg border border-[#e8ded1] px-2 py-1.5 text-xs bg-white"
                      >
                        <option value="SINGLE">Single Select</option>
                        <option value="MULTIPLE">Multi Select</option>
                      </select>
                      <label className="text-xs flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={grp.is_required}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setGroups((prev) =>
                              prev.map((g) =>
                                g.clientKey === grp.clientKey
                                  ? { ...g, is_required: checked }
                                  : g
                              )
                            );
                          }}
                        />
                        Required
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setGroups((prev) =>
                            prev.filter((g) => g.clientKey !== grp.clientKey)
                          )
                        }
                        className="text-xs text-red-600 font-semibold"
                      >
                        Remove
                      </button>
                    </div>

                    <div className="space-y-1.5 pl-2">
                      {grp.options.map((opt) => (
                        <div
                          key={opt.clientKey}
                          className="flex items-center gap-2"
                        >
                          <input
                            value={opt.name}
                            onChange={(e) => {
                              const value = e.target.value;
                              setGroups((prev) =>
                                prev.map((g) =>
                                  g.clientKey === grp.clientKey
                                    ? {
                                        ...g,
                                        options: g.options.map((o) =>
                                          o.clientKey === opt.clientKey
                                            ? { ...o, name: value }
                                            : o
                                        ),
                                      }
                                    : g
                                )
                              );
                            }}
                            placeholder="Option name"
                            className="flex-1 rounded-lg border border-[#e8ded1] px-2.5 py-1 text-xs bg-white"
                          />
                          <input
                            type="number"
                            step="0.01"
                            value={opt.priceDeltaRupees}
                            onChange={(e) => {
                              const value = e.target.value;
                              setGroups((prev) =>
                                prev.map((g) =>
                                  g.clientKey === grp.clientKey
                                    ? {
                                        ...g,
                                        options: g.options.map((o) =>
                                          o.clientKey === opt.clientKey
                                            ? { ...o, priceDeltaRupees: value }
                                            : o
                                        ),
                                      }
                                    : g
                                )
                              );
                            }}
                            placeholder="+₹"
                            className="w-24 rounded-lg border border-[#e8ded1] px-2 py-1 text-xs font-mono bg-white"
                          />
                          <label className="text-[11px] flex items-center gap-1">
                            <input
                              type="checkbox"
                              checked={opt.is_default}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setGroups((prev) =>
                                  prev.map((g) =>
                                    g.clientKey === grp.clientKey
                                      ? {
                                          ...g,
                                          options: g.options.map((o) =>
                                            o.clientKey === opt.clientKey
                                              ? { ...o, is_default: checked }
                                              : o
                                          ),
                                        }
                                      : g
                                  )
                                );
                              }}
                            />
                            Default
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              setGroups((prev) =>
                                prev.map((g) =>
                                  g.clientKey === grp.clientKey
                                    ? {
                                        ...g,
                                        options: g.options.filter(
                                          (o) => o.clientKey !== opt.clientKey
                                        ),
                                      }
                                    : g
                                )
                              )
                            }
                            className="text-xs text-red-600"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setGroups((prev) =>
                            prev.map((g) =>
                              g.clientKey === grp.clientKey
                                ? {
                                    ...g,
                                    options: [
                                      ...g.options,
                                      {
                                        clientKey: nextDraftKey("opt"),
                                        name: "",
                                        priceDeltaRupees: "0",
                                        is_default: false,
                                        is_available: true,
                                      },
                                    ],
                                  }
                                : g
                            )
                          )
                        }
                        className="text-[11px] font-bold text-[#d9431a]"
                      >
                        + Add Option
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Add-ons */}
              <div className="border-t border-[#e8ded1] pt-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm">
                    Extra Toppings &amp; Add-ons
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setAddons((prev) => [
                        ...prev,
                        {
                          clientKey: nextDraftKey("addon"),
                          name: "",
                          priceRupees: "40",
                          is_available: true,
                        },
                      ])
                    }
                    className="text-xs font-bold text-[#d9431a] hover:underline"
                  >
                    + Add Topping
                  </button>
                </div>

                {addons.map((addon) => (
                  <div key={addon.clientKey} className="flex items-center gap-2">
                    <input
                      value={addon.name}
                      onChange={(e) => {
                        const value = e.target.value;
                        setAddons((prev) =>
                          prev.map((a) =>
                            a.clientKey === addon.clientKey
                              ? { ...a, name: value }
                              : a
                          )
                        );
                      }}
                      placeholder="Topping / add-on name"
                      className="flex-1 rounded-lg border border-[#e8ded1] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={addon.priceRupees}
                      onChange={(e) => {
                        const value = e.target.value;
                        setAddons((prev) =>
                          prev.map((a) =>
                            a.clientKey === addon.clientKey
                              ? { ...a, priceRupees: value }
                              : a
                          )
                        );
                      }}
                      placeholder="₹"
                      className="w-24 rounded-lg border border-[#e8ded1] px-2.5 py-1.5 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setAddons((prev) =>
                          prev.filter((a) => a.clientKey !== addon.clientKey)
                        )
                      }
                      className="text-xs text-red-600 font-semibold"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-[#e8ded1] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#e8ded1] text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#d9431a] hover:bg-[#b83612] text-white text-xs font-bold"
                >
                  {saving ? "Saving..." : "Save Dish"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name ?? "Dish"}"?`}
        description="Existing historical orders will preserve their item names and price snapshots, but this dish will be removed from the menu."
        confirmLabel="Delete Dish"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          void confirmDelete(target);
        }}
      />
    </div>
  );
}
