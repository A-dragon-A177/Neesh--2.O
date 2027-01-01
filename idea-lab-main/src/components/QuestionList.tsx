import { ChevronDown } from "lucide-react";
import type { Question } from "@/content/questions";
import { isStoreApp } from "@/lib/platform";

/** Questions that open and close. The phone apps leave out the ones about prices. */
export function QuestionList({ items }: { items: Question[] }) {
  const shown = isStoreApp() ? items.filter((f) => !f.price) : items;
  return (
    <div className="space-y-3">
      {shown.map((f, i) => (
        <details key={f.q} open={i === 0} className="group rounded-3xl border border-border bg-card shadow-sm">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-3xl px-5 py-4 text-lg font-extrabold leading-snug [&::-webkit-details-marker]:hidden">
            {f.q}
            <ChevronDown className="h-5 w-5 shrink-0 text-icon transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <p className="px-5 pb-5 text-base leading-relaxed text-muted-foreground">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
