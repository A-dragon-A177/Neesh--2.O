import { MoreHorizontal } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { PROJECT_TABS } from "./projectTabs";

interface ProjectMobileNavProps {
  activeTab: string;
  setActiveTab: (tab: any) => void;
  badgeCount: number;
  isMoreSheetOpen: boolean;
  setIsMoreSheetOpen: (open: boolean) => void;
}

const IN_BAR = ["overview", "blog", "audience", "chatbot"];

/** Project menu on phones. Same floating bar as the rest of the app. */
export default function ProjectMobileNav({ activeTab, setActiveTab, badgeCount, isMoreSheetOpen, setIsMoreSheetOpen }: ProjectMobileNavProps) {
  const inBar = PROJECT_TABS.filter((t) => IN_BAR.includes(t.id));
  const inMore = PROJECT_TABS.filter((t) => !IN_BAR.includes(t.id));
  const item = (current: boolean) =>
    cn(
      "relative flex min-w-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-full text-[11px] font-semibold transition-colors",
      current ? "bg-tint text-link" : "text-foreground active:bg-muted",
    );

  return (
    <>
      <nav
        aria-label="Project"
        className="fixed inset-x-3 z-40 grid h-[66px] grid-cols-5 rounded-full bg-card/95 p-[5px] text-foreground shadow-lg md:hidden"
        style={{ bottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }}
      >
        {inBar.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => setActiveTab(id)} aria-current={activeTab === id ? "page" : undefined} className={item(activeTab === id)}>
            <Icon className="h-6 w-6" aria-hidden="true" />
            {label}
            {id === "audience" && badgeCount > 0 && (
              <span className="absolute right-2 top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-link px-1 text-[11px] font-bold text-white">
                {badgeCount > 9 ? "9+" : badgeCount}
                <span className="sr-only"> new</span>
              </span>
            )}
          </button>
        ))}
        <button type="button" onClick={() => setIsMoreSheetOpen(true)} aria-haspopup="dialog" className={item(inMore.some((t) => t.id === activeTab))}>
          <MoreHorizontal className="h-6 w-6" aria-hidden="true" />
          More
        </button>
      </nav>

      <Dialog open={isMoreSheetOpen} onOpenChange={setIsMoreSheetOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-sm">
          <DialogTitle className="text-xl font-bold">More</DialogTitle>
          <div className="-mx-2 grid gap-1">
            {inMore.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-current={activeTab === id ? "page" : undefined}
                onClick={() => {
                  setActiveTab(id);
                  setIsMoreSheetOpen(false);
                }}
                className={cn("flex min-h-14 items-center gap-3 rounded-2xl px-4 text-left text-base font-semibold", activeTab === id ? "bg-tint text-link" : "hover:bg-muted")}
              >
                <Icon className="h-6 w-6 shrink-0 text-icon" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
