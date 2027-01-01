import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, MessageCircle, Search } from "lucide-react";
import { Chip, Eyebrow, Tag } from "@/components/feed/FeedParts";
import { Button } from "@/components/ui/button";

export interface AnswerPick {
  index: number;
  id: string;
  entityType: "SPOTLIGHT" | "SPARK";
  title: string;
  url: string;
  about?: string | null;
  says: string;
  saysFrom: string;
  why: string;
  gap: string | null;
  next: string;
}

export interface SearchAnswerData {
  intro: string;
  picks: AnswerPick[];
  voices: { text: string; from: string; title: string; url: string }[];
  guide: { q: string; a: string; price?: boolean } | null;
  related: string[];
}

const kind = (t: AnswerPick["entityType"]) => (t === "SPOTLIGHT" ? "Spotlight" : "Spark");

/** The explained answer: what was found, what each page says and why it helps. */
export function SearchAnswer({ question, answer, onAsk }: { question: string; answer: SearchAnswerData; onAsk: (q: string) => void }) {
  const { intro, picks, voices, guide, related } = answer;
  return (
    <section aria-label="Answer" className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-8">
      <Eyebrow icon={BookOpen} boxed>
        Answer from Neesh
      </Eyebrow>
      <h2 className="mt-4 break-words text-2xl font-extrabold leading-snug tracking-tight">{question.charAt(0).toUpperCase() + question.slice(1)}</h2>
      {(picks.length > 0 || !guide) && <p className="mt-3 break-words text-lg leading-relaxed">{intro}</p>}

      {guide && (
        <div className="mt-4 rounded-2xl border border-link/25 bg-tint p-5">
          <h3 className="text-lg font-bold">{guide.q}</h3>
          <p className="mt-1 text-base leading-relaxed">{guide.a}</p>
          <p className="mt-2 text-sm font-medium text-muted-foreground">From the Neesh guide</p>
        </div>
      )}

      {picks.length > 0 && (
        <ol className="mt-2 divide-y divide-border">
          {picks.map((p) => (
            <li key={`${p.entityType}-${p.id}`} className="flex gap-3 py-6 last:pb-2 sm:gap-4">
              <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand text-sm font-extrabold text-brand-foreground">
                {p.index}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <h3 className="min-w-0 break-words text-xl font-extrabold leading-snug tracking-tight">{p.title}</h3>
                  <Tag tone={p.entityType === "SPOTLIGHT" ? "solid" : "blue"}>{kind(p.entityType)}</Tag>
                </div>
                {p.about && <p className="mt-2 break-words text-base leading-relaxed">{p.about}</p>}
                <blockquote className="mt-3 border-l-4 border-link/30 pl-4">
                  <p className="break-words text-base leading-relaxed">"{p.says}"</p>
                  <footer className="mt-1 text-sm text-muted-foreground">{p.saysFrom}</footer>
                </blockquote>
                <p className="mt-3 text-base leading-relaxed">
                  <strong className="font-bold">Why it may help:</strong> {p.why} {p.gap}
                </p>
                <p className="mt-1 text-base leading-relaxed text-muted-foreground">{p.next}</p>
                <Button asChild variant="outline" className="mt-3 h-11">
                  <Link to={p.url} aria-label={`Open the ${kind(p.entityType)} ${p.title}`}>
                    Open the {kind(p.entityType)}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}

      {voices.length > 0 && (
        <div className="mt-4 rounded-2xl border border-border bg-muted/40 p-5">
          <h3 className="flex items-center gap-2 text-lg font-bold">
            <MessageCircle className="h-5 w-5 text-icon" aria-hidden="true" />
            What people said about this
          </h3>
          <ul className="mt-3 space-y-3">
            {voices.map((v) => (
              <li key={v.url + v.text} className="text-base leading-relaxed">
                "{v.text}"{" "}
                <span className="text-sm text-muted-foreground">
                  {v.from} on{" "}
                  <Link to={v.url} className="font-semibold text-link underline underline-offset-2">
                    {v.title}
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {related.length > 0 && (
        <div className="mt-6">
          <h3 className="text-base font-bold">Also explore</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {related.map((r) => (
              <Chip key={r} onClick={() => onAsk(r)}>
                <Search className="h-4 w-4 text-icon" aria-hidden="true" />
                {r[0].toUpperCase() + r.slice(1)}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {picks.length > 0 && (
        <p className="mt-6 text-sm leading-relaxed text-muted-foreground">
          The quotes come straight from public Sparks and Spotlights. Founders write these pages, so check the details with them.
        </p>
      )}
    </section>
  );
}
