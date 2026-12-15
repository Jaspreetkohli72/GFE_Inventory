"use client";

import { useMemo, useState } from "react";
import { Hammer, Minus, Plus, QrCode, X } from "lucide-react";
import { consumeInWorkshop, findByScanCode } from "@/lib/inventory-api";
import { BarcodeCameraModal } from "@/components/BarcodeCameraModal";
import type { InventoryItem } from "@/types/inventory";

interface WorkshopModalProps {
  open: boolean;
  items: InventoryItem[];
  initialItemId?: string;
  startWithScanner?: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

function toLocalDatetimeInput(date: Date): string {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

export function WorkshopModal(props: WorkshopModalProps) {
  if (!props.open) return null;
  return <WorkshopSession {...props} />;
}

function WorkshopSession(props: WorkshopModalProps) {
  const [scannerOpen, setScannerOpen] = useState(
    () => Boolean(props.startWithScanner && !props.initialItemId)
  );
  const [selectedItemId, setSelectedItemId] = useState(props.initialItemId);
  const [scanError, setScanError] = useState<string | null>(null);
  const [resolvingScan, setResolvingScan] = useState(false);

  const handleScanDetected = async (code: string) => {
    setResolvingScan(true);
    setScanError(null);
    try {
      const result = await findByScanCode(code);
      if (!result) {
        setScanError(
          `No consumable matched "${code}". Scan a consumable QR/barcode or tap "Pick Consumable Manually".`
        );
        return;
      }

      if (result.kind === "unit" || result.item.item_type !== "consumable") {
        setScanError(
          `Only consumables can be assigned to Workshop. "${result.item.name}" is a tool.`
        );
        return;
      }

      if (result.item.qty_available <= 0) {
        setScanError(
          `"${result.item.name}" has 0 stock available in the warehouse.`
        );
        return;
      }

      setSelectedItemId(result.item.id);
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
        title="Scan Consumable for Workshop"
        externalError={scanError}
        busyLabel={resolvingScan ? "Finding consumable..." : null}
        enableManualInput={true}
        skipLabel="Pick Consumable Manually"
        onSkip={() => {
          setScanError(null);
          setScannerOpen(false);
        }}
        onDetected={handleScanDetected}
        onClose={props.onClose}
      />
    );
  }

  return (
    <WorkshopForm
      key={selectedItemId || "auto"}
      {...props}
      initialItemId={selectedItemId}
      onRequestScan={() => {
        setScanError(null);
        setScannerOpen(true);
      }}
    />
  );
}

function WorkshopForm({
  items,
  initialItemId,
  onClose,
  onSuccess,
  onRequestScan,
}: WorkshopModalProps & { onRequestScan: () => void }) {
  const availableConsumables = useMemo(
    () =>
      items.filter(
        (i) => i.item_type === "consumable" && i.qty_available > 0
      ),
    [items]
  );

  const [itemId, setItemId] = useState(
    () => initialItemId || availableConsumables[0]?.id || ""
  );
  const [qty, setQty] = useState(1);
  const [takenAt, setTakenAt] = useState(() => toLocalDatetimeInput(new Date()));
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedItem = useMemo(
    () => availableConsumables.find((i) => i.id === itemId) || null,
    [availableConsumables, itemId]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) {
      setError("Please select an available consumable.");
      return;
    }
    if (qty <= 0 || qty > selectedItem.qty_available) {
      setError(
        `Enter quantity between 1 and ${selectedItem.qty_available}.`
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await consumeInWorkshop({
        item_id: selectedItem.id,
        qty,
        taken_at: new Date(takenAt).toISOString(),
        notes: notes.trim() || undefined,
      });
      onSuccess();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not assign consumable to Workshop"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300">
              <Hammer className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Assign to Workshop
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Consumables only — automatically marked consumed with no return.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {availableConsumables.length === 0 ? (
          <div className="space-y-4">
            <p className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 text-xs text-slate-600 dark:text-slate-300">
              No consumables currently have available stock in the warehouse.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200"
            >
              Close
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Consumable Item *
                </label>
                <button
                  type="button"
                  onClick={onRequestScan}
                  className="flex shrink-0 items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:text-amber-700"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  Scan Consumable
                </button>
              </div>
              <select
                value={itemId}
                onChange={(e) => {
                  setItemId(e.target.value);
                  setQty(1);
                }}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
              >
                <option value="">Select consumable...</option>
                {availableConsumables.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.qty_available} {i.unit} in stock)
                  </option>
                ))}
              </select>
            </div>

            {selectedItem && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Quantity Used in Workshop ({selectedItem.unit} — max{" "}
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
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Date &amp; Time *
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
                placeholder="e.g. Workshop fabrication / cutting bench"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/30 px-3.5 py-2.5 text-xs text-indigo-800 dark:text-indigo-200">
              Automatically deducts stock and marks it{" "}
              <strong>Consumed in Workshop</strong> (no return needed).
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
                disabled={submitting || !selectedItem}
                className="flex-1 rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {submitting ? "Saving..." : "Confirm Workshop Use"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
