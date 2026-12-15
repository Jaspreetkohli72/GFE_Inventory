# User & Field Operations Guide

GFE Inventory Manager is designed to be used on a phone on-site as an installed **PWA (Web App)** as well as on tablets and desktop PCs with a mouse, keyboard, and external **USB barcode / QR reader gun**.

---

## 1. Installing as a Mobile App (PWA) & Refreshing

### iPhone / iPad (Safari)
1. Open the production HTTPS URL (e.g. `https://gfe-inventory.vercel.app`) in **Safari**.
2. Tap **Share** (`□↑`) -> **Add to Home Screen**.
3. Open **GFE Inventory** from your Home Screen. The top bar automatically adds Dynamic Island / notch padding (`env(safe-area-inset-top)`).
4. Enabling Web Push notifications on iOS 16.4+ works **only inside the installed Home Screen app**.

### Refreshing the App & Syncing New Deploys
Standalone PWAs hide the browser address bar and reload button:
- **Mobile / iPhone App:** Tap the **Refresh** circular arrow icon in the top-right header bar (next to the theme toggle).
- **Desktop Sidebar:** Click **Refresh** above the **Appearance** toggle in the bottom-left sidebar.
- Clicking **Refresh** clears the client data cache, checks the Service Worker for any new deployment, and reloads the app cleanly.

### Light / Dark / System Theme
Use the **System / Light / Dark** switcher in the mobile header or desktop sidebar footer (`Appearance`). Default is **Auto (System)** and switches automatically with your device theme.

---

## 2. Managing Tools vs. Consumables

### Adding Items (`+ Add Item`)
1. Choose **Reusable Tool / Equipment** (`tool`) or **Consumable** (`consumable`).
2. **For Reusable Tools (`tool`):**
   - Entering a quantity (e.g., `2` for `4" Grinder`) automatically creates individual tracked units (`#1`, `#2`, ...), each with its own unique `INVU-...` QR code.
   - Immediately after saving, the **Tool Units & Unique QR Codes** screen displays every unit's QR card with a **Print All Unit QRs** button.
   - Open the item detail page (`/items/[id]`) anytime and click **Edit** on any unit to rename labels (e.g. `Grinder A`, `Grinder B`), add serial numbers, or attach manufacturer barcodes.
3. **For Consumables (`consumable`):**
   - Tracks bulk quantities **In Stock** rather than individual serial units.
   - Set an optional **Low Stock Alert Threshold** (`min_stock_threshold`); whenever warehouse stock falls below this number, the item appears under **Needs Restock** and triggers a push alert.
   - Consumables are counted as **In Stock** on Inventory/Detail views and are excluded from the Dashboard **Working Fine Tools** and **Tools Out on Site** KPI cards.

---

## 3. Scanning (Camera, Photo Fallback & USB Reader Gun)

All three scanning modes work across **Scan (`/scan`)**, **Assign to Site**, **Physical Stock Match (`/reconcile`)**, and barcode fields:

1. **Live Phone / PC Camera:** Available on HTTPS deployments (Vercel) or `http://localhost:3000`. Use **Flip** to switch rear/front cameras.
2. **Snap Photo / Upload Image Fallback:** Takes or uploads a still photo and decodes QR codes and 1D barcodes directly on-device (`jsQR` + `@zxing/library`). Note: on plain HTTP LAN URLs (`http://192.168.x.x:3000`), mobile browsers block live camera streaming — use HTTPS (Vercel) for live camera or **Snap Photo** on HTTP.
3. **External USB Barcode / QR Reader Gun (PC):** Simply aim and scan anywhere on the desktop sidebar, `/scan`, `/reconcile`, or inside any scanner modal. Rapid HID keyboard-wedge scans ending in `Enter` are captured automatically.

---

## 4. Assigning Items to a Site (`Assign to Site`)

1. Clicking **Assign to Site** from the **Dashboard (`/`)** or **Sites (`/sites`)** opens the scanner first (**Scan Item to Assign**).
2. Scan a unit QR (`INVU-...`), item QR (`INV-...`), or manufacturer barcode using camera, photo, or USB gun — or tap **Pick Item Manually** to select from the dropdown.
3. Once scanned, the form automatically fills the item and (when scanning a unit QR) selects that exact tool unit (`Grinder A`, `#2`, etc.).
4. Choose an **Active Site** (only active sites appear in the assignment dropdown), optional **Site Supervisor**, **Site Leader**, **When It Was Taken**, and quantity.
   - Use **+ Add Site** (with Name, **Site Date**, Location) or **+ Add** next to Supervisor / Leader to create people/sites inline.
