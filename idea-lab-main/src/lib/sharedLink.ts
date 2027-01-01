import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";

/** The page that a link opened, kept for this browser tab. */
const KEY = "neesh-opened-on";
const clean = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path);

/** Runs once when the site loads. A reload further into a visit keeps the first page. */
export function rememberFirstPage() {
  try {
    if (!(window.history.state?.idx > 0)) sessionStorage.setItem(KEY, clean(window.location.pathname));
  } catch {
    // Private browsing can refuse storage. Back then still works from the page history.
  }
}
rememberFirstPage();

/** True when a link opened this page, so there is nothing of Neesh behind it. */
export function openedFromLink(path: string): boolean {
  if (!(window.history.state?.idx > 0)) return true;
  try {
    return sessionStorage.getItem(KEY) === clean(path);
  } catch {
    return false;
  }
}

/** A Spark or Spotlight that people share by link. */
export const isSharedPage = (path: string) => /^\/(spark|spotlight|p)\/[^/]+$/.test(clean(path));

/** Back goes to the page before. From a shared link it goes home: the landing page, or the feed for a member. */
export function useBackHome() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user } = useAuth();
  return () => (openedFromLink(pathname) ? navigate(user ? "/sparks" : "/") : navigate(-1));
}

/** The founder's tools show only when the page is opened from their own space. A shared link never has this. */
export function useManageView() {
  const [params] = useSearchParams();
  return params.get("manage") === "1";
}
