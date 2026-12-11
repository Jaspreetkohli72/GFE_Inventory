"use client";

import { useEffect, useRef } from "react";

interface UseUsbScannerOptions {
  enabled?: boolean;
  onScan: (code: string) => void;
  minLength?: number;
  maxIntervalMs?: number;
}

/**
 * Listens for rapid keyboard-wedge keystrokes from external USB HID barcode / QR guns
 * ending with Enter, without interfering with normal form typing.
 */
export function useUsbScanner({
  enabled = true,
  onScan,
  minLength = 3,
  maxIntervalMs = 70,
}: UseUsbScannerOptions) {
  const bufferRef = useRef("");
  const lastKeyTimeRef = useRef(0);
  const onScanRef = useRef(onScan);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isDedicatedScannerInput =
        target?.getAttribute?.("data-scanner-input") === "true";

      if (
        !isDedicatedScannerInput &&
        (tag === "input" ||
          tag === "textarea" ||
          tag === "select" ||
          target?.isContentEditable)
      ) {
        return;
      }

      // Dedicated scanner inputs handle their own Enter via form submit / onKeyDown
      if (isDedicatedScannerInput) return;

      const now = Date.now();
      if (now - lastKeyTimeRef.current > maxIntervalMs) {
        bufferRef.current = "";
      }
      lastKeyTimeRef.current = now;

      if (event.key === "Enter") {
        const scanned = bufferRef.current.trim();
        bufferRef.current = "";
        if (scanned.length >= minLength) {
          event.preventDefault();
          onScanRef.current(scanned);
        }
        return;
      }

      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        bufferRef.current += event.key;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled, minLength, maxIntervalMs]);
}
