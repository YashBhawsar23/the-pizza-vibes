"use client";

import { ArrowDown, ArrowUp, Edit3, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { ConfirmModal } from "@/components/shared/ConfirmModal";
import { cn, safeParseJson } from "@/lib/utils";
import type { MenuCategory } from "@/types/database";

export function CategoriesClient({
  initialCategories,
}: {
  initialCategories: MenuCategory[];
}) {
  const [categories, setCategories] =
    useState<MenuCategory[]>(initialCategories);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MenuCategory | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editingId) {
        const res = await fetch(`/api/admin/categories/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, description }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Could not update category.");
          return;
        }
        setCategories((prev) =>
          prev.map((c) => (c.id === editingId ? data.category : c))
        );
        setEditingId(null);
      } else {
        const res = await fetch("/api/admin/categories", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            description,
            display_order: categories.length + 1,
            is_active: true,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Could not create category.");
          return;
        }
        setCategories((prev) => [...prev, data.category]);
      }
      setName("");
      setDescription("");
    } finally {
      setSaving(false);
    }
  };

  const moveCategory = async (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= categories.length) return;
    setError(null);
    const prevOrder = categories;
    const reordered = [...categories];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setCategories(reordered);

    const res = await fetch("/api/admin/categories/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds: reordered.map((c) => c.id) }),
    });
    if (!res.ok) {
      setCategories(prevOrder);
      const data = await safeParseJson<{ error?: string }>(res);
      setError(data?.error || "Could not reorder categories.");
    }
  };

  const toggleActive = async (cat: MenuCategory) => {
    setError(null);
    const res = await fetch(`/api/admin/categories/${cat.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !cat.is_active }),
    });
    const data = await safeParseJson<{
      error?: string;
      category?: MenuCategory;
    }>(res);
    if (!res.ok || !data?.category) {
      setError(data?.error || "Could not update category visibility.");
      return;
    }
    const updated = data.category;
    setCategories((prev) => prev.map((c) => (c.id === cat.id ? updated : c)));
  };

  const confirmDelete = async (cat: MenuCategory) => {
    setError(null);
    const res = await fetch(`/api/admin/categories/${cat.id}`, {
      method: "DELETE",
    });
    const data = await safeParseJson<{ error?: string }>(res);
    if (!res.ok) {
      setError(data?.error || "Unable to delete category.");
      return;
    }
    setCategories((prev) => prev.filter((c) => c.id !== cat.id));
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-[#1c1917]">Menu Categories</h1>
        <p className="text-xs text-[#6b5e54] mt-0.5">
          Create, edit, reorder, or hide categories on the customer menu.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-[#e8ded1] p-4 flex flex-wrap gap-3 items-end"
      >
        <div className="flex-1 min-w-[180px]">
          <label className="block text-xs font-bold mb-1">
            {editingId ? "Edit Category Name" : "New Category Name"}
          </label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Wood-Fired Pizzas"
            className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 text-sm"
          />
        </div>
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-bold mb-1">
            Description (Optional)
          </label>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short category tagline"
            className="w-full rounded-xl border border-[#e8ded1] px-3 py-2 text-sm"
          />
        </div>
        <div className="flex gap-2">
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setName("");
                setDescription("");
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
            {editingId ? "Update" : "Add Category"}
          </button>
        </div>
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#e8ded1] divide-y divide-[#f5efe6]">
        {categories.map((cat, idx) => (
          <div
            key={cat.id}
            className="p-4 flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-[#6b5e54]">
                  #{idx + 1}
                </span>
                <span className="font-bold text-sm text-[#1c1917]">
                  {cat.name}
                </span>
                {cat.is_demo && (
                  <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 text-[10px] font-semibold">
                    Demo
                  </span>
                )}
              </div>
              {cat.description && (
                <p className="text-xs text-[#6b5e54] mt-0.5">
                  {cat.description}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => void moveCategory(idx, -1)}
                className="p-1.5 rounded-lg border border-[#e8ded1] disabled:opacity-30 hover:bg-[#f5efe6]"
                title="Move up"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={idx === categories.length - 1}
                onClick={() => void moveCategory(idx, 1)}
                className="p-1.5 rounded-lg border border-[#e8ded1] disabled:opacity-30 hover:bg-[#f5efe6]"
                title="Move down"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void toggleActive(cat)}
                className={cn(
                  "px-2.5 py-1 rounded-full text-[11px] font-bold border",
                  cat.is_active
                    ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                    : "bg-stone-100 border-stone-300 text-stone-600"
                )}
              >
                {cat.is_active ? "Active" : "Hidden"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingId(cat.id);
                  setName(cat.name);
                  setDescription(cat.description || "");
                }}
                className="p-1.5 rounded-lg border border-[#e8ded1] hover:bg-[#f5efe6]"
                title="Edit category"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(cat)}
                className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                title="Delete category"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete Category "${deleteTarget?.name ?? ""}"?`}
        description="Categories that still contain menu products cannot be deleted until their dishes are moved or removed."
        confirmLabel="Delete Category"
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
