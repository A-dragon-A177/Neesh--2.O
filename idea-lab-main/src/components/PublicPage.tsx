import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import Navbar from "@/components/Navbar";
import FooterSection from "@/components/sections/FooterSection";
import { cn } from "@/lib/utils";

/** Frame for the public pages: top bar, faint grid, content and footer. */
export function PublicPage({ children, narrow }: { children: ReactNode; narrow?: boolean }) {
  return (
    <div className="page-grid flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className={cn("mx-auto w-full flex-1 space-y-8 px-4 pb-20 pt-24 sm:px-6 lg:px-8", narrow ? "max-w-4xl" : "max-w-6xl")}>{children}</main>
      <FooterSection />
    </div>
  );
}

/** White card with an icon on a pale blue square. */
export function InfoCard({ icon: Icon, step, title, text, className }: { icon: LucideIcon; step?: number; title: string; text: string; className?: string }) {
  return (
    <div className={cn("rounded-3xl border border-border bg-card p-6 shadow-sm", className)}>
      <div className="flex items-center justify-between">
        <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-lg border border-link/25 bg-tint text-icon">
          <Icon className="h-5 w-5" />
        </span>
        {step && <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-sm font-extrabold text-brand-foreground">{step}</span>}
      </div>
      <h3 className="mt-4 text-lg font-extrabold leading-snug tracking-tight">{title}</h3>
      <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">{text}</p>
    </div>
  );
}

export const panel = "rounded-3xl border border-border bg-card p-6 shadow-sm sm:p-8";
