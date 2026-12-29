import type { ReactNode } from "react";
import { AlertTriangle, type LucideIcon } from "lucide-react";
import { PageHero } from "@/components/feed/FeedParts";
import { PublicPage, panel } from "@/components/PublicPage";
import { SeoHead } from "@/components/SeoHead";

interface LegalPageProps {
  icon: LucideIcon;
  label: string;
  title: string;
  accent: string;
  text: string;
  seoTitle: string;
  path: string;
  /** Shows that the text still needs a lawyer. Remove only when the final text is in. */
  draft?: boolean;
  sections: { title: string; body: ReactNode }[];
}

export function LegalPage({ icon, label, title, accent, text, seoTitle, path, draft, sections }: LegalPageProps) {
  return (
    <PublicPage narrow>
      <SeoHead title={seoTitle} description={text} path={path} />
      <PageHero card icon={icon} label={label} title={title} accent={accent} text={text} />
      {draft && (
        <p className="flex items-center gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-[15px] font-semibold">
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" /> Draft: needs lawyer review
        </p>
      )}
      <div className={`${panel} divide-y divide-border`}>
        {sections.map((s) => (
          <section key={s.title} className="py-6 first:pt-0 last:pb-0">
            <h2 className="text-xl font-extrabold tracking-tight">{s.title}</h2>
            <div className="mt-2 space-y-3 text-base leading-relaxed text-muted-foreground">{s.body}</div>
          </section>
        ))}
      </div>
    </PublicPage>
  );
}
