"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MapPin, Plus, Send, UserCheck, Users } from "lucide-react";
import {
  fetchAssignments,
  fetchInventoryItems,
  fetchPeople,
  fetchSites,
  getCachedSnapshot,
  markConsumableAllUsed,
} from "@/lib/inventory-api";
import { formatDateTime } from "@/lib/format";
import { CheckoutModal } from "@/components/CheckoutModal";
import { ReturnModal } from "@/components/ReturnModal";
import {
  getRemainingQty,
  type InventoryAssignment,
  type InventoryItem,
  type InventoryPerson,
  type InventorySite,
} from "@/types/inventory";

export default function SitesPage() {
  const [assignments, setAssignments] = useState<InventoryAssignment[]>(
    () => getCachedSnapshot<InventoryAssignment[]>("assignments:all") || []
  );
  const [items, setItems] = useState<InventoryItem[]>(
    () => getCachedSnapshot<InventoryItem[]>("items") || []
  );
  const [sites, setSites] = useState<InventorySite[]>(
    () => getCachedSnapshot<InventorySite[]>("sites") || []
  );
  const [people, setPeople] = useState<InventoryPerson[]>(
    () => getCachedSnapshot<InventoryPerson[]>("people") || []
  );
  const [loading, setLoading] = useState(
    () => !getCachedSnapshot<InventoryAssignment[]>("assignments:all")
  );

  const [siteFilter, setSiteFilter] = useState("all");
  const [personFilter, setPersonFilter] = useState("all");
  const [statusTab, setStatusTab] = useState<"active" | "all">("active");

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [returnTarget, setReturnTarget] = useState<InventoryAssignment | null>(
    null
  );
  const [markingUsedId, setMarkingUsedId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [asg, it, sts, ppl] = await Promise.all([
        fetchAssignments(true, true),
        fetchInventoryItems(true),
        fetchSites(true),
        fetchPeople(true),
      ]);
      setAssignments(asg);
      setItems(it);
      setSites(sts);
      setPeople(ppl);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchAssignments(true),
      fetchSites(),
      fetchPeople(),
    ])
      .then(([asg, sts, ppl]) => {
        if (!active) return;
        setAssignments(asg);
        setSites(sts);
        setPeople(ppl);
        fetchInventoryItems()
          .then((it) => {
            if (active) setItems(it);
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
    return assignments.filter((a) => {
      if (
        statusTab === "active" &&
        a.status !== "active" &&
        a.status !== "partially_returned"
      ) {
        return false;
      }
      if (siteFilter !== "all" && a.site_id !== siteFilter) return false;
      if (
        personFilter !== "all" &&
        a.supervisor_id !== personFilter &&
        a.leader_id !== personFilter
      ) {
        return false;
      }
      return true;
    });
  }, [assignments, statusTab, siteFilter, personFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Sites &amp; Tracking
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track items assigned per site, supervisor, leader, and return date.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCheckoutOpen(true)}
          className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
        >
          <Send className="h-4 w-4" />
          Assign to Site
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => setStatusTab("active")}
            className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              statusTab === "active"
                ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            Active on Site
          </button>
          <button
            type="button"
            onClick={() => setStatusTab("all")}
            className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              statusTab === "all"
                ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            All History
          </button>
        </div>

        <select
          value={siteFilter}
          onChange={(e) => setSiteFilter(e.target.value)}
          className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-medium text-slate-900 dark:text-white"
        >
          <option value="all">All Sites</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          value={personFilter}
          onChange={(e) => setPersonFilter(e.target.value)}
          className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-medium text-slate-900 dark:text-white"
        >
          <option value="all">All Supervisors &amp; Leaders</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading site tracking...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No site assignments match these filters.
          </p>
          <button
            type="button"
            onClick={() => setCheckoutOpen(true)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950"
          >
            <Plus className="h-4 w-4" />
            Assign Item to Site
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filtered.map((a) => {
            const rem = getRemainingQty(a);
            const isOpen =
              a.status === "active" || a.status === "partially_returned";
            return (
              <div
                key={a.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
                        <MapPin className="h-3 w-3" />
                        {a.site?.name}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                          isOpen
                            ? "bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300"
                            : "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {a.status.replace("_", " ")}
                      </span>
                    </div>
                    <Link
                      href={`/items/${a.item_id}`}
                      className="mt-1.5 block text-base font-bold text-slate-900 dark:text-white hover:text-amber-600 dark:hover:text-amber-400"
                    >
                      {a.item?.name}
                    </Link>
                  </div>

                  {isOpen && (
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {a.item?.item_type === "consumable" && (
                        <button
                          type="button"
                          disabled={markingUsedId === a.id}
                          onClick={async () => {
                            setMarkingUsedId(a.id);
                            try {
                              await markConsumableAllUsed(a);
                              await loadData();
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
                        className="shrink-0 whitespace-nowrap rounded-xl bg-slate-900 dark:bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400"
                      >
                        Return
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 p-2.5 text-xs text-slate-700 dark:text-slate-200">
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Quantity
                    </span>
                    <p className="font-semibold">
                      {isOpen
                        ? `${rem} of ${a.qty_taken} ${a.item?.unit} out`
                        : `${a.qty_taken} ${a.item?.unit} taken`}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Taken Date
                    </span>
                    <p className="font-semibold">{formatDateTime(a.taken_at)}</p>
                  </div>
                  <div>
                    <span className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <UserCheck className="h-3 w-3" />
                      Site Supervisor
                    </span>
                    <p className="font-medium">
                      {a.supervisor?.name || "—"}
                    </p>
                  </div>
                  <div>
                    <span className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <Users className="h-3 w-3" />
                      Site Leader
                    </span>
                    <p className="font-medium">{a.leader?.name || "—"}</p>
                  </div>
                </div>

                {a.returned_at && (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Return Date: {formatDateTime(a.returned_at)}
                    {a.qty_returned_good > 0
                      ? ` • ${a.qty_returned_good} ${
                          a.item?.item_type === "consumable"
                            ? "Returned Unused"
                            : "Working Fine"
                        }`
                      : ""}
                    {a.qty_returned_repair > 0
                      ? ` • ${a.qty_returned_repair} Needs Repair`
                      : ""}
                    {a.qty_consumed > 0
                      ? ` • ${a.qty_consumed} Used on Site`
                      : ""}
                  </p>
                )}

                {a.assignment_units && a.assignment_units.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {a.assignment_units.map((au) => (
                      <span
                        key={au.id}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                          au.returned_at
                            ? au.return_condition === "needs_repair"
                              ? "border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300"
                              : "border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                            : "border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                        }`}
                      >
                        {au.unit?.unit_label}
                        {au.returned_at
                          ? au.return_condition === "needs_repair"
                            ? " (Repair)"
                            : " (Returned)"
                          : " (On Site)"}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <CheckoutModal
        open={checkoutOpen}
        startWithScanner={true}
        items={items}
        sites={sites}
        people={people}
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
    </div>
  );
}
