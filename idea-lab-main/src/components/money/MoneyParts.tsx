import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export const GUARANTEE_TARGET = 3;
export const GUARANTEE_TEXT =
  "If fewer than 3 Rising or Pro Explorers take part, you can claim the full price back as account credit. Claim within 13 days.";

export const usd = (dollars: number) => (Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`);

/** The server's own words when it sent some, otherwise a plain sentence. */
export const moneyError = (err: unknown, fallback: string) => {
  const message = err instanceof Error ? err.message : "";
  return !message || /status \d{3}|failed to fetch/i.test(message) ? fallback : message;
};

export interface PriceOption {
  value: number;
  title: string;
  note?: string;
}

/** Pick one amount. The chosen one is lime. Works with the arrow keys. */
export function PriceOptions({ label, options, value, onChange, className }: {
  label: string;
  options: readonly PriceOption[];
  value: number;
  onChange: (value: number) => void;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">{label}</legend>
      <div className={cn("grid grid-cols-5 gap-2", className)}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <label
              key={o.value}
              className={cn(
                "flex min-h-[52px] cursor-pointer flex-col items-center justify-center rounded-2xl border px-1 py-2 text-center transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2",
                on ? "border-brand bg-brand text-brand-foreground shadow-glow" : "border-border bg-card hover:border-link/40",
              )}
            >
              <input type="radio" name={name} checked={on} onChange={() => onChange(o.value)} className="sr-only" />
              <span className="text-lg font-extrabold leading-tight">{o.title}</span>
              {o.note && <span className="text-[13px] leading-tight">{o.note}</span>}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** What the chosen amount costs, and what it gives. */
export function PriceLine({ price, children }: { price: string; children: ReactNode }) {
  return (
    <div aria-live="polite" className="flex items-center justify-between gap-4 rounded-2xl border border-link/25 bg-tint px-4 py-3 text-foreground">
      <span className="text-3xl font-extrabold tracking-tight text-link">{price}</span>
      <span className="text-right text-sm font-semibold leading-snug">{children}</span>
    </div>
  );
}

/** Lines of a bill, with the total last. */
export function Bill({ rows, total }: { rows: [label: string, amount: string][]; total: [label: string, amount: string] }) {
  return (
    <dl className="space-y-3 text-sm">
      {rows.map(([label, amount]) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-semibold tabular-nums">{amount}</dd>
        </div>
      ))}
      <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
        <dt className="text-base font-bold">{total[0]}</dt>
        <dd className="text-2xl font-extrabold tabular-nums text-link">{total[1]}</dd>
      </div>
    </dl>
  );
}

export function GuaranteeNote({ active = true }: { active?: boolean }) {
  return (
    <div className={cn("rounded-2xl px-4 py-3", active ? "border border-link/25 bg-tint" : "border border-border bg-muted")}>
      <p className={cn("text-sm font-bold", active && "text-link")}>{active ? "Sprint guarantee included" : "Guarantee starts at 7 days"}</p>
      <p className="mt-1 text-sm leading-relaxed">{active ? GUARANTEE_TEXT : "Choose 7 days or more to be covered by the Sprint guarantee."}</p>
    </div>
  );
}
