import { MessageSquare } from "lucide-react";
import { SectionTitle } from "@/components/feed/FeedParts";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Plain words for the state codes the server sends. */
const STATE_LABEL: Record<string, string> = {
  NEGOTIATING: "Agreeing terms",
  AGREED: "Terms agreed",
  SCHEDULED: "Booked",
  OPEN: "Chat open",
  CLOSED_AWAITING_NOTE: "Waiting for the note",
  NOTE_SUBMITTED: "Note sent",
  DISPUTED: "In dispute",
  COMPLETED: "Done",
};

const sentence = (code: string) => {
  const words = code.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const huddleStateLabel = (state: string) => STATE_LABEL[state] || sentence(state);
export const offerStatusLabel = (status: string) => (status === "OPEN" ? "Waiting" : sentence(status));

export const formatIst = (iso: string) =>
  `${new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST`;

/** White card with a heading, used for each step of a Huddle. */
export function HuddleCard({ title, aside, children, className }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-4 rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-6", className)}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionTitle icon={MessageSquare}>{title}</SectionTitle>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
      {children}
    </p>
  );
}

export function FieldLabel({ htmlFor, children, count }: { htmlFor: string; children: ReactNode; count?: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <label htmlFor={htmlFor} className="text-sm font-semibold">
        {children}
      </label>
      {count && <span className="text-[13px] text-muted-foreground">{count}</span>}
    </div>
  );
}

export const selectClass =
  "h-12 w-full rounded-2xl border border-input bg-card px-4 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
