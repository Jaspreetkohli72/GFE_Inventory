# GFE Inventory Manager — Implementation Plan

A **mobile-first, responsive (Mobile, Tablet & PC) Next.js (App Router)** inventory management PWA powered by **Supabase** (Postgres + Storage), **Web Push Notifications**, and **Vercel** deployment.

---

## 1. Core Requirements Summary

- **Access Model:** Open app (no authentication), ready to deploy on Vercel.
- **Responsive Mobile-First + Tablet + PC:**
  - **Mobile (`< 768px`):** Thumb-friendly bottom tab bar, large touch targets (≥ 44px), single-column cards, and slide-up bottom sheets.
  - **Tablet & PC (`>= 768px`):** Persistent left sidebar navigation, multi-column dashboard & inventory grids, responsive table/card views on desktop, centered dialogs, and keyboard-first USB scanner gun workflows.
- **Mixed Inventory:**
  - **Reusable Tools & Equipment:** Tracked with per-condition quantity buckets (`Working Fine / Available`, `Out on Site`, `Needs Repair`, `Retired/Scrapped`). Example: out of 5 grinders, 2 can be at Site A, 1 at Site B, 1 Working Fine in warehouse, and 1 Needs Repair.
  - **Consumables & Supplies:** Tracked with stock quantity, unit (`pcs`, `boxes`, `meters`, etc.), and a `min_stock_threshold`. Dropping below the threshold triggers a **Needs Restock** alert and push notification.
- **Site Tracking (No Expected Return Date):**
  - Log `taken_at`, `site`, `qty`, `site_supervisor`, and `site_leader`. Supports splitting one item across multiple sites simultaneously.
  - **No `expected_return_date`:** The actual **return date (`returned_at`)** is recorded and updated once the item is returned (defaulting to current date/time, editable on return).
- **Returns & Condition Management:** Partial or full returns splitting quantities into **Working Fine** vs. **Needs Repair** (with optional damage photo & notes), plus **Used on Site** completion for consumables. One-tap repair completion and restocking.
- **Physical Inventory Match / Reconciliation (`/reconcile`):** Dedicated page to compare system warehouse counts against actual physical stock on shelves, view live variances, scan items directly to count/jump to them, and apply stock adjustments with full audit logging.
- **Sites & People:** Pre-saved lists for **Sites**, **Site Supervisors**, and **Site Leaders** with **inline quick-add** directly inside the assignment form.
- **Field & Desktop Scanning / Media Features:**
  - **Dual QR / Barcode Scanning:**
    1. **Camera Scanner:** Phone/tablet/PC webcam QR & barcode scanning (`html5-qrcode`).
    2. **External USB Barcode / QR Reader Gun:** Keyboard-wedge (HID) global listener + auto-focused scan input field for instant plug-and-play scanning on PC or tablet.
  - Auto-generated printable **QR codes** per item + attachable manufacturer barcodes.
  - Photo uploads (phone camera or desktop file picker) for items and damage/repair reports (stored in Supabase Storage).
  - Full chronological **Activity / Movement History** log.
  - **PWA + Web Push Notifications (VAPID)** for low-stock consumables (`Needs Restock`) and repair reminders, plus an in-app **Alerts** view.

---

## 2. Tech Stack

- **Framework:** Next.js 15+ (App Router, TypeScript, Server Actions / Route Handlers)
- **Styling & UI:** Tailwind CSS + `lucide-react` icons (responsive mobile bottom nav -> desktop sidebar layout)
- **Database & Storage:** `@supabase/supabase-js` (Supabase Postgres + Supabase Storage)
- **QR / Barcodes:** `qrcode` (SVG/PNG generation for printable labels) + `html5-qrcode` (camera scanner) + custom `useUsbScanner` HID keyboard-wedge hook (external USB barcode/QR gun)
- **Push Notifications:** `web-push` (VAPID Web Push) + custom Service Worker (`public/sw.js`) + `vercel.json` Cron for daily low-stock digest checks

---

## 3. Database & Storage Design (`supabase/schema.sql`)

