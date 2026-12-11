"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Camera,
  ImagePlus,
  Loader2,
  QrCode,
  RefreshCw,
  ScanBarcode,
  ShieldAlert,
  X,
} from "lucide-react";
import { decodeCodeFromPhoto } from "@/lib/image-barcode";
import { useUsbScanner } from "@/hooks/useUsbScanner";

interface BarcodeCameraModalProps {
  open: boolean;
  title?: string;
  externalError?: string | null;
  busyLabel?: string | null;
  enableManualInput?: boolean;
  skipLabel?: string;
  onSkip?: () => void;
  onDetected: (code: string) => void;
  onClose: () => void;
}

export function BarcodeCameraModal({
  open,
  title = "Scan QR or Barcode",
  externalError = null,
  busyLabel = null,
  enableManualInput = false,
  skipLabel,
  onSkip,
  onDetected,
  onClose,
}: BarcodeCameraModalProps) {
  const rawId = useId();
  const cleanId = rawId.replace(/:/g, "");
  const containerId = `qr-reader-${cleanId}`;

  const [error, setError] = useState<string | null>(null);
  const [isInsecureHttp, setIsInsecureHttp] = useState(false);
  const [decodingPhoto, setDecodingPhoto] = useState(false);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [facingMode, setFacingMode] = useState<"environment" | "user">(
    "environment"
  );
  const scannerRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(
    null
  );
  const onDetectedRef = useRef(onDetected);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useUsbScanner({
    enabled: open && enableManualInput,
    onScan: (code) => {
      onDetectedRef.current(code.trim());
    },
  });

  const stopScanner = useCallback(async () => {
    const qr = scannerRef.current;
    scannerRef.current = null;
    if (!qr) return;
    try {
      await qr.stop();
    } catch {
      // ignore if already stopped
    }
    try {
      qr.clear();
    } catch {
      // ignore
    }
  }, []);

  const startLiveCamera = useCallback(
    async (mode: "environment" | "user") => {
      setError(null);
      setIsInsecureHttp(false);

      if (
        typeof window !== "undefined" &&
        (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
      ) {
        setIsInsecureHttp(true);
        return;
      }

      await stopScanner();

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: mode },
          audio: false,
        });
        stream.getTracks().forEach((t) => t.stop());
      } catch {
        try {
          const fallbackStream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
          fallbackStream.getTracks().forEach((t) => t.stop());
        } catch (permErr) {
          setError(
            permErr instanceof Error
              ? `Camera permission blocked or unavailable (${permErr.message}). Check browser permissions or use "Snap Photo to Scan" below.`
              : 'Camera access denied. Check browser/OS permissions or use "Snap Photo to Scan" below.'
          );
          return;
        }
      }

      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        const qr = new Html5Qrcode(containerId);
        scannerRef.current = qr;

        let handled = false;
        const onSuccess = (decodedText: string) => {
          if (handled) return;
          handled = true;
          stopScanner().finally(() => {
            onDetectedRef.current(decodedText.trim());
          });
        };

        try {
          await qr.start(
            { facingMode: mode },
            { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1 },
            onSuccess,
            () => {}
          );
        } catch {
          const cameras = await Html5Qrcode.getCameras();
          if (!cameras || cameras.length === 0) {
            throw new Error("No camera devices found.");
          }
          const preferred =
            cameras.find((c) =>
              mode === "environment"
                ? /back|rear|environment/i.test(c.label)
                : /front|user/i.test(c.label)
            ) || cameras[0];

          await qr.start(
            preferred.id,
            { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1 },
            onSuccess,
            () => {}
          );
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not start live camera scanner."
        );
      }
    },
    [containerId, stopScanner]
  );

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) startLiveCamera(facingMode);
    });
    return () => {
      active = false;
      stopScanner();
    };
  }, [open, facingMode, startLiveCamera, stopScanner]);

  const handlePhotoScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const preview = URL.createObjectURL(file);
    setPhotoPreviewUrl(preview);
    setDecodingPhoto(true);
    setError(null);

    // Yield one frame so the loading spinner & preview paint immediately
    await new Promise((r) => setTimeout(r, 40));

    try {
      await stopScanner();
      const decoded = await decodeCodeFromPhoto(file);
      setPhotoPreviewUrl(null);
      onDetectedRef.current(decoded);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not read a QR code or barcode from that photo."
      );
    } finally {
      URL.revokeObjectURL(preview);
      setPhotoPreviewUrl(null);
      setDecodingPhoto(false);
    }
  };

  if (!open) return null;

  const displayError = externalError || error;
  const isBusy = decodingPhoto || Boolean(busyLabel);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    setManualCode("");
    onDetectedRef.current(trimmed);
  };

  return (
    <div
      data-scanner-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 sm:items-center sm:p-4"
    >
      <div className="w-full max-w-md rounded-t-2xl bg-white dark:bg-slate-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:pb-4 border border-slate-200 dark:border-slate-800">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {title}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {!isInsecureHttp && (
              <button
                type="button"
                onClick={() =>
                  setFacingMode((m) =>
                    m === "environment" ? "user" : "environment"
                  )
                }
                className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Flip
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close scanner"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Viewfinder / Photo Processing Preview */}
        {isBusy ? (
          <div className="relative flex min-h-[220px] flex-col items-center justify-center overflow-hidden rounded-xl bg-slate-950 text-white">
            {photoPreviewUrl && (
              <img
                src={photoPreviewUrl}
                alt="Scanning photo"
                className="absolute inset-0 h-full w-full object-cover opacity-35"
              />
            )}
            <div className="relative z-10 flex flex-col items-center gap-2.5 rounded-2xl bg-slate-900/85 px-5 py-4 backdrop-blur">
              <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
              <p className="text-xs font-semibold">
                {busyLabel || "Scanning QR / Barcode from photo..."}
              </p>
            </div>
          </div>
        ) : !isInsecureHttp ? (
          <div className="overflow-hidden rounded-xl bg-slate-950">
            <div id={containerId} className="w-full min-h-[240px]" />
          </div>
        ) : null}

        {isInsecureHttp && !isBusy && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 p-3 text-xs text-amber-900 dark:text-amber-200">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-semibold">HTTPS Required for Live Camera</p>
              <p className="mt-0.5">
                Mobile browsers block live camera streaming on plain{" "}
                <code className="font-mono">http://192.168...</code> addresses.
                Deploy to Vercel (HTTPS) for live streaming, or tap{" "}
                <strong>Snap Photo</strong> below.
              </p>
            </div>
          </div>
        )}

        {displayError && !isBusy && (
          <div className="mt-3 space-y-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 p-3 text-xs text-rose-700 dark:text-rose-300">
            <p>{displayError}</p>
            {!isInsecureHttp && error && !externalError && (
              <button
                type="button"
                onClick={() => startLiveCamera(facingMode)}
                className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white"
              >
                Allow / Retry Camera
              </button>
            )}
          </div>
        )}

        {enableManualInput && (
          <form onSubmit={handleManualSubmit} className="mt-3 flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-600 dark:text-amber-400" />
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                data-scanner-input="true"
                placeholder="Scan with USB gun or type code..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2.5 pl-9 pr-3 text-xs font-mono text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isBusy || !manualCode.trim()}
              className="flex shrink-0 whitespace-nowrap items-center gap-1 rounded-xl bg-slate-900 dark:bg-slate-800 dark:border dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              <QrCode className="h-3.5 w-3.5" />
              Find
            </button>
          </form>
        )}

        <div className="mt-3 flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <label
              className={`flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-3 text-xs font-bold text-slate-950 hover:bg-amber-400 active:scale-[0.99] ${
                isBusy ? "pointer-events-none opacity-60" : "cursor-pointer"
              }`}
            >
              {isBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Camera className="h-4 w-4" />
              )}
              {isBusy ? "Scanning..." : "Snap Photo"}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                disabled={isBusy}
                onChange={handlePhotoScan}
                className="hidden"
              />
            </label>

            <label
              className={`flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 py-3 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 ${
                isBusy ? "pointer-events-none opacity-60" : "cursor-pointer"
              }`}
            >
              {isBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ImagePlus className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              )}
              {isBusy ? "Scanning..." : "Upload Image"}
              <input
                type="file"
                accept="image/*"
                disabled={isBusy}
                onChange={handlePhotoScan}
                className="hidden"
              />
            </label>
          </div>

          {onSkip && (
            <button
              type="button"
              onClick={onSkip}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {skipLabel || "Pick Item Manually"}
            </button>
          )}

          <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
            Tip: Fill most of the frame with the QR code or barcode in good light.
          </p>
        </div>
      </div>
    </div>
  );
}
