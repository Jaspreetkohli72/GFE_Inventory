"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Hammer,
  MapPin,
  Plus,
  QrCode,
  Send,
  Wrench,
} from "lucide-react";
import {
  fetchActivityLogs,
  fetchAssignments,
  fetchCategories,
  fetchInventoryItems,
  fetchPeople,
  fetchSites,
  getCachedSnapshot,
  markConsumableAllUsed,
} from "@/lib/inventory-api";
import { formatDateTime, formatLogActionLabel } from "@/lib/format";
import { AddItemModal } from "@/components/AddItemModal";
import { CheckoutModal } from "@/components/CheckoutModal";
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
} from "@/types/inventory";

export default function HomePage() {
  const [items, setItems] = useState<InventoryItem[]>(
    () => getCachedSnapshot<InventoryItem[]>("items") || []
  );
  const [assignments, setAssignments] = useState<InventoryAssignment[]>(
    () => getCachedSnapshot<InventoryAssignment[]>("assignments:active") || []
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
  const [logs, setLogs] = useState<InventoryActivityLog[]>(
    () => getCachedSnapshot<InventoryActivityLog[]>("logs:12") || []
  );
  const [loading, setLoading] = useState(
    () => !getCachedSnapshot<InventoryItem[]>("items")
  );
  const [error, setError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [workshopOpen, setWorkshopOpen] = useState(false);
  const [returnTarget, setReturnTarget] = useState<InventoryAssignment | null>(
    null
  );
  const [markingUsedId, setMarkingUsedId] = useState<string | null>(null);

  const fetchAll = useCallback(async (force = false) => {
    const [it, asg, act] = await Promise.all([
      fetchInventoryItems(force),
      fetchAssignments(false, force),
      fetchActivityLogs(12, force),
    ]);
    return { it, asg, act };
  }, []);

  const loadModalRefs = useCallback(async () => {
    const [cats, sts, ppl] = await Promise.all([
      fetchCategories(),
      fetchSites(),
      fetchPeople(),
    ]);
    setCategories(cats);
    setSites(sts);
    setPeople(ppl);
  }, []);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const { it, asg, act } = await fetchAll(true);
      setItems(it);
      setAssignments(asg);
      setLogs(act);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load dashboard data"
      );
    } finally {
      setLoading(false);
    }
  }, [fetchAll]);

  useEffect(() => {
    let active = true;
    fetchAll(false)
      .then(({ it, asg, act }) => {
        if (!active) return;
        setItems(it);
        setAssignments(asg);
        setLogs(act);
        // Prefetch modal dropdown data quietly in the background
        loadModalRefs().catch(() => {});
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Could not load dashboard data"
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchAll, loadModalRefs]);

  const toolItems = items.filter((i) => i.item_type === "tool");
  const totalWorkingFineTools = toolItems.reduce(
    (s, i) => s + i.qty_available,
    0
  );
  const totalToolsOnSite = toolItems.reduce(
    (s, i) => s + (i.qty_on_site || 0),
    0
  );
  const activeToolAssignments = assignments.filter(
    (a) => a.item?.item_type === "tool"
  );
  const totalNeedsRepair = items.reduce((s, i) => s + i.qty_needs_repair, 0);
  const lowStockItems = items.filter(isItemNeedsRestock);
  const repairItems = items.filter((i) => i.qty_needs_repair > 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Warehouse &amp; Site Overview
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track tools, consumables, site checkouts, and stock health in real time.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCheckoutOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-sm hover:bg-amber-400 active:scale-[0.99]"
          >
            <Send className="h-4 w-4" />
            Assign to Site
          </button>
          <button
            type="button"
            onClick={() => setWorkshopOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-500 active:scale-[0.99]"
          >
            <Hammer className="h-4 w-4" />
            Assign to Workshop
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 dark:border dark:border-slate-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 dark:hover:bg-slate-700"
          >
            <Plus className="h-4 w-4" />
            Add Item
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 p-4 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Link
          href="/inventory?filter=working_fine"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm transition hover:border-emerald-300 dark:hover:border-emerald-700"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Working Fine Tools
            </span>
            <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {loading ? "—" : totalWorkingFineTools}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tool units ready in warehouse
          </p>
        </Link>

        <Link
          href="/sites"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm transition hover:border-blue-300 dark:hover:border-blue-700"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Tools Out on Site
            </span>
            <MapPin className="h-4.5 w-4.5 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {loading ? "—" : totalToolsOnSite}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {activeToolAssignments.length} active tool checkout(s)
          </p>
        </Link>

        <Link
          href="/inventory?filter=needs_repair"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm transition hover:border-amber-300 dark:hover:border-amber-700"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Needs Repair
            </span>
            <Wrench className="h-4.5 w-4.5 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {loading ? "—" : totalNeedsRepair}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Across {repairItems.length} item(s)
          </p>
        </Link>

        <Link
          href="/inventory?filter=needs_restock"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm transition hover:border-rose-300 dark:hover:border-rose-700"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Needs Restock
            </span>
            <AlertTriangle className="h-4.5 w-4.5 text-rose-600 dark:text-rose-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {loading ? "—" : lowStockItems.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Below min threshold
          </p>
        </Link>
      </div>

      {/* Quick Field Shortcuts */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Link
          href="/scan"
          className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800/80"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400">
            <QrCode className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Scan QR / Gun
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Camera or USB
            </p>
          </div>
        </Link>

        <Link
          href="/reconcile"
          className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800/80"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-400">
            <ClipboardCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Stock Match
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Physical audit
            </p>
          </div>
        </Link>

        <Link
          href="/inventory"
          className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800/80"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400">
            <Boxes className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              All Stock
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {items.length} items
            </p>
          </div>
        </Link>

        <Link
          href="/alerts"
          className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800/80"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Alerts &amp; Push
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {lowStockItems.length + repairItems.length} active
            </p>
          </div>
        </Link>
      </div>

      {/* Main 2-column grid on desktop */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Active Site Assignments */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Currently Out on Sites
            </h2>
            <Link
              href="/sites"
              className="flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:text-amber-700"
            >
              View All
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {assignments.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
              {loading ? "Loading..." : "No items currently out on site."}
            </p>
          ) : (
            <div className="space-y-2.5">
              {assignments.slice(0, 6).map((a) => {
                const rem = getRemainingQty(a);
                return (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/items/${a.item_id}`}
                        className="block truncate text-sm font-semibold text-slate-900 dark:text-white hover:underline"
                      >
                        {a.item?.name}
                      </Link>
                      <p className="truncate text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-medium">{a.site?.name}</span> •{" "}
                        {rem} {a.item?.unit}
                        {a.supervisor?.name ? ` • Sup: ${a.supervisor.name}` : ""}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        Taken {formatDateTime(a.taken_at)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {a.item?.item_type === "consumable" && (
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
                          className="shrink-0 whitespace-nowrap rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
                        >
                          {markingUsedId === a.id ? "Saving..." : "Mark Consumed"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setReturnTarget(a)}
                        className="shrink-0 whitespace-nowrap rounded-lg bg-slate-900 dark:bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400"
                      >
                        Return
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Alerts & Recent Activity */}
        <section className="space-y-6">
          {(lowStockItems.length > 0 || repairItems.length > 0) && (
            <div className="rounded-2xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/60 dark:bg-amber-950/20 p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Attention Needed
                </h2>
                <Link
                  href="/alerts"
                  className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                >
                  Manage Alerts
                </Link>
              </div>
              <div className="space-y-2">
                {lowStockItems.slice(0, 3).map((item) => (
                  <Link
                    key={`low-${item.id}`}
                    href={`/items/${item.id}`}
                    className="flex items-center justify-between rounded-xl bg-white dark:bg-slate-900 px-3 py-2.5 text-xs shadow-xs border border-rose-200 dark:border-rose-800/70"
                  >
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {item.name}
                    </span>
                    <span className="rounded-full bg-rose-100 dark:bg-rose-950/80 px-2 py-0.5 font-semibold text-rose-700 dark:text-rose-300">
                      Restock ({item.qty_available} {item.unit} left)
                    </span>
                  </Link>
                ))}
                {repairItems.slice(0, 3).map((item) => (
                  <Link
                    key={`rep-${item.id}`}
                    href={`/items/${item.id}`}
                    className="flex items-center justify-between rounded-xl bg-white dark:bg-slate-900 px-3 py-2.5 text-xs shadow-xs border border-amber-200 dark:border-amber-800/70"
                  >
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {item.name}
                    </span>
                    <span className="rounded-full bg-amber-100 dark:bg-amber-950/80 px-2 py-0.5 font-semibold text-amber-800 dark:text-amber-300">
                      {item.qty_needs_repair} Needs Repair
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Recent Activity
              </h2>
              <Link
                href="/alerts"
                className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:text-amber-700"
              >
                Full History
              </Link>
            </div>
            {logs.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500 dark:text-slate-400">
                {loading ? "Loading..." : "No movements logged yet."}
              </p>
            ) : (
              <div className="space-y-2.5">
                {logs.slice(0, 6).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2 last:border-b-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {formatLogActionLabel(log.action_type, log.details)} —{" "}
                        {log.item?.name || "Item"}
                        {log.unit ? ` (${log.unit.unit_label})` : ""}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {typeof log.details?.site === "string"
                          ? `Site: ${log.details.site} • `
                          : ""}
                        {log.qty !== null ? `Qty: ${log.qty} • ` : ""}
                        {formatDateTime(log.created_at)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <AddItemModal
        open={addOpen}
        categories={categories}
        onClose={() => setAddOpen(false)}
        onCreated={() => loadData()}
      />

      <CheckoutModal
        open={checkoutOpen}
        startWithScanner={true}
        items={items}
        sites={sites}
        people={people}
        onClose={() => setCheckoutOpen(false)}
        onSuccess={() => loadData()}
        onSiteAdded={(s) => setSites((prev) => [...prev, s])}
        onPersonAdded={(p) => setPeople((prev) => [...prev, p])}
      />

      <ReturnModal
        assignment={returnTarget}
        onClose={() => setReturnTarget(null)}
        onSuccess={() => loadData()}
      />

      <WorkshopModal
        open={workshopOpen}
        startWithScanner={true}
        items={items}
        onClose={() => setWorkshopOpen(false)}
        onSuccess={() => loadData()}
      />
    </div>
  );
}
