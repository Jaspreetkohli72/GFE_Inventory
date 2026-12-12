"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Wrench, X } from "lucide-react";
import { processReturn, setSiteStatus } from "@/lib/inventory-api";
import { formatShortDate } from "@/lib/format";
import {
  getRemainingQty,
  type InventoryAssignment,
  type InventorySite,
} from "@/types/inventory";

interface CloseSiteModalProps {
  site: InventorySite | null;
  openAssignments: InventoryAssignment[];
  onClose: () => void;
  onSuccess: () => void;
}

function toLocalDatetimeInput(date: Date): string {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

export function CloseSiteModal(props: CloseSiteModalProps) {
  if (!props.site) return null;
  return <CloseSiteForm key={props.site.id} {...props} site={props.site} />;
}

function CloseSiteForm({
  site,
  openAssignments,
  onClose,
  onSuccess,
}: {
  site: InventorySite;
  openAssignments: InventoryAssignment[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [returnedAt, setReturnedAt] = useState(() =>
    toLocalDatetimeInput(new Date())
  );
  const [unitConditions, setUnitConditions] = useState<
    Record<string, "working_fine" | "needs_repair">
  >(() => {
    const init: Record<string, "working_fine" | "needs_repair"> = {};
    for (const a of openAssignments) {
      for (const au of a.assignment_units || []) {
        if (!au.returned_at) {
          init[au.unit_id] = "working_fine";
        }
      }
    }
    return init;
  });

  const [consumableReturned, setConsumableReturned] = useState<
    Record<string, string>
  >(() => {
    const init: Record<string, string> = {};
    for (const a of openAssignments) {
      if (a.item?.item_type === "consumable") {
        init[a.id] = "0";
      }
    }
    return init;
  });

  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirmClose = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const returnIso = new Date(returnedAt).toISOString();

      for (const a of openAssignments) {
        const rem = getRemainingQty(a);
        if (rem <= 0) continue;

        if (a.item?.item_type === "tool") {
          const activeUnits = (a.assignment_units || []).filter(
            (au) => !au.returned_at
          );
          const unitReturns = activeUnits.map((au) => ({
            unit_id: au.unit_id,
            condition: unitConditions[au.unit_id] || "working_fine",
            notes: notes.trim() || undefined,
          }));
          if (unitReturns.length > 0) {
            await processReturn({
              assignment_id: a.id,
              returned_at: returnIso,
              unit_returns: unitReturns,
              notes: notes.trim() || "Site marked inactive",
            });
          }
        } else {
          const rawStr = (consumableReturned[a.id] ?? "0").trim();
          const parsed = rawStr === "" ? NaN : Number(rawStr);
          if (!Number.isInteger(parsed) || parsed < 0 || parsed > rem) {
            throw new Error(
              `Enter returned quantity between 0 and ${rem} for ${
                a.item?.name || "consumable"
              }.`
            );
          }
          await processReturn({
            assignment_id: a.id,
            returned_at: returnIso,
            qty_good: parsed,
            qty_consumed: rem - parsed,
            notes: notes.trim() || "Site marked inactive",
          });
        }
      }

      await setSiteStatus(site.id, "inactive");
      onSuccess();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not close site."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 sm:items-center sm:p-4">
      <div className="max-h-[90vh] w-full max-w-lg sm:max-w-xl overflow-y-auto rounded-t-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {openAssignments.length > 0
                ? "Return Site Inventory & Mark Inactive"
                : "Mark Site Inactive"}
            </h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {formatShortDate(site.site_date)} — {site.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleConfirmClose} className="space-y-4">
          {openAssignments.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4 text-xs text-slate-700 dark:text-slate-200 space-y-1">
              <p className="font-semibold">
                All inventory on this site has already been returned or marked consumed.
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                You will still be able to see this site under Inactive Sites in the Sites tab, including all tools assigned/returned and consumables used.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>
                  This site still has{" "}
                  <strong>{openAssignments.length} open item checkout(s)</strong>
                  . Confirm return condition for tools and returned quantities
                  for consumables before marking it inactive.
                </span>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Return Date &amp; Time *
                </label>
                <input
                  type="datetime-local"
                  value={returnedAt}
                  onChange={(e) => setReturnedAt(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {openAssignments.map((a) => {
                  const rem = getRemainingQty(a);
                  const isTool = a.item?.item_type === "tool";

                  if (isTool) {
                    const activeUnits = (a.assignment_units || []).filter(
                      (au) => !au.returned_at
                    );
                    return (
                      <div
                        key={a.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            {a.item?.name}
                          </span>
                          <span className="rounded-full bg-blue-100 dark:bg-blue-950/70 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                            {activeUnits.length} tool unit(s) out
                          </span>
                        </div>
                        <div className="space-y-2">
                          {activeUnits.map((au) => {
                            const choice =
                              unitConditions[au.unit_id] || "working_fine";
                            return (
                              <div
                                key={au.unit_id}
                                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5"
                              >
                                <div className="mb-2 flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                    {au.unit?.unit_label || "Unit"}
                                  </span>
                                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    {au.unit?.qr_code}
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setUnitConditions((p) => ({
                                        ...p,
                                        [au.unit_id]: "working_fine",
                                      }))
                                    }
                                    className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-xs font-semibold ${
                                      choice === "working_fine"
                                        ? "border-emerald-600 bg-emerald-600 text-white"
                                        : "border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                                    }`}
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                    Working Fine
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setUnitConditions((p) => ({
                                        ...p,
                                        [au.unit_id]: "needs_repair",
                                      }))
                                    }
                                    className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-xs font-semibold ${
                                      choice === "needs_repair"
                                        ? "border-amber-600 bg-amber-600 text-white"
                                        : "border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                                    }`}
                                  >
                                    <Wrench className="h-3.5 w-3.5 shrink-0" />
                                    Needs Repair
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }

                  const rawStr = consumableReturned[a.id] ?? "0";
                  const parsedRet =
                    rawStr.trim() === ""
                      ? 0
                      : Math.min(rem, Math.max(0, parseInt(rawStr, 10) || 0));
                  const autoUsed = Math.max(0, rem - parsedRet);

                  return (
                    <div
                      key={a.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {a.item?.name}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setConsumableReturned((p) => ({
                              ...p,
                              [a.id]: "0",
                            }))
                          }
                          className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                        >
                          Mark All Consumed
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Remaining on Site: {rem} {a.item?.unit}
                      </p>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                            Returned Unused
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={rem}
                            value={rawStr}
                            onChange={(e) =>
                              setConsumableReturned((p) => ({
                                ...p,
                                [a.id]: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                            Used on Site (Auto)
                          </label>
                          <div className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                            <span>{autoUsed}</span>
                            <span className="font-normal text-slate-500 dark:text-slate-400">
                              {a.item?.unit}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Closure / Return Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Site work completed"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </>
          )}

          {error && (
            <p className="rounded-xl bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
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
              className="flex-1 rounded-xl bg-slate-900 dark:bg-amber-500 py-3 text-sm font-bold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50"
            >
              {submitting
                ? "Processing..."
                : openAssignments.length > 0
                ? "Return All & Mark Inactive"
                : "Mark Inactive"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
