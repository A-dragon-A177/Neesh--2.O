import { PanelLeft, PanelLeftClose } from "lucide-react";
import { cn } from "@/lib/utils";
import { PROJECT_TABS } from "./projectTabs";

interface ProjectSidebarProps {
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  activeTab: string;
  setActiveTab: (tab: any) => void;
  projectTitle: string;
  badgeCount: number;
}

/** Project menu on tablet and desktop. Icons only on tablets, or when closed. */
export default function ProjectSidebar({
  sidebarCollapsed,
  setSidebarCollapsed,
  activeTab,
  setActiveTab,
  projectTitle,
  badgeCount,
}: ProjectSidebarProps) {
  const wide = (cls: string) => (sidebarCollapsed ? "" : cls);
  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-dvh w-[76px] shrink-0 flex-col border-x border-border bg-background px-3 py-4 md:flex",
        wide("lg:w-60"),
      )}
    >
      <div className={cn("mb-3 flex min-h-12 items-center justify-center gap-2", wide("lg:justify-between lg:pl-4"))}>
        {!sidebarCollapsed && <p className="line-clamp-2 hidden min-w-0 break-words text-sm font-bold leading-snug lg:block">{projectTitle}</p>}
        <button
          type="button"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          aria-label={sidebarCollapsed ? "Open project menu" : "Close project menu"}
          className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-secondary lg:flex"
        >
          {sidebarCollapsed ? <PanelLeft className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
        </button>
      </div>

      <nav aria-label="Project" className="flex flex-col gap-1 overflow-y-auto">
        {PROJECT_TABS.map(({ id, label, longLabel, icon: Icon }) => {
          const current = activeTab === id;
          const name = longLabel || label;
          const showCount = id === "audience" && badgeCount > 0;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              title={name}
              aria-label={showCount ? `${name}, ${badgeCount} new` : name}
              aria-current={current ? "page" : undefined}
              className={cn(
                "relative flex h-12 shrink-0 items-center justify-center gap-3 rounded-full text-[15px] font-semibold transition-colors",
                wide("lg:justify-start lg:px-4"),
                current ? "bg-tint text-link" : "text-foreground hover:bg-secondary/70",
              )}
            >
              <Icon className="h-6 w-6 shrink-0" aria-hidden="true" />
              {!sidebarCollapsed && <span className="hidden truncate lg:inline">{name}</span>}
              {showCount && (
                <span
                  className={cn(
                    "absolute right-0 top-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-link px-1.5 text-xs font-bold text-white",
                    wide("lg:static lg:ml-auto"),
                  )}
                >
                  {badgeCount > 9 ? "9+" : badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
