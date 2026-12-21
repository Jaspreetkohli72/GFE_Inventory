import type {
  ActivityActionType,
  InventoryItem,
  UnitStatus,
} from "@/types/inventory";

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  const d = dateOnly
    ? new Date(
        Number(dateOnly[1]),
        Number(dateOnly[2]) - 1,
        Number(dateOnly[3])
      )
    : new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function getLocalDateInputValue(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const UNIT_STATUS_META: Record<
  UnitStatus,
  { label: string; badgeClass: string }
> = {
  working_fine: {
    label: "Working Fine",
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
  },
  on_site: {
    label: "Out on Site",
    badgeClass:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800",
  },
  needs_repair: {
    label: "Needs Repair",
    badgeClass:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  },
  retired: {
    label: "Retired",
    badgeClass:
      "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  },
};

export const ACTION_LABEL: Record<ActivityActionType, string> = {
  created: "Item Added",
  checkout: "Taken to Site",
  return_good: "Returned (Working Fine)",
  return_repair: "Returned (Needs Repair)",
  consumed: "Used on Site",
  repaired: "Repaired",
  restocked: "Restocked",
  retired: "Retired / Scrapped",
  stock_audit: "Physical Stock Match",
  updated: "Updated",
};

export function formatLogActionLabel(
  actionType: ActivityActionType,
  details?: Record<string, unknown> | null
): string {
  if (actionType === "consumed" && details?.workshop === true) {
    return "Consumed in Workshop";
  }
  return ACTION_LABEL[actionType];
}

export function formatRestockListText(items: InventoryItem[]): string {
  const dateLabel = formatShortDate(getLocalDateInputValue());
  const lines: string[] = [
    "GFE Inventory — Restock List",
    `Date: ${dateLabel}`,
    `Total items needing restock: ${items.length}`,
    "",
  ];

  items.forEach((item, idx) => {
    const metaParts: string[] = [
      item.item_type === "tool" ? "Tool" : "Consumable",
    ];
    if (item.category?.name) metaParts.push(item.category.name);

    lines.push(`${idx + 1}. ${item.name} (${metaParts.join(" • ")})`);
    lines.push(
      `   • In Stock${item.item_type === "tool" ? " (Working Fine)" : ""}: ${item.qty_available} ${item.unit}`
    );

    if (
      item.min_stock_threshold !== null &&
      item.min_stock_threshold !== undefined
    ) {
      lines.push(
        `   • Min Threshold: ${item.min_stock_threshold} ${item.unit}`
      );
      const shortfall = item.min_stock_threshold - item.qty_available;
      if (shortfall > 0) {
        lines.push(`   • Short by: ${shortfall} ${item.unit}`);
      }
    }

    if ((item.qty_on_site || 0) > 0) {
      lines.push(`   • Out on Site: ${item.qty_on_site} ${item.unit}`);
    }
    if (item.item_type === "tool" && item.qty_needs_repair > 0) {
      lines.push(`   • Needs Repair: ${item.qty_needs_repair} ${item.unit}`);
    }
    if (item.needs_restock_manual) {
      lines.push("   • Flagged: Manual restock");
    }
    lines.push(
      `   • Code: ${item.qr_code}${item.barcode ? ` | Barcode: ${item.barcode}` : ""}`
    );
    if (item.notes?.trim()) {
      lines.push(`   • Notes: ${item.notes.trim()}`);
    }
    lines.push("");
  });

  return lines.join("\n").trim();
}
