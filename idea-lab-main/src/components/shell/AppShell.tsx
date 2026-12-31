import { useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronLeft, Plus } from "lucide-react";
import { NeeshLogo } from "@/components/NeeshLogo";
import { NotificationBell } from "@/components/NotificationBell";
import { useAuth } from "@/hooks/useAuth";
import { isStoreApp } from "@/lib/platform";
import { isSharedPage, openedFromLink, useBackHome } from "@/lib/sharedLink";
import { cn } from "@/lib/utils";
import { NavIcon } from "./NavIcon";
import { SECTIONS, getSection, getSectionLink, getShellMode, isSectionRoot, type NavSection } from "./navConfig";

const POST_SPARK = "/onboarding/founder";

/** Tablet and desktop menu. `slim` keeps it to icons at every width. */
function SideNav({ active, slim }: { active?: NavSection; slim: boolean }) {
  const { user } = useAuth();
  const wide = (cls: string) => (slim ? "" : cls);

  return (
    <aside
      className={cn(
        "fixed inset-y-0 left-0 z-40 hidden w-[var(--rail-w)] flex-col bg-background text-foreground px-3 py-6 md:flex",
        wide("lg:w-[var(--sidebar-w)]"),
      )}
    >
      <Link to="/" aria-label="Neesh home page" className={cn("mb-5 flex h-14 items-center justify-center rounded-full", wide("lg:justify-start lg:px-4"))}>
        <span className={wide("lg:hidden")} aria-hidden="true">
          <NeeshLogo size="md" showText={false} />
        </span>
        {!slim && <NeeshLogo size="md" className="hidden lg:flex" />}
      </Link>

      <nav aria-label="Main" className="flex flex-col gap-1">
        {SECTIONS.map((s) => {
          const current = active?.id === s.id;
          return (
            <Link
              key={s.id}
              to={getSectionLink(s, user)}
              title={s.label}
              aria-label={s.label}
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex h-12 items-center justify-center gap-3 rounded-full text-[15px] font-semibold transition-colors",
                wide("lg:justify-start lg:px-4"),
                current ? "bg-tint text-link" : "text-foreground hover:bg-secondary/70",
              )}
            >
              <NavIcon id={s.id} />
              {!slim && <span className="hidden lg:inline">{s.label}</span>}
            </Link>
          );
        })}
      </nav>

      <Link
        to={POST_SPARK}
        aria-label="Post a Spark"
        title="Post a Spark"
        className={cn(
          "mt-5 flex h-12 items-center justify-center gap-2 self-center rounded-full bg-brand text-[15px] font-semibold text-brand-foreground transition-colors hover:bg-brand-hover w-12",
          wide("lg:w-full"),
        )}
      >
        <Plus className="h-5 w-5" aria-hidden="true" />
        {!slim && <span className="hidden lg:inline">Post a Spark</span>}
      </Link>

      {!slim && (
        <div className="mt-auto hidden flex-col gap-1 px-4 text-sm lg:flex">
          {!user && (
            <Link to="/login" className="py-2 font-semibold text-link hover:underline">
              Sign in
            </Link>
          )}
          {!isStoreApp() && (
            <Link to="/pricing" className="py-2 text-muted-foreground hover:text-foreground">
              Pricing
            </Link>
          )}
        </div>
      )}
    </aside>
  );
}

function BottomNav({ active }: { active?: NavSection }) {
  const { user } = useAuth();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-3 z-40 grid h-[66px] grid-cols-5 rounded-full bg-card/95 p-[5px] text-foreground shadow-lg md:hidden"
      style={{ bottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }}
    >
      {SECTIONS.map((s) => {
        const current = active?.id === s.id;
        return (
          <Link
            key={s.id}
            to={getSectionLink(s, user)}
            aria-current={current ? "page" : undefined}
            className={cn(
              "flex min-w-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-full text-[11px] font-semibold transition-colors",
              current ? "bg-tint text-link" : "text-foreground active:bg-muted",
            )}
          >
            <NavIcon id={s.id} />
            {s.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** `alone`: a visitor opened a shared link, so only the way back shows. */
function TopBar({ section, path, alone }: { section: NavSection; path: string; alone: boolean }) {
  const navigate = useNavigate();
  const backHome = useBackHome();
  const { key } = useLocation();
  const tabsRef = useRef<HTMLElement>(null);
  const root = isSectionRoot(section, path);

  // Keep the open tab in sight when the row scrolls sideways on a phone.
  useEffect(() => {
    const row = tabsRef.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !tab) return;
    const show = () => {
      row.scrollLeft = tab.offsetLeft - row.offsetLeft - 16;
    };
    show();
    // The row gets narrower when the bell appears after sign-in loads.
    if (typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(show);
    watcher.observe(row);
    watcher.observe(tab);
    return () => watcher.disconnect();
  }, [path]);

  return (
    <header className="sticky top-0 z-30 bg-background text-foreground">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
        {!root ? (
          <button
            type="button"
            onClick={() => (isSharedPage(path) ? backHome() : key === "default" ? navigate(section.to) : navigate(-1))}
            className="flex h-11 items-center gap-1 rounded-full bg-secondary pl-3 pr-5 text-sm font-semibold transition-colors hover:bg-secondary/70"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" /> Back
          </button>
        ) : section.tabs.length > 0 ? (
          <nav ref={tabsRef} aria-label={section.label} className="scrollbar-hide flex min-w-0 flex-1 gap-2 overflow-x-auto py-1">
            {section.tabs.map((t) => {
              const current = path === t.to || (t.to === section.to && !section.tabs.some((x) => x.to === path));
              return (
                <Link
                  key={t.to}
                  to={t.to}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "flex h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition-colors",
                    current ? "bg-foreground text-background" : "bg-card text-foreground hover:bg-secondary",
                  )}
                >
                  {t.label}
                </Link>
              );
            })}
          </nav>
        ) : (
          <p className="text-xl font-bold tracking-tight">{section.label}</p>
        )}

        <div className={cn("ml-auto flex shrink-0 items-center gap-2", alone && "hidden")}>
          <NotificationBell />
          <Link
            to={POST_SPARK}
            aria-label="Post a Spark"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-brand text-brand-foreground active:bg-brand-hover md:hidden"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}

/** Puts the same menu around every signed-in and browsing page. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const mode = getShellMode(path);
  const section = getSection(path);

  // One wrapper in every mode, so moving between pages never remounts the routes.
  const app = mode === "app";
  const workspace = mode === "workspace";
  const reel = section?.id === "pitches";
  // A shared Spark shows that Spark only. Members keep their menu.
  const alone = !user && isSharedPage(path) && openedFromLink(path);

  return (
    <>
      {(app || workspace) && (
        <a
          href="#app-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-foreground focus:px-5 focus:py-3 focus:text-background"
        >
          Skip to content
        </a>
      )}
      {((app && !alone) || workspace) && <SideNav active={workspace ? SECTIONS.find((s) => s.id === "space") : section} slim={workspace} />}
      <div
        id="app-content"
        tabIndex={-1}
        // Without the menu, buttons fixed above it move down to the edge.
        style={alone ? ({ "--bottom-nav-h": "16px", "--rail-w": "0px" } as React.CSSProperties) : undefined}
        className={cn(
          "outline-none",
          ((app && !alone) || workspace) && "md:pl-[var(--rail-w)]",
          app && !alone && "lg:pl-[var(--sidebar-w)] pb-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom,0px))] md:pb-0",
        )}
      >
        {app && section && !reel && <TopBar section={section} path={path} alone={alone} />}
        {children}
      </div>
      {app && !alone && <BottomNav active={section} />}
    </>
  );
}
