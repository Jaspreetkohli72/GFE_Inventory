# Architecture & Frontend Reference

## Tech Stack

- **Framework:** Next.js `16.5.1` (App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true`)
- **UI & Styling:** React `19.3.1`, Tailwind CSS `4.3.3` (`@custom-variant dark (&:where(.dark, .dark *));`), Lucide Icons (`lucide-react`)
- **Database & Storage:** `@supabase/supabase-js` `^2.120.0` (Postgres + RPC + Storage)
- **QR & Barcode Engine:**
  - Generation & Sheet Printing: `qrcode` + HTML print window (`src/lib/qr-print.ts`)
  - Live Camera Scanning: `html5-qrcode`
  - Photo / File Decoding: Multi-pass offscreen canvas preprocessing + `jsqr` & `@zxing/library` `TRY_HARDER` (`src/lib/image-barcode.ts`)
- **Web Push:** `web-push` `^4.0.0` + `public/sw.js`

---

## Routes & Pages

| Route | File | Purpose |
|---|---|---|
| `/` | `src/app/page.tsx` | Dashboard: KPI cards (**Working Fine Tools**, **Tools Out on Site**, **Needs Repair**, **Needs Restock**), active site assignments (with **Return** & **Mark Consumed**), attention needed, and recent activity feed. |
| `/inventory` | `src/app/inventory/page.tsx` | Searchable inventory catalog with category filter, status chips (`All`, `Tools`, `Consumables`, `Working Fine Tools`, `Needs Repair`, `Needs Restock`), Card/Table toggle, restock modal, and item creation. |
| `/items/[id]` | `src/app/items/[id]/page.tsx` | Item detail view: stock summary cards, item metadata editor, photo upload, individual tool unit manager (`#1`, `#2`, rename/serial/barcode, per-unit QR gallery + **Print All Unit QRs**), active site allocations, and item activity log. |
| `/sites` | `src/app/sites/page.tsx` | Date-grouped **Sites & Tracking**: Active/Inactive/All site tabs, inline **Add Site** with `site_date`, editable site dates, **Mark Inactive** (return prompt) & **Mark Active**, per-site Tools Assigned & Consumables Used summaries, and expandable checkout logs. |
| `/scan` | `src/app/scan/page.tsx` | Unified lookup page for USB reader gun, manual QR/barcode entry, camera/photo scan, and instant 1-tap actions (**Assign to Site**, **Return from Site**, **Mark Consumed**, **Mark Needs Repair**, **Mark Working Fine**, **Restock**). |
| `/reconcile` | `src/app/reconcile/page.tsx` | **Physical Stock Match** workflow with scan-to-match, physical count variance preview, tool unit status updates, and recent audit history. |
| `/alerts` | `src/app/alerts/page.tsx` | Web Push subscription banner (`PushSettingsBanner`), **Needs Restock** queue, **Needs Repair** unit queue, and full chronological movement log. |

---

## Core Components

- **`src/components/AppShell.tsx`**:
  - Responsive shell: left fixed sidebar (`md:flex md:w-64`) on tablet/PC + sticky top header (`pt-[env(safe-area-inset-top)]`) and 5-tab bottom navigation (`pb-[env(safe-area-inset-bottom)]`) on mobile.
  - Registers `/sw.js`, hosts `useAppRefresh` (**Refresh** button that clears `invalidateInventoryCache()`, calls `registration.update()`, and reloads), and runs global desktop USB gun lookup when no `[data-scanner-modal="true"]` is active.
- **`src/components/ThemeProvider.tsx`**:
  - Persists theme (`system` | `light` | `dark`) in `localStorage` (`gfe-theme`) and syncs with `<html>` `.dark` class (initial paint protected via inline `<head>` script in `src/app/layout.tsx`).
- **`src/components/BarcodeCameraModal.tsx`**:
  - Full-featured scanner dialog (`data-scanner-modal="true"`): live camera stream (`html5-qrcode`) with front/rear toggle, insecure-HTTP guard, **Snap Photo** & **Upload Image** multi-crop decoding with live spinner overlay, optional embedded USB gun/manual code input (`enableManualInput`), and optional skip button (`onSkip`).
- **`src/components/AddItemModal.tsx`**:
  - Item creation modal. When creating a `tool`, fetches generated `inventory_tool_units` immediately after insert and presents the unique QR grid + **Print All Unit QRs** button.
- **`src/components/CheckoutModal.tsx`**:
  - Supports `startWithScanner` (`CheckoutSession`) to open `BarcodeCameraModal` before `CheckoutForm`, auto-filling scanned `item_id` and `unit_id`. Only lists `active` sites labeled by `site_date`, with inline quick-add for Sites (`name`, `site_date`, `location`), Supervisors, and Leaders.
- **`src/components/ReturnModal.tsx`**:
  - Handles tool returns (2-button per-unit condition picker: **Working Fine** | **Needs Repair**, optional multi-unit selection checkboxes, damage photo upload) and consumable returns (**Returned Unused** input + live auto-calculated **Used on Site (Auto)** + **Mark All Consumed** shortcut).
- **`src/components/CloseSiteModal.tsx`**:
  - Triggered by **Mark Inactive** on `/sites`. Prompts to settle all open tool units and consumables on that site before calling `setSiteStatus(site.id, "inactive")`.
- **`src/components/WorkshopModal.tsx`**:
  - Scanner-first modal (`startWithScanner`) strictly for consumables (`item_type === "consumable"`), calling `consumeInWorkshop` to deduct stock immediately and log **Consumed in Workshop** without creating an open return assignment.
- **`src/components/QrCodeDisplay.tsx`**:
  - Renders QR code PNG via `qrcode`, supports Download PNG and label printing.

---

## Shared Libraries & Hooks

- **`src/lib/inventory-api.ts`**:
  - Supabase CRUD & RPC wrappers with in-memory TTL cache (`CACHE_TTL_MS = 20_000`) and in-flight request deduplication (`cachedFetch` / `getCachedSnapshot` / `invalidateInventoryCache`).
  - Parallel QR/barcode resolution (`findByScanCode`) querying `inventory_tool_units` and `inventory_items` simultaneously.
  - Non-blocking Web Push triggers (`firePushAlert`) when checkout creates low stock, a return flags damage, or physical reconciliation finds discrepancies.
- **`src/lib/image-barcode.ts`**:
  - Browser-side photo decoder for iOS/Android camera photos (`decodeCodeFromPhoto`): downscales large mobile photos across `1600px` and `960px` passes, probes center crops at 0/90/180/270 deg with `jsQR` (with `attemptBoth` inversion) and `@zxing/library` (`TRY_HARDER`).
- **`src/hooks/useUsbScanner.ts`**:
  - Captures rapid HID keyboard-wedge keystrokes (`maxIntervalMs = 70ms`, `minLength = 3`) ending in `Enter` while ignoring typing in normal `<input>`, `<textarea>`, `<select>`, and `contenteditable` fields.
- **`src/lib/qr-print.ts`**:
  - Generates data URLs for multiple QR labels and opens a clean print sheet (`printMultipleQrLabels`).
- **`src/lib/format.ts`**:
  - Timezone-safe date formatting (`formatDateTime`, `formatShortDate`, `getLocalDateInputValue`) plus status badge metadata (`UNIT_STATUS_META`, `ACTION_LABEL`).
