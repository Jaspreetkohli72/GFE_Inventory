"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, CheckCircle2, Send, Smartphone } from "lucide-react";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushSettingsBanner() {
  const [supported, setSupported] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const hasPush =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;

    const ua = navigator.userAgent.toLowerCase();
    const isIos = /iphone|ipad|ipod/.test(ua);
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;

    Promise.resolve().then(() => {
      if (!active) return;
      setSupported(hasPush);
      setIsIosSafari(isIos && !isStandalone);
    });

    if (hasPush) {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => {
          if (active) setIsSubscribed(Boolean(sub));
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, []);

  const handleEnable = async () => {
    setLoading(true);
    setStatusMsg(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatusMsg("Permission denied. Enable notifications in browser/OS settings.");
        setLoading(false);
        return;
      }

      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
      if (!vapidKey) {
        setStatusMsg("Missing VAPID public key configuration.");
        setLoading(false);
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const appServerKey = urlBase64ToUint8Array(vapidKey);
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });

      const json = sub.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: json.keys,
          userAgent: navigator.userAgent,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to save subscription");
      }

      setIsSubscribed(true);
      setStatusMsg("System push notifications enabled on this device.");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not enable push.");
    } finally {
      setLoading(false);
    }
  };

  const handleDisable = async () => {
    setLoading(true);
    setStatusMsg(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setIsSubscribed(false);
      setStatusMsg("Push notifications disabled on this device.");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not disable push.");
    } finally {
      setLoading(false);
    }
  };

  const handleTest = async () => {
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Test failed");
      if (data.sent === 0 && data.lastError) {
        setStatusMsg(`Push failed (${data.lastError})`);
      } else {
        setStatusMsg(
          `Test notification dispatched to ${data.sent} device(s)${
            data.failed ? ` (${data.failed} failed)` : ""
          }.`
        );
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Test push failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              isSubscribed
                ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                : "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
            }`}
          >
            <Bell className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              System Push Notifications
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Receive instant OS alerts (iOS, Android, Windows, macOS) when stock drops below threshold or a tool needs repair.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {supported && !isSubscribed && (
            <button
              type="button"
              disabled={loading}
              onClick={handleEnable}
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50"
            >
              <Bell className="h-3.5 w-3.5 text-amber-400 dark:text-slate-950" />
              Enable Push Alerts
            </button>
          )}
          {supported && isSubscribed && (
            <>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Active
              </span>
              <button
                type="button"
                disabled={loading}
                onClick={handleTest}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Test Push
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleDisable}
                className="flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-50"
              >
                <BellOff className="h-3.5 w-3.5" />
                Disable
              </button>
            </>
          )}
        </div>
      </div>

      {isIosSafari && (
        <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 p-3 text-xs text-amber-800 dark:text-amber-300">
          <Smartphone className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            On iPhone/iPad, tap <strong>Share → Add to Home Screen</strong> first, then open the installed app to enable system push notifications.
          </span>
        </div>
      )}

      {!supported && !isIosSafari && (
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Push notifications require a modern browser with HTTPS (or localhost).
        </p>
      )}

      {statusMsg && (
        <p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-300">
          {statusMsg}
        </p>
      )}
    </div>
  );
}
