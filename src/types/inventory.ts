export type ItemType = "tool" | "consumable";

export type UnitStatus = "working_fine" | "on_site" | "needs_repair" | "retired";

export type AssignmentStatus =
  | "active"
  | "partially_returned"
  | "returned"
  | "consumed";

export type PersonRoleType = "supervisor" | "leader" | "both";

export type SiteStatus = "active" | "inactive";

export type ActivityActionType =
  | "created"
  | "checkout"
  | "return_good"
  | "return_repair"
  | "consumed"
  | "repaired"
  | "restocked"
  | "retired"
  | "stock_audit"
  | "updated";

export interface InventoryCategory {
  id: string;
  name: string;
  created_at: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  item_type: ItemType;
  category_id: string | null;
  unit: string;
  barcode: string | null;
  qr_code: string;
  qty_available: number;
  qty_needs_repair: number;
  qty_retired: number;
  min_stock_threshold: number | null;
  needs_restock_manual: boolean;
  photo_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  category?: InventoryCategory | null;
  qty_on_site?: number;
  units?: InventoryToolUnit[];
}

export interface InventoryToolUnit {
  id: string;
  item_id: string;
  unit_number: number;
  unit_label: string;
  qr_code: string;
  barcode: string | null;
  serial_number: string | null;
  status: UnitStatus;
  current_assignment_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  item?: InventoryItem | null;
}

export interface InventorySite {
  id: string;
  name: string;
  location: string | null;
  site_date: string;
  status: SiteStatus;
  inactive_at: string | null;
  created_at: string;
}

export interface InventoryPerson {
  id: string;
  name: string;
  role_type: PersonRoleType;
  phone: string | null;
  created_at: string;
}

export interface InventoryAssignmentUnit {
  id: string;
  assignment_id: string;
  unit_id: string;
  returned_at: string | null;
  return_condition: "working_fine" | "needs_repair" | null;
  notes: string | null;
  photo_url: string | null;
  unit?: InventoryToolUnit | null;
}

export interface InventoryAssignment {
  id: string;
  item_id: string;
  site_id: string;
  supervisor_id: string | null;
  leader_id: string | null;
  qty_taken: number;
  qty_returned_good: number;
  qty_returned_repair: number;
  qty_consumed: number;
  taken_at: string;
  returned_at: string | null;
  status: AssignmentStatus;
  notes: string | null;
  created_at: string;
  item?: InventoryItem | null;
  site?: InventorySite | null;
  supervisor?: InventoryPerson | null;
  leader?: InventoryPerson | null;
  assignment_units?: InventoryAssignmentUnit[];
}

export interface InventoryActivityLog {
  id: string;
  item_id: string;
  unit_id: string | null;
  assignment_id: string | null;
  action_type: ActivityActionType;
  qty: number | null;
  details: Record<string, unknown>;
  photo_url: string | null;
  created_at: string;
  item?: { id: string; name: string; item_type: ItemType; unit: string } | null;
  unit?: { id: string; unit_label: string; qr_code: string } | null;
}

export interface InventoryAudit {
  id: string;
  audited_at: string;
  items_checked: number;
  discrepancies_found: number;
  notes: string | null;
}

export function isItemNeedsRestock(item: InventoryItem): boolean {
  if (item.needs_restock_manual) return true;
  if (
    item.min_stock_threshold !== null &&
    item.min_stock_threshold !== undefined &&
    item.qty_available < item.min_stock_threshold
  ) {
    return true;
  }
  return false;
}

export function getRemainingQty(assignment: InventoryAssignment): number {
  return Math.max(
    0,
    assignment.qty_taken -
      assignment.qty_returned_good -
      assignment.qty_returned_repair -
      assignment.qty_consumed
  );
}
