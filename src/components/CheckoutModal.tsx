"use client";

import { useEffect, useMemo, useState } from "react";
import { MapPin, Minus, Plus, QrCode, UserCheck, Users, X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  checkoutItem,
  createPerson,
  createSite,
  findByScanCode,
} from "@/lib/inventory-api";
import { formatShortDate, getLocalDateInputValue } from "@/lib/format";
import { BarcodeCameraModal } from "@/components/BarcodeCameraModal";
import type {
  InventoryItem,
  InventoryPerson,
  InventorySite,
  InventoryToolUnit,
} from "@/types/inventory";

interface CheckoutModalProps {
  open: boolean;
  items: InventoryItem[];
  sites: InventorySite[];
  people: InventoryPerson[];
  initialItemId?: string;
  initialUnitId?: string;
  startWithScanner?: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onSiteAdded?: (site: InventorySite) => void;
  onPersonAdded?: (person: InventoryPerson) => void;
}

function toLocalDatetimeInput(date: Date): string {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

export function CheckoutModal(props: CheckoutModalProps) {
  if (!props.open) return null;
  return <CheckoutSession {...props} />;
}

function CheckoutSession(props: CheckoutModalProps) {
  const [scannerOpen, setScannerOpen] = useState(
    () => Boolean(props.startWithScanner && !props.initialItemId)
  );
  const [selectedItemId, setSelectedItemId] = useState(props.initialItemId);
  const [selectedUnitId, setSelectedUnitId] = useState(props.initialUnitId);
  const [scanError, setScanError] = useState<string | null>(null);
  const [resolvingScan, setResolvingScan] = useState(false);

  const handleScanDetected = async (code: string) => {
    setResolvingScan(true);
    setScanError(null);
    try {
      const result = await findByScanCode(code);
      if (!result) {
        setScanError(
          `No inventory item matched "${code}". Try scanning again or tap "Pick Item Manually".`
        );
        return;
      }

      if (result.kind === "unit" && result.unit) {
        if (result.unit.status !== "working_fine") {
          setScanError(
            `${result.item.name} (${result.unit.unit_label}) is currently "${result.unit.status.replace("_", " ")}" and cannot be assigned.`
          );
          return;
        }
        setSelectedItemId(result.unit.item_id);
        setSelectedUnitId(result.unit.id);
        setScannerOpen(false);
        return;
      }

      if (result.item.qty_available <= 0) {
        setScanError(
          `"${result.item.name}" has 0 stock available in warehouse to assign.`
        );
        return;
      }
      setSelectedItemId(result.item.id);
      setSelectedUnitId(undefined);
      setScannerOpen(false);
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : "Could not look up scanned code."
      );
    } finally {
      setResolvingScan(false);
    }
  };

  if (scannerOpen) {
    return (
      <BarcodeCameraModal
        open={true}
        title="Scan Item to Assign"
        externalError={scanError}
        busyLabel={resolvingScan ? "Finding item..." : null}
        enableManualInput={true}
        skipLabel="Pick Item Manually"
        onSkip={() => {
          setScanError(null);
          setScannerOpen(false);
        }}
        onDetected={handleScanDetected}
        onClose={props.onClose}
      />
    );
  }

  const formKey = `${selectedItemId || "auto"}-${selectedUnitId || "any"}`;
  return (
    <CheckoutForm
      key={formKey}
      {...props}
      initialItemId={selectedItemId}
      initialUnitId={selectedUnitId}
      onRequestScan={() => {
        setScanError(null);
        setScannerOpen(true);
      }}
    />
  );
}

