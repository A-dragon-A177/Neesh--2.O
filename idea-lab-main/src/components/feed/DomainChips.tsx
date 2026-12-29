import { useState } from "react";
import { ChevronDown, Search, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import { ADVANCED_DOMAINS, BASIC_DOMAINS } from "@/lib/domains";
import { cn } from "@/lib/utils";
import { Chip, ChipRow } from "./FeedParts";

/** One row of main domains. The rest open below it. */
export function DomainChips({ value, onChange }: { value: string; onChange: (slug: string) => void }) {
  const chosenMore = ADVANCED_DOMAINS.some((d) => d.slug === value);
  const [more, setMore] = useState(false);
  const open = more || chosenMore;
  const chip = (d: { slug: string; name: string }) => (
    <Chip key={d.slug} tone="lime" selected={value === d.slug} onClick={() => onChange(d.slug)}>
      {d.name}
    </Chip>
  );
  return (
    <div className="space-y-2">
      <ChipRow label="Domain">
        {chip({ slug: "", name: "All Domains" })}
        {BASIC_DOMAINS.map(chip)}
        <button
          type="button"
          aria-expanded={open}
          onClick={() => (chosenMore ? onChange("") : setMore((m) => !m))}
          className={cn(
            "flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-4 text-sm font-bold text-link transition-colors",
            open ? "border-link bg-tint" : "border-border bg-card hover:border-link/40",
          )}
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          Advanced ({ADVANCED_DOMAINS.length})
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden="true" />
        </button>
      </ChipRow>
      {open && (
        <div role="group" aria-label="Advanced domains" className="flex flex-wrap gap-2 rounded-2xl border border-link/25 bg-tint/60 p-3">
          {ADVANCED_DOMAINS.map(chip)}
        </div>
      )}
    </div>
  );
}

export function SearchBox({ label, placeholder, value, onChange, className }: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      <Search className="absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} className="pl-11 shadow-sm" />
    </div>
  );
}
