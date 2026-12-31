import type { User } from "@supabase/supabase-js";

export type SectionId = "home" | "pitches" | "explore" | "space" | "profile";

/**
 * app: full menu. workspace: slim menu, because the project page has its own tabs.
 * public: top bar from Navbar. bare: no menu (sign-in, admin, a shared startup page).
 */
export type ShellMode = "app" | "workspace" | "public" | "bare";

export interface NavTab {
  label: string;
  to: string;
}

export interface NavSection {
  id: SectionId;
  label: string;
  to: string;
  needsAccount: boolean;
  tabs: NavTab[];
  match: RegExp;
}

export const SECTIONS: NavSection[] = [
  {
    id: "home",
    label: "Home",
    to: "/sparks",
    needsAccount: false,
    tabs: [
      { label: "For you", to: "/sparks" },
      { label: "Following", to: "/following" },
    ],
    match: /^\/(sparks|feed\/sparks|space|following|spotlight|spotlight-info)$|^\/(spark|spotlight)\/[^/]+$/,
  },
  {
    id: "pitches",
    label: "Pitches",
    to: "/pitches",
    needsAccount: false,
    tabs: [],
    match: /^\/(pitch|pitches)$/,
  },
  {
    id: "explore",
    label: "Explore",
    to: "/search",
    needsAccount: false,
    tabs: [
      { label: "Search", to: "/search" },
      { label: "Explorers", to: "/explorers" },
    ],
    match: /^\/(search|explorers|explorer\/marketplace)$|^\/(explorer|founder)\/[^/]+$|^\/explorers\/ai\/|^\/@/,
  },
  {
    id: "space",
    label: "My space",
    to: "/dashboard/founder",
    needsAccount: true,
    tabs: [
      { label: "Founder", to: "/dashboard/founder" },
      { label: "Explorer", to: "/dashboard/explorer" },
      { label: "Spotlights", to: "/dashboard" },
      { label: "Wallet", to: "/dashboard/wallet" },
      { label: "Cases", to: "/cases" },
    ],
    match: /^\/dashboard(\/|$)|^\/cases$|^\/(huddles|sprint|guarantee-claim)\//,
  },
  {
    id: "profile",
    label: "Profile",
    to: "/profile",
    needsAccount: true,
    tabs: [],
    match: /^\/profile$/,
  },
];

/** Forms that share a prefix with app pages but should stay free of the app menu. */
const PUBLIC_FORMS = /^\/(spark\/(create|new)|explorer\/(preview-feed|onboarding|register))$/;
const PUBLIC_PAGES =
  /^\/$|^\/(for-founders|for-explorers|explorer-faq|features|pricing|create-spark|join-as-explorer|unsubscribe|privacy|terms|contact|delete-account)$|^\/(onboarding|domain|blog)\//;

const clean = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path);

export function getSection(path: string): NavSection | undefined {
  const p = clean(path);
  if (PUBLIC_FORMS.test(p)) return undefined;
  return SECTIONS.find((s) => s.match.test(p));
}

export function getShellMode(path: string): ShellMode {
  const p = clean(path);
  if (PUBLIC_FORMS.test(p) || PUBLIC_PAGES.test(p)) return "public";
  if (/^\/project\/[^/]+$/.test(p)) return "workspace";
  return getSection(p) ? "app" : "bare";
}

/** The top-level pages of a section show its tabs; pages below them show a back button. */
export function isSectionRoot(section: NavSection, path: string): boolean {
  const p = clean(path);
  return (
    p === section.to ||
    section.tabs.some((t) => t.to === p) ||
    /^\/(pitch|space|feed\/sparks|spotlight|spotlight-info|explorer\/marketplace)$/.test(p)
  );
}

export function getSectionLink(section: NavSection, user: User | null): string {
  if (section.needsAccount && !user) return `/login?returnTo=${encodeURIComponent(section.to)}`;
  if (section.id === "space" && user?.user_metadata?.role === "EXPLORER") return "/dashboard/explorer";
  return section.to;
}
