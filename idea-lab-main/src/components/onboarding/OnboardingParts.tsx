import { useState, type ReactNode } from "react";
import { AlertCircle, ChevronDown, Sparkles, type LucideIcon } from "lucide-react";
import { Chip, Eyebrow } from "@/components/feed/FeedParts";
import { StepBar } from "@/components/auth/AuthParts";
import { PublicPage } from "@/components/PublicPage";
import type { DomainCatalogItem } from "@/lib/domains";
import { cn } from "@/lib/utils";

interface OnboardingPageProps {
  steps: readonly string[];
  current: number;
  icon: LucideIcon;
  label: string;
  title: string;
  accent: string;
  text: string;
  error?: string | null;
  /** Button beside the error, for example Sign in. */
  errorAction?: ReactNode;
  children: ReactNode;
}

/** One question on one card, with the steps above it. */
export function OnboardingPage({ steps, current, icon, label, title, accent, text, error, errorAction, children }: OnboardingPageProps) {
  return (
    <PublicPage narrow>
      <div className="mx-auto max-w-2xl">
        <StepBar steps={steps} current={current} className="mb-6 mt-2" />
        <section className="rounded-3xl border border-border bg-card shadow-sm">
          <header className="hero-card rounded-t-3xl border-b border-border px-5 py-6 sm:px-8">
            <Eyebrow icon={icon} boxed>
              {label}
            </Eyebrow>
            <h1 className="mt-3 text-balance text-3xl font-extrabold leading-tight tracking-tight">
              {title} <span className="text-link">{accent}</span>
            </h1>
            <p className="mt-2 text-base leading-relaxed text-muted-foreground">{text}</p>
          </header>
          <div className="space-y-6 p-5 sm:p-8">
            {children}
            {error && (
              <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-[15px] font-semibold text-destructive">
                <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">{error}</span>
                {errorAction}
              </div>
            )}
          </div>
        </section>
      </div>
    </PublicPage>
  );
}

/** Pick one field. The advanced ones open below. */
export function DomainPicker({ domains, value, onChange }: { domains: DomainCatalogItem[]; value?: string; onChange: (d: DomainCatalogItem) => void }) {
  const advanced = domains.filter((d) => d.tier === "advanced");
  const [more, setMore] = useState(false);
  const open = more || advanced.some((d) => d.slug === value);
  const chip = (d: DomainCatalogItem) => (
    <Chip key={d.slug} tone="lime" selected={value === d.slug} onClick={() => onChange(d)} title={d.subtitle}>
      {d.name}
    </Chip>
  );
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Main fields" className="flex flex-wrap gap-2">
        {domains.filter((d) => d.tier === "basic").map(chip)}
      </div>
      {advanced.length > 0 && (
        <div className="rounded-2xl border border-border">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setMore((m) => !m)}
            className="flex min-h-12 w-full items-center gap-2 rounded-2xl px-4 text-left text-[15px] font-bold text-link hover:bg-tint/50"
          >
            <Sparkles className="h-4 w-4 text-icon" aria-hidden="true" /> Advanced fields ({advanced.length})
            <ChevronDown className={cn("ml-auto h-5 w-5 transition-transform duration-200", open && "rotate-180")} aria-hidden="true" />
          </button>
          {open && (
            <div role="group" aria-label="Advanced fields" className="flex flex-wrap gap-2 px-4 pb-4">
              {advanced.map(chip)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Back on the left, the main button on the right. */
export function StepButtons({ children }: { children: ReactNode }) {
  return <div className="flex flex-col-reverse gap-3 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">{children}</div>;
}