> **Existing Schema Compatibility:** Your existing `public` tables (`inventory`, `categories`, `staff`, `staff_roles`, `suppliers`, `projects`, `audit_logs`, etc.) will **not** be modified, and we will **not** use `staff_roles` or `suppliers` (vendors) from your existing schema. All new tables and RPCs for this app use a dedicated `inventory_` prefix to guarantee zero naming conflicts.

### Tables (`inventory_*` prefix)
1. **`inventory_categories`**
   - `id` (uuid, PK), `name` (text, unique), `created_at`
2. **`inventory_items`**
   - `id` (uuid, PK)
   - `name` (text, not null)
   - `item_type` (`'tool' | 'consumable'`, not null)
   - `category_id` (uuid, FK -> `inventory_categories.id`)
   - `unit` (text, default `'pcs'`)
   - `barcode` (text, nullable, indexed — manufacturer barcode/QR scanned via camera or USB gun)
   - `qr_code` (text, unique — auto-generated `INV-<shortid>`)
   - `qty_available` (integer, default 0, check >= 0) — Working Fine in warehouse
   - `qty_needs_repair` (integer, default 0, check >= 0)
   - `qty_retired` (integer, default 0, check >= 0)
   - `min_stock_threshold` (integer, nullable — triggers Needs Restock alert when `< threshold`)
   - `needs_restock_manual` (boolean, default false)
   - `photo_url` (text, nullable)
   - `notes` (text, nullable)
   - `created_at`, `updated_at`
3. **`inventory_sites`**
   - `id` (uuid, PK), `name` (text, unique), `location` (text, nullable), `created_at`
4. **`inventory_people`**
   - `id` (uuid, PK), `name` (text, not null), `role_type` (`'supervisor' | 'leader' | 'both'`), `phone` (text, nullable), `created_at`
5. **`inventory_assignments`**
   - `id` (uuid, PK)
   - `item_id` (uuid, FK -> `inventory_items.id`)
   - `site_id` (uuid, FK -> `inventory_sites.id`)
   - `supervisor_id` (uuid, FK -> `inventory_people.id`)
   - `leader_id` (uuid, FK -> `inventory_people.id`)
   - `qty_taken` (integer, check > 0)
   - `qty_returned_good` (integer, default 0)
   - `qty_returned_repair` (integer, default 0)
   - `qty_consumed` (integer, default 0)
   - `taken_at` (timestamptz, default now())
   - `returned_at` (timestamptz, nullable — set/updated once returned)
   - `status` (`'active' | 'partially_returned' | 'returned' | 'consumed'`)
   - `notes` (text, nullable)
   - `created_at`
6. **`inventory_activity_logs`**
   - `id` (uuid, PK)
   - `item_id` (uuid, FK -> `inventory_items.id`)
   - `assignment_id` (uuid, nullable, FK -> `inventory_assignments.id`)
   - `action_type` (`'created' | 'checkout' | 'return_good' | 'return_repair' | 'consumed' | 'repaired' | 'restocked' | 'retired' | 'stock_audit' | 'updated'`)
   - `qty` (integer, nullable)
   - `details` (jsonb — site name, supervisor, leader, return date, physical audit variance, notes, etc.)
   - `photo_url` (text, nullable — damage/repair photo)
   - `created_at`
7. **`inventory_audits`**
   - `id` (uuid, PK)
   - `audited_at` (timestamptz, default now())
   - `items_checked` (integer, default 0)
   - `discrepancies_found` (integer, default 0)
   - `notes` (text, nullable)
8. **`inventory_push_subscriptions`**
   - `id` (uuid, PK)
   - `endpoint` (text, unique)
   - `p256dh` (text)
   - `auth` (text)
   - `user_agent` (text, nullable)
   - `created_at`

