import { onDocumentCreated } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { getMessaging } from "firebase-admin/messaging";
import { db } from "./lib";

/** Every in-app notification is also sent as a phone push to the user's registered devices. */
export const onNotificationCreated = onDocumentCreated("notifications/{id}", async (event) => {
  const n = event.data?.data();
  if (!n?.user_id) return;
  const tokensSnap = await db.collection(`users/${n.user_id}/tokens`).get();
  const tokens = tokensSnap.docs.map((d) => d.id);
  if (!tokens.length) return;

  const res = await getMessaging().sendEachForMulticast({
    tokens,
    notification: { title: n.title, body: n.body || undefined },
    data: { link: n.link ?? "/notifications", kind: n.kind ?? "" },
    android: { priority: "high", notification: { channelId: "bari-default", tag: n.kind ?? undefined } },
  });

  // Forget devices that uninstalled the app or rotated their token
  const stale = res.responses
    .map((r, i) => (!r.success && ["messaging/registration-token-not-registered", "messaging/invalid-registration-token"].includes(r.error?.code ?? "") ? tokens[i] : null))
    .filter((t): t is string => Boolean(t));
  await Promise.all(stale.map((t) => db.doc(`users/${n.user_id}/tokens/${t}`).delete()));
  if (res.failureCount) logger.info("push failures", { failures: res.failureCount, removed: stale.length });
});
