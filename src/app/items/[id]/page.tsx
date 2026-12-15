"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Hammer,
  PackagePlus,
  Printer,
  QrCode,
  Save,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { printMultipleQrLabels } from "@/lib/qr-print";
import {
  deleteItem,
  fetchCategories,
  fetchItemDetail,
  fetchPeople,
  fetchSites,
  markConsumableAllUsed,
  restockItem,
  updateItemDetails,
  updateToolUnitDetails,
  updateUnitStatus,
  uploadInventoryPhoto,
} from "@/lib/inventory-api";
import { formatDateTime, formatLogActionLabel, UNIT_STATUS_META } from "@/lib/format";
import { BarcodeCameraModal } from "@/components/BarcodeCameraModal";
import { CheckoutModal } from "@/components/CheckoutModal";
import { QrCodeDisplay } from "@/components/QrCodeDisplay";
import { ReturnModal } from "@/components/ReturnModal";
import { WorkshopModal } from "@/components/WorkshopModal";
import {
  getRemainingQty,
  isItemNeedsRestock,
  type InventoryActivityLog,
  type InventoryAssignment,
  type InventoryCategory,
  type InventoryItem,
  type InventoryPerson,
  type InventorySite,
  type InventoryToolUnit,
} from "@/types/inventory";

function ItemDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const itemId = params.id;

  const [item, setItem] = useState<InventoryItem | null>(null);
  const [units, setUnits] = useState<InventoryToolUnit[]>([]);
  const [assignments, setAssignments] = useState<InventoryAssignment[]>([]);
  const [logs, setLogs] = useState<InventoryActivityLog[]>([]);
  const [categories, setCategories] = useState<InventoryCategory[]>([]);
  const [sites, setSites] = useState<InventorySite[]>([]);
  const [people, setPeople] = useState<InventoryPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Editable item state
  const [editBarcode, setEditBarcode] = useState("");
  const [editThreshold, setEditThreshold] = useState("");
  const [editManualRestock, setEditManualRestock] = useState(false);
  const [editNotes, setEditNotes] = useState("");
  const [editCatId, setEditCatId] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Modals
  const [qrUnit, setQrUnit] = useState<InventoryToolUnit | null>(null);
  const [editingUnit, setEditingUnit] = useState<InventoryToolUnit | null>(
    null
  );
  const [unitLabelInput, setUnitLabelInput] = useState("");
  const [unitBarcodeInput, setUnitBarcodeInput] = useState("");
  const [unitSerialInput, setUnitSerialInput] = useState("");

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [workshopOpen, setWorkshopOpen] = useState(false);
  const [checkoutUnitId, setCheckoutUnitId] = useState<string | undefined>();
  const [returnTarget, setReturnTarget] = useState<InventoryAssignment | null>(
    null
  );
  const [markingUsedId, setMarkingUsedId] = useState<string | null>(null);

  const [restockQty, setRestockQty] = useState("5");
  const [showRestock, setShowRestock] = useState(false);
  const [showAllUnitQrs, setShowAllUnitQrs] = useState(true);

  const applyDetail = useCallback(
    (
      detail: Awaited<ReturnType<typeof fetchItemDetail>>,
      cats: InventoryCategory[],
      sts: InventorySite[],
      ppl: InventoryPerson[]
    ) => {
      setItem(detail.item);
      setUnits(detail.units);
      setAssignments(detail.assignments);
      setLogs(detail.logs);
      setCategories(cats);
      setSites(sts);
      setPeople(ppl);

      setEditBarcode(detail.item.barcode || "");
      setEditThreshold(
        detail.item.min_stock_threshold !== null
          ? String(detail.item.min_stock_threshold)
          : ""
      );
      setEditManualRestock(detail.item.needs_restock_manual);
      setEditNotes(detail.item.notes || "");
      setEditCatId(detail.item.category_id || "");
    },
    []
  );

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [detail, cats, sts, ppl] = await Promise.all([
        fetchItemDetail(itemId, true),
        fetchCategories(),
        fetchSites(),
        fetchPeople(),
      ]);
      applyDetail(detail, cats, sts, ppl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load item");
    } finally {
      setLoading(false);
    }
  }, [itemId, applyDetail]);

  const handleDeleteItem = async () => {
    if (!item) return;
    if (
      !window.confirm(
        `Delete "${item.name}" and all its units/assignments? This cannot be undone.`
      )
    ) {
      return;
    }
    try {
      await deleteItem(item.id);
      router.push("/inventory");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete item");
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchItemDetail(itemId),
      fetchCategories(),
      fetchSites(),
      fetchPeople(),
    ])
      .then(([detail, cats, sts, ppl]) => {
        if (!active) return;
        applyDetail(detail, cats, sts, ppl);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load item");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [itemId, applyDetail]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    setSavingMeta(true);
    try {
      await updateItemDetails(item.id, {
        barcode: editBarcode.trim() || null,
        category_id: editCatId || null,
        min_stock_threshold:
          editThreshold.trim() !== ""
            ? Math.max(0, parseInt(editThreshold, 10) || 0)
            : null,
        needs_restock_manual: editManualRestock,
        notes: editNotes.trim() || null,
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingMeta(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !item) return;
    try {
      const url = await uploadInventoryPhoto(file, "items");
      await updateItemDetails(item.id, { photo_url: url });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Photo upload failed");
    }
  };

  const handleUnitTransition = async (
    unitId: string,
    newStatus: "working_fine" | "needs_repair" | "retired"
  ) => {
    try {
      await updateUnitStatus({ unit_id: unitId, new_status: newStatus });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status update failed");
    }
  };

  const handleSaveUnitMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUnit) return;
    try {
      await updateToolUnitDetails(editingUnit.id, {
        unit_label: unitLabelInput.trim() || editingUnit.unit_label,
        barcode: unitBarcodeInput.trim() || null,
        serial_number: unitSerialInput.trim() || null,
      });
      setEditingUnit(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unit update failed");
    }
  };

  const handleRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    try {
      await restockItem({
        item_id: item.id,
        qty: Math.max(1, parseInt(restockQty, 10) || 1),
      });
      setShowRestock(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Restock failed");
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
        Loading item details...
      </div>
    );
  }

  if (!item) {
    return (
      <div className="space-y-3 py-8 text-center">
        <p className="text-sm text-rose-600 dark:text-rose-400">
          {error || "Item not found."}
        </p>
        <Link
          href="/inventory"
          className="inline-block rounded-xl bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950"
        >
          Back to Inventory
        </Link>
      </div>
    );
  }

  const needsRestock = isItemNeedsRestock(item);
  const activeAssignments = assignments.filter(
    (a) => a.status === "active" || a.status === "partially_returned"
  );

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/inventory"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-slate-900 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                {item.item_type}
              </span>
              {item.category && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {item.category.name}
                </span>
              )}
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">
              {item.name}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowRestock(true)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <PackagePlus className="h-4 w-4" />
            {item.item_type === "tool" ? "Add Units" : "Restock"}
          </button>
          {item.qty_available > 0 && (
            <button
              type="button"
              onClick={() => {
                setCheckoutUnitId(undefined);
                setCheckoutOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              <Send className="h-4 w-4" />
              Assign to Site
            </button>
          )}
          {item.item_type === "consumable" && item.qty_available > 0 && (
            <button
              type="button"
              onClick={() => setWorkshopOpen(true)}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500"
            >
              <Hammer className="h-4 w-4" />
              Assign to Workshop
            </button>
          )}
          <button
            type="button"
            onClick={handleDeleteItem}
            className="flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
            title="Delete Item"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 p-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Status Summary */}
      <div
        className={`grid grid-cols-2 gap-3 ${
          item.item_type === "tool" ? "sm:grid-cols-4" : "sm:grid-cols-3"
        }`}
      >
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/40 p-3.5">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {item.item_type === "tool" ? "Working Fine" : "In Stock"}
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-950 dark:text-emerald-200">
            {item.qty_available}{" "}
            <span className="text-xs font-normal">{item.unit}</span>
          </p>
        </div>
        <div className="rounded-2xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/40 p-3.5">
          <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
            Out on Site
          </p>
          <p className="mt-1 text-2xl font-bold text-blue-950 dark:text-blue-200">
            {item.qty_on_site || 0}
          </p>
        </div>
        {item.item_type === "tool" && (
          <div className="rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/40 p-3.5">
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
              Needs Repair
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-950 dark:text-amber-200">
              {item.qty_needs_repair}
            </p>
          </div>
        )}
        <div
          className={`rounded-2xl border p-3.5 ${
            needsRestock
              ? "border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40"
              : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
          }`}
        >
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            Restock Status
          </p>
          <p
            className={`mt-1 text-sm font-bold ${
              needsRestock
                ? "text-rose-700 dark:text-rose-300"
                : "text-emerald-700 dark:text-emerald-400"
            }`}
          >
            {needsRestock ? "Needs Restock" : "OK"}
          </p>
          {item.min_stock_threshold !== null && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Min threshold: {item.min_stock_threshold} {item.unit}
            </p>
          )}
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left Column: Photo, Parent QR, Settings */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
            {item.photo_url ? (
              <img
                src={item.photo_url}
                alt={item.name}
                className="h-44 w-full rounded-xl object-cover border border-slate-100 dark:border-slate-800"
              />
            ) : (
              <div className="flex h-36 w-full items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400">
                No photo uploaded
              </div>
            )}
            <div className="flex gap-2">
              <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
                <Camera className="h-3.5 w-3.5" />
                Camera
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
              <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                Upload
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {item.item_type === "consumable" ? (
            <QrCodeDisplay
              value={item.qr_code}
              title={item.name}
              subtitle="Consumable QR"
              size={150}
            />
          ) : (
            <details className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
              <summary className="cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-300">
                Parent Model Code ({item.qr_code}) — Each unit has its own QR
              </summary>
              <div className="mt-3">
                <QrCodeDisplay
                  value={item.qr_code}
                  title={item.name}
                  subtitle="Model Group QR"
                  size={130}
                />
              </div>
            </details>
          )}

          <form
            onSubmit={handleSaveSettings}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Item Settings
            </h3>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Category
              </label>
              <select
                value={editCatId}
                onChange={(e) => setEditCatId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="">Uncategorized</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Barcode (USB Gun or Camera)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={editBarcode}
                  onChange={(e) => setEditBarcode(e.target.value)}
                  data-scanner-input="true"
                  className="min-w-0 flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="shrink-0 rounded-xl border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-slate-700 dark:text-slate-200"
                >
                  <QrCode className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Low Stock Threshold ({item.unit})
              </label>
              <input
                type="number"
                min={0}
                value={editThreshold}
                onChange={(e) => setEditThreshold(e.target.value)}
                placeholder="Alert when below..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={editManualRestock}
                onChange={(e) => setEditManualRestock(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-amber-500"
              />
              Flag &quot;Needs to be Restocked&quot; manually
            </label>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Notes
              </label>
              <textarea
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={savingMeta}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-amber-500 py-2.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400"
            >
              <Save className="h-3.5 w-3.5" />
              {savingMeta ? "Saving..." : "Save Changes"}
            </button>
          </form>
        </div>

        {/* Right 2 Columns: Units (for tools), Active Site Allocations, Activity */}
        <div className="space-y-6 lg:col-span-2">
          {item.item_type === "tool" && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Individual Units ({units.length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Each physical piece has its own unique QR code and status.
                  </p>
                </div>
                {units.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAllUnitQrs((v) => !v)}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      {showAllUnitQrs ? "Hide All QRs" : "Show All QRs"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        printMultipleQrLabels(
                          units.map((u) => ({
                            qrCode: u.qr_code,
                            title: `${item.name} (${u.unit_label})`,
                            subtitle: u.serial_number
                              ? `S/N: ${u.serial_number}`
                              : undefined,
                          })),
                          item.name
                        )
                      }
                      className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print All Unit QRs
                    </button>
                  </div>
                )}
              </div>

              {showAllUnitQrs && units.length > 0 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {units.map((u) => (
                    <QrCodeDisplay
                      key={`gallery-${u.id}`}
                      value={u.qr_code}
                      title={`${item.name} (${u.unit_label})`}
                      subtitle={
                        u.serial_number ? `S/N: ${u.serial_number}` : undefined
                      }
                      size={115}
                    />
                  ))}
                </div>
              )}

              <div className="space-y-2.5">
                {units.map((u) => {
                  const meta = UNIT_STATUS_META[u.status];
                  return (
                    <div
                      key={u.id}
                      className="flex flex-col gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            {u.unit_label}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                            {u.qr_code}
                          </span>
                        </div>
                        {(u.serial_number || u.barcode || u.notes) && (
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {u.serial_number ? `S/N: ${u.serial_number} ` : ""}
                            {u.barcode ? `• Barcode: ${u.barcode} ` : ""}
                            {u.notes ? `• ${u.notes}` : ""}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setQrUnit(u)}
                          className="flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          QR
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUnit(u);
                            setUnitLabelInput(u.unit_label);
                            setUnitBarcodeInput(u.barcode || "");
                            setUnitSerialInput(u.serial_number || "");
                          }}
                          className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          Edit
                        </button>
                        {u.status === "working_fine" && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setCheckoutUnitId(u.id);
                                setCheckoutOpen(true);
                              }}
                              className="rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-bold text-slate-950"
                            >
                              Assign
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUnitTransition(u.id, "needs_repair")
                              }
                              className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300"
                            >
                              Needs Repair
                            </button>
                          </>
                        )}
                        {u.status === "needs_repair" && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                handleUnitTransition(u.id, "working_fine")
                              }
                              className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Mark Repaired
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUnitTransition(u.id, "retired")
                              }
                              className="flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Retire
                            </button>
                          </>
                        )}
                        {u.status === "on_site" && u.current_assignment_id && (
                          <button
                            type="button"
                            onClick={() => {
                              const found = assignments.find(
                                (a) => a.id === u.current_assignment_id
                              );
                              if (found) setReturnTarget(found);
                            }}
                            className="rounded-lg bg-slate-900 dark:bg-white px-2.5 py-1.5 text-xs font-semibold text-white dark:text-slate-950"
                          >
                            Return
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Active Site Allocations */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
            <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
              Active Site Allocations ({activeAssignments.length})
            </h2>
            {activeAssignments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No units currently out on any site.
              </p>
            ) : (
              <div className="space-y-2.5">
                {activeAssignments.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {a.site?.name} • {getRemainingQty(a)} {item.unit}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Taken {formatDateTime(a.taken_at)}
                        {a.supervisor?.name
                          ? ` • Sup: ${a.supervisor.name}`
                          : ""}
                        {a.leader?.name ? ` • Leader: ${a.leader.name}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.item_type === "consumable" && (
                        <button
                          type="button"
                          disabled={markingUsedId === a.id}
                          onClick={async () => {
                            setMarkingUsedId(a.id);
                            setError(null);
                            try {
                              await markConsumableAllUsed(a);
                              await loadData();
                            } catch (err) {
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : "Could not mark all used up"
                              );
                            } finally {
                              setMarkingUsedId(null);
                            }
                          }}
                          className="shrink-0 whitespace-nowrap rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
                        >
                          {markingUsedId === a.id ? "Saving..." : "Mark Consumed"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setReturnTarget(a)}
                        className="shrink-0 whitespace-nowrap rounded-xl bg-slate-900 dark:bg-amber-500 px-3 py-2 text-xs font-semibold text-white dark:text-slate-950"
                      >
                        Return
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Activity History */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
            <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
              Activity History
            </h2>
            {logs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No activity recorded yet.
              </p>
            ) : (
              <div className="space-y-3">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-2.5 last:border-b-0 last:pb-0"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {formatLogActionLabel(log.action_type, log.details)}
                        {log.unit ? ` — ${log.unit.unit_label}` : ""}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {typeof log.details?.site === "string"
                          ? `Site: ${log.details.site} • `
                          : ""}
                        {log.qty !== null ? `Qty: ${log.qty} • ` : ""}
                        {typeof log.details?.notes === "string" &&
                        log.details.notes
                          ? `${log.details.notes} • `
                          : ""}
                        {formatDateTime(log.created_at)}
                      </p>
                    </div>
                    {log.photo_url && (
                      <a
                        href={log.photo_url}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0"
                      >
                        <img
                          src={log.photo_url}
                          alt="Log attachment"
                          className="h-10 w-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                        />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Unit QR Modal */}
      {qrUnit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-xs rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Unit QR Tag
              </span>
              <button
                type="button"
                onClick={() => setQrUnit(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <QrCodeDisplay
              value={qrUnit.qr_code}
              title={`${item.name} (${qrUnit.unit_label})`}
              subtitle={qrUnit.serial_number ? `S/N: ${qrUnit.serial_number}` : undefined}
            />
          </div>
        </div>
      )}

      {/* Edit Unit Modal */}
      {editingUnit && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4">
          <form
            onSubmit={handleSaveUnitMeta}
            className="w-full max-w-sm rounded-t-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5 space-y-3"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Edit Unit ({editingUnit.qr_code})
            </h3>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Unit Label
              </label>
              <input
                type="text"
                value={unitLabelInput}
                onChange={(e) => setUnitLabelInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Serial Number
              </label>
              <input
                type="text"
                value={unitSerialInput}
                onChange={(e) => setUnitSerialInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Barcode (Scan or type)
              </label>
              <input
                type="text"
                value={unitBarcodeInput}
                onChange={(e) => setUnitBarcodeInput(e.target.value)}
                data-scanner-input="true"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUnit(null)}
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 rounded-xl bg-slate-900 dark:bg-amber-500 py-2.5 text-xs font-bold text-white dark:text-slate-950"
              >
                Save Unit
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Restock / Add Units Modal */}
      {showRestock && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4">
          <form
            onSubmit={handleRestock}
            className="w-full max-w-sm rounded-t-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {item.item_type === "tool" ? "Add New Tool Units" : "Restock Item"}
            </h3>
            <input
              type="number"
              min={1}
              value={restockQty}
              onChange={(e) => setRestockQty(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowRestock(false)}
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 rounded-xl bg-slate-900 dark:bg-amber-500 py-2.5 text-xs font-bold text-white dark:text-slate-950"
              >
                Confirm
              </button>
            </div>
          </form>
        </div>
      )}

      <BarcodeCameraModal
        open={scannerOpen}
        title="Scan Item Barcode"
        onDetected={(code) => {
          setEditBarcode(code);
          setScannerOpen(false);
        }}
        onClose={() => setScannerOpen(false)}
      />

      <CheckoutModal
        open={checkoutOpen}
        items={[item]}
        sites={sites}
        people={people}
        initialItemId={item.id}
        initialUnitId={checkoutUnitId}
        onClose={() => setCheckoutOpen(false)}
        onSuccess={() => loadData()}
        onSiteAdded={(s) => setSites((p) => [...p, s])}
        onPersonAdded={(p) => setPeople((prev) => [...prev, p])}
      />

      <ReturnModal
        assignment={returnTarget}
        onClose={() => setReturnTarget(null)}
        onSuccess={() => loadData()}
      />

      <WorkshopModal
        open={workshopOpen}
        items={[item]}
        initialItemId={item.id}
        onClose={() => setWorkshopOpen(false)}
        onSuccess={() => loadData()}
      />
    </div>
  );
}

export default function ItemDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-slate-500">
          Loading item details...
        </div>
      }
    >
      <ItemDetailContent />
    </Suspense>
  );
}
