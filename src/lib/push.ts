import { sendNotification, setVapidDetails } from "web-push";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

let vapidConfigured = false;

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:admin@gfe-inventory.local";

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
}> {
  if (!ensureVapidConfigured()) {
    return { sent: 0, failed: 0, removed: 0, configured: false };
  }

  const supabase = getSupabaseServerClient();
  const { data: subs, error } = await supabase
    .from("inventory_push_subscriptions")
    .select("id, endpoint, p256dh, auth");

  if (error || !subs || subs.length === 0) {
    return { sent: 0, failed: 0, removed: 0, configured: true };
  }

  let sent = 0;
  let failed = 0;
  let removed = 0;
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
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(sub.id);
          removed += 1;
        } else {
          failed += 1;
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

  return { sent, failed, removed, configured: true };
}
