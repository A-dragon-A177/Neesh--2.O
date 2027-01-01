import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Bot } from "lucide-react";
import { SectionTitle, Tag } from "@/components/feed/FeedParts";
import { Button } from "@/components/ui/button";
import { AI_CHARACTER_CARDS, BOARD_SIZE } from "@/content/aiCharacters/cards";
import { CharacterAvatar } from "./CharacterAvatar";

/** The AI group on the Explorers page. Kept apart from people, so nobody mistakes one for the other. */
export default function AiCharacterCards({ domainName, query }: { domainName?: string; query: string }) {
  const [all, setAll] = useState(false);
  const q = query.trim().toLowerCase();
  const shown = AI_CHARACTER_CARDS.filter(
    (c) =>
      (!domainName || c.allDomains || c.domains.includes(domainName)) &&
      (!q || [c.name, c.focus, c.inspiredBy, "ai character", ...c.domains, ...c.expertise].join(" ").toLowerCase().includes(q)),
  );
  if (!shown.length) return null;
  const visible = all || q ? shown : shown.slice(0, BOARD_SIZE);

  return (
    <section aria-labelledby="ai-characters" className="mb-8">
      <SectionTitle icon={Bot} id="ai-characters">
        AI <span className="text-link">characters</span>
      </SectionTitle>
      <p className="mb-4 mt-2 text-sm text-muted-foreground">Always free. They are not real people, and their answers do not count as Explorer feedback.</p>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map((c) => (
          <li
            key={c.slug}
            className="group relative flex flex-col rounded-3xl border border-border bg-card p-5 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-link/40 hover:shadow-md"
          >
            <div className="flex items-center gap-3">
              <CharacterAvatar name={c.name} className="h-12 w-12 text-lg" />
              <div className="min-w-0">
                <h3 className="text-base font-extrabold leading-snug tracking-tight transition-colors group-hover:text-link">
                  <Link
                    to={`/explorers/ai/${c.slug}`}
                    className="break-words after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                  >
                    {c.name}
                  </Link>
                </h3>
                <p className="text-sm font-semibold text-link">AI character</p>
              </div>
            </div>
            <p className="mt-3 flex-1 text-sm leading-relaxed text-muted-foreground">{c.inspiredBy}.</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {c.expertise.slice(0, 3).map((e) => (
                <Tag key={e} tone="blue">{e}</Tag>
              ))}
            </div>
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-4">
              <div>
                <p className="text-xs text-muted-foreground">Huddles</p>
                <p className="text-sm font-extrabold">Free</p>
              </div>
              <span
                aria-hidden="true"
                className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-bold text-background transition-colors group-hover:bg-foreground/85"
              >
                View Profile <ArrowRight className="h-4 w-4" />
              </span>
            </div>
          </li>
        ))}
      </ul>
      {visible.length < shown.length && (
        <Button variant="outline" size="lg" className="mt-4 w-full sm:w-auto" onClick={() => setAll(true)}>
          Show all {shown.length} AI characters
        </Button>
      )}
    </section>
  );
}