function CheckoutForm({
  items,
  sites,
  people,
  initialItemId,
  initialUnitId,
  onClose,
  onSuccess,
  onSiteAdded,
  onPersonAdded,
  onRequestScan,
}: CheckoutModalProps & { onRequestScan: () => void }) {
  const availableItems = useMemo(
    () => items.filter((i) => i.qty_available > 0),
    [items]
  );

  const [itemId, setItemId] = useState(
    () => initialItemId || availableItems[0]?.id || ""
  );
  const [availableUnits, setAvailableUnits] = useState<InventoryToolUnit[]>([]);
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([]);
  const [qty, setQty] = useState(1);

  const [siteId, setSiteId] = useState("");
  const [supervisorId, setSupervisorId] = useState("");
  const [leaderId, setLeaderId] = useState("");
  const [takenAt, setTakenAt] = useState(() => toLocalDatetimeInput(new Date()));
  const [notes, setNotes] = useState("");

  const [addingSite, setAddingSite] = useState(false);
  const [newSiteName, setNewSiteName] = useState("");
  const [newSiteDate, setNewSiteDate] = useState(() =>
    getLocalDateInputValue()
  );
  const [newSiteLocation, setNewSiteLocation] = useState("");

  const [addingSup, setAddingSup] = useState(false);
  const [newSupName, setNewSupName] = useState("");
  const [newSupPhone, setNewSupPhone] = useState("");

  const [addingLeader, setAddingLeader] = useState(false);
  const [newLeaderName, setNewLeaderName] = useState("");
  const [newLeaderPhone, setNewLeaderPhone] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === itemId) || null,
    [items, itemId]
  );

  useEffect(() => {
    let active = true;
    if (!selectedItem || selectedItem.item_type !== "tool") {
      Promise.resolve().then(() => {
        if (!active) return;
        setAvailableUnits([]);
        setSelectedUnitIds([]);
        setQty(1);
      });
      return () => {
        active = false;
      };
    }

    const supabase = getSupabaseBrowserClient();
    supabase
      .from("inventory_tool_units")
      .select("*")
      .eq("item_id", selectedItem.id)
      .eq("status", "working_fine")
      .order("unit_number", { ascending: true })
      .then(({ data }) => {
        if (!active) return;
        const list = (data || []) as InventoryToolUnit[];
        setAvailableUnits(list);
        if (initialUnitId && list.some((u) => u.id === initialUnitId)) {
          setSelectedUnitIds([initialUnitId]);
          setQty(1);
        } else if (list.length > 0) {
          setSelectedUnitIds([list[0].id]);
          setQty(1);
        } else {
          setSelectedUnitIds([]);
          setQty(0);
        }
      });

    return () => {
      active = false;
    };
  }, [selectedItem, initialUnitId]);

  const activeSites = useMemo(
    () => sites.filter((s) => s.status !== "inactive"),
    [sites]
  );

  const supervisors = people.filter(
    (p) => p.role_type === "supervisor" || p.role_type === "both"
  );
  const leaders = people.filter(
    (p) => p.role_type === "leader" || p.role_type === "both"
  );

  const toggleUnit = (uid: string) => {
    setSelectedUnitIds((prev) => {
      const next = prev.includes(uid)
        ? prev.filter((id) => id !== uid)
        : [...prev, uid];
      setQty(next.length);
      return next;
    });
  };

  const applyToolQty = (newQty: number) => {
    const clamped = Math.max(1, Math.min(availableUnits.length, newQty));
    setQty(clamped);
    setSelectedUnitIds(availableUnits.slice(0, clamped).map((u) => u.id));
  };

  const handleSaveInlineSite = async () => {
    if (!newSiteName.trim()) return;
    try {
      const created = await createSite(
        newSiteName,
        newSiteLocation,
        newSiteDate
      );
      onSiteAdded?.(created);
      setSiteId(created.id);
      setNewSiteName("");
      setNewSiteLocation("");
      setAddingSite(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create site");
    }
  };

  const handleSaveInlinePerson = async (role: "supervisor" | "leader") => {
    const name = role === "supervisor" ? newSupName : newLeaderName;
    const phone = role === "supervisor" ? newSupPhone : newLeaderPhone;
    if (!name.trim()) return;
    try {
      const created = await createPerson({
        name,
        role_type: role,
        phone,
      });
      onPersonAdded?.(created);
      if (role === "supervisor") {
        setSupervisorId(created.id);
        setNewSupName("");
        setNewSupPhone("");
        setAddingSup(false);
      } else {
        setLeaderId(created.id);
        setNewLeaderName("");
        setNewLeaderPhone("");
        setAddingLeader(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add person");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) {
      setError("Please select an item.");
      return;
    }
    if (!siteId) {
      setError("Please select or add a site.");
      return;
    }
    if (selectedItem.item_type === "tool" && selectedUnitIds.length === 0) {
      setError("Select at least one Working Fine tool unit.");
      return;
    }
    if (selectedItem.item_type === "consumable" && qty <= 0) {
      setError("Quantity must be at least 1.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await checkoutItem({
        item_id: selectedItem.id,
        site_id: siteId,
        supervisor_id: supervisorId || null,
        leader_id: leaderId || null,
        qty:
          selectedItem.item_type === "tool" ? selectedUnitIds.length : qty,
        unit_ids:
          selectedItem.item_type === "tool" ? selectedUnitIds : undefined,
        taken_at: new Date(takenAt).toISOString(),
        notes: notes.trim() || undefined,
      });
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4">
      <div className="max-h-[90vh] w-full max-w-lg sm:max-w-xl overflow-y-auto rounded-t-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Assign Inventory to Site
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Track who took what, where, and when. Return date is logged upon return.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Inventory Item *
              </label>
              <button
                type="button"
                onClick={onRequestScan}
                className="flex shrink-0 items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:text-amber-700"
              >
                <QrCode className="h-3.5 w-3.5" />
                Scan Item
              </button>
            </div>
            <select
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
            >
              <option value="">Select item...</option>
              {availableItems.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({i.qty_available} {i.unit} avail)
                </option>
              ))}
            </select>
          </div>

          {selectedItem && selectedItem.item_type === "tool" ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Select Tool Units ({selectedUnitIds.length} of{" "}
                  {availableUnits.length} Working Fine)
                </span>
                {availableUnits.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyToolQty(selectedUnitIds.length - 1)}
                      className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 p-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-6 text-center text-xs font-bold text-slate-900 dark:text-white">
                      {selectedUnitIds.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => applyToolQty(selectedUnitIds.length + 1)}
                      className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 p-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto">
                {availableUnits.map((unit) => {
                  const checked = selectedUnitIds.includes(unit.id);
                  return (
                    <button
                      key={unit.id}
                      type="button"
                      onClick={() => toggleUnit(unit.id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        checked
                          ? "border-amber-500 bg-amber-500 text-slate-950"
                          : "border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                      }`}
                    >
                      {unit.unit_label}{" "}
                      <span className="font-mono text-[10px] opacity-75">
                        ({unit.qr_code})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : selectedItem ? (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Quantity Taken ({selectedItem.unit} — max{" "}
                {selectedItem.qty_available}) *
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 p-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={selectedItem.qty_available}
                  value={qty}
                  onChange={(e) =>
                    setQty(
                      Math.max(
                        1,
                        Math.min(
                          selectedItem.qty_available,
                          parseInt(e.target.value, 10) || 1
                        )
                      )
                    )
                  }
                  className="w-24 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-center text-sm font-bold text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setQty((q) => Math.min(selectedItem.qty_available, q + 1))
                  }
                  className="rounded-xl border border-slate-300 dark:border-slate-700 p-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : null}

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <MapPin className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                Site *
              </label>
              <button
                type="button"
                onClick={() => setAddingSite((v) => !v)}
                className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:text-amber-700"
              >
                {addingSite ? "Cancel" : "+ Add Site"}
              </button>
            </div>
            {addingSite ? (
              <div className="space-y-2 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 p-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={newSiteName}
                    onChange={(e) => setNewSiteName(e.target.value)}
                    placeholder="Site name (e.g. Site A - Sector 14)"
                    className="min-w-0 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="date"
                    value={newSiteDate}
                    onChange={(e) => setNewSiteDate(e.target.value)}
                    aria-label="Site date"
                    className="min-w-0 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newSiteLocation}
                    onChange={(e) => setNewSiteLocation(e.target.value)}
                    placeholder="Location / Address (optional)"
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={handleSaveInlineSite}
                    className="shrink-0 whitespace-nowrap rounded-lg bg-slate-900 dark:bg-amber-500 px-3 py-2 text-xs font-semibold text-white dark:text-slate-950"
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : (
              <select
                value={siteId}
                onChange={(e) => setSiteId(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
              >
                <option value="">
                  {activeSites.length === 0
                    ? "No active sites — click + Add Site"
                    : "Select active site..."}
                </option>
                {activeSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatShortDate(s.site_date)} — {s.name}
                    {s.location ? ` (${s.location})` : ""}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <UserCheck className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                  Site Supervisor
                </label>
                <button
                  type="button"
                  onClick={() => setAddingSup((v) => !v)}
                  className="shrink-0 whitespace-nowrap text-xs font-semibold text-amber-600 dark:text-amber-400"
                >
                  {addingSup ? "Cancel" : "+ Add"}
                </button>
              </div>
              {addingSup ? (
                <div className="space-y-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 p-2.5">
                  <input
                    type="text"
                    value={newSupName}
                    onChange={(e) => setNewSupName(e.target.value)}
                    placeholder="Supervisor name"
                    className="w-full min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                  />
                  <div className="flex items-center gap-1.5">
                    <input
                      type="tel"
                      value={newSupPhone}
                      onChange={(e) => setNewSupPhone(e.target.value)}
                      placeholder="Phone (opt)"
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveInlinePerson("supervisor")}
                      className="shrink-0 whitespace-nowrap rounded-lg bg-slate-900 dark:bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-white dark:text-slate-950"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <select
                  value={supervisorId}
                  onChange={(e) => setSupervisorId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                >
                  <option value="">None / Select...</option>
                  {supervisors.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="min-w-0">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Users className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                  Site Leader
                </label>
                <button
                  type="button"
                  onClick={() => setAddingLeader((v) => !v)}
                  className="shrink-0 whitespace-nowrap text-xs font-semibold text-amber-600 dark:text-amber-400"
                >
                  {addingLeader ? "Cancel" : "+ Add"}
                </button>
              </div>
              {addingLeader ? (
                <div className="space-y-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 p-2.5">
                  <input
                    type="text"
                    value={newLeaderName}
                    onChange={(e) => setNewLeaderName(e.target.value)}
                    placeholder="Leader name"
                    className="w-full min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                  />
                  <div className="flex items-center gap-1.5">
                    <input
                      type="tel"
                      value={newLeaderPhone}
                      onChange={(e) => setNewLeaderPhone(e.target.value)}
                      placeholder="Phone (opt)"
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveInlinePerson("leader")}
                      className="shrink-0 whitespace-nowrap rounded-lg bg-slate-900 dark:bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-white dark:text-slate-950"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <select
                  value={leaderId}
                  onChange={(e) => setLeaderId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                >
                  <option value="">None / Select...</option>
                  {leaders.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              When It Was Taken *
            </label>
            <input
              type="datetime-local"
              value={takenAt}
              onChange={(e) => setTakenAt(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Sent with morning van"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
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
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-xl bg-amber-500 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {submitting ? "Assigning..." : "Confirm Checkout"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
