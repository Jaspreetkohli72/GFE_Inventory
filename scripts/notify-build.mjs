import { createClient } from "@supabase/supabase-js";
import { sendNotification, setVapidDetails } from "web-push";

const DEFAULT_VAPID_SUBJECT = "mailto:support@gfe-inventory.app";

function getSanitizedSubject() {
  const raw = (process.env.VAPID_SUBJECT || "").trim();
  if (!raw || raw.endsWith(".local") || raw.includes("@localhost")) {
    return DEFAULT_VAPID_SUBJECT;
  }
  return raw;
}

async function notifyNewBuild() {
  const force = process.argv.includes("--force");
  const isVercelProd =
    process.env.VERCEL === "1" &&
    (process.env.VERCEL_ENV === "production" ||
      process.env.VERCEL_GIT_COMMIT_REF === "main");

  if (!force && !isVercelProd) {
    console.log(
      "[postbuild] Skipping build push notification outside Vercel production."
    );
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY?.trim();

  if (!supabaseUrl || !supabaseKey || !vapidPublicKey || !vapidPrivateKey) {
    console.log(
      "[postbuild] Skipping build push notification (missing Supabase or VAPID env vars)."
    );
    return;
  }

  setVapidDetails(
    getSanitizedSubject(),
    vapidPublicKey,
    vapidPrivateKey
  );

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: subs, error } = await supabase
    .from("inventory_push_subscriptions")
    .select("id, endpoint, p256dh, auth");

  if (error || !subs || subs.length === 0) {
    console.log(
      `[postbuild] No push subscriptions notified (${error ? error.message : "0 subscriptions"}).`
    );
    return;
  }

  const shortSha = (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 7);
  const rawMessage = (process.env.VERCEL_GIT_COMMIT_MESSAGE || "")
    .split("\n")[0]
    .trim();
  const commitSummary =
    rawMessage.length > 80 ? `${rawMessage.slice(0, 77)}...` : rawMessage;

  const payload = JSON.stringify({
    title: "GFE Inventory Updated",
    body: commitSummary
      ? `New update live: "${commitSummary}". Tap Refresh inside the app to update.`
      : "A new version of GFE Inventory has been deployed. Tap Refresh inside the app to update.",
    url: "/",
    tag: `gfe-app-update-${shortSha || Date.now()}`,
  });

  let sent = 0;
  const staleIds = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
          { TTL: 86400 }
        );
        sent += 1;
      } catch (err) {
        const statusCode =
          typeof err === "object" && err && "statusCode" in err
            ? Number(err.statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(sub.id);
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

  console.log(
    `[postbuild] Sent ${sent}/${subs.length} app update push notification(s) (removed ${staleIds.length} stale).`
  );
}

notifyNewBuild().catch((err) => {
  console.warn(
    "[postbuild] Push notification skipped due to error:",
    err instanceof Error ? err.message : String(err)
  );
});
