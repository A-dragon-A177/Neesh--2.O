import { Capacitor } from "@capacitor/core";

/** The public web address. Links that people share must use it, also from inside the phone app. */
const PUBLIC_SITE = "https://neeshglobal.com";

/** True inside the Android or iPhone app. */
export const isStoreApp = () => Capacitor.isNativePlatform();

/** Start of a link that other people can open. */
export const shareOrigin = () => (isStoreApp() || typeof window === "undefined" ? PUBLIC_SITE : window.location.origin);
