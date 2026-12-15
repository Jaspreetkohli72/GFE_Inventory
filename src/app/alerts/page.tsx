"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  PackagePlus,
  Trash2,
  Wrench,
} from "lucide-react";
import {
  fetchActivityLogs,
  fetchAllUnitsWithItems,
  fetchInventoryItems,
  getCachedSnapshot,
  restockItem,
  updateUnitStatus,
} from "@/lib/inventory-api";
import { ACTION_LABEL, formatDateTime, formatLogActionLabel } from "@/lib/format";
import { PushSettingsBanner } from "@/components/PushSettingsBanner";
import {
  isItemNeedsRestock,
  type ActivityActionType,
  type InventoryActivityLog,
  type InventoryItem,
  type InventoryToolUnit,
} from "@/types/inventory";

export default function AlertsPage() {
  const [items, setItems] = useState<InventoryItem[]>(
    () => getCachedSnapshot<InventoryItem[]>("items") || []
  );
  const [units, setUnits] = useState<InventoryToolUnit[]>(
    () => getCachedSnapshot<InventoryToolUnit[]>("units:all") || []
  );
  const [logs, setLogs] = useState<InventoryActivityLog[]>(
    () => getCachedSnapshot<InventoryActivityLog[]>("logs:100") || []
  );
  const [loading, setLoading] = useState(
    () => !getCachedSnapshot<InventoryItem[]>("items")
  );
  const [actionFilter, setActionFilter] = useState<string>("all");

  const [restockTarget, setRestockTarget] = useState<InventoryItem | null>(
    null
  );
  const [restockQty, setRestockQty] = useState("10");

  const loadData = useCallback(async () => {
    try {
      const [it, un, act] = await Promise.all([
        fetchInventoryItems(true),
        fetchAllUnitsWithItems(true),
        fetchActivityLogs(100, true),
      ]);
      setItems(it);
      setUnits(un);
      setLogs(act);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchInventoryItems(),
      fetchAllUnitsWithItems(),
      fetchActivityLogs(100),
    ])
      .then(([it, un, act]) => {
        if (!active) return;
        setItems(it);
        setUnits(un);
        setLogs(act);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const lowStockItems = useMemo(
    () => items.filter(isItemNeedsRestock),
    [items]
  );

  const repairUnits = useMemo(
    () => units.filter((u) => u.status === "needs_repair"),
    [units]
  );

  const filteredLogs = useMemo(() => {
    if (actionFilter === "all") return logs;
    return logs.filter((l) => l.action_type === actionFilter);
  }, [logs, actionFilter]);

  const handleMarkRepaired = async (unitId: string) => {
    await updateUnitStatus({ unit_id: unitId, new_status: "working_fine" });
    await loadData();
  };

  const handleRetire = async (unitId: string) => {
    await updateUnitStatus({ unit_id: unitId, new_status: "retired" });
    await loadData();
  };

  const handleRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    await restockItem({
      item_id: restockTarget.id,
      qty: Math.max(1, parseInt(restockQty, 10) || 1),
    });
    setRestockTarget(null);
    await loadData();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Alerts, Push &amp; Activity History
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Manage low-stock restocks, broken equipment repairs, and system push alerts.
        </p>
      </div>

      <PushSettingsBanner />

      {/* Actionable Alerts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Needs Restock */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4.5 w-4.5 text-rose-600 dark:text-rose-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Needs to be Restocked ({lowStockItems.length})
              </h2>
            </div>
          </div>

          {loading ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Loading...
            </p>
          ) : lowStockItems.length === 0 ? (
            <p className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 px-3 py-4 text-center text-xs font-medium text-emerald-700 dark:text-emerald-300">
              All items are above their restock thresholds.
            </p>
          ) : (
            <div className="space-y-2.5">
              {lowStockItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/50 dark:bg-rose-950/30 p-3"
                >
                  <div>
                    <Link
                      href={`/items/${item.id}`}
                      className="text-sm font-bold text-slate-900 dark:text-white hover:underline"
                    >
                      {item.name}
                    </Link>
                    <p className="text-xs text-rose-700 dark:text-rose-300">
                      {item.qty_available} {item.unit} left
                      {item.min_stock_threshold !== null
                        ? ` (Min: ${item.min_stock_threshold} ${item.unit})`
                        : " (Manually flagged)"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRestockTarget(item);
                      setRestockQty("10");
                    }}
                    className="flex shrink-0 items-center gap-1 rounded-xl bg-slate-900 dark:bg-amber-500 px-3 py-2 text-xs font-semibold text-white dark:text-slate-950"
                  >
                    <PackagePlus className="h-3.5 w-3.5" />
                    Restock
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Needs Repair */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <Wrench className="h-4.5 w-4.5 text-amber-600 dark:text-amber-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Needs Repair ({repairUnits.length} unit{repairUnits.length === 1 ? "" : "s"})
            </h2>
          </div>

          {loading ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Loading...
            </p>
          ) : repairUnits.length === 0 ? (
            <p className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 px-3 py-4 text-center text-xs font-medium text-emerald-700 dark:text-emerald-300">
              No tools currently waiting for repair.
            </p>
          ) : (
            <div className="space-y-2.5">
              {repairUnits.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-col gap-2 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/30 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <Link
                      href={`/items/${u.item_id}`}
                      className="text-sm font-bold text-slate-900 dark:text-white hover:underline"
                    >
                      {u.item?.name} ({u.unit_label})
                    </Link>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-mono">{u.qr_code}</span>
                      {u.notes ? ` • ${u.notes}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleMarkRepaired(u.id)}
                      className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Working Fine
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRetire(u.id)}
                      className="flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Retire
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Full Activity Log */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Activity &amp; Movement History
          </h2>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-900 dark:text-white"
          >
            <option value="all">All Actions</option>
            {(Object.keys(ACTION_LABEL) as ActivityActionType[]).map((key) => (
              <option key={key} value={key}>
                {ACTION_LABEL[key]}
              </option>
            ))}
          </select>
        </div>

        {filteredLogs.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No matching activity logs.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3 last:border-b-0 last:pb-0"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {formatLogActionLabel(log.action_type, log.details)} —{" "}
                    <Link
                      href={`/items/${log.item_id}`}
                      className="hover:text-amber-600 dark:hover:text-amber-400 hover:underline"
                    >
                      {log.item?.name || "Item"}
                    </Link>
                    {log.unit ? ` (${log.unit.unit_label})` : ""}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {typeof log.details?.site === "string"
                      ? `Site: ${log.details.site} • `
                      : ""}
                    {typeof log.details?.supervisor === "string" &&
                    log.details.supervisor
                      ? `Sup: ${log.details.supervisor} • `
                      : ""}
                    {log.qty !== null ? `Qty: ${log.qty} • ` : ""}
                    {typeof log.details?.variance === "number"
                      ? `Variance: ${
                          log.details.variance > 0
                            ? `+${log.details.variance}`
                            : log.details.variance
                        } • `
                      : ""}
                    {typeof log.details?.notes === "string" && log.details.notes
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
                      alt="Activity photo"
                      className="h-11 w-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                    />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {restockTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4">
          <form
            onSubmit={handleRestock}
            className="w-full max-w-sm rounded-t-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Restock {restockTarget.name}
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
                onClick={() => setRestockTarget(null)}
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 rounded-xl bg-slate-900 dark:bg-amber-500 py-2.5 text-xs font-bold text-white dark:text-slate-950"
              >
                Confirm Restock
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
