import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { getLocalDateInputValue } from "@/lib/format";
import {
  getRemainingQty,
  type InventoryActivityLog,
  type InventoryAssignment,
  type InventoryAudit,
  type InventoryCategory,
  type InventoryItem,
  type InventoryPerson,
  type InventorySite,
  type InventoryToolUnit,
  type ItemType,
  type PersonRoleType,
  type SiteStatus,
} from "@/types/inventory";

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const CACHE_TTL_MS = 20_000;
const dataCache = new Map<string, CacheEntry<unknown>>();
const inflightMap = new Map<string, Promise<unknown>>();

export function getCachedSnapshot<T>(key: string): T | null {
  const hit = dataCache.get(key);
  return hit ? (hit.data as T) : null;
}

export function invalidateInventoryCache(prefix?: string) {
  if (!prefix) {
    dataCache.clear();
    return;
  }
  for (const key of dataCache.keys()) {
    if (key.startsWith(prefix)) {
      dataCache.delete(key);
    }
  }
}

async function cachedFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  forceRefresh = false
): Promise<T> {
  if (!forceRefresh) {
    const hit = dataCache.get(key);
    if (hit && Date.now() - hit.timestamp < CACHE_TTL_MS) {
      return hit.data as T;
    }
  }

  const existing = inflightMap.get(key);
  if (existing) {
    return existing as Promise<T>;
  }

  const promise = fetcher()
    .then((data) => {
      dataCache.set(key, { data, timestamp: Date.now() });
      return data;
    })
    .finally(() => {
      inflightMap.delete(key);
    });

  inflightMap.set(key, promise);
  return promise;
}

