"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  Bell,
  Boxes,
  ClipboardCheck,
  Home,
  MapPin,
  QrCode,
  RefreshCw,
  ScanBarcode,
  Wrench,
} from "lucide-react";
import { useUsbScanner } from "@/hooks/useUsbScanner";
import { ThemeToggle } from "@/components/ThemeProvider";
import { invalidateInventoryCache } from "@/lib/inventory-api";

const DESKTOP_NAV = [
  { href: "/", label: "Dashboard", icon: Home },
  { href: "/inventory", label: "Inventory", icon: Boxes },
  { href: "/scan", label: "Scan / USB Gun", icon: QrCode },
  { href: "/sites", label: "Sites & Tracking", icon: MapPin },
  { href: "/reconcile", label: "Physical Match", icon: ClipboardCheck },
  { href: "/alerts", label: "Alerts & History", icon: Bell },
];

const MOBILE_TABS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/inventory", label: "Stock", icon: Boxes },
  { href: "/scan", label: "Scan", icon: QrCode, isPrimary: true },
  { href: "/sites", label: "Sites", icon: MapPin },
  { href: "/alerts", label: "Alerts", icon: Bell },
];

function useAppRefresh() {
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);

  const refreshApp = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      invalidateInventoryCache();
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        await Promise.race([
          navigator.serviceWorker
            .getRegistration()
            .then((reg) => reg?.update())
            .catch(() => undefined),
          new Promise((resolve) => setTimeout(resolve, 400)),
        ]);
      }
      router.refresh();
      window.location.reload();
    } catch {
      window.location.reload();
    }
  };

  return { refreshing, refreshApp };
}

function DesktopSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [quickScan, setQuickScan] = useState("");
  const { refreshing, refreshApp } = useAppRefresh();

  useUsbScanner({
    enabled: pathname !== "/scan" && pathname !== "/reconcile",
    onScan: (code) => {
      if (
        typeof document !== "undefined" &&
        document.querySelector('[data-scanner-modal="true"]')
      ) {
        return;
      }
      router.push(`/scan?code=${encodeURIComponent(code)}`);
    },
  });

  const handleQuickScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickScan.trim();
    if (!trimmed) return;
    setQuickScan("");
    router.push(`/scan?code=${encodeURIComponent(trimmed)}`);
  };

  return (
    <aside className="no-print hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-slate-900 dark:bg-slate-950 text-slate-100 border-r border-slate-800">
      <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-800">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-slate-950 font-bold">
          <Wrench className="h-5 w-5" />
        </div>
        <div>
          <p className="text-sm font-bold tracking-tight text-white">
            GFE Inventory
          </p>
          <p className="text-xs text-slate-400">Tools &amp; Site Manager</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4">
        {DESKTOP_NAV.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? "bg-amber-500 text-slate-950 font-semibold"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <Icon className="h-4.5 w-4.5 shrink-0" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 p-4 space-y-4">
        <form onSubmit={handleQuickScanSubmit} className="space-y-2">
          <label className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            <ScanBarcode className="h-3.5 w-3.5 text-amber-400" />
            USB Gun Quick Lookup
          </label>
          <input
            type="text"
            value={quickScan}
            onChange={(e) => setQuickScan(e.target.value)}
            placeholder="Scan QR / Barcode..."
            data-scanner-input="true"
            className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white placeholder-slate-400 focus:border-amber-500 focus:outline-none"
          />
        </form>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Appearance
            </p>
            <button
              type="button"
              onClick={refreshApp}
              disabled={refreshing}
              title="Refresh PWA & sync latest data"
              className="flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>
          <ThemeToggle />
        </div>
      </div>
    </aside>
  );
}

function MobileHeaderAndNav() {
  const pathname = usePathname();
  const { refreshing, refreshApp } = useAppRefresh();
  return (
    <header className="no-print sticky top-0 z-30 bg-slate-900 dark:bg-slate-950 text-white shadow-sm border-b border-slate-800/80 md:hidden pt-[env(safe-area-inset-top)]">
      <div className="flex items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
            <Wrench className="h-4 w-4" />
          </div>
          <span className="truncate text-base font-bold tracking-tight">
            GFE Inventory
          </span>
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={refreshApp}
            disabled={refreshing}
            aria-label="Refresh app"
            title="Refresh app & sync data"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 active:scale-95 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
          </button>
          <ThemeToggle compact />
          <Link
            href="/reconcile"
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              pathname.startsWith("/reconcile")
                ? "bg-amber-500 text-slate-950"
                : "bg-slate-800 text-slate-200"
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            Match
          </Link>
        </div>
      </div>
    </header>
  );
}

function MobileBottomTabs() {
  const pathname = usePathname();
  return (
    <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur md:hidden pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-5 items-center px-1 py-1.5">
        {MOBILE_TABS.map((tab) => {
          const active =
            tab.href === "/"
              ? pathname === "/"
              : pathname.startsWith(tab.href);
          const Icon = tab.icon;

          if (tab.isPrimary) {
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className="flex flex-col items-center justify-center -mt-4"
              >
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl shadow-lg transition-transform active:scale-95 ${
                    active
                      ? "bg-slate-900 dark:bg-white text-amber-400 dark:text-slate-950"
                      : "bg-amber-500 text-slate-950"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <span className="mt-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                  {tab.label}
                </span>
              </Link>
            );
          }

          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex flex-col items-center justify-center py-1 rounded-lg ${
                active
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="mt-0.5 text-[10px] font-medium">
                {tab.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 md:flex">
      <Suspense fallback={null}>
        <DesktopSidebar />
      </Suspense>

      <div className="flex-1 md:pl-64 flex flex-col min-h-screen">
        <Suspense fallback={null}>
          <MobileHeaderAndNav />
        </Suspense>

        <main className="flex-1 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-8 px-4 py-4 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      <Suspense fallback={null}>
        <MobileBottomTabs />
      </Suspense>
    </div>
  );
}
