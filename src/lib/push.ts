import { Capacitor } from "@capacitor/core";
import { deleteDoc, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { androidPushEnabled, db } from "./firebase";

let registeredFor: string | null = null;
let currentToken: string | null = null;

/**
 * Android: ask for notification permission, register with FCM and store the
 * device token so Cloud Functions can push rent bills, payments and replies.
 * Tapping a notification opens the matching screen.
 */
export async function registerPush(userId: string) {
  if (!Capacitor.isNativePlatform() || !androidPushEnabled || registeredFor === userId) return;
  registeredFor = userId;
  const { PushNotifications } = await import("@capacitor/push-notifications");

  let perm = await PushNotifications.checkPermissions();
  if (perm.receive === "prompt") perm = await PushNotifications.requestPermissions();
  if (perm.receive !== "granted") return;

  await PushNotifications.createChannel({
    id: "bari-default", name: "Rent and requests", description: "Bills, payments, reminders and replies", importance: 4,
  }).catch(() => {});

  await PushNotifications.removeAllListeners();
  await PushNotifications.addListener("registration", async ({ value }) => {
    currentToken = value;
    await setDoc(doc(db, `users/${userId}/tokens/${value}`), { platform: "android", created_at: serverTimestamp() });
  });
  await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
    const link = (notification.data as { link?: string } | undefined)?.link;
    if (link) window.location.hash = `#${link}`;
  });
  await PushNotifications.register();
}

/** Stop pushing to this phone after sign-out. */
export async function unregisterPush(userId: string | null) {
  if (!userId || !currentToken) return;
  await deleteDoc(doc(db, `users/${userId}/tokens/${currentToken}`)).catch(() => {});
  currentToken = null;
  registeredFor = null;
}