5. **No Expected Return Date** is asked at checkout — **Return Date & Time** is recorded when items are returned.

---

## 4b. Assigning Consumables to Workshop (`Assign to Workshop`)

Use **Assign to Workshop** (available beside **Assign to Site** on the Dashboard, Sites, Inventory, Scan, and Consumable Detail pages) when consumables are used in-house at the workshop:
1. Only **consumables** can be assigned to Workshop (scanning or picking a tool is rejected).
2. Clicking **Assign to Workshop** from the Dashboard, Sites, or Inventory header opens the scanner first (camera, photo, USB gun, or manual select).
3. Enter the quantity used, date/time, and optional notes.
4. Saving immediately deducts warehouse stock and logs **Consumed in Workshop** — no return step is needed.

---

## 5. Returning Tools & Marking Consumables Consumed

### Returning Tools
1. Click **Return** on any active site assignment (or scan the unit on `/scan`).
2. Set the **Return Date & Time**.
3. Mark each returning unit as either **Working Fine** (returns to warehouse available stock) or **Needs Repair** (flags the unit under **Needs Repair**, logs an alert/push, and lets you attach a damage photo).
   - If multiple units are checked out in one assignment, checkboxes let you return a subset while leaving the rest on site.

### Returning or Consuming Consumables
You have two fast workflows:
- **Partial Return (`Return` button):** Enter only **Returned Unused** (`0` to remaining quantity). **Used on Site (Auto)** is calculated automatically (`remaining - returned unused`). Tap **Mark All Consumed** inside the modal to set unused to `0`.
- **All Consumed (`Mark Consumed` button):** Right alongside **Return** on Dashboard, Sites, Item Detail, and Scan, tap **Mark Consumed** to log all remaining units on site as consumed in one tap.

---

## 6. Date-Labeled Sites & Active / Inactive Lifecycle (`/sites`)

Sites are labeled with a date (`site_date`) and grouped newest-date-first under **Sites & Tracking (`/sites`)**.

- **Tabs:** Switch between **Active**, **Inactive**, and **All** sites, or filter by Supervisor/Leader or search by site/date/item.
- **Edit Site Date:** Click the date pill on any site card to update its `site_date`.
- **Mark Inactive (Close Site):**
  - If the site still has tools or consumables on site, clicking **Mark Inactive** opens the **Return Site Inventory & Mark Inactive** prompt listing all open checkouts so you can record tool conditions (**Working Fine** / **Needs Repair**) and returned unused consumables before closing the site.
  - If no open items remain on site, a confirmation modal marks the site inactive directly.
- **Inactive Site Audit History:** Inactive sites stay permanently visible under **Inactive** and **All**, showing:
  - **Tools Assigned:** Every tool sent to that site, total assigned, total returned as **Working Fine** vs **Needs Repair**, plus per-unit labels.
  - **Consumables Used:** Every consumable used on that site (`used`, `taken`, `returned unused`).
  - **View Checkout Log:** Expandable chronological list of every site checkout and return timestamp.
- **Re-activating a Site:** Click **Mark Active** on any inactive site card to re-open it for new assignments.

---

## 7. Physical Stock Match (`/reconcile`)

Use **Physical Match** to verify physical warehouse stock against database records:
1. Switch between **Consumable Counts** (enter physical counted quantities and inspect live variance `+ / -`) and **Tool Unit Check** (scan `INVU-...` QRs or tap **Fine / Repair / Retired** per warehouse unit).
2. Click **Save Physical Match** to update warehouse counts, update tool unit statuses, create an audit entry in `inventory_audits`, and trigger push alerts if discrepancies reveal low stock or repairs.

---

## 8. Alerts, Push Notifications & History (`/alerts`)

- **Enable Push Alerts:** Click **Enable Push Alerts** in the top banner on `/alerts` to subscribe your device.
  - **Desktop Brave users:** Enable `brave://settings/privacy` -> *"Use Google services for push messaging"* if Brave reports `"Registration failed - push service error"`.
- **Restock & Repair Actions:** Restock low-stock consumables directly or mark repair units as **Working Fine** / **Retire** from **Needs Repair**.
- **Full Activity History:** Shows every `created`, `checkout`, `return_good`, `return_repair`, `consumed`, `repaired`, `restocked`, `retired`, `stock_audit`, and `updated` event chronologically.
