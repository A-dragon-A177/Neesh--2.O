import { isStoreApp } from "@/lib/platform";
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu } from "lucide-react";
import { NeeshLogo } from "./NeeshLogo";
import { getShellMode } from "./shell/navConfig";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

const LINKS = [
  { label: "Sparks", to: "/sparks" },
  { label: "Spotlights", to: "/spotlight" },
  { label: "Pitches", to: "/pitches" },
  { label: "Explorers", to: "/explorers" },
  { label: "For founders", to: "/for-founders" },
  { label: "For Explorers", to: "/for-explorers" },
  ...(isStoreApp() ? [] : [{ label: "Pricing", to: "/pricing" }]),
];

/** Top bar for the public pages. App pages get their menu from AppShell. */
export default function Navbar() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);

  if (getShellMode(pathname) !== "public") return null;

  const account = user ? { label: "My space", to: "/dashboard/founder" } : { label: "Sign in", to: "/login" };

  return (
    <header className="fixed inset-x-0 top-0 z-50 bg-background text-foreground">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 md:px-6">
        <Link to="/" aria-label="Neesh home page" className="flex h-11 items-center">
          <NeeshLogo size="sm" />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {LINKS.map((l) => {
            const current = pathname === l.to;
            return (
              <Link
                key={l.to}
                to={l.to}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center rounded-full px-4 text-sm font-semibold transition-colors",
                  current ? "bg-tint text-link" : "hover:bg-secondary/70",
                )}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <Link to={account.to} className="hidden h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors hover:bg-secondary/70 sm:flex">
            {account.label}
          </Link>
          <Link
            to="/onboarding/founder"
            className="flex h-11 items-center rounded-full bg-brand px-5 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover"
          >
            Post a Spark
          </Link>

          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <button type="button" aria-label="Open menu" className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary lg:hidden">
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
            </SheetTrigger>
            <SheetContent side="bottom" aria-describedby={undefined} className="px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
              <SheetTitle className="px-3 text-left">Menu</SheetTitle>
              <nav aria-label="Menu" className="mt-3 flex flex-col">
                {[...LINKS, account].map((l) => (
                  <Link
                    key={l.to}
                    to={l.to}
                    onClick={() => setOpen(false)}
                    aria-current={pathname === l.to ? "page" : undefined}
                    className={cn(
                      "flex h-12 items-center rounded-2xl px-3 text-base font-semibold active:bg-muted",
                      pathname === l.to && "text-link",
                    )}
                  >
                    {l.label}
                  </Link>
                ))}
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
