"use client";

import Link from "next/link";
import { useState } from "react";
import { Camera, CheckCircle2, Plus, Printer, QrCode, Upload, X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  createCategory,
  createItemWithUnits,
  uploadInventoryPhoto,
} from "@/lib/inventory-api";
import { printMultipleQrLabels } from "@/lib/qr-print";
import { BarcodeCameraModal } from "@/components/BarcodeCameraModal";
import { QrCodeDisplay } from "@/components/QrCodeDisplay";
import type {
  InventoryCategory,
  InventoryItem,
  InventoryToolUnit,
  ItemType,
} from "@/types/inventory";

interface AddItemModalProps {
  open: boolean;
  categories: InventoryCategory[];
  onClose: () => void;
  onCreated: (item: InventoryItem, newCategory?: InventoryCategory) => void;
}

export function AddItemModal({
  open,
  categories,
  onClose,
  onCreated,
}: AddItemModalProps) {
  const [name, setName] = useState("");
  const [itemType, setItemType] = useState<ItemType>("tool");
  const [categoryId, setCategoryId] = useState<string>("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [showNewCat, setShowNewCat] = useState(false);
  const [unit, setUnit] = useState("pcs");
  const [initialQty, setInitialQty] = useState("1");
  const [minThreshold, setMinThreshold] = useState("");
  const [barcode, setBarcode] = useState("");
  const [notes, setNotes] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTool, setCreatedTool] = useState<InventoryItem | null>(null);
  const [createdUnits, setCreatedUnits] = useState<InventoryToolUnit[]>([]);

  if (!open) return null;

  const resetAndClose = () => {
    setCreatedTool(null);
    setCreatedUnits([]);
    setName("");
    setBarcode("");
    setNotes("");
    setInitialQty("1");
    setMinThreshold("");
    setPhotoFile(null);
    setPhotoPreview(null);
    setShowNewCat(false);
    setNewCategoryName("");
    setError(null);
    onClose();
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Item name is required.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      let createdCategory: InventoryCategory | undefined;
      let resolvedCatId = categoryId || null;

      if (showNewCat && newCategoryName.trim()) {
        createdCategory = await createCategory(newCategoryName.trim());
        resolvedCatId = createdCategory.id;
      }

      let photoUrl: string | undefined;
      if (photoFile) {
        photoUrl = await uploadInventoryPhoto(photoFile, "items");
      }

      const item = await createItemWithUnits({
        name: name.trim(),
        item_type: itemType,
        category_id: resolvedCatId,
        unit: unit.trim() || "pcs",
        barcode: barcode.trim() || undefined,
        initial_qty: Math.max(0, parseInt(initialQty, 10) || 0),
        min_stock_threshold:
          minThreshold.trim() !== ""
            ? Math.max(0, parseInt(minThreshold, 10) || 0)
            : null,
        photo_url: photoUrl,
        notes: notes.trim() || undefined,
      });

      onCreated(item, createdCategory);

      if (item.item_type === "tool" && item.qty_available > 0) {
        const supabase = getSupabaseBrowserClient();
        const { data: unitRows } = await supabase
          .from("inventory_tool_units")
          .select("*")
          .eq("item_id", item.id)
          .order("unit_number", { ascending: true });
        setCreatedTool(item);
        setCreatedUnits((unitRows || []) as InventoryToolUnit[]);
      } else {
        resetAndClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save item");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4">
        <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5">
          {createdTool ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {createdTool.name} Created
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {createdUnits.length} unique unit QR code
                      {createdUnits.length === 1 ? "" : "s"} generated
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    printMultipleQrLabels(
                      createdUnits.map((u) => ({
                        qrCode: u.qr_code,
                        title: `${createdTool.name} (${u.unit_label})`,
                      })),
                      createdTool.name
                    )
                  }
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <Printer className="h-4 w-4" />
                  Print All {createdUnits.length} Unit QRs
                </button>
                <Link
                  href={`/items/${createdTool.id}`}
                  onClick={resetAndClose}
                  className="flex items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Rename / Manage Units
                </Link>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 max-h-80 overflow-y-auto pr-1">
                {createdUnits.map((u) => (
                  <QrCodeDisplay
                    key={u.id}
                    value={u.qr_code}
                    title={`${createdTool.name} (${u.unit_label})`}
                    size={120}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={resetAndClose}
                className="w-full rounded-xl bg-slate-900 dark:bg-slate-800 py-3 text-sm font-semibold text-white"
              >
                Done
              </button>
            </div>
          ) : (
            <>
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Add New Inventory
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tools auto-generate a separate QR code for every unit.
              </p>
            </div>
            <button
              type="button"
              onClick={resetAndClose}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Item Type Toggle */}
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => {
                  setItemType("tool");
                  setUnit("pcs");
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  itemType === "tool"
                    ? "bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Reusable Tool (Unit QR)
              </button>
              <button
                type="button"
                onClick={() => setItemType("consumable")}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  itemType === "consumable"
                    ? "bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Consumable (Threshold)
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Item Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  itemType === "tool"
                    ? "e.g. Angle Grinder 4-inch"
                    : "e.g. 4-inch Cutting Disc"
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            {/* Category */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Category
                </label>
                <button
                  type="button"
                  onClick={() => setShowNewCat((v) => !v)}
                  className="flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:text-amber-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {showNewCat ? "Choose Existing" : "New Category"}
                </button>
              </div>
              {showNewCat ? (
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Enter new category name"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                />
              ) : (
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                >
                  <option value="">Uncategorized</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Quantity, Unit, Threshold */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {itemType === "tool" ? "Tool Units *" : "Opening Qty *"}
                </label>
                <input
                  type="number"
                  min={0}
                  value={initialQty}
                  onChange={(e) => setInitialQty(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Unit
                </label>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="pcs / boxes / m"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Low Stock Alert
                </label>
                <input
                  type="number"
                  min={0}
                  value={minThreshold}
                  onChange={(e) => setMinThreshold(e.target.value)}
                  placeholder={itemType === "consumable" ? "e.g. 10" : "Optional"}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Barcode (Camera or USB Gun) */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Manufacturer Barcode (Optional — scan with USB gun or camera)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  data-scanner-input="true"
                  placeholder="Scan or type barcode"
                  className="min-w-0 flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  <QrCode className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  Scan
                </button>
              </div>
            </div>

            {/* Photo Upload */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Item Photo (Optional)
              </label>
              <div className="flex items-center gap-3">
                {photoPreview && (
                  <img
                    src={photoPreview}
                    alt="Preview"
                    className="h-14 w-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                  />
                )}
                <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-4 py-3 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Camera className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  <span>Take Photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-3 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Upload className="h-4 w-4" />
                  <span>File</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Notes
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Model details, storage bin, specs..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            {error && (
              <p className="rounded-xl bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                {error}
              </p>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 rounded-xl bg-amber-500 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Item"}
              </button>
            </div>
          </form>
            </>
          )}
        </div>
      </div>

      <BarcodeCameraModal
        open={scannerOpen}
        title="Scan Manufacturer Barcode"
        onDetected={(code) => {
          setBarcode(code);
          setScannerOpen(false);
        }}
        onClose={() => setScannerOpen(false)}
      />
    </>
  );
}
