# GFE Inventory Manager

A mobile-first, responsive (**Mobile PWA, Tablet & Desktop**) Next.js 16 App Router inventory management system powered by **Supabase** (Postgres + Storage) and **VAPID Web Push Notifications**.

## Documentation Index

| Document | Audience | Covers |
|---|---|---|
| **[User & Field Guide](docs/USER_GUIDE.md)** | Field & Warehouse Team | PWA install, Refresh button, light/dark mode, scanning (camera, photo upload, USB gun), per-unit tool QRs, date-labeled sites, Active/Inactive site closing, consumable returns, **Mark Consumed**, and **Physical Stock Match**. |
| **[Architecture & UI Guide](docs/ARCHITECTURE.md)** | Developers | App Router pages, UI components, responsive `AppShell`, client SWR cache (`inventory-api.ts`), barcode decoding pipeline, and USB HID keyboard-wedge hook. |
| **[Database Schema & RPCs](docs/DATABASE.md)** | Developers / DBAs | `supabase/schema.sql`, all 10 `inventory_*` tables, constraints, indexes, atomic Postgres RPCs, Storage bucket setup, and ERP table isolation guarantees. |
| **[API Routes & Web Push](docs/API_AND_PUSH.md)** | Developers | Push subscription/notify/test/cron endpoints, `public/sw.js`, VAPID Apple Push requirements, `vercel.json` cron digest, and `scripts/notify-build.mjs` build-update pushes. |
| **[Setup & Deployment](docs/DEPLOYMENT.md)** | Operators / DevOps | Environment variables, Supabase setup, local LAN testing, Vercel deployment, and browser troubleshooting. |

## Core Capabilities

- **Hybrid Tool & Consumable Tracking:**
  - **Reusable Tools:** Serialized per-unit records (`#1`, `#2`, or custom labels like `Grinder A` / `Grinder B`), each with its own printable `INVU-...` QR code and status (`Working Fine`, `Out on Site`, `Needs Repair`, `Retired`).
  - **Consumables:** Bulk stock quantities (`In Stock`), low-stock thresholds (`Needs Restock`), auto-calculated site consumption (`Used on Site (Auto)`), one-tap **Mark Consumed**, and **Assign to Workshop** (direct workshop consumption with no return).
- **Scanner-First Site Checkouts:** Clicking **Assign to Site** opens the QR/Barcode scanner first (supporting phone live camera, photo upload, or external USB reader gun) and automatically pre-fills the scanned item and exact unit.
- **Date-Labeled Site Lifecycle (`/sites`):** Sites carry a `site_date`, `Active` / `Inactive` status, and a return-before-closing prompt when marking a site inactive. Inactive sites remain permanently visible with complete tool return condition breakdowns and consumable usage totals.
- **Warehouse Physical Match (`/reconcile`):** Audit physical warehouse stock via scanner or manual counts with real-time discrepancy summaries.
- **OS Push Notifications:** Instant alerts for low-stock consumables, broken tools needing repair, daily digest checks, and automatic `postbuild` app-update notifications when deploying to Vercel.

## Quick Start

```bash
npm install
npm run lint
npm run dev
```

For production build & local LAN server:

```bash
npm run build
npx next start -H 0.0.0.0 -p 3000
```

See [Setup & Deployment](docs/DEPLOYMENT.md) for environment variables and Supabase SQL configuration.
