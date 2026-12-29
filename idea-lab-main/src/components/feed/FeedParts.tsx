import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Check, type LucideIcon } from "lucide-react";
import mark from "@/assets/neesh-ai-mark.webp";
import { cn } from "@/lib/utils";

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  /** Colour when selected: black for the main choice, blue for a type, lime for a domain. */
  tone?: "black" | "blue" | "lime";
}

const CHIP_ON = {
  black: "border-foreground bg-foreground text-background",
  blue: "border-link bg-tint text-link",
  lime: "border-brand bg-brand text-brand-foreground shadow-sm",
};

/** Outlined filter chip. */
export function Chip({ selected, tone = "black", className, ...props }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        "flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-4 text-sm font-bold transition-colors",
        selected ? CHIP_ON[tone] : "border-border bg-card text-foreground/80 hover:border-link/40 hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

/** Small uppercase blue label with an icon, above a page or section title. */
export function Eyebrow({ icon: Icon, children, boxed, className }: { icon?: LucideIcon; children: ReactNode; boxed?: boolean; className?: string }) {
  return (
    <p
      className={cn(
        "inline-flex items-center gap-2 text-xs font-bold uppercase leading-snug tracking-widest text-link",
        boxed && "rounded-lg border border-link/25 bg-tint px-3 py-1.5",
        className,
      )}
    >
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      {children}
    </p>
  );
}

/** Section heading with its icon on a pale blue square. */
export function SectionTitle({ icon: Icon, id, children, className }: { icon: LucideIcon; id?: string; children: ReactNode; className?: string }) {
  return (
    <h2 id={id} className={cn("flex items-center gap-2.5 text-xl font-extrabold leading-snug tracking-tight", className)}>
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-link/25 bg-tint text-icon">
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 break-words">{children}</span>
    </h2>
  );
}

interface PageHeroProps {
  icon?: LucideIcon;
  label: string;
  /** Black part of the title. */
  title?: string;
  /** Blue part of the title. */
  accent?: string;
  text?: ReactNode;
  /** On a white and pale blue card. */
  card?: boolean;
  /** Buttons. */
  children?: ReactNode;
  className?: string;
}

/** Top of a page: label, title with blue words, a short text and the main buttons. */
export function PageHero({ icon, label, title, accent, text, card, children, className }: PageHeroProps) {
  return (
    <header
      className={cn(
        "mb-6 mt-2 flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between xl:gap-8",
        card && "hero-card rounded-3xl border border-border p-6 sm:p-8 lg:p-10",
        className,
      )}
    >
      <div className="min-w-0 max-w-2xl">
        <Eyebrow icon={icon} boxed>
          {label}
        </Eyebrow>
        <h1 className="mt-3 text-balance break-words text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
          {title} {accent && <span className="text-link">{accent}</span>}
        </h1>
        {text && <p className="mt-3 text-base leading-relaxed text-muted-foreground">{text}</p>}
      </div>
      {children && <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:flex-wrap xl:max-w-md xl:justify-end">{children}</div>}
    </header>
  );
}

export function ChipRow({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("scrollbar-hide -mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0", className)}
    >
      {children}
    </div>
  );
}

export function Tag({ children, tone = "grey", icon: Icon }: { children: ReactNode; tone?: "grey" | "blue" | "solid" | "lime"; icon?: LucideIcon }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[13px] font-semibold",
        tone === "blue" && "border-link/25 bg-tint text-link",
        tone === "solid" && "border-foreground bg-foreground text-background",
        tone === "lime" && "border-brand bg-brand-soft text-brand-foreground",
        tone === "grey" && "border-border bg-card text-foreground",
      )}
    >
      {Icon && <Icon className={cn("h-3.5 w-3.5 shrink-0", tone === "grey" && "text-icon")} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function Avatar({ name, src, className }: { name?: string | null; src?: string | null; className?: string }) {
  const letter = name?.trim()[0]?.toUpperCase() || "?";
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand text-sm font-extrabold text-brand-foreground",
        className,
      )}
    >
      {letter}
      {src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}
    </span>
  );
}

/** Progress towards the Explorers a Spark needs before it can become a Spotlight. */
export function ResponseProgress({ count, target = 5, label, icon: Icon }: { count: number; target?: number; label: string; icon?: LucideIcon }) {
  const shown = Math.min(count, target);
  return (
    <div>
      <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
        {Icon && <Icon className="h-4 w-4 text-icon" aria-hidden="true" />}
        {label}
      </p>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={target}
        aria-valuenow={shown}
        className="mt-2 h-2.5 overflow-hidden rounded-full border border-border bg-muted"
      >
        <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${(shown / target) * 100}%` }} />
      </div>
    </div>
  );
}

/** The Neesh pin on pale blue rings, for empty screens. */
export function RingArt({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("relative mx-auto h-28 w-28", className)}>
      <span className="absolute inset-0 rounded-full border border-link/15 bg-tint" />
      <span className="absolute inset-3 rounded-full bg-card/60" />
      <span className="absolute inset-6 flex items-center justify-center rounded-full border border-border bg-card shadow-sm">
        <img src={mark} alt="" width={210} height={256} className="h-9 w-auto" />
      </span>
    </div>
  );
}

/** One number with its label. */
export function Stat({ value, label, className }: { value: ReactNode; label: string; className?: string }) {
  return (
    <div className={cn("flex flex-col-reverse justify-end rounded-2xl border border-border bg-card px-4 py-3 shadow-sm", className)}>
      <dt className="text-[13px] leading-snug text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-extrabold tracking-tight text-link">{value}</dd>
    </div>
  );
}

/** Round tick used on cards you can choose. */
export function ChoiceTick({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
        on ? "border-brand bg-brand text-brand-foreground" : "border-input bg-card",
      )}
    >
      {on && <Check className="h-4 w-4" strokeWidth={3} />}
    </span>
  );
}

/** Blue outline when chosen. Use on the card or label that holds a ChoiceTick. */
export const choiceClass = (on: boolean) =>
  cn(
    "rounded-2xl border-2 bg-card transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2",
    on ? "border-link bg-tint" : "border-border hover:border-link/40",
  );

/** Empty, error and signed-out messages. */
export function Notice({ title, text, children, role }: { title: string; text?: string; children?: ReactNode; role?: "alert" }) {
  return (
    <div role={role} className="rounded-3xl border border-dashed border-link/30 bg-card px-6 py-10 text-center">
      {role !== "alert" && <RingArt className="mb-5" />}
      <h2 className="text-xl font-bold tracking-tight text-foreground">{title}</h2>
      {text && <p className="mx-auto mt-2 max-w-md text-base text-muted-foreground">{text}</p>}
      {children && <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div>}
    </div>
  );
}

export function CardSkeletons({ count = 3, label, className }: { count?: number; label: string; className?: string }) {
  return (
    <div role="status" aria-label={label} className={cn("space-y-4", className)}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="animate-pulse space-y-4 rounded-3xl bg-card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-muted" />
            <div className="h-4 w-32 rounded-lg bg-muted" />
          </div>
          <div className="h-5 w-3/4 rounded-lg bg-muted" />
          <div className="h-4 w-full rounded-lg bg-muted" />
          <div className="h-11 w-32 rounded-full bg-muted" />
        </div>
      ))}
    </div>
  );
}
