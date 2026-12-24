"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ClipboardCheck,
  Hammer,
  LayoutGrid,
  List,
  PackagePlus,
  Plus,
  Printer,
  Search,
  Send,
  Share2,
  Wrench,
} from "lucide-react";
import {
  fetchAllUnitsWithItems,
  fetchCategories,
  fetchInventoryItems,
  fetchPeople,
  fetchSites,
  getCachedSnapshot,
  restockItem,
} from "@/lib/inventory-api";
import { formatRestockListText } from "@/lib/format";
import {
  printMultipleQrLabels,
  type PrintableQrItem,
} from "@/lib/qr-print";
import { AddItemModal } from "@/components/AddItemModal";
import { CheckoutModal } from "@/components/CheckoutModal";
import { WorkshopModal } from "@/components/WorkshopModal";
import {
  isItemNeedsRestock,
  type InventoryCategory,
  type InventoryItem,
  type InventoryPerson,
  type InventorySite,
} from "@/types/inventory";

type FilterKey =
  | "all"
  | "tool"
  | "consumable"
  | "working_fine"
  | "needs_repair"
  | "needs_restock";

function InventoryContent() {
  const searchParams = useSearchParams();
  const initialFilter = (searchParams.get("filter") as FilterKey) || "all";

  const [items, setItems] = useState<InventoryItem[]>(
    () => getCachedSnapshot<InventoryItem[]>("items") || []
  );
  const [categories, setCategories] = useState<InventoryCategory[]>(
    () => getCachedSnapshot<InventoryCategory[]>("categories") || []
  );
  const [sites, setSites] = useState<InventorySite[]>(
    () => getCachedSnapshot<InventorySite[]>("sites") || []
  );
  const [people, setPeople] = useState<InventoryPerson[]>(
    () => getCachedSnapshot<InventoryPerson[]>("people") || []
  );
  const [loading, setLoading] = useState(
    () => !getCachedSnapshot<InventoryItem[]>("items")
  );
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKey>(initialFilter);
  const [categoryId, setCategoryId] = useState("all");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

  const [addOpen, setAddOpen] = useState(false);
  const [checkoutItemId, setCheckoutItemId] = useState<string | undefined>();
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [workshopItemId, setWorkshopItemId] = useState<string | undefined>();
  const [workshopOpen, setWorkshopOpen] = useState(false);
  const [restockTarget, setRestockTarget] = useState<InventoryItem | null>(
    null
  );
  const [restockQty, setRestockQty] = useState("5");
  const [restockNotes, setRestockNotes] = useState("");
  const [restocking, setRestocking] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [printingAllQrs, setPrintingAllQrs] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [it, cats, sts, ppl] = await Promise.all([
        fetchInventoryItems(true),
        fetchCategories(true),
        fetchSites(true),
        fetchPeople(true),
      ]);
      setItems(it);
      setCategories(cats);
      setSites(sts);
      setPeople(ppl);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([fetchInventoryItems(), fetchCategories()])
      .then(([it, cats]) => {
        if (!active) return;
        setItems(it);
        setCategories(cats);
        Promise.all([fetchSites(), fetchPeople()])
          .then(([sts, ppl]) => {
            if (!active) return;
            setSites(sts);
            setPeople(ppl);
          })
          .catch(() => {});
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryId !== "all" && item.category_id !== categoryId) return false;
      if (filter === "tool" && item.item_type !== "tool") return false;
      if (filter === "consumable" && item.item_type !== "consumable")
        return false;
      if (
        filter === "working_fine" &&
        (item.item_type !== "tool" || item.qty_available <= 0)
      )
        return false;
      if (filter === "needs_repair" && item.qty_needs_repair <= 0) return false;
      if (filter === "needs_restock" && !isItemNeedsRestock(item)) return false;
      if (q) {
        const hay = `${item.name} ${item.qr_code} ${item.barcode || ""} ${
          item.category?.name || ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, categoryId, filter, search]);

  const restockItems = useMemo(
    () => items.filter(isItemNeedsRestock),
    [items]
  );

  const handleShareRestock = async () => {
    setShareFeedback(null);
    if (restockItems.length === 0) {
      setShareFeedback("No items need restocking right now.");
      return;
    }

    const text = formatRestockListText(restockItems);
    const title = "GFE Inventory — Restock List";

    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title, text });
        return;
      }

      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setShareFeedback(
          "Restock list copied to clipboard (native share is unavailable on this browser)."
        );
        return;
      }

      setShareFeedback("Sharing is not supported on this device/browser.");
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      setShareFeedback(
        err instanceof Error ? err.message : "Could not share restock list."
      );
    }
  };

  const handlePrintAllQrs = async () => {
    setShareFeedback(null);
    if (items.length === 0) {
      setShareFeedback("No inventory items found to print QR codes for.");
      return;
    }

    // Open window synchronously during user click so mobile/desktop popup blockers allow it
    const printWin = window.open("", "_blank", "width=820,height=900");
    if (!printWin) {
      setShareFeedback(
        "Popup blocked by browser. Please allow popups for this site to print QR labels."
      );
      return;
    }
    printWin.document.write(
      `<!doctype html><html><head><title>All QR Labels</title></head><body style="font-family:system-ui,sans-serif;padding:24px;color:#0f172a;">Loading all inventory QR codes...</body></html>`
    );

    setPrintingAllQrs(true);
    try {
      const allUnits = await fetchAllUnitsWithItems(true);
      const unitsByItem = new Map<string, typeof allUnits>();
      for (const u of allUnits) {
        if (u.status === "retired") continue;
        const list = unitsByItem.get(u.item_id) || [];
        list.push(u);
        unitsByItem.set(u.item_id, list);
      }

      const labels: PrintableQrItem[] = [];
      for (const item of items) {
        if (item.item_type === "tool") {
          const itemUnits = unitsByItem.get(item.id) || [];
          if (itemUnits.length > 0) {
            for (const u of itemUnits) {
              labels.push({
                qrCode: u.qr_code,
                title: `${item.name} — ${u.unit_label}`,
                subtitle: u.serial_number
                  ? `S/N: ${u.serial_number}`
                  : "Tool Unit",
              });
            }
          } else {
            labels.push({
              qrCode: item.qr_code,
              title: item.name,
              subtitle: "Tool",
            });
          }
        } else {
          labels.push({
            qrCode: item.qr_code,
            title: item.name,
            subtitle: "Consumable",
          });
        }
      }

      if (labels.length === 0) {
        printWin.close();
        setShareFeedback("No active items or tool units to print.");
        return;
      }

      await printMultipleQrLabels(
        labels,
        "GFE Inventory — All QR Labels",
        printWin
      );
    } catch (err) {
      printWin.close();
      setShareFeedback(
        err instanceof Error ? err.message : "Could not generate QR print sheet."
      );
    } finally {
      setPrintingAllQrs(false);
    }
  };

  const handleRestockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    setRestocking(true);
    try {
      await restockItem({
        item_id: restockTarget.id,
        qty: Math.max(1, parseInt(restockQty, 10) || 1),
        notes: restockNotes.trim() || undefined,
      });
      setRestockTarget(null);
      setRestockQty("5");
      setRestockNotes("");
      await loadData();
    } finally {
      setRestocking(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Inventory
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage tools (individual unit QRs) and consumables (restock thresholds).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handlePrintAllQrs}
            disabled={loading || printingAllQrs || items.length === 0}
            className="flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            title="Print bordered QR code labels for all items and tool units"
          >
            <Printer className="h-4 w-4" />
            {printingAllQrs ? "Preparing QRs..." : "Print All QRs"}
          </button>
          <button
            type="button"
            onClick={handleShareRestock}
            disabled={loading}
            className="flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/80 disabled:opacity-50"
            title="Share list of items needing restock"
          >
            <Share2 className="h-4 w-4" />
            Share Restock{restockItems.length > 0 ? ` (${restockItems.length})` : ""}
          </button>
          <button
            type="button"
            onClick={() => {
              setWorkshopItemId(undefined);
              setWorkshopOpen(true);
            }}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-500"
          >
            <Hammer className="h-4 w-4" />
            Assign to Workshop
          </button>
          <Link
            href="/reconcile"
            className="flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ClipboardCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Physical Match
          </Link>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            <Plus className="h-4 w-4" />
            Add Inventory
          </button>
        </div>
      </div>

      {shareFeedback && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200">
          <span>{shareFeedback}</span>
          <button
            type="button"
            onClick={() => setShareFeedback(null)}
            className="shrink-0 font-semibold text-amber-600 dark:text-amber-400 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search + Category + View Toggle */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, QR code, or barcode..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-2.5 pl-10 pr-4 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2">
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="min-w-0 flex-1 sm:w-48 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="hidden md:flex rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`rounded-lg p-1.5 ${
                viewMode === "cards"
                  ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                  : "text-slate-500 dark:text-slate-400"
              }`}
              title="Card Grid"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`rounded-lg p-1.5 ${
                viewMode === "table"
                  ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                  : "text-slate-500 dark:text-slate-400"
              }`}
              title="Table View"
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Filter Chips */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(
          [
            ["all", "All"],
            ["tool", "Tools"],
            ["consumable", "Consumables"],
            ["working_fine", "Working Fine Tools"],
            ["needs_repair", "Needs Repair"],
            ["needs_restock", "Needs Restock"],
          ] as Array<[FilterKey, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              filter === key
                ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                : "border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* List / Grid / Table */}
      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading inventory...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No matching inventory items.
          </p>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950"
          >
            <Plus className="h-4 w-4" />
            Add First Item
          </button>
        </div>
      ) : viewMode === "table" ? (
        <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Type / Category</th>
                <th className="px-4 py-3 text-center">Available</th>
                <th className="px-4 py-3 text-center">On Site</th>
                <th className="px-4 py-3 text-center">Needs Repair</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((item) => {
                const restock = isItemNeedsRestock(item);
                return (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/items/${item.id}`}
                        className="font-semibold text-slate-900 dark:text-white hover:text-amber-600 dark:hover:text-amber-400"
                      >
                        {item.name}
                      </Link>
                      <p className="font-mono text-xs text-slate-400 dark:text-slate-500">
                        {item.qr_code}
                        {item.barcode ? ` • ${item.barcode}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      <span className="capitalize font-medium">
                        {item.item_type}
                      </span>
                      {item.category ? ` • ${item.category.name}` : ""}
                    </td>
                    <td className="px-4 py-3 text-center font-bold text-emerald-700 dark:text-emerald-400">
                      {item.qty_available} {item.unit}
                    </td>
                    <td className="px-4 py-3 text-center font-semibold text-blue-700 dark:text-blue-400">
                      {item.qty_on_site || 0}
                    </td>
                    <td className="px-4 py-3 text-center font-semibold text-amber-700 dark:text-amber-400">
                      {item.item_type === "tool" ? item.qty_needs_repair : "—"}
                    </td>
                    <td className="px-4 py-3">
                      {restock && (
                        <span className="inline-block rounded-full bg-rose-100 dark:bg-rose-950/70 px-2.5 py-0.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                          Needs Restock
                        </span>
                      )}
                      {item.qty_needs_repair > 0 && (
                        <span className="ml-1 inline-block rounded-full bg-amber-100 dark:bg-amber-950/70 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                          Repair
                        </span>
                      )}
                      {!restock && item.qty_needs_repair === 0 && (
                        <span className="inline-block rounded-full bg-emerald-100 dark:bg-emerald-950/70 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          Healthy
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        {item.qty_available > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setCheckoutItemId(item.id);
                              setCheckoutOpen(true);
                            }}
                            className="rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                          >
                            Assign
                          </button>
                        )}
                        {item.item_type === "consumable" &&
                          item.qty_available > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setWorkshopItemId(item.id);
                                setWorkshopOpen(true);
                              }}
                              className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-500"
                            >
                              Workshop
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => setRestockTarget(item)}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Restock
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const restock = isItemNeedsRestock(item);
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm"
              >
                <div>
                  <div className="flex items-start gap-3">
                    {item.photo_url ? (
                      <img
                        src={item.photo_url}
                        alt={item.name}
                        className="h-14 w-14 shrink-0 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                        <Wrench className="h-6 w-6" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            item.item_type === "tool"
                              ? "bg-slate-900 dark:bg-slate-700 text-white"
                              : "bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300"
                          }`}
                        >
                          {item.item_type}
                        </span>
                        {item.category && (
                          <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {item.category.name}
                          </span>
                        )}
                      </div>
                      <Link
                        href={`/items/${item.id}`}
                        className="mt-1 block truncate text-base font-bold text-slate-900 dark:text-white hover:text-amber-600 dark:hover:text-amber-400"
                      >
                        {item.name}
                      </Link>
                      <p className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                        {item.qr_code}
                      </p>
                    </div>
                  </div>

                  {/* Status Counters */}
                  <div
                    className={`mt-3 grid gap-2 text-center ${
                      item.item_type === "tool" ? "grid-cols-3" : "grid-cols-2"
                    }`}
                  >
                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 px-2 py-1.5">
                      <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {item.item_type === "tool" ? "Working Fine" : "In Stock"}
                      </p>
                      <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                        {item.qty_available}{" "}
                        <span className="text-[10px] font-normal">
                          {item.unit}
                        </span>
                      </p>
                    </div>
                    <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 px-2 py-1.5">
                      <p className="text-[10px] font-semibold text-blue-700 dark:text-blue-400">
                        On Site
                      </p>
                      <p className="text-sm font-bold text-blue-900 dark:text-blue-200">
                        {item.qty_on_site || 0}
                      </p>
                    </div>
                    {item.item_type === "tool" && (
                      <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 px-2 py-1.5">
                        <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                          Repair
                        </p>
                        <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                          {item.qty_needs_repair}
                        </p>
                      </div>
                    )}
                  </div>

                  {restock && (
                    <div className="mt-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                      Needs Restock
                      {item.min_stock_threshold !== null
                        ? ` (Min: ${item.min_stock_threshold} ${item.unit})`
                        : ""}
                    </div>
                  )}
                </div>

                <div className="mt-3 flex gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                  <Link
                    href={`/items/${item.id}`}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-2 text-center text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {item.item_type === "tool" ? "Units & QRs" : "Details / QR"}
                  </Link>
                  <button
                    type="button"
                    onClick={() => setRestockTarget(item)}
                    className="flex items-center justify-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    title="Restock / Add Units"
                  >
                    <PackagePlus className="h-3.5 w-3.5" />
                  </button>
                  {item.qty_available > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setCheckoutItemId(item.id);
                        setCheckoutOpen(true);
                      }}
                      className="flex items-center justify-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Assign
                    </button>
                  )}
                  {item.item_type === "consumable" && item.qty_available > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setWorkshopItemId(item.id);
                        setWorkshopOpen(true);
                      }}
                      className="flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-500"
                      title="Assign to Workshop (auto-consumed)"
                    >
                      <Hammer className="h-3.5 w-3.5" />
                      Workshop
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Restock Modal */}
      {restockTarget && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4">
          <form
            onSubmit={handleRestockSubmit}
            className="w-full max-w-sm rounded-t-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {restockTarget.item_type === "tool"
                  ? `Add New Units: ${restockTarget.name}`
                  : `Restock: ${restockTarget.name}`}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {restockTarget.item_type === "tool"
                  ? "Current Working Fine units"
                  : "Current warehouse stock"}
                : {restockTarget.qty_available} {restockTarget.unit}
              </p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Quantity to Add ({restockTarget.unit})
              </label>
              <input
                type="number"
                min={1}
                value={restockQty}
                onChange={(e) => setRestockQty(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Notes (Optional)
              </label>
              <input
                type="text"
                value={restockNotes}
                onChange={(e) => setRestockNotes(e.target.value)}
                placeholder="e.g. Purchased new batch"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={restocking}
                className="flex-1 rounded-xl bg-slate-900 dark:bg-amber-500 py-2.5 text-sm font-bold text-white dark:text-slate-950"
              >
                {restocking ? "Adding..." : "Confirm"}
              </button>
            </div>
          </form>
        </div>
      )}

      <AddItemModal
        open={addOpen}
        categories={categories}
        onClose={() => setAddOpen(false)}
        onCreated={() => loadData()}
      />

      <CheckoutModal
        open={checkoutOpen}
        items={items}
        sites={sites}
        people={people}
        initialItemId={checkoutItemId}
        onClose={() => setCheckoutOpen(false)}
        onSuccess={() => loadData()}
        onSiteAdded={(s) => setSites((p) => [...p, s])}
        onPersonAdded={(p) => setPeople((prev) => [...prev, p])}
      />

      <WorkshopModal
        open={workshopOpen}
        startWithScanner={!workshopItemId}
        items={items}
        initialItemId={workshopItemId}
        onClose={() => setWorkshopOpen(false)}
        onSuccess={() => loadData()}
      />
    </div>
  );
}

export default function InventoryPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-slate-500">
          Loading inventory...
        </div>
      }
    >
      <InventoryContent />
    </Suspense>
  );
}
