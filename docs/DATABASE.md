# Supabase Database & Storage Reference

All tables, indexes, triggers, functions, and storage policies are defined in [`supabase/schema.sql`](../supabase/schema.sql) and strictly use the `inventory_*` prefix (and `inventory-photos` bucket) so existing tables in `public` (e.g. `clients`, `inventory`, `categories`, `staff`, `staff_roles`, `suppliers`) are never modified.

---

## Tables (`public.inventory_*`)

| Table | Purpose | Key Columns & Constraints |
|---|---|---|
| `inventory_categories` | Item classification (`Power Tools`, `Hand Tools`, `Consumables`, etc.) | `id` (uuid PK), `name` (unique) |
| `inventory_items` | Master catalog (parent models for `tool`, bulk stock for `consumable`) | `name`, `item_type` (`tool` \| `consumable`), `qr_code` (`INV-...`), `barcode`, `qty_available`, `qty_needs_repair`, `qty_retired`, `min_stock_threshold`, `needs_restock_manual`, `photo_url` |
| `inventory_tool_units` | Individual serialized units per physical tool | `item_id` (FK -> `inventory_items`), `unit_number`, `unit_label` (e.g. `#1`, `Grinder A`), `qr_code` (`INVU-...` unique), `barcode`, `serial_number`, `status` (`working_fine` \| `on_site` \| `needs_repair` \| `retired`), `current_assignment_id`, `UNIQUE (item_id, unit_number)` |
| `inventory_sites` | Date-labeled job sites with lifecycle status | `name`, `location`, `site_date` (date, IST default), `status` (`active` \| `inactive`), `inactive_at` (timestamptz), `UNIQUE (name, site_date)` |
| `inventory_people` | Site supervisors and site leaders | `name`, `role_type` (`supervisor` \| `leader` \| `both`), `phone` |
| `inventory_assignments` | Site checkouts & return aggregates | `item_id`, `site_id` (`ON DELETE RESTRICT`), `supervisor_id`, `leader_id`, `qty_taken`, `qty_returned_good`, `qty_returned_repair`, `qty_consumed`, `taken_at`, `returned_at`, `status` (`active` \| `partially_returned` \| `returned` \| `consumed`) |
| `inventory_assignment_units` | Per-unit condition and return date inside a tool assignment | `assignment_id`, `unit_id`, `returned_at`, `return_condition` (`working_fine` \| `needs_repair`), `photo_url`, `UNIQUE (assignment_id, unit_id)` |
| `inventory_activity_logs` | Immutable audit trail | `item_id`, `unit_id`, `assignment_id`, `action_type` (`created`, `checkout`, `return_good`, `return_repair`, `consumed`, `repaired`, `restocked`, `retired`, `stock_audit`, `updated`), `qty`, `details` (jsonb), `photo_url` |
| `inventory_audits` | Physical stock match audit headers | `audited_at`, `items_checked`, `discrepancies_found`, `notes` |
| `inventory_push_subscriptions` | Registered Web Push endpoints | `endpoint` (unique), `p256dh`, `auth`, `user_agent` |

### Migrations Applied
1. **`create_inventory_manager_schema`**: Initial creation of all 10 `inventory_*` tables, indexes, triggers, atomic RPCs, open RLS policies, seed categories, and `inventory-photos` Storage bucket.
2. **`add_site_date_and_status_to_inventory_sites`**: Added `site_date`, `status`, and `inactive_at` to `public.inventory_sites`; backfilled `site_date` in `Asia/Kolkata` timezone from `created_at`; replaced `UNIQUE (name)` with `UNIQUE (name, site_date)`; added index `idx_inventory_sites_status_date`.

---

## Atomic Postgres RPC Functions

To keep parent counts (`qty_available`, `qty_needs_repair`, `qty_retired`), unit statuses (`inventory_tool_units`), assignments (`inventory_assignments`), and logs (`inventory_activity_logs`) in lockstep under concurrent mobile requests, all state transitions run through atomic PL/pgSQL RPCs:

- **`inventory_sync_tool_counts(p_item_id)`**: Recalculates a parent tool's `qty_available`, `qty_needs_repair`, and `qty_retired` directly from `inventory_tool_units`.
- **`inventory_create_item_with_units(...)`**: Inserts a new item and, when `p_item_type = 'tool'`, automatically creates `p_initial_qty` unit rows (`#1`..`#N`) with unique `INVU-...` QR codes plus a `created` log entry.
- **`inventory_add_tool_units(p_item_id, p_qty_to_add, p_notes)`**: Appends new unit rows starting at `MAX(unit_number) + 1`, syncs parent counts, and logs `restocked`.
- **`inventory_checkout_item(...)`**: Locks item row, verifies stock (`working_fine` units for tools or `qty_available` for consumables), inserts `inventory_assignments`, updates `inventory_tool_units.status = 'on_site'` + `inventory_assignment_units` (for tools) or decrements `qty_available` (for consumables), logs `checkout`, and returns `{ assignment_id, low_stock_triggered, ... }`.
- **`inventory_consume_in_workshop(...)`**: Enforces `item_type = 'consumable'`, decrements `qty_available`, logs `consumed` with `{ site: 'Workshop', workshop: true }`, and returns `{ low_stock_triggered, ... }`.
- **`inventory_process_return(...)`**: Records tool unit return conditions (`working_fine` / `needs_repair`) or consumable returns (`qty_good` unused / `qty_consumed` used on site), updates `returned_at` and assignment `status`, syncs counts, logs events, and returns `{ repair_triggered, ... }`.
- **`inventory_update_unit_status(...)`**: Direct unit transitions (`needs_repair`, `working_fine` repaired, `retired`) with parent count sync and activity logging.
- **`inventory_restock_item(...)`**: Restocks consumables or creates additional tool units cleanly.
- **`inventory_reconcile_stock(...)`**: Applies physical stock match adjustments for consumables and warehouse tool unit statuses, creates an `inventory_audits` summary row, and returns `{ audit_id, discrepancies_found, low_stock_items, repair_items }`.

---

## Storage & RLS

- **Bucket:** `inventory-photos` (`public = true`) for item photos and damage/repair return photos.
- **Policies:** Currently configured with open policies (`allow_open_all` on all 10 `inventory_*` tables and `SELECT`/`INSERT`/`UPDATE`/`DELETE` on `storage.objects` for `inventory-photos`) matching the open-access requirement. If authentication is added later, tighten these RLS policies to authenticated roles before opening public signups.
