"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  Hammer,
  QrCode,
  ScanBarcode,
  Send,
  Wrench,
} from "lucide-react";
import {
  fetchAssignments,
  fetchInventoryItems,
  fetchPeople,
  fetchSites,
  findByScanCode,
  markConsumableAllUsed,
  restockItem,
  updateUnitStatus,
  type ScanLookupResult,
} from "@/lib/inventory-api";
import { UNIT_STATUS_META } from "@/lib/format";
import { useUsbScanner } from "@/hooks/useUsbScanner";
import { BarcodeCameraModal } from "@/components/BarcodeCameraModal";
import { CheckoutModal } from "@/components/CheckoutModal";
import { ReturnModal } from "@/components/ReturnModal";
import { WorkshopModal } from "@/components/WorkshopModal";
import type {
  InventoryAssignment,
  InventoryItem,
  InventoryPerson,
  InventorySite,
} from "@/types/inventory";

function ScanContent() {
  const searchParams = useSearchParams();
  const initialCode = searchParams.get("code") || "";

  const inputRef = useRef<HTMLInputElement>(null);
  const [codeInput, setCodeInput] = useState(initialCode);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<ScanLookupResult | null>(null);
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [sites, setSites] = useState<InventorySite[]>([]);
  const [people, setPeople] = useState<InventoryPerson[]>([]);
  const [assignments, setAssignments] = useState<InventoryAssignment[]>([]);

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [workshopOpen, setWorkshopOpen] = useState(false);
  const [returnTarget, setReturnTarget] = useState<InventoryAssignment | null>(
    null
  );
  const [markingUsed, setMarkingUsed] = useState(false);

  const loadRefs = useCallback(async () => {
    const [it, sts, ppl, asg] = await Promise.all([
      fetchInventoryItems(),
      fetchSites(),
      fetchPeople(),
      fetchAssignments(false),
    ]);
    setItems(it);
    setSites(sts);
    setPeople(ppl);
    setAssignments(asg);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchInventoryItems(),
      fetchSites(),
      fetchPeople(),
      fetchAssignments(false),
    ]).then(([it, sts, ppl, asg]) => {
      if (!active) return;
      setItems(it);
      setSites(sts);
      setPeople(ppl);
      setAssignments(asg);
    });
    inputRef.current?.focus();
    return () => {
      active = false;
    };
  }, []);

  const performLookup = useCallback(async (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    setSearching(true);
    setNotFoundCode(null);
    setStatusMessage(null);
    setCodeInput(code);

    try {
      const found = await findByScanCode(code);
      if (found) {
        setResult(found);
      } else {
        setResult(null);
        setNotFoundCode(code);
      }
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    if (!initialCode) return;
    let active = true;
    findByScanCode(initialCode.trim()).then((found) => {
      if (!active) return;
      if (found) {
        setResult(found);
        setNotFoundCode(null);
      } else {
        setResult(null);
        setNotFoundCode(initialCode.trim());
      }
    });
    return () => {
      active = false;
    };
  }, [initialCode]);

  // Global USB Barcode/QR Gun listener even if focus slipped out of the input
  useUsbScanner({
    enabled: !cameraOpen && !checkoutOpen && !returnTarget,
    onScan: (code) => {
      performLookup(code);
    },
  });

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLookup(codeInput);
  };

  const handleQuickUnitStatus = async (
    unitId: string,
    newStatus: "working_fine" | "needs_repair"
  ) => {
    await updateUnitStatus({ unit_id: unitId, new_status: newStatus });
    setStatusMessage(
      `Unit updated to ${
        newStatus === "working_fine" ? "Working Fine" : "Needs Repair"
      }.`
    );
    await performLookup(codeInput);
    await loadRefs();
  };

  const handleQuickRestock = async (itemId: string) => {
    await restockItem({ item_id: itemId, qty: 1, notes: "Quick scan restock" });
    setStatusMessage("Added +1 stock.");
    await performLookup(codeInput);
    await loadRefs();
  };

  const matchedAssignment =
    result?.kind === "unit" && result.unit?.current_assignment_id
      ? assignments.find((a) => a.id === result.unit?.current_assignment_id) ||
        null
      : result?.kind === "item"
      ? assignments.find((a) => a.item_id === result.item.id) || null
      : null;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Scan QR or Barcode
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Works with mobile/PC cameras and external USB barcode/QR reader guns.
        </p>
      </div>

      {/* Dual Scanner Controls */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between rounded-xl bg-slate-900 dark:bg-slate-950 px-3.5 py-2.5 text-white border border-slate-800">
          <div className="flex items-center gap-2">
            <ScanBarcode className="h-4 w-4 text-amber-400" />
            <span className="text-xs font-semibold">
              USB Reader Gun Ready — Aim &amp; Scan Anywhere
            </span>
          </div>
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
        </div>

        <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            data-scanner-input="true"
            placeholder="Scan or type INV- / INVU- / barcode..."
            className="min-w-0 flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-3 text-sm font-mono text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={searching}
            className="shrink-0 whitespace-nowrap rounded-xl bg-slate-900 dark:bg-slate-800 dark:border dark:border-slate-700 px-4 py-3 text-xs font-bold text-white hover:bg-slate-800 dark:hover:bg-slate-700"
          >
            {searching ? "..." : "Find"}
          </button>
        </form>

        <button
          type="button"
          onClick={() => setCameraOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3.5 text-sm font-bold text-slate-950 hover:bg-amber-400 active:scale-[0.99]"
        >
          <Camera className="h-5 w-5" />
          Open Camera Scanner
        </button>
      </div>

      {statusMessage && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 p-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          {statusMessage}
        </div>
      )}

      {notFoundCode && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-900 dark:text-amber-200">
          <p className="font-semibold">
            No item or tool unit matched code{" "}
            <span className="font-mono">{notFoundCode}</span>.
          </p>
          <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
            Open any item in Inventory to attach this manufacturer barcode, or add it as a new item.
          </p>
        </div>
      )}

      {result && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {result.unit ? result.unit.qr_code : result.item.qr_code}
                </span>
              </div>
              <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                {result.item.name}
                {result.unit ? ` (${result.unit.unit_label})` : ""}
              </h2>
              {result.unit ? (
                <span
                  className={`mt-1 inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    UNIT_STATUS_META[result.unit.status].badgeClass
                  }`}
                >
                  {UNIT_STATUS_META[result.unit.status].label}
                </span>
              ) : (
                <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                  Available: {result.item.qty_available} {result.item.unit}
                </p>
              )}
            </div>
            <Link
              href={`/items/${result.item.id}`}
              className="flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Details
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>

          {matchedAssignment && (
            <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 p-3 text-xs text-blue-900 dark:text-blue-200">
              Currently assigned to{" "}
              <strong>{matchedAssignment.site?.name}</strong>
              {matchedAssignment.supervisor?.name
                ? ` (Sup: ${matchedAssignment.supervisor.name})`
                : ""}
            </div>
          )}

          {/* Contextual 1-Tap Actions */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(result.unit?.status === "working_fine" ||
              (!result.unit && result.item.qty_available > 0)) && (
              <button
                type="button"
                onClick={() => setCheckoutOpen(true)}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400"
              >
                <Send className="h-4 w-4" />
                Assign to Site
              </button>
            )}

            {!result.unit &&
              result.item.item_type === "consumable" &&
              result.item.qty_available > 0 && (
                <button
                  type="button"
                  onClick={() => setWorkshopOpen(true)}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-500"
                >
                  <Hammer className="h-4 w-4" />
                  Assign to Workshop
                </button>
              )}

            {matchedAssignment && (
              <>
                <button
                  type="button"
                  onClick={() => setReturnTarget(matchedAssignment)}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white py-3 text-sm font-bold text-white dark:text-slate-950 hover:bg-slate-800"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Return from Site
                </button>
                {result.item.item_type === "consumable" && (
                  <button
                    type="button"
                    disabled={markingUsed}
                    onClick={async () => {
                      setMarkingUsed(true);
                      try {
                        await markConsumableAllUsed(matchedAssignment);
                        await Promise.all([
                          performLookup(result.item.qr_code),
                          loadRefs(),
                        ]);
                      } finally {
                        setMarkingUsed(false);
                      }
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
                  >
                    {markingUsed ? "Saving..." : "Mark Consumed"}
                  </button>
                )}
              </>
            )}

            {result.unit?.status === "working_fine" && (
              <button
                type="button"
                onClick={() =>
                  handleQuickUnitStatus(result.unit!.id, "needs_repair")
                }
                className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 py-3 text-sm font-semibold text-amber-800 dark:text-amber-300"
              >
                <Wrench className="h-4 w-4" />
                Mark Needs Repair
              </button>
            )}

            {result.unit?.status === "needs_repair" && (
              <button
                type="button"
                onClick={() =>
                  handleQuickUnitStatus(result.unit!.id, "working_fine")
                }
                className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white"
              >
                <CheckCircle2 className="h-4 w-4" />
                Mark Repaired
              </button>
            )}

            {!result.unit && result.item.item_type === "consumable" && (
              <button
                type="button"
                onClick={() => handleQuickRestock(result.item.id)}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                +1 Restock
              </button>
            )}
          </div>
        </div>
      )}

      <BarcodeCameraModal
        open={cameraOpen}
        onDetected={(code) => {
          setCameraOpen(false);
          performLookup(code);
        }}
        onClose={() => setCameraOpen(false)}
      />

      <CheckoutModal
        open={checkoutOpen}
        items={items}
        sites={sites}
        people={people}
        initialItemId={result?.item.id}
        initialUnitId={result?.unit?.id}
        onClose={() => setCheckoutOpen(false)}
        onSuccess={async () => {
          await loadRefs();
          await performLookup(codeInput);
        }}
        onSiteAdded={(s) => setSites((p) => [...p, s])}
        onPersonAdded={(p) => setPeople((prev) => [...prev, p])}
      />

      <ReturnModal
        assignment={returnTarget}
        focusUnitId={result?.unit?.id}
        onClose={() => setReturnTarget(null)}
        onSuccess={async () => {
          await loadRefs();
          await performLookup(codeInput);
        }}
      />

      <WorkshopModal
        open={workshopOpen}
        items={items}
        initialItemId={result?.item.id}
        onClose={() => setWorkshopOpen(false)}
        onSuccess={async () => {
          await loadRefs();
          await performLookup(codeInput || result?.item.qr_code || "");
        }}
      />
    </div>
  );
}

export default function ScanPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-slate-500">
          Loading scanner...
        </div>
      }
    >
      <ScanContent />
    </Suspense>
  );
}
