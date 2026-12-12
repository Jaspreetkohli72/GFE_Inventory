# Setup, Local Testing & Vercel Deployment

## 1. Environment Variables

Copy `.env.example` to `.env.local` for local runs, and configure the exact same variables in **Vercel Project Settings -> Environment Variables** (`Production` and `Preview`):

| Variable | Scope | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Client & Server | Your Supabase project URL (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client & Server | Supabase publishable (`sb_publishable_...`) or anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server (Optional) | Optional server-side override used by `src/lib/supabase/server.ts` and `scripts/notify-build.mjs` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Client & Server | Base64URL VAPID public key |
| `VAPID_PRIVATE_KEY` | Server Only | Base64URL VAPID private key (never commit to Git) |
| `VAPID_SUBJECT` | Server Only | Must be a valid domain email or URL, e.g. `mailto:support@gfe-inventory.app` (never `.local`) |
| `CRON_SECRET` | Server Only | Bearer secret protecting `/api/cron/alerts` |

Generate new VAPID keys anytime via:

```bash
npx web-push generate-vapid-keys
```

---

## 2. Database Initialization

1. Open Supabase **SQL Editor** for your project.
2. Run the contents of [`supabase/schema.sql`](../supabase/schema.sql).
3. Verify that all 10 `inventory_*` tables and the `inventory-photos` public storage bucket exist without altering any existing tables.

---

## 3. Running Locally (PC & Phone on LAN)

```bash
npm install
npm run lint
npm run build
npx next start -H 0.0.0.0 -p 3000
```

- Open `http://localhost:3000` on your PC.
- Open `http://<your-pc-lan-ip>:3000` on your phone (connected to the same Wi-Fi network).
- **Important HTTPS limitation on LAN:** Over plain `http://192.168.x.x:3000`, mobile browsers disable `getUserMedia` (live camera) and Web Push (`serviceWorker` + `PushManager`). Use the Vercel HTTPS deployment to test live camera scanning and iOS/Android push notifications.

---

## 4. Production Deployment on Vercel

1. Connect your GitHub repository (`main` branch) to Vercel.
2. Set the environment variables listed above in **Project Settings -> Environment Variables**.
3. Push to `main`:
   - Vercel automatically runs `npm run build` (`next build`), followed by `postbuild` (`node scripts/notify-build.mjs`), which sends an `"GFE Inventory Updated"` push notification to all subscribed devices.
4. Scheduled daily checks run automatically at `08:00 UTC` via `vercel.json` (`/api/cron/alerts`).

---

## 5. Browser & Device Troubleshooting

- **iOS Push Toggle Not Appearing:** Make sure you opened the **installed Home Screen PWA**, not a normal Safari tab.
- **Brave Desktop `"Registration failed - push service error"`:** Open `brave://settings/privacy` and enable **Use Google services for push messaging**, then reload and retry **Enable Push Alerts**.
- **Desktop USB Barcode / QR Gun Not Scanning Inside Modal:** Ensure the scanner modal is open; `AppShell.tsx` pauses global redirect while `[data-scanner-modal="true"]` is mounted so scans populate the modal instead of leaving the page.
- **Stale Installed PWA After a Deploy:** Tap the **Refresh** button in the top header (mobile) or sidebar footer (desktop) to trigger Service Worker update check and reload.
