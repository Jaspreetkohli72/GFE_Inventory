# GFE Inventory Manager

A mobile-first, responsive (mobile, tablet & PC) Next.js App Router inventory management PWA backed by **Supabase** (Postgres + Storage) and **Web Push Notifications**.

## Features

- **Hybrid Inventory Model:**
  - **Reusable Tools:** Each physical piece gets its own unique unit label, printable QR code (`INVU-...`), optional manufacturer barcode/serial number, and individual status (`Working Fine`, `Out on Site`, `Needs Repair`, `Retired`).
  - **Consumables:** Bulk quantity tracking with `min_stock_threshold` alerts (`Needs Restock`).
- **Site Assignment & Returns:** Split tool or consumable quantities across multiple sites (`taken_at`, `site`, `qty`, `site_supervisor`, `site_leader`) with inline quick-add for Sites, Supervisors, and Leaders. Return date (`returned_at`) is recorded when items are returned, with per-unit condition check-in (`Working Fine` vs. `Needs Repair` + damage photo).
- **Dual Barcode & QR Scanning:** Phone/PC camera scanner (`html5-qrcode`) plus global external USB barcode/QR reader gun (HID keyboard-wedge) support.
- **Physical Stock Match (`/reconcile`):** Walk-through warehouse stock verification by scanning QR/barcodes or entering manual physical counts, with live variance preview and audit logs.
- **System Push Notifications (PWA + VAPID):** OS-level Notification Center alerts on iOS (16.4+ installed to Home Screen), Android, Windows, and macOS when consumables drop below threshold or tools need repair.

## Setup

1. **Database Schema (`supabase/schema.sql`):**
   - Run `supabase/schema.sql` in your Supabase SQL Editor (creates `inventory_*` tables, atomic RPCs, and the `inventory-photos` storage bucket without modifying any existing tables).
2. **Environment Variables (`.env.local`):**
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
   - `VAPID_SUBJECT`
   - `CRON_SECRET`
3. **Run Locally:**
   ```bash
   npm install
   npm run dev
   ```
4. **Deploy to Vercel:**
   - Add the same environment variables in your Vercel Project Settings.
   - `vercel.json` configures a daily `/api/cron/alerts` summary check at `08:00 UTC`.