### Atomic Postgres RPC Functions (`inventory_*`)
To guarantee quantity consistency across concurrent mobile/PC sessions:
- `inventory_checkout_item(...)` — validates `qty_available >= qty_taken`, decrements `qty_available`, inserts `inventory_assignments`, logs `inventory_activity_logs`, returns updated item (so caller can fire low-stock push if below threshold).
- `inventory_process_return(...)` — handles partial/full return (`qty_good`, `qty_repair`, `qty_consumed`, `returned_at`), updates `qty_available` and `qty_needs_repair`, updates assignment `status` (`partially_returned`, `returned`, or `consumed`) and `returned_at`, logs `inventory_activity_logs` (with optional damage photo).
- `inventory_repair_units(...)` — moves `qty` from `qty_needs_repair` -> `qty_available` and logs `'repaired'`.
- `inventory_restock_item(...)` — increments `qty_available`, clears `needs_restock_manual` if above threshold, logs `'restocked'`.
- `inventory_retire_units(...)` — moves `qty` from `qty_needs_repair` or `qty_available` -> `qty_retired` and logs `'retired'`.
- `inventory_reconcile_stock(...)` — applies physical inventory count adjustments (`counted_available`, `counted_repair`, `notes`), updates `inventory_items`, inserts a summary row into `inventory_audits`, and logs `'stock_audit'` entries (with previous vs. counted quantities & variance) in `inventory_activity_logs`.

### Supabase Storage
- Bucket: `inventory-photos` (public read, open upload for item thumbnails and damage/repair photos).

---

## 4. Responsive UI & Navigation (Mobile-First -> Tablet & PC)

### Adaptive Navigation Shell
- **Mobile (`< 768px`):** Sticky top header + persistent 5-tab bottom navigation bar (`Home`, `Inventory`, `Scan`, `Sites`, `Alerts`), plus quick link to **Stock Match (`/reconcile`)** from Home and Inventory.
- **Tablet & PC (`>= 768px`):** Persistent collapsible left sidebar (`Home`, `Inventory`, `Scan / USB Gun`, `Sites`, `Physical Match`, `Alerts & Logs`) + top quick-scan bar + multi-column content grid.

### Core Views
1. **Home (`/`)**
   - Summary cards: **Available**, **Out on Site**, **Needs Repair**, **Needs Restock**.
   - Quick-action buttons: **Assign to Site**, **Add New Item**, **Scan QR/Barcode**, **Physical Stock Match**.
   - Active alerts preview (low-stock consumables & items needing repair) + recent activity.
2. **Inventory (`/inventory`)**
   - Sticky search bar + filter chips: `All`, `Tools`, `Consumables`, `Working Fine`, `Needs Repair`, `Needs Restock`.
   - Category filter dropdown + Mobile Card View / PC Table-or-Grid toggle.
   - Displays thumbnail, type badge, and live counts (`Avail`, `On Site`, `Repair`), plus `+ Add Item` and `Stock Match` buttons.
3. **Scan (`/scan`)**
   - **Dual Mode UI:**
     - **USB Scanner Gun Ready (PC/Tablet):** Auto-focused input + global HID keyboard-wedge listener; simply point and pull trigger on any barcode or QR code to resolve the item immediately without touching the mouse.
     - **Camera Scanner (Mobile/Tablet/Webcam):** `html5-qrcode` live viewfinder with rear/front camera toggle.
   - Instant item quick-action panel (**Assign to Site**, **Return**, **Restock**, **Mark Repair**).
4. **Sites (`/sites`)**
   - View active checkouts grouped by **Site** or list/table filtered by **Site**, **Site Supervisor**, **Site Leader**, or **Status** (`Active` / `Returned` / `Consumed`).
   - 1-tap actions on each assignment: **Return / Check-In** (records `returned_at` date), **Mark Consumed** (consumables).
5. **Physical Stock Match (`/reconcile`)**
   - Searchable, category-filterable physical count sheet showing each item's **System Warehouse Counts** (`Available` & `Needs Repair`) alongside read-only `Out on Site` context.
   - Enter **Actual Physical Count** via touch `+`/`-` steppers, direct numeric input, or **Scan to Count / Jump** (supports both camera & USB scanner gun).
   - Live **Variance Preview** (`Match ✓`, `+X Over`, `-X Short`) before saving, optional audit notes, and a **Past Stock Audits** history list showing when physical counts were last reconciled.
   - Submitting updates stock atomically via `inventory_reconcile_stock` and triggers low-stock Web Push if any consumable drops below threshold.
6. **Alerts & Logs (`/alerts`)**
   - **Push Notification Banner/Toggle:** Enable/disable Web Push on this phone/PC + "Send Test Alert" button.
   - **Actionable Alerts:** Consumables below threshold (`Needs Restock`) and tools awaiting repair (`Needs Repair`).
   - **Activity History:** Chronological movement log filterable by action type (including `stock_audit`) or item.

