"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  Hammer,
  MapPin,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Search,
  Send,
  UserCheck,
  Users,
  Wrench,
} from "lucide-react";
import {
  createSite,
  fetchAssignments,
  fetchInventoryItems,
  fetchPeople,
  fetchSites,
  getCachedSnapshot,
  markConsumableAllUsed,
  setSiteStatus,
  updateSiteDetails,
} from "@/lib/inventory-api";
import {
  formatDateTime,
  formatShortDate,
  getLocalDateInputValue,
} from "@/lib/format";
import { CheckoutModal } from "@/components/CheckoutModal";
import { CloseSiteModal } from "@/components/CloseSiteModal";
import { ReturnModal } from "@/components/ReturnModal";
import { WorkshopModal } from "@/components/WorkshopModal";
import {
  getRemainingQty,
  type InventoryAssignment,
  type InventoryItem,
  type InventoryPerson,
  type InventorySite,
} from "@/types/inventory";

type SiteTab = "active" | "inactive" | "all";

interface ToolSiteSummary {
  itemId: string;
  name: string;
  unit: string;
  taken: number;
  returnedGood: number;
  returnedRepair: number;
  onSite: number;
  unitDetails: Array<{
    key: string;
    label: string;
    status: "on_site" | "working_fine" | "needs_repair";
  }>;
}