function firePushAlert(payload: {
  title: string;
  message: string;
  url?: string;
  tag?: string;
}) {
  // Non-blocking background dispatch so mobile UI responds immediately
  fetch("/api/push/notify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

export async function uploadInventoryPhoto(
  file: File,
  folder: "items" | "repairs" = "items"
): Promise<string> {
  const supabase = getSupabaseBrowserClient();
  const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
  const filePath = `${folder}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage
    .from("inventory-photos")
    .upload(filePath, file, {
      cacheControl: "3600",
      upsert: false,
    });

  if (error) {
    throw new Error(`Photo upload failed: ${error.message}`);
  }

  const { data } = supabase.storage
    .from("inventory-photos")
    .getPublicUrl(filePath);

  return data.publicUrl;
}

export async function fetchCategories(
  force = false
): Promise<InventoryCategory[]> {
  return cachedFetch(
    "categories",
    async () => {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("inventory_categories")
        .select("*")
        .order("name", { ascending: true });
      if (error) throw new Error(error.message);
      return data || [];
    },
    force
  );
}

export async function createCategory(name: string): Promise<InventoryCategory> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("inventory_categories")
    .insert({ name: name.trim() })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  invalidateInventoryCache("categories");
  return data;
}

export async function fetchSites(force = false): Promise<InventorySite[]> {
  return cachedFetch(
    "sites",
    async () => {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("inventory_sites")
        .select("*")
        .order("site_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("name", { ascending: true });
      if (error) throw new Error(error.message);
      return data || [];
    },
    force
  );
}

export async function createSite(
  name: string,
  location?: string,
  siteDate?: string
): Promise<InventorySite> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("inventory_sites")
    .insert({
      name: name.trim(),
      location: location?.trim() || null,
      site_date: siteDate?.trim() || getLocalDateInputValue(),
      status: "active",
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  invalidateInventoryCache("sites");
  return data;
}

export async function updateSiteDetails(
  siteId: string,
  updates: Partial<{
    name: string;
    location: string | null;
    site_date: string;
  }>
): Promise<InventorySite> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("inventory_sites")
    .update(updates)
    .eq("id", siteId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  invalidateInventoryCache("sites");
  invalidateInventoryCache("assignments");
  return data;
}

export async function setSiteStatus(
  siteId: string,
  status: SiteStatus
): Promise<InventorySite> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("inventory_sites")
    .update({
      status,
      inactive_at: status === "inactive" ? new Date().toISOString() : null,
    })
    .eq("id", siteId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  invalidateInventoryCache("sites");
  invalidateInventoryCache("assignments");
  return data;
}

export async function fetchPeople(force = false): Promise<InventoryPerson[]> {
  return cachedFetch(
    "people",
    async () => {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("inventory_people")
        .select("*")
        .order("name", { ascending: true });
      if (error) throw new Error(error.message);
      return data || [];
    },
    force
  );
}

export async function createPerson(input: {
  name: string;
  role_type: PersonRoleType;
  phone?: string;
}): Promise<InventoryPerson> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("inventory_people")
    .insert({
      name: input.name.trim(),
      role_type: input.role_type,
      phone: input.phone?.trim() || null,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  invalidateInventoryCache("people");
  return data;
}

export async function fetchInventoryItems(
  force = false
): Promise<InventoryItem[]> {
  return cachedFetch(
    "items",
    async () => {
      const supabase = getSupabaseBrowserClient();
      const [itemsRes, assignRes] = await Promise.all([
        supabase
          .from("inventory_items")
          .select("*, category:inventory_categories(*)")
          .order("name", { ascending: true }),
        supabase
          .from("inventory_assignments")
          .select(
            "item_id, qty_taken, qty_returned_good, qty_returned_repair, qty_consumed"
          )
          .in("status", ["active", "partially_returned"]),
      ]);

      if (itemsRes.error) throw new Error(itemsRes.error.message);
      if (assignRes.error) throw new Error(assignRes.error.message);

      const onSiteMap = new Map<string, number>();
      for (const row of assignRes.data || []) {
        const rem = Math.max(
          0,
          row.qty_taken -
            row.qty_returned_good -
            row.qty_returned_repair -
            row.qty_consumed
        );
        onSiteMap.set(row.item_id, (onSiteMap.get(row.item_id) || 0) + rem);
      }

      return (itemsRes.data || []).map((item) => ({
        ...item,
        qty_on_site: onSiteMap.get(item.id) || 0,
      }));
    },
    force
  );
}

export async function fetchItemDetail(
  id: string,
  force = false
): Promise<{
  item: InventoryItem;
  units: InventoryToolUnit[];
  assignments: InventoryAssignment[];
  logs: InventoryActivityLog[];
}> {
  return cachedFetch(
    `item:${id}`,
    async () => {
      const supabase = getSupabaseBrowserClient();
      const [itemRes, unitsRes, assignRes, logsRes] = await Promise.all([
        supabase
          .from("inventory_items")
          .select("*, category:inventory_categories(*)")
          .eq("id", id)
          .single(),
        supabase
          .from("inventory_tool_units")
          .select("*")
          .eq("item_id", id)
          .order("unit_number", { ascending: true }),
        supabase
          .from("inventory_assignments")
          .select(
            "*, site:inventory_sites(*), supervisor:inventory_people!supervisor_id(*), leader:inventory_people!leader_id(*), assignment_units:inventory_assignment_units(*, unit:inventory_tool_units(*))"
          )
          .eq("item_id", id)
          .order("taken_at", { ascending: false }),
        supabase
          .from("inventory_activity_logs")
          .select("*, unit:inventory_tool_units(id, unit_label, qr_code)")
          .eq("item_id", id)
          .order("created_at", { ascending: false })
          .limit(50),
      ]);

      if (itemRes.error) throw new Error(itemRes.error.message);
      if (unitsRes.error) throw new Error(unitsRes.error.message);
      if (assignRes.error) throw new Error(assignRes.error.message);
      if (logsRes.error) throw new Error(logsRes.error.message);

      const activeOnSite = (assignRes.data || [])
        .filter(
          (a) => a.status === "active" || a.status === "partially_returned"
        )
        .reduce(
          (sum, a) =>
            sum +
            Math.max(
              0,
              a.qty_taken -
                a.qty_returned_good -
                a.qty_returned_repair -
                a.qty_consumed
            ),
          0
        );

      return {
        item: { ...itemRes.data, qty_on_site: activeOnSite },
        units: unitsRes.data || [],
        assignments: assignRes.data || [],
        logs: logsRes.data || [],
      };
    },
    force
  );
}

export async function fetchAssignments(
  includeClosed = true,
  force = false
): Promise<InventoryAssignment[]> {
  const key = includeClosed ? "assignments:all" : "assignments:active";
  return cachedFetch(
    key,
    async () => {
      const supabase = getSupabaseBrowserClient();
      let query = supabase
        .from("inventory_assignments")
        .select(
          "*, item:inventory_items(*), site:inventory_sites(*), supervisor:inventory_people!supervisor_id(*), leader:inventory_people!leader_id(*), assignment_units:inventory_assignment_units(*, unit:inventory_tool_units(*))"
        )
        .order("taken_at", { ascending: false });

      if (!includeClosed) {
        query = query.in("status", ["active", "partially_returned"]);
      }

      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return data || [];
    },
    force
  );
}

export async function fetchAllUnitsWithItems(
  force = false
): Promise<InventoryToolUnit[]> {
  return cachedFetch(
    "units:all",
    async () => {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("inventory_tool_units")
        .select("*, item:inventory_items(*, category:inventory_categories(*))")
        .order("unit_number", { ascending: true });
      if (error) throw new Error(error.message);
      return data || [];
    },
    force
  );
}

export async function fetchActivityLogs(
  limit = 100,
  force = false
): Promise<InventoryActivityLog[]> {
  return cachedFetch(
    `logs:${limit}`,
    async () => {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("inventory_activity_logs")
        .select(
          "*, item:inventory_items(id, name, item_type, unit), unit:inventory_tool_units(id, unit_label, qr_code)"
        )
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(error.message);
      return data || [];
    },
    force
  );
}

export async function fetchAudits(
  limit = 20,
  force = false
): Promise<InventoryAudit[]> {
  return cachedFetch(
    `audits:${limit}`,
    async () => {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("inventory_audits")
        .select("*")
        .order("audited_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(error.message);
      return data || [];
    },
    force
  );
}

export async function createItemWithUnits(input: {
  name: string;
  item_type: ItemType;
  category_id: string | null;
  unit: string;
  barcode?: string;
  initial_qty: number;
  min_stock_threshold: number | null;
  photo_url?: string;
  notes?: string;
}): Promise<InventoryItem> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("inventory_create_item_with_units", {
    p_name: input.name,
    p_item_type: input.item_type,
    p_category_id: input.category_id || null,
    p_unit: input.unit || "pcs",
    p_barcode: input.barcode || null,
    p_initial_qty: input.initial_qty,
    p_min_stock_threshold: input.min_stock_threshold,
    p_photo_url: input.photo_url || null,
    p_notes: input.notes || null,
  });
  if (error) throw new Error(error.message);
  invalidateInventoryCache();
  return data as InventoryItem;
}

export async function deleteItem(id: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase
    .from("inventory_items")
    .delete()
    .eq("id", id);
  if (error) throw new Error(error.message);
  invalidateInventoryCache();
}

export async function updateItemDetails(
  id: string,
  updates: Partial<{
    name: string;
    category_id: string | null;
    unit: string;
    barcode: string | null;
    min_stock_threshold: number | null;
    needs_restock_manual: boolean;
    photo_url: string | null;
    notes: string | null;
  }>
): Promise<InventoryItem> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("inventory_items")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  invalidateInventoryCache();
  return data;
}

export async function updateToolUnitDetails(
  unitId: string,
  updates: Partial<{
    unit_label: string;
    barcode: string | null;
    serial_number: string | null;
    notes: string | null;
  }>
): Promise<InventoryToolUnit> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("inventory_tool_units")
    .update(updates)
    .eq("id", unitId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  invalidateInventoryCache();
  return data;
}

export async function checkoutItem(input: {
  item_id: string;
  site_id: string;
  supervisor_id?: string | null;
  leader_id?: string | null;
  qty: number;
  unit_ids?: string[];
  taken_at?: string;
  notes?: string;
}) {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("inventory_checkout_item", {
    p_item_id: input.item_id,
    p_site_id: input.site_id,
    p_supervisor_id: input.supervisor_id || null,
    p_leader_id: input.leader_id || null,
    p_qty: input.qty,
    p_unit_ids:
      input.unit_ids && input.unit_ids.length > 0 ? input.unit_ids : null,
    p_taken_at: input.taken_at || new Date().toISOString(),
    p_notes: input.notes || null,
  });

  if (error) throw new Error(error.message);
  invalidateInventoryCache();

  if (data?.low_stock_triggered) {
    firePushAlert({
      title: `Low Stock: ${data.item_name}`,
      message: `Only ${data.qty_available} ${data.unit} left (threshold: ${data.min_stock_threshold} ${data.unit}). Needs restock.`,
      url: `/items/${data.item_id}`,
      tag: `low-stock-${data.item_id}`,
    });
  }

  return data;
}

export async function consumeInWorkshop(input: {
  item_id: string;
  qty: number;
  taken_at?: string;
  notes?: string;
}) {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("inventory_consume_in_workshop", {
    p_item_id: input.item_id,
    p_qty: input.qty,
    p_taken_at: input.taken_at || new Date().toISOString(),
    p_notes: input.notes || null,
  });

  if (error) throw new Error(error.message);
  invalidateInventoryCache();

  if (data?.low_stock_triggered) {
    firePushAlert({
      title: `Low Stock: ${data.item_name}`,
      message: `Only ${data.qty_available} ${data.unit} left after Workshop use (threshold: ${data.min_stock_threshold} ${data.unit}). Needs restock.`,
      url: `/items/${data.item_id}`,
      tag: `low-stock-${data.item_id}`,
    });
  }

  return data;
}

export async function processReturn(input: {
  assignment_id: string;
  returned_at?: string;
  unit_returns?: Array<{
    unit_id: string;
    condition: "working_fine" | "needs_repair";
    notes?: string;
  }>;
  qty_good?: number;
  qty_repair?: number;
  qty_consumed?: number;
  photo_url?: string | null;
  notes?: string;
}) {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("inventory_process_return", {
    p_assignment_id: input.assignment_id,
    p_returned_at: input.returned_at || new Date().toISOString(),
    p_unit_returns: input.unit_returns || [],
    p_qty_good: input.qty_good || 0,
    p_qty_repair: input.qty_repair || 0,
    p_qty_consumed: input.qty_consumed || 0,
    p_photo_url: input.photo_url || null,
    p_notes: input.notes || null,
  });

  if (error) throw new Error(error.message);
  invalidateInventoryCache();

  if (data?.repair_triggered) {
    firePushAlert({
      title: `Needs Repair: ${data.item_name}`,
      message: `${data.returned_repair} unit(s) returned damaged and marked Needs Repair.`,
      url: `/items/${data.item_id}`,
      tag: `repair-${data.item_id}`,
    });
  }

  return data;
}

export async function markConsumableAllUsed(
  assignment: InventoryAssignment
) {
  const remaining = getRemainingQty(assignment);
  if (remaining <= 0) return null;
  return processReturn({
    assignment_id: assignment.id,
    returned_at: new Date().toISOString(),
    qty_good: 0,
    qty_consumed: remaining,
    notes: "Marked fully consumed on site",
  });
}

export async function updateUnitStatus(input: {
  unit_id: string;
  new_status: "working_fine" | "needs_repair" | "retired";
  notes?: string;
  photo_url?: string | null;
}) {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("inventory_update_unit_status", {
    p_unit_id: input.unit_id,
    p_new_status: input.new_status,
    p_notes: input.notes || null,
    p_photo_url: input.photo_url || null,
  });

  if (error) throw new Error(error.message);
  invalidateInventoryCache();

  if (data?.repair_triggered) {
    firePushAlert({
      title: `Needs Repair: ${data.item_name}`,
      message: `Unit ${data.unit_label} was marked as Needs Repair.`,
      url: `/items/${data.item_id}`,
      tag: `repair-unit-${data.unit_id}`,
    });
  }

  return data;
}

export async function restockItem(input: {
  item_id: string;
  qty: number;
  notes?: string;
}) {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("inventory_restock_item", {
    p_item_id: input.item_id,
    p_qty: input.qty,
    p_notes: input.notes || null,
  });
  if (error) throw new Error(error.message);
  invalidateInventoryCache();
  return data;
}

export async function reconcileStock(input: {
  audit_notes?: string;
  consumable_counts: Array<{
    item_id: string;
    counted_available: number;
    notes?: string;
  }>;
  unit_updates: Array<{
    unit_id: string;
    new_status: "working_fine" | "needs_repair" | "retired";
    notes?: string;
  }>;
  items_checked: number;
}) {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("inventory_reconcile_stock", {
    p_audit_notes: input.audit_notes || null,
    p_consumable_counts: input.consumable_counts,
    p_unit_updates: input.unit_updates,
    p_items_checked: input.items_checked,
  });
  if (error) throw new Error(error.message);
  invalidateInventoryCache();

  if (Array.isArray(data?.low_stock_items) && data.low_stock_items.length > 0) {
    const names = data.low_stock_items
      .slice(0, 3)
      .map((x: { name: string }) => x.name)
      .join(", ");
    firePushAlert({
      title: "Stock Match: Low Stock Detected",
      message: `${data.low_stock_items.length} item(s) below threshold after count (${names}).`,
      url: "/alerts",
      tag: "audit-low-stock",
    });
  }

  if (Array.isArray(data?.repair_items) && data.repair_items.length > 0) {
    firePushAlert({
      title: "Stock Match: Tools Need Repair",
      message: `${data.repair_items.length} tool unit(s) flagged Needs Repair during physical count.`,
      url: "/alerts",
      tag: "audit-repair",
    });
  }

  return data;
}

export interface ScanLookupResult {
  kind: "unit" | "item";
  item: InventoryItem;
  unit?: InventoryToolUnit;
}

export async function findByScanCode(
  rawCode: string
): Promise<ScanLookupResult | null> {
  const code = rawCode.trim();
  if (!code) return null;

  const supabase = getSupabaseBrowserClient();
  const quoted = `"${code.replace(/"/g, '\\"')}"`;

  // Run both lookups in parallel for minimal latency
  const [unitRes, itemRes] = await Promise.all([
    supabase
      .from("inventory_tool_units")
      .select("*, item:inventory_items(*, category:inventory_categories(*))")
      .or(`qr_code.eq.${quoted},barcode.eq.${quoted},serial_number.eq.${quoted}`)
      .limit(1)
      .maybeSingle(),
    supabase
      .from("inventory_items")
      .select("*, category:inventory_categories(*)")
      .or(`qr_code.eq.${quoted},barcode.eq.${quoted}`)
      .limit(1)
      .maybeSingle(),
  ]);

  if (unitRes.data && unitRes.data.item) {
    return {
      kind: "unit",
      item: unitRes.data.item as InventoryItem,
      unit: unitRes.data as InventoryToolUnit,
    };
  }

  if (itemRes.data) {
    return {
      kind: "item",
      item: itemRes.data as InventoryItem,
    };
  }

  return null;
}