### Key Sheets / Pages
- **Item Detail (`/items/[id]`):**
  - Photo + camera/file upload (`capture="environment"` on mobile, file picker on PC), auto-generated **Printable/Downloadable QR Code**, editable barcode (scannable directly via USB gun or camera), condition breakdown (`Working Fine`, `Needs Repair`, `Restock`, `Retire`), active site allocations, and item-specific movement log.
- **Assign / Checkout Form:**
  - Item selector (or prefilled by QR/USB scan), quantity stepper (capped by `qty_available`), **Site**, **Site Supervisor**, and **Site Leader** selectors with **inline "+ Add New"** modal/drawer, and `Taken Date/Time` (defaults to now). No expected return date field.
- **Return / Check-In Form:**
  - Shows remaining quantity on site + `Return Date` (defaults to now, editable); lets user split returned units between **Working Fine** and **Needs Repair** (with optional damage photo + notes), or mark **Used on Site** for consumables.

---

## 5. PWA & Web Push Notifications

- **PWA Setup:** `public/manifest.json`, mobile icons, Apple Web App meta tags (`apple-mobile-web-app-capable`) for iOS Home Screen installation.
- **Service Worker (`public/sw.js`):** Handles `push` events (displaying notification title, body, badge, and target URL) and `notificationclick` (deep-linking straight to `/alerts` or `/items/[id]`).
- **Push API Routes:**
  - `POST /api/push/subscribe` — saves device subscription to `inventory_push_subscriptions`.
  - `POST /api/push/unsubscribe` — removes subscription.
  - `POST /api/push/test` — sends a test notification to subscribed devices.
  - `GET /api/cron/alerts` — Vercel Cron endpoint (daily schedule in `vercel.json`, secured by `CRON_SECRET`) that checks any consumables still below `min_stock_threshold` and sends a daily low-stock digest push.
- **Immediate Low-Stock Trigger:** Checkout and physical stock match actions check whether a consumable just dropped below `min_stock_threshold` and dispatch a Web Push notification immediately.

---

## 6. Implementation Phases

1. **Phase 1 — Project Scaffold:** Initialize Next.js (App Router, TypeScript, Tailwind CSS) in workspace, install dependencies (`@supabase/supabase-js`, `lucide-react`, `qrcode`, `html5-qrcode`, `web-push`), configure `.env.example`, `vercel.json`, and PWA manifest/icons.
2. **Phase 2 — Database & Storage Schema:** Write `supabase/schema.sql` with `inventory_*` tables, indexes, open RLS policies, atomic `inventory_*` RPC functions, seed categories, and `inventory-photos` bucket setup (leaving existing `public` tables untouched).
3. **Phase 3 — Backend Data Layer & Push Infrastructure:** Build typed Supabase client helpers, Server Actions / API routes for inventory, checkouts, returns (updating `returned_at`), repairs, restocks, physical stock reconciliation, photo uploads, `sw.js`, and Web Push dispatch + Vercel Cron handler.
4. **Phase 4 — Responsive Mobile-First UI:** Implement adaptive mobile bottom-nav / tablet-PC sidebar shell, Home dashboard, Inventory catalog & desktop table/grid views, Add/Edit item form, Item Detail with printable QR & condition actions, Checkout & Return forms with inline Site/Supervisor/Leader quick-add, Dual Camera + USB Scanner Gun support (`useUsbScanner`), Sites tracker, Physical Stock Match (`/reconcile`), and Alerts + History view.
5. **Phase 5 — Verification & Deployment Docs:** Run TypeScript check, Next.js lint & production build, verify all flows against Supabase (once keys are provided), and document Vercel + VAPID + Supabase setup in `README.md`.

---

## Needed From You to Wire Live Database & Push
Once you approve this plan, please share (or add to `.env.local` once scaffolded):
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- *(Optional)* `SUPABASE_SERVICE_ROLE_KEY` (for server-side cron/push reads if RLS is tightened)
- *(I can generate the `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` pair for you automatically.)*
