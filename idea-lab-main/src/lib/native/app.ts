/** Phone app behaviour: back button, links that open the app, and coming back from Google or GitHub sign-in. */
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { createClient, type Provider } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { listenForNotificationTaps } from "./push";

export const APP_SCHEME = "com.neeshglobal.app";
const SIGN_IN_RETURN = `${APP_SCHEME}://auth`;
const VERIFIER_KEY = "neesh-app-sign-in";
const WEB_HOSTS = ["neeshglobal.com", "www.neeshglobal.com"];

/**
 * Sign-in uses its own client with PKCE: the phone gets a one-time code that only this app can use,
 * so another app that catches the link cannot sign in with it.
 */
const signInClient = () =>
  createClient(
    import.meta.env.VITE_SUPABASE_URL || "https://placeholder.supabase.co",
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "placeholder-anon-key",
    { auth: { flowType: "pkce", storageKey: VERIFIER_KEY, storage: localStorage, autoRefreshToken: false, detectSessionInUrl: false } },
  );

/** Google does not allow sign-in inside an app's own web view, so it opens the phone's browser. */
export async function signInInBrowser(provider: Provider) {
  const { data, error } = await signInClient().auth.signInWithOAuth({
    provider,
    options: { redirectTo: SIGN_IN_RETURN, skipBrowserRedirect: true },
  });
  if (!error && data.url) await Browser.open({ url: data.url });
  return { data, error };
}

const goTo = (path: string) => {
  window.location.href = path;
};

async function finishSignIn(url: URL) {
  Browser.close().catch(() => {});
  const code = url.searchParams.get("code");
  if (code) {
    const { data, error } = await signInClient().auth.exchangeCodeForSession(code);
    if (!error && data.session) {
      const { access_token, refresh_token } = data.session;
      const saved = await supabase.auth.setSession({ access_token, refresh_token });
      clearSignIn();
      // AuthContext now sends the person to the page they wanted.
      if (!saved.error) {
        if (!sessionStorage.getItem("post_login_redirect")) goTo("/dashboard");
        return;
      }
    }
  }
  clearSignIn();
  goTo("/login?error=signin");
}

const clearSignIn = () =>
  Object.keys(localStorage)
    .filter((k) => k.startsWith(VERIFIER_KEY))
    .forEach((k) => localStorage.removeItem(k));

/** The page inside the app for a link that opened it, or null when the link is not ours. */
export function pathFromLink(link: string): string | null {
  try {
    const url = new URL(link);
    if (url.protocol !== "https:" || !WEB_HOSTS.includes(url.hostname)) return null;
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

function openLink(link: string) {
  if (link.startsWith(SIGN_IN_RETURN)) {
    finishSignIn(new URL(link)).catch(() => goTo("/login?error=signin"));
    return;
  }
  const path = pathFromLink(link);
  if (path && path !== `${window.location.pathname}${window.location.search}`) goTo(path);
}

/** The phone's back button closes what is open first, then goes back a page, then leaves the app. */
function goBack(canGoBack: boolean) {
  const open = document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]');
  const top = open[open.length - 1];
  if (top) {
    top.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  } else if (canGoBack) {
    window.history.back();
  } else {
    App.minimizeApp();
  }
}

export async function startNativeApp() {
  App.addListener("backButton", ({ canGoBack }) => goBack(canGoBack));
  App.addListener("appUrlOpen", ({ url }) => openLink(url));
  listenForNotificationTaps((link) => {
    // A notification only ever opens a page of the app itself.
    if (/^\/(?!\/)/.test(link)) goTo(link);
  });

  // The app was closed and a link started it. Pages reload inside the app, so use each link once.
  const launch = await App.getLaunchUrl();
  if (launch?.url && sessionStorage.getItem("neesh-launch-link") !== launch.url) {
    sessionStorage.setItem("neesh-launch-link", launch.url);
    openLink(launch.url);
  }
}
