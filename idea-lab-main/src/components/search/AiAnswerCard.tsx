import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { Eyebrow } from "@/components/feed/FeedParts";

export interface AiAnswerData {
  sentences: { text: string; sources: { title: string; url: string }[] }[];
}

/** The short answer written by AI. Every sentence links to the page it comes from. Null means it is still being written. */
export function AiAnswerCard({ answer }: { answer: AiAnswerData | null }) {
  return (
    <section aria-label="Short answer" aria-busy={!answer} className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-8">
      <Eyebrow icon={Sparkles} boxed>
        Written by AI
      </Eyebrow>
      {answer ? (
        <>
          <div className="mt-4 space-y-3">
            {answer.sentences.map((s) => (
              <p key={s.text} className="break-words text-lg leading-relaxed">
                {s.text}{" "}
                {s.sources.map((p) => (
                  <Link key={p.url} to={p.url} className="mr-2 text-base font-semibold text-link underline underline-offset-2">
                    {p.title}
                  </Link>
                ))}
              </p>
            ))}
          </div>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">AI can make mistakes. Open the pages to check.</p>
        </>
      ) : (
        <div role="status" className="mt-4 min-h-24">
          <p className="text-base text-muted-foreground">Writing a short answer from the results below</p>
          <div aria-hidden="true" className="mt-3 space-y-2 motion-safe:animate-pulse">
            <div className="h-4 w-full rounded-lg bg-muted" />
            <div className="h-4 w-4/5 rounded-lg bg-muted" />
          </div>
        </div>
      )}
    </section>
  );
}
