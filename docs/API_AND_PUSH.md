# API Routes, Service Worker & Web Push Reference

## Next.js Route Handlers (`src/app/api/`)

| Method & Path | Purpose | Request / Query | Response |
|---|---|---|---|
| `POST /api/push/subscribe` | Save or update a browser push subscription in `inventory_push_subscriptions` (`onConflict: "endpoint"`). | `{ endpoint, keys: { p256dh, auth }, userAgent? }` | `{ ok: true }` |
| `POST /api/push/unsubscribe` | Remove a browser push subscription by endpoint. | `{ endpoint }` | `{ ok: true }` |
| `POST /api/push/notify` | Broadcast a push payload to all subscribed devices. Stale `404` / `410` endpoints are pruned automatically. | `{ title, message, url?, tag? }` | `{ ok: true, sent, failed, removed, configured }` |
| `POST /api/push/test` | Send a diagnostic `"GFE Inventory — Test Alert"` notification to all subscribed devices. | None | `{ ok: true, sent, failed, removed, configured }` |
| `GET /api/cron/alerts` | Triggered daily by Vercel Cron (`08:00 UTC`). Checks `inventory_items` for low-stock consumables and units needing repair and broadcasts `"GFE Inventory Daily Summary"`. | Header `Authorization: Bearer $CRON_SECRET` (validated if `CRON_SECRET` is set and header is present) | `{ ok: true, lowStockCount, needsRepairCount, sent, ... }` |

---

## Web Push Configuration & Platform Rules

### VAPID Keys & Subject (`src/lib/push.ts`)
- Reads `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT`.
- **Important for Apple Push (`web.push.apple.com`):** Apple rejects `.local` or `localhost` VAPID subjects with `403 BadJwtToken`. Both `src/lib/push.ts` and `scripts/notify-build.mjs` sanitize `VAPID_SUBJECT` and fall back to `mailto:support@gfe-inventory.app` if unset or ending in `.local`.

### Service Worker (`public/sw.js`)
- `install` -> calls `self.skipWaiting()`
- `activate` -> calls `self.clients.claim()`
- `push` -> parses `{ title, body, url, tag }` JSON and shows OS notification using `/icon-192.png`
- `notificationclick` -> focuses an existing app window and navigates to `url` (or opens a new window)

### Vercel Daily Digest (`vercel.json`)
```json
{
  "crons": [
    {
      "path": "/api/cron/alerts",
      "schedule": "0 8 * * *"
    }
  ]
}
```

---

## Automatic Build Update Push (`scripts/notify-build.mjs`)

Wired in `package.json` as `"postbuild": "node scripts/notify-build.mjs"`:
- Automatically runs at the end of `npm run build`.
- **Execution Guard:** Only sends notifications when running in Vercel production (`VERCEL === "1"` and `VERCEL_ENV === "production"` or `VERCEL_GIT_COMMIT_REF === "main"`), or when run manually with `--force`. Local development builds safely skip sending.
- Reads all endpoints from `inventory_push_subscriptions`, sends `"GFE Inventory Updated"` (including the latest commit subject line from `VERCEL_GIT_COMMIT_MESSAGE`), prunes expired `404`/`410` subscriptions, and never fails a deployment on transient push errors.
