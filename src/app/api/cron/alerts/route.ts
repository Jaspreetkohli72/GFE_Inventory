import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { sendWebPushToAll } from "@/lib/push";

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (cronSecret && authHeader && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = getSupabaseServerClient();
    const { data: items, error } = await supabase
      .from("inventory_items")
      .select(
        "id, name, item_type, qty_available, qty_needs_repair, min_stock_threshold, needs_restock_manual, unit"
      );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const lowStock = (items || []).filter(
      (i) =>
        i.needs_restock_manual ||
        (i.min_stock_threshold !== null &&
          i.qty_available < i.min_stock_threshold)
    );
    const needsRepair = (items || []).filter((i) => i.qty_needs_repair > 0);

    if (lowStock.length === 0 && needsRepair.length === 0) {
      return NextResponse.json({ ok: true, sent: 0, message: "No active alerts" });
    }

    const parts: string[] = [];
    if (lowStock.length > 0) {
      parts.push(
        `${lowStock.length} item${lowStock.length > 1 ? "s" : ""} need restocking (${lowStock
          .slice(0, 2)
          .map((i) => i.name)
          .join(", ")})`
      );
    }
    if (needsRepair.length > 0) {
      const totalUnits = needsRepair.reduce(
        (acc, i) => acc + i.qty_needs_repair,
        0
      );
      parts.push(`${totalUnits} tool unit${totalUnits > 1 ? "s" : ""} need repair`);
    }

    const pushResult = await sendWebPushToAll({
      title: "GFE Inventory Daily Summary",
      body: parts.join(" • "),
      url: "/alerts",
      tag: "gfe-daily-digest",
    });

    return NextResponse.json({
      ok: true,
      lowStockCount: lowStock.length,
      needsRepairCount: needsRepair.length,
      ...pushResult,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Cron check failed" },
      { status: 500 }
    );
  }
}
