"use client";

import { useMemo, useState } from "react";
import { Camera, CheckCircle2, Upload, Wrench, X } from "lucide-react";
import { processReturn, uploadInventoryPhoto } from "@/lib/inventory-api";
import { getRemainingQty, type InventoryAssignment } from "@/types/inventory";

interface ReturnModalProps {
  assignment: InventoryAssignment | null;
  focusUnitId?: string;
  onClose: () => void;
  onSuccess: () => void;
}

function toLocalDatetimeInput(date: Date): string {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

type UnitCondition = "working_fine" | "needs_repair";

export function ReturnModal(props: ReturnModalProps) {
  if (!props.assignment) return null;
  return (
    <ReturnForm
      key={`${props.assignment.id}-${props.focusUnitId || "all"}`}
      assignment={props.assignment}
      focusUnitId={props.focusUnitId}
      onClose={props.onClose}
      onSuccess={props.onSuccess}
    />
  );
}

function ReturnForm({
  assignment,
  focusUnitId,
  onClose,
  onSuccess,
}: {
  assignment: InventoryAssignment;
  focusUnitId?: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const activeUnits = useMemo(
    () => (assignment.assignment_units || []).filter((au) => !au.returned_at),
    [assignment]
  );

  const remaining = getRemainingQty(assignment);

  const [returnedAt, setReturnedAt] = useState(() =>
    toLocalDatetimeInput(new Date())
  );
  const [selectedUnits, setSelectedUnits] = useState<Record<string, boolean>>(
    () => {
      const init: Record<string, boolean> = {};
      for (const au of activeUnits) {
        init[au.unit_id] = focusUnitId ? au.unit_id === focusUnitId : true;
      }
      return init;
    }
  );
  const [unitChoices, setUnitChoices] = useState<
    Record<string, "working_fine" | "needs_repair">
  >(() => {
    const init: Record<string, "working_fine" | "needs_repair"> = {};
    for (const au of activeUnits) {
      init[au.unit_id] = "working_fine";
    }
    return init;
  });

  const [qtyGood, setQtyGood] = useState(() => String(remaining));
  const [notes, setNotes] = useState("");
  const [damageFile, setDamageFile] = useState<File | null>(null);
  const [damagePreview, setDamagePreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isTool = assignment.item?.item_type === "tool";
  const parsedReturned =
    qtyGood.trim() === ""
      ? 0
      : Math.min(remaining, Math.max(0, parseInt(qtyGood, 10) || 0));
  const calculatedUsed = Math.max(0, remaining - parsedReturned);
  const hasRepairSelected = activeUnits.some(
    (au) =>
      selectedUnits[au.unit_id] && unitChoices[au.unit_id] === "needs_repair"
  );

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setDamageFile(f);
    setDamagePreview(URL.createObjectURL(f));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      let photoUrl: string | null = null;
      if (damageFile) {
        photoUrl = await uploadInventoryPhoto(damageFile, "repairs");
      }

      if (isTool) {
        const returns = activeUnits
          .filter((au) => selectedUnits[au.unit_id])
          .map((au) => ({
            unit_id: au.unit_id,
            condition: (unitChoices[au.unit_id] ||
              "working_fine") as UnitCondition,
            notes: notes.trim() || undefined,
          }));

        if (returns.length === 0) {
          setError("Select at least one unit to return.");
          setSubmitting(false);
          return;
        }

        await processReturn({
          assignment_id: assignment.id,
          returned_at: new Date(returnedAt).toISOString(),
          unit_returns: returns,
          photo_url: photoUrl,
          notes: notes.trim() || undefined,
        });
      } else {
        const g = qtyGood.trim() === "" ? NaN : Number(qtyGood);
        if (!Number.isInteger(g) || g < 0 || g > remaining) {
          setError(`Enter returned quantity between 0 and ${remaining}.`);
          setSubmitting(false);
          return;
        }
        const c = remaining - g;
        await processReturn({
          assignment_id: assignment.id,
          returned_at: new Date(returnedAt).toISOString(),
          qty_good: g,
          qty_consumed: c,
          notes: notes.trim() || undefined,
        });
      }

      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record return");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Return / Update Site Item
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {assignment.item?.name} — {assignment.site?.name}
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

          {isTool ? (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Unit Return Condition ({activeUnits.length} active on site)
              </label>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {activeUnits.map((au) => {
                  const isSelected = Boolean(selectedUnits[au.unit_id]);
                  const choice = unitChoices[au.unit_id] || "working_fine";
                  return (
                    <div
                      key={au.unit_id}
                      className={`rounded-xl border p-3 transition ${
                        isSelected
                          ? "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70"
                          : "border-slate-200/70 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 opacity-65"
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {activeUnits.length > 1 && (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={(e) =>
                                setSelectedUnits((p) => ({
                                  ...p,
                                  [au.unit_id]: e.target.checked,
                                }))
                              }
                              aria-label={`Include ${au.unit?.unit_label || "Unit"} in return`}
                              className="h-4 w-4 shrink-0 rounded border-slate-300 text-amber-500 focus:ring-amber-500"
                            />
                          )}
                          <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {au.unit?.unit_label || "Unit"}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-xs text-slate-500 dark:text-slate-400">
                          {au.unit?.qr_code}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedUnits((p) => ({
                              ...p,
                              [au.unit_id]: true,
                            }));
                            setUnitChoices((p) => ({
                              ...p,
                              [au.unit_id]: "working_fine",
                            }));
                          }}
                          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold border ${
                            isSelected && choice === "working_fine"
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          Working Fine
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedUnits((p) => ({
                              ...p,
                              [au.unit_id]: true,
                            }));
                            setUnitChoices((p) => ({
                              ...p,
                              [au.unit_id]: "needs_repair",
                            }));
                          }}
                          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold border ${
                            isSelected && choice === "needs_repair"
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
          ) : (
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Remaining on Site: {remaining} {assignment.item?.unit}
                </span>
                <button
                  type="button"
                  onClick={() => setQtyGood("0")}
                  className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:text-amber-700"
                >
                  Mark All Used on Site
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Returned Unused
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={remaining}
                    value={qtyGood}
                    onChange={(e) => setQtyGood(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-semibold text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Used on Site (Auto)
                  </label>
                  <div className="flex w-full items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                    <span>{calculatedUsed}</span>
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                      {assignment.item?.unit}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {isTool && hasRepairSelected && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Damage / Repair Photo (Optional)
              </label>
              <div className="flex items-center gap-3">
                {damagePreview && (
                  <img
                    src={damagePreview}
                    alt="Damage preview"
                    className="h-14 w-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                  />
                )}
                <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/30 px-3 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                  <Camera className="h-4 w-4" />
                  <span>Snap Damage Photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300">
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
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Return / Condition Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isTool
                  ? "e.g. Trigger switch stuck, needs service"
                  : "e.g. Unused boxes returned from site"
              }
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
              className="flex-1 rounded-xl bg-slate-900 dark:bg-amber-500 py-3 text-sm font-bold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Confirm Return"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
