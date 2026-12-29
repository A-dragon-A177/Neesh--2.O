import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import apiClient from "@/lib/api";

const TOKEN_KEY = "neesh-push-token";

/**
 * Needs a Firebase project. Without its google-services.json file Android closes the app
 * when it asks for a token, so the switch stays hidden until this setting is on.
 */
export const pushAvailable = () => Capacitor.getPlatform() === "android" && import.meta.env.VITE_PUSH_ENABLED === "true";

export type PushState = "on" | "off" | "blocked";

export async function getPushState(): Promise<PushState> {
  const { receive } = await PushNotifications.checkPermissions();
  if (receive === "denied") return "blocked";
  return receive === "granted" && localStorage.getItem(TOKEN_KEY) ? "on" : "off";
}

/** Asks the person, then saves this phone on the server. */
export async function turnOnPush(): Promise<PushState> {
  const { receive } = await PushNotifications.requestPermissions();
  if (receive !== "granted") return receive === "denied" ? "blocked" : "off";

  let stop = () => {};
  const token = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The phone did not answer.")), 15000);
    const done = Promise.all([
      PushNotifications.addListener("registration", (t) => resolve(t.value)),
      PushNotifications.addListener("registrationError", (e) => reject(new Error(e.error))),
    ]);
    stop = () => {
      clearTimeout(timer);
      done.then((handles) => handles.forEach((h) => h.remove()));
    };
    done.then(() => PushNotifications.register()).catch(reject);
  }).finally(() => stop());

  await apiClient.post("/api/notifications/devices", { token, platform: Capacitor.getPlatform() });
  localStorage.setItem(TOKEN_KEY, token);
  return "on";
}

/** Also runs on sign-out, so the next person on this phone does not see your notifications. */
export async function turnOffPush(): Promise<void> {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;
  localStorage.removeItem(TOKEN_KEY);
  await apiClient.post("/api/notifications/devices/remove", { token }).catch(() => {});
  await PushNotifications.unregister().catch(() => {});
}

export function listenForNotificationTaps(open: (link: string) => void) {
  if (!pushAvailable()) return;
  PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
    if (typeof notification.data?.link === "string") open(notification.data.link);
  });
}
