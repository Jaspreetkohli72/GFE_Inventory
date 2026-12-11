import { NextResponse } from "next/server";
import { sendWebPushToAll } from "@/lib/push";

export async function POST() {
  try {
    const result = await sendWebPushToAll({
      title: "GFE Inventory — Test Alert",
      body: "Push notifications are active on this device for low-stock and tool repair alerts.",
      url: "/alerts",
      tag: "gfe-test-alert",
    });

    if (!result.configured) {
      return NextResponse.json(
        { error: "VAPID keys are not configured on the server." },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to send test push" },
      { status: 500 }
    );
  }
}
