import { NextRequest, NextResponse } from "next/server";
import { sendWebPushToAll } from "@/lib/push";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { title, message, url, tag } = body as {
      title?: string;
      message?: string;
      url?: string;
      tag?: string;
    };

    if (!title || !message) {
      return NextResponse.json(
        { error: "Title and message are required" },
        { status: 400 }
      );
    }

    const result = await sendWebPushToAll({
      title,
      body: message,
      url: url || "/alerts",
      tag: tag || "gfe-inventory-alert",
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Notification failed" },
      { status: 500 }
    );
  }
}
