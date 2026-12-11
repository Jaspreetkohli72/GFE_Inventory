"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  History,
  Minus,
  Plus,
  ScanBarcode,
  Search,
  Trash2,
  Wrench,
} from "lucide-react";
import {
  fetchAllUnitsWithItems,
  fetchAudits,
  fetchCategories,
  fetchInventoryItems,
  findByScanCode,
  reconcileStock,
} from "@/lib/inventory-api";
import { formatDateTime } from "@/lib/format";
import { useUsbScanner } from "@/hooks/useUsbScanner";
import { BarcodeCameraModal } from "@/components/BarcodeCameraModal";
import type {
  InventoryAudit,
  InventoryCategory,
  InventoryItem,
  InventoryToolUnit,
} from "@/types/inventory";

type ReconcileUnitChoice = "working_fine" | "needs_repair" | "retired";

export default function ReconcilePage() {
  const scanInputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [units, setUnits] = useState<InventoryToolUnit[]>([]);
  const [categories, setCategories] = useState<InventoryCategory[]>([]);
  const [audits, setAudits] = useState<InventoryAudit[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("all");
  const [scanCode, setScanCode] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);

  // Physical counts for consumables: item_id -> counted qty
  const [consumableCounts, setConsumableCounts] = useState<
    Record<string, number>
  >({});
  // Physical status overrides for warehouse tool units: unit_id -> status
  const [unitStatuses, setUnitStatuses] = useState<
    Record<string, ReconcileUnitChoice>
  >({});
  // Track which items/units were explicitly verified/scanned during this walk
  const [verifiedUnits, setVerifiedUnits] = useState<Record<string, boolean>>(
    {}
  );
  const [auditNotes, setAuditNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveResult, setSaveResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const applyData = useCallback(
    (
      it: InventoryItem[],
      un: InventoryToolUnit[],
      cats: InventoryCategory[],
      aud: InventoryAudit[]
    ) => {
      setItems(it);
      setUnits(un);
      setCategories(cats);
      setAudits(aud);

      const initCounts: Record<string, number> = {};
      for (const item of it) {
        if (item.item_type === "consumable") {
          initCounts[item.id] = item.qty_available;
        }
      }
      setConsumableCounts(initCounts);

      const initUnits: Record<string, ReconcileUnitChoice> = {};
      for (const u of un) {
        if (u.status === "working_fine" || u.status === "needs_repair") {
          initUnits[u.id] = u.status;
        }
      }
      setUnitStatuses(initUnits);
      setVerifiedUnits({});
    },
    []
  );

  const loadData = useCallback(async () => {
    try {
      const [it, un, cats, aud] = await Promise.all([
        fetchInventoryItems(true),
        fetchAllUnitsWithItems(true),
        fetchCategories(true),
        fetchAudits(10, true),
      ]);
      applyData(it, un, cats, aud);
    } finally {
      setLoading(false);
    }
  }, [applyData]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchInventoryItems(),
      fetchAllUnitsWithItems(),
      fetchCategories(),
      fetchAudits(10),
    ])
      .then(([it, un, cats, aud]) => {
        if (!active) return;
        applyData(it, un, cats, aud);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyData]);

  const handleScanMatch = useCallback(async (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    setScanCode("");
    setScanFeedback(null);

    const match = await findByScanCode(code);
    if (!match) {
      setScanFeedback(`No item or unit matched "${code}".`);
      return;
    }

    if (match.kind === "unit" && match.unit) {
      if (match.unit.status === "on_site") {
        setScanFeedback(
          `${match.item.name} (${match.unit.unit_label}) is marked Out on Site — return it first if it's in the warehouse.`
        );
        return;
      }
      setVerifiedUnits((prev) => ({ ...prev, [match.unit!.id]: true }));
      setScanFeedback(
        `Verified ${match.item.name} (${match.unit.unit_label}) via scan.`
      );
      setSearch(match.item.name);
      return;
    }

    // Consumable or parent item scanned -> filter & increment count or focus
    setSearch(match.item.name);
    if (match.item.item_type === "consumable") {
      setScanFeedback(
        `Matched ${match.item.name}. Enter or adjust physical count below.`
      );
    } else {
      setScanFeedback(
        `Matched ${match.item.name}. Check off individual units below.`
      );
    }
  }, []);

  useUsbScanner({
    enabled: !cameraOpen,
    onScan: handleScanMatch,
  });

  const consumables = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (i.item_type !== "consumable") return false;
      if (categoryId !== "all" && i.category_id !== categoryId) return false;
      if (q) {
        const hay = `${i.name} ${i.qr_code} ${i.barcode || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, categoryId, search]);

  const warehouseTools = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((i) => {
        if (i.item_type !== "tool") return false;
        if (categoryId !== "all" && i.category_id !== categoryId) return false;
        if (q) {
          const hay = `${i.name} ${i.qr_code} ${i.barcode || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((tool) => ({
        tool,
        warehouseUnits: units.filter(
          (u) =>
            u.item_id === tool.id &&
            (u.status === "working_fine" || u.status === "needs_repair")
        ),
        onSiteCount: units.filter(
          (u) => u.item_id === tool.id && u.status === "on_site"
        ).length,
      }));
  }, [items, units, categoryId, search]);

  const consumableDiffCount = consumables.filter(
    (c) => (consumableCounts[c.id] ?? c.qty_available) !== c.qty_available
  ).length;

  const toolDiffCount = units.filter(
    (u) =>
      (u.status === "working_fine" || u.status === "needs_repair") &&
      unitStatuses[u.id] &&
      unitStatuses[u.id] !== u.status
  ).length;

  const totalChanges = consumableDiffCount + toolDiffCount;

  const handleSaveMatch = async () => {
    setSaving(true);
    setError(null);
    setSaveResult(null);
    try {
      const consumablePayload = items
        .filter((i) => i.item_type === "consumable")
        .map((c) => ({
          item_id: c.id,
          counted_available: consumableCounts[c.id] ?? c.qty_available,
        }));

      const unitPayload = units
        .filter(
          (u) =>
            (u.status === "working_fine" || u.status === "needs_repair") &&
            unitStatuses[u.id] &&
            unitStatuses[u.id] !== u.status
        )
        .map((u) => ({
          unit_id: u.id,
          new_status: unitStatuses[u.id],
        }));

      const checkedCount =
        items.filter((i) => i.item_type === "consumable").length +
        units.filter(
          (u) => u.status === "working_fine" || u.status === "needs_repair"
        ).length;

      const res = await reconcileStock({
        audit_notes: auditNotes.trim() || undefined,
        consumable_counts: consumablePayload,
        unit_updates: unitPayload,
        items_checked: checkedCount,
      });

      setSaveResult(
        `Physical stock match saved! Checked ${res.items_checked} entries with ${res.discrepancies_found} adjustment(s).`
      );
      setAuditNotes("");
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save stock match"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Physical Stock Match
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Verify warehouse inventory by scanning QR/barcodes or entering actual physical counts.
          </p>
        </div>
        <button
          type="button"
          disabled={saving || loading}
          onClick={handleSaveMatch}
          className="flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-sm hover:bg-amber-400 disabled:opacity-50"
        >
          <ClipboardCheck className="h-4 w-4" />
          {saving
            ? "Saving Match..."
            : totalChanges > 0
            ? `Save Match (${totalChanges} Change${totalChanges > 1 ? "s" : ""})`
            : "Confirm All Matched"}
        </button>
      </div>

      {/* Scan & Filter Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleScanMatch(scanCode);
            }}
            className="flex min-w-0 flex-1 gap-2"
          >
            <div className="relative min-w-0 flex-1">
              <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-600 dark:text-amber-400" />
              <input
                ref={scanInputRef}
                type="text"
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
                data-scanner-input="true"
                placeholder="Scan QR / Barcode with USB gun..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2.5 pl-9 pr-3 text-sm font-mono text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setCameraOpen(true)}
              className="flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 dark:border dark:border-slate-700 px-3.5 py-2.5 text-xs font-semibold text-white"
            >
              <Camera className="h-4 w-4" />
              Camera
            </button>
          </form>

          <div className="flex min-w-0 flex-1 gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter items..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2.5 pl-9 pr-3 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-xs font-medium text-slate-900 dark:text-white"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <input
          type="text"
          value={auditNotes}
          onChange={(e) => setAuditNotes(e.target.value)}
          placeholder="Optional audit note (e.g. Monthly warehouse stock check)"
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
        />

        {scanFeedback && (
          <p className="rounded-xl bg-indigo-50 dark:bg-indigo-950/50 px-3 py-2 text-xs font-semibold text-indigo-800 dark:text-indigo-300">
            {scanFeedback}
          </p>
        )}
        {saveResult && (
          <p className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            {saveResult}
          </p>
        )}
        {error && (
          <p className="rounded-xl bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading warehouse stock...
        </div>
      ) : (
        <div className="space-y-6">
          {/* Consumables Physical Count */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Consumables — Manual Count ({consumables.length})
            </h2>
            {consumables.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-xs text-slate-500 dark:text-slate-400">
                No consumables match your filter.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {consumables.map((item) => {
                  const counted =
                    consumableCounts[item.id] ?? item.qty_available;
                  const diff = counted - item.qty_available;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border bg-white dark:bg-slate-900 p-4 shadow-sm ${
                        diff !== 0
                          ? "border-amber-400 dark:border-amber-500"
                          : "border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {item.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            System: <strong>{item.qty_available}</strong>{" "}
                            {item.unit}
                            {(item.qty_on_site || 0) > 0
                              ? ` • On Site: ${item.qty_on_site}`
                              : ""}
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            diff === 0
                              ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                              : diff > 0
                              ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                              : "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                          }`}
                        >
                          {diff === 0
                            ? "Match ✓"
                            : diff > 0
                            ? `+${diff} Over`
                            : `${diff} Short`}
                        </span>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Actual Physical Qty:
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setConsumableCounts((prev) => ({
                                ...prev,
                                [item.id]: Math.max(0, counted - 1),
                              }))
                            }
                            className="rounded-xl border border-slate-300 dark:border-slate-700 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            value={counted}
                            onChange={(e) =>
                              setConsumableCounts((prev) => ({
                                ...prev,
                                [item.id]: Math.max(
                                  0,
                                  parseInt(e.target.value, 10) || 0
                                ),
                              }))
                            }
                            className="w-20 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 text-center text-sm font-bold text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setConsumableCounts((prev) => ({
                                ...prev,
                                [item.id]: counted + 1,
                              }))
                            }
                            className="rounded-xl border border-slate-300 dark:border-slate-700 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Tools Individual Unit Verification */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Tools — Individual Warehouse Units ({warehouseTools.length})
            </h2>
            {warehouseTools.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-xs text-slate-500 dark:text-slate-400">
                No tools match your filter.
              </p>
            ) : (
              <div className="space-y-3">
                {warehouseTools.map(({ tool, warehouseUnits, onSiteCount }) => (
                  <div
                    key={tool.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm"
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          {tool.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {warehouseUnits.length} in warehouse • {onSiteCount}{" "}
                          out on site
                        </p>
                      </div>
                    </div>

                    {warehouseUnits.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        All active units are currently out on sites.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {warehouseUnits.map((u) => {
                          const choice =
                            unitStatuses[u.id] ||
                            (u.status as ReconcileUnitChoice);
                          const scanned = Boolean(verifiedUnits[u.id]);
                          const changed = choice !== u.status;

                          return (
                            <div
                              key={u.id}
                              className={`rounded-xl border p-3 ${
                                scanned
                                  ? "border-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/30"
                                  : changed
                                  ? "border-amber-400 bg-amber-50/40 dark:bg-amber-950/30"
                                  : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
                              }`}
                            >
                              <div className="mb-2 flex items-center justify-between">
                                <span className="text-xs font-bold text-slate-900 dark:text-white">
                                  {u.unit_label}{" "}
                                  <span className="font-mono font-normal text-slate-500 dark:text-slate-400">
                                    ({u.qr_code})
                                  </span>
                                </span>
                                {scanned && (
                                  <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                    Scanned ✓
                                  </span>
                                )}
                              </div>
                              <div className="grid grid-cols-3 gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setUnitStatuses((p) => ({
                                      ...p,
                                      [u.id]: "working_fine",
                                    }))
                                  }
                                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold border ${
                                    choice === "working_fine"
                                      ? "border-emerald-600 bg-emerald-600 text-white"
                                      : "border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                                  }`}
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Fine
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setUnitStatuses((p) => ({
                                      ...p,
                                      [u.id]: "needs_repair",
                                    }))
                                  }
                                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold border ${
                                    choice === "needs_repair"
                                      ? "border-amber-600 bg-amber-600 text-white"
                                      : "border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                                  }`}
                                >
                                  <Wrench className="h-3 w-3" />
                                  Repair
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setUnitStatuses((p) => ({
                                      ...p,
                                      [u.id]: "retired",
                                    }))
                                  }
                                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold border ${
                                    choice === "retired"
                                      ? "border-rose-600 bg-rose-600 text-white"
                                      : "border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                                  }`}
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Missing
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Past Stock Audits */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <History className="h-4 w-4 text-slate-600 dark:text-slate-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Past Physical Audits
              </h2>
            </div>
            {audits.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No physical stock audits recorded yet.
              </p>
            ) : (
              <div className="space-y-2">
                {audits.map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {formatDateTime(a.audited_at)}
                      </span>
                      {a.notes && (
                        <span className="ml-2 text-slate-500 dark:text-slate-400">
                          — {a.notes}
                        </span>
                      )}
                    </div>
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {a.items_checked} checked • {a.discrepancies_found}{" "}
                      adjustment(s)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      <BarcodeCameraModal
        open={cameraOpen}
        title="Scan Item / Tool Unit to Verify"
        onDetected={(code) => {
          setCameraOpen(false);
          handleScanMatch(code);
        }}
        onClose={() => setCameraOpen(false)}
      />
    </div>
  );
}
