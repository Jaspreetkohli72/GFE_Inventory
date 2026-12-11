import { sendNotification, setVapidDetails } from "web-push";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

const DEFAULT_VAPID_SUBJECT = "mailto:support@gfe-inventory.app";

function getSanitizedSubject(): string {
  const raw = (process.env.VAPID_SUBJECT || "").trim();
  if (!raw || raw.endsWith(".local") || raw.includes("@localhost")) {
    return DEFAULT_VAPID_SUBJECT;
  }
  return raw;
}

let vapidConfigured = false;

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = getSanitizedSubject();

  if (!publicKey || !privateKey) {
    return false;
  }

  setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
  return true;
}

export async function sendWebPushToAll(payload: PushPayload): Promise<{
  sent: number;
  failed: number;
  removed: number;
  configured: boolean;
  lastError?: string;
}> {
  if (!ensureVapidConfigured()) {
    return {
      sent: 0,
      failed: 0,
      removed: 0,
      configured: false,
      lastError: "Missing VAPID keys",
    };
  }

  const supabase = getSupabaseServerClient();
  const { data: subs, error } = await supabase
    .from("inventory_push_subscriptions")
    .select("id, endpoint, p256dh, auth");

  if (error || !subs || subs.length === 0) {
    return {
      sent: 0,
      failed: 0,
      removed: 0,
      configured: true,
      lastError: error ? error.message : "No subscribed devices found",
    };
  }

  let sent = 0;
  let failed = 0;
  let removed = 0;
  let lastError: string | undefined;
  const staleIds: string[] = [];

  const bodyStr = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || "/alerts",
    tag: payload.tag || "gfe-inventory-alert",
  });

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          bodyStr,
          { TTL: 86400 }
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        const bodyMsg =
          typeof err === "object" && err !== null && "body" in err
            ? String((err as { body?: string }).body || "")
            : err instanceof Error
            ? err.message
            : "Unknown push error";

        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(sub.id);
          removed += 1;
        } else {
          failed += 1;
          lastError = `HTTP ${statusCode || "?"}: ${bodyMsg}`;
        }
      }
    })
  );

  if (staleIds.length > 0) {
    await supabase
      .from("inventory_push_subscriptions")
      .delete()
      .in("id", staleIds);
  }

  return { sent, failed, removed, configured: true, lastError };
}