interface ConsumableSiteSummary {
  itemId: string;
  name: string;
  unit: string;
  taken: number;
  consumed: number;
  returnedUnused: number;
  onSite: number;
}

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
    () => !getCachedSnapshot<InventorySite[]>("sites")
  );
  const [error, setError] = useState<string | null>(null);

  const [siteTab, setSiteTab] = useState<SiteTab>("active");
  const [search, setSearch] = useState("");
  const [personFilter, setPersonFilter] = useState("all");

  const [addingSite, setAddingSite] = useState(false);
  const [newSiteName, setNewSiteName] = useState("");
  const [newSiteDate, setNewSiteDate] = useState("");
  const [newSiteLocation, setNewSiteLocation] = useState("");
  const [savingSite, setSavingSite] = useState(false);

  const [editingDateSiteId, setEditingDateSiteId] = useState<string | null>(
    null
  );
  const [editDateValue, setEditDateValue] = useState("");

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [workshopOpen, setWorkshopOpen] = useState(false);
  const [returnTarget, setReturnTarget] = useState<InventoryAssignment | null>(
    null
  );
  const [closingSite, setClosingSite] = useState<InventorySite | null>(null);
  const [markingUsedId, setMarkingUsedId] = useState<string | null>(null);
  const [togglingActiveId, setTogglingActiveId] = useState<string | null>(null);
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});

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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load sites.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([fetchAssignments(true), fetchSites(), fetchPeople()])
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
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load sites."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const assignmentsBySite = useMemo(() => {
    const map = new Map<string, InventoryAssignment[]>();
    for (const a of assignments) {
      const list = map.get(a.site_id) || [];
      list.push(a);
      map.set(a.site_id, list);
    }
    return map;
  }, [assignments]);

  const activeCount = useMemo(
    () => sites.filter((s) => s.status !== "inactive").length,
    [sites]
  );
  const inactiveCount = useMemo(
    () => sites.filter((s) => s.status === "inactive").length,
    [sites]
  );

  const filteredSites = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sites.filter((site) => {
      const status = site.status || "active";
      if (siteTab === "active" && status !== "active") return false;
      if (siteTab === "inactive" && status !== "inactive") return false;

      const siteAsgs = assignmentsBySite.get(site.id) || [];
      if (personFilter !== "all") {
        const hasPerson = siteAsgs.some(
          (a) => a.supervisor_id === personFilter || a.leader_id === personFilter
        );
        if (!hasPerson) return false;
      }

      if (q) {
        const hay = [
          site.name,
          site.location || "",
          site.site_date,
          formatShortDate(site.site_date),
          ...siteAsgs.map((a) => a.item?.name || ""),
          ...siteAsgs.map((a) => a.supervisor?.name || ""),
          ...siteAsgs.map((a) => a.leader?.name || ""),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [sites, siteTab, search, personFilter, assignmentsBySite]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, InventorySite[]>();
    for (const site of filteredSites) {
      const dateKey =
        site.site_date || site.created_at.slice(0, 10) || "unknown";
      const list = groups.get(dateKey) || [];
      list.push(site);
      groups.set(dateKey, list);
    }
    return Array.from(groups.entries()).sort(([a], [b]) =>
      b.localeCompare(a)
    );
  }, [filteredSites]);

  const handleCreateSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSiteName.trim()) return;
    setSavingSite(true);
    setError(null);
    try {
      await createSite(newSiteName, newSiteLocation, newSiteDate);
      setNewSiteName("");
      setNewSiteLocation("");
      setNewSiteDate(getLocalDateInputValue());
      setAddingSite(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add site.");
    } finally {
      setSavingSite(false);
    }
  };

  const handleSaveSiteDate = async (siteId: string) => {
    if (!editDateValue) return;
    setError(null);
    try {
      await updateSiteDetails(siteId, { site_date: editDateValue });
      setEditingDateSiteId(null);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update site date."
      );
    }
  };

  const handleReactivateSite = async (site: InventorySite) => {
    setTogglingActiveId(site.id);
    setError(null);
    try {
      await setSiteStatus(site.id, "active");
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not reactivate site."
      );
    } finally {
      setTogglingActiveId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Sites &amp; Tracking
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Date-labeled sites, active/inactive status, tool conditions, and
            consumable usage summaries.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setAddingSite((v) => {
                const next = !v;
                if (next && !newSiteDate) {
                  setNewSiteDate(getLocalDateInputValue());
                }
                return next;
              });
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Add Site
          </button>
          <button
            type="button"
            onClick={() => setCheckoutOpen(true)}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            <Send className="h-4 w-4" />
            Assign to Site
          </button>
          <button
            type="button"
            onClick={() => setWorkshopOpen(true)}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500"
          >
            <Hammer className="h-4 w-4" />
            Assign to Workshop
          </button>
        </div>
      </div>

      {/* Inline Add Site Form */}
      {addingSite && (
        <form
          onSubmit={handleCreateSite}
          className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Add New Date-Labeled Site
            </h2>
            <button
              type="button"
              onClick={() => setAddingSite(false)}
              className="text-xs font-semibold text-slate-500 dark:text-slate-400"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              required
              value={newSiteName}
              onChange={(e) => setNewSiteName(e.target.value)}
              placeholder="Site name *"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="date"
              required
              value={newSiteDate}
              onChange={(e) => setNewSiteDate(e.target.value)}
              aria-label="Site date"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newSiteLocation}
                onChange={(e) => setNewSiteLocation(e.target.value)}
                placeholder="Location (optional)"
                className="min-w-0 flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={savingSite}
                className="shrink-0 whitespace-nowrap rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {savingSite ? "Saving..." : "Save Site"}
              </button>
            </div>
          </div>
        </form>
      )}

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 p-3 text-xs font-medium text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => setSiteTab("active")}
            className={`flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold ${
              siteTab === "active"
                ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            Active ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setSiteTab("inactive")}
            className={`flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold ${
              siteTab === "inactive"
                ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            Inactive ({inactiveCount})
          </button>
          <button
            type="button"
            onClick={() => setSiteTab("all")}
            className={`flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold ${
              siteTab === "all"
                ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            All ({sites.length})
          </button>
        </div>

        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search site, date, tool, consumable, or supervisor..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-2.5 pl-8 pr-3 text-xs text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
          />
        </div>

        <select
          value={personFilter}
          onChange={(e) => setPersonFilter(e.target.value)}
          className="min-w-0 sm:w-52 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-medium text-slate-900 dark:text-white"
        >
          <option value="all">All Supervisors &amp; Leaders</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {/* Date-wise Site List */}
      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading sites...
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {siteTab === "inactive"
              ? "No inactive sites yet."
              : "No sites match these filters."}
          </p>
          {siteTab !== "inactive" && (
            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950"
            >
              <Plus className="h-4 w-4" />
              Assign Item to Site
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByDate.map(([dateKey, dateSites]) => (
            <section key={dateKey} className="space-y-3">
              {/* Date Group Header */}
              <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                <Calendar className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {formatShortDate(dateKey)}
                </h2>
                <span className="rounded-full bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  {dateSites.length} site{dateSites.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4">
                {dateSites.map((site) => {
                  const allSiteAsgs = assignmentsBySite.get(site.id) || [];
                  const siteAsgs =
                    personFilter === "all"
                      ? allSiteAsgs
                      : allSiteAsgs.filter(
                          (a) =>
                            a.supervisor_id === personFilter ||
                            a.leader_id === personFilter
                        );

                  const openAsgs = siteAsgs.filter(
                    (a) =>
                      a.status === "active" ||
                      a.status === "partially_returned"
                  );

                  // Aggregate Tools Assigned / Returned / Conditions
                  const toolMap = new Map<string, ToolSiteSummary>();
                  const consumableMap = new Map<string, ConsumableSiteSummary>();

                  for (const a of siteAsgs) {
                    const isTool = a.item?.item_type === "tool";
                    const rem = getRemainingQty(a);

                    if (isTool) {
                      const prev = toolMap.get(a.item_id) || {
                        itemId: a.item_id,
                        name: a.item?.name || "Tool",
                        unit: a.item?.unit || "pcs",
                        taken: 0,
                        returnedGood: 0,
                        returnedRepair: 0,
                        onSite: 0,
                        unitDetails: [],
                      };
                      prev.taken += a.qty_taken;
                      prev.returnedGood += a.qty_returned_good;
                      prev.returnedRepair += a.qty_returned_repair;
                      prev.onSite += rem;
                      for (const au of a.assignment_units || []) {
                        prev.unitDetails.push({
                          key: `${a.id}-${au.unit_id}`,
                          label: au.unit?.unit_label || "Unit",
                          status: au.returned_at
                            ? au.return_condition || "working_fine"
                            : "on_site",
                        });
                      }
                      toolMap.set(a.item_id, prev);
                    } else {
                      const prev = consumableMap.get(a.item_id) || {
                        itemId: a.item_id,
                        name: a.item?.name || "Consumable",
                        unit: a.item?.unit || "pcs",
                        taken: 0,
                        consumed: 0,
                        returnedUnused: 0,
                        onSite: 0,
                      };
                      prev.taken += a.qty_taken;
                      prev.consumed += a.qty_consumed;
                      prev.returnedUnused += a.qty_returned_good;
                      prev.onSite += rem;
                      consumableMap.set(a.item_id, prev);
                    }
                  }

                  const toolSummaries = Array.from(toolMap.values());
                  const consumableSummaries = Array.from(
                    consumableMap.values()
                  );
                  const totalToolsTaken = toolSummaries.reduce(
                    (s, t) => s + t.taken,
                    0
                  );
                  const totalToolsGood = toolSummaries.reduce(
                    (s, t) => s + t.returnedGood,
                    0
                  );
                  const totalToolsRepair = toolSummaries.reduce(
                    (s, t) => s + t.returnedRepair,
                    0
                  );
                  const isInactive = site.status === "inactive";
                  const showLog = Boolean(expandedLogs[site.id]);

                  return (
                    <div
                      key={site.id}
                      className={`rounded-2xl border bg-white dark:bg-slate-900 p-4 shadow-sm space-y-4 ${
                        isInactive
                          ? "border-slate-200 dark:border-slate-800"
                          : "border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      {/* Site Card Header */}
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1 text-sm font-bold text-blue-800 dark:text-blue-200">
                              <MapPin className="h-3.5 w-3.5 shrink-0" />
                              {site.name}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                                isInactive
                                  ? "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                                  : "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300"
                              }`}
                            >
                              {isInactive ? "Inactive" : "Active"}
                            </span>
                            {editingDateSiteId === site.id ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="date"
                                  value={editDateValue}
                                  onChange={(e) =>
                                    setEditDateValue(e.target.value)
                                  }
                                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs text-slate-900 dark:text-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveSiteDate(site.id)}
                                  className="rounded-lg bg-amber-500 px-2 py-1 text-xs font-bold text-slate-950"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingDateSiteId(null)}
                                  className="text-xs text-slate-500 dark:text-slate-400"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDateSiteId(site.id);
                                  setEditDateValue(
                                    site.site_date || getLocalDateInputValue()
                                  );
                                }}
                                title="Edit site date"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <Calendar className="h-3 w-3" />
                                {formatShortDate(site.site_date)}
                                <Pencil className="h-2.5 w-2.5 opacity-60" />
                              </button>
                            )}
                          </div>
                          {(site.location || site.inactive_at) && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {site.location ? site.location : ""}
                              {site.location && site.inactive_at ? " • " : ""}
                              {site.inactive_at
                                ? `Marked inactive ${formatDateTime(
                                    site.inactive_at
                                  )}`
                                : ""}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {isInactive ? (
                            <button
                              type="button"
                              disabled={togglingActiveId === site.id}
                              onClick={() => handleReactivateSite(site)}
                              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              {togglingActiveId === site.id
                                ? "Updating..."
                                : "Mark Active"}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setClosingSite(site)}
                              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
                            >
                              <Power className="h-3.5 w-3.5" />
                              Mark Inactive
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Open Inventory Currently on Site */}
                      {openAsgs.length > 0 && (
                        <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/20 p-3 space-y-2">
                          <p className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                            Currently On Site ({openAsgs.length})
                          </p>
                          <div className="space-y-2">
                            {openAsgs.map((a) => {
                              const rem = getRemainingQty(a);
                              return (
                                <div
                                  key={`open-${a.id}`}
                                  className="flex flex-col gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <div className="min-w-0">
                                    <Link
                                      href={`/items/${a.item_id}`}
                                      className="block truncate text-xs font-bold text-slate-900 dark:text-white hover:underline"
                                    >
                                      {a.item?.name} • {rem} {a.item?.unit}
                                    </Link>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                      Taken {formatDateTime(a.taken_at)}
                                      {a.supervisor?.name
                                        ? ` • Sup: ${a.supervisor.name}`
                                        : ""}
                                      {a.leader?.name
                                        ? ` • Leader: ${a.leader.name}`
                                        : ""}
                                    </p>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1.5">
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
                                        className="shrink-0 whitespace-nowrap rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
                                      >
                                        {markingUsedId === a.id
                                          ? "Saving..."
                                          : "Mark Consumed"}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setReturnTarget(a)}
                                      className="shrink-0 whitespace-nowrap rounded-lg bg-slate-900 dark:bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-950"
                                    >
                                      Return
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Tools & Consumables Breakdown */}
                      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                        {/* Tools Assigned & Returned */}
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                              <Wrench className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                              Tools Assigned
                            </span>
                            {totalToolsTaken > 0 && (
                              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                {totalToolsTaken} assigned •{" "}
                                {totalToolsGood + totalToolsRepair} returned
                              </span>
                            )}
                          </div>

                          {toolSummaries.length === 0 ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              No tools assigned to this site.
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {toolSummaries.map((t) => (
                                <div
                                  key={t.itemId}
                                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <Link
                                      href={`/items/${t.itemId}`}
                                      className="text-xs font-bold text-slate-900 dark:text-white hover:text-amber-600 dark:hover:text-amber-400"
                                    >
                                      {t.name}
                                    </Link>
                                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                      {t.taken} {t.unit} assigned
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                                    {t.returnedGood > 0 && (
                                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                                        <CheckCircle2 className="h-3 w-3" />
                                        {t.returnedGood} Working Fine
                                      </span>
                                    )}
                                    {t.returnedRepair > 0 && (
                                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 text-amber-800 dark:text-amber-300">
                                        <Wrench className="h-3 w-3" />
                                        {t.returnedRepair} Needs Repair
                                      </span>
                                    )}
                                    {t.onSite > 0 && (
                                      <span className="rounded-md bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 text-blue-700 dark:text-blue-300">
                                        {t.onSite} Still on Site
                                      </span>
                                    )}
                                  </div>
                                  {t.unitDetails.length > 0 && (
                                    <div className="flex flex-wrap gap-1 pt-0.5">
                                      {t.unitDetails.map((u) => (
                                        <span
                                          key={u.key}
                                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                            u.status === "working_fine"
                                              ? "bg-emerald-100/70 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300"
                                              : u.status === "needs_repair"
                                              ? "bg-amber-100/70 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300"
                                              : "bg-blue-100/70 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300"
                                          }`}
                                        >
                                          {u.label}:{" "}
                                          {u.status === "working_fine"
                                            ? "Working Fine"
                                            : u.status === "needs_repair"
                                            ? "Needs Repair"
                                            : "On Site"}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Consumables Used */}
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                              Consumables Used
                            </span>
                            {consumableSummaries.length > 0 && (
                              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                {consumableSummaries.length} item(s)
                              </span>
                            )}
                          </div>

                          {consumableSummaries.length === 0 ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              No consumables sent to this site.
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {consumableSummaries.map((c) => (
                                <div
                                  key={c.itemId}
                                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <Link
                                      href={`/items/${c.itemId}`}
                                      className="text-xs font-bold text-slate-900 dark:text-white hover:text-amber-600 dark:hover:text-amber-400"
                                    >
                                      {c.name}
                                    </Link>
                                    <span className="rounded-md bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                                      {c.consumed} {c.unit} used
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {c.taken} {c.unit} taken •{" "}
                                    {c.returnedUnused} {c.unit} returned unused
                                    {c.onSite > 0
                                      ? ` • ${c.onSite} ${c.unit} still on site`
                                      : ""}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Expandable Full Assignment Log */}
                      {siteAsgs.length > 0 && (
                        <div>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedLogs((p) => ({
                                ...p,
                                [site.id]: !p[site.id],
                              }))
                            }
                            className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                          >
                            <ChevronDown
                              className={`h-3.5 w-3.5 transition-transform ${
                                showLog ? "rotate-180" : ""
                              }`}
                            />
                            {showLog ? "Hide" : "View"} Checkout Log (
                            {siteAsgs.length})
                          </button>

                          {showLog && (
                            <div className="mt-2.5 space-y-2 border-t border-slate-100 dark:border-slate-800 pt-2.5">
                              {siteAsgs.map((a) => {
                                const rem = getRemainingQty(a);
                                const isOpen =
                                  a.status === "active" ||
                                  a.status === "partially_returned";
                                return (
                                  <div
                                    key={a.id}
                                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-2.5 text-xs space-y-1"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-bold text-slate-900 dark:text-white">
                                        {a.item?.name} ({a.qty_taken}{" "}
                                        {a.item?.unit})
                                      </span>
                                      <span
                                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                                          isOpen
                                            ? "bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300"
                                            : "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300"
                                        }`}
                                      >
                                        {a.status.replace("_", " ")}
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                                      <span>
                                        Taken: {formatDateTime(a.taken_at)}
                                      </span>
                                      {a.returned_at && (
                                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                          Returned:{" "}
                                          {formatDateTime(a.returned_at)}
                                        </span>
                                      )}
                                      {a.supervisor?.name && (
                                        <span className="inline-flex items-center gap-1">
                                          <UserCheck className="h-3 w-3" />
                                          {a.supervisor.name}
                                        </span>
                                      )}
                                      {a.leader?.name && (
                                        <span className="inline-flex items-center gap-1">
                                          <Users className="h-3 w-3" />
                                          {a.leader.name}
                                        </span>
                                      )}
                                      {isOpen && (
                                        <span className="text-blue-700 dark:text-blue-300 font-semibold">
                                          {rem} {a.item?.unit} still on site
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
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
        onSiteAdded={(s) => setSites((p) => [s, ...p])}
        onPersonAdded={(p) => setPeople((prev) => [...prev, p])}
      />

      <ReturnModal
        assignment={returnTarget}
        onClose={() => setReturnTarget(null)}
        onSuccess={() => loadData()}
      />

      <CloseSiteModal
        site={closingSite}
        openAssignments={
          closingSite
            ? (assignmentsBySite.get(closingSite.id) || []).filter(
                (a) =>
                  a.status === "active" || a.status === "partially_returned"
              )
            : []
        }
        onClose={() => setClosingSite(null)}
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
