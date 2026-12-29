import { useState } from "react";
import { Clapperboard, Lightbulb, MessageSquare, Route, Search, Sparkles, Users } from "lucide-react";
import { Chip, Eyebrow } from "@/components/feed/FeedParts";
import { InfoCard } from "@/components/PublicPage";
import { HOW_IT_WORKS } from "@/content/landing";
import { cn } from "@/lib/utils";

const FOUNDER_ICONS = [Lightbulb, Users, Clapperboard, MessageSquare];
const EXPLORER_ICONS = [Search, Sparkles, Clapperboard, Users];

export default function HowItWorksV19Section() {
  const [tab, setTab] = useState<"founder" | "explorer">("founder");
  const lists = [
    { name: "founder", steps: HOW_IT_WORKS.founder, icons: FOUNDER_ICONS },
    { name: "explorer", steps: HOW_IT_WORKS.explorer, icons: EXPLORER_ICONS },
  ];

  return (
    <section className="border-y border-border bg-card px-4 py-16 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <Eyebrow icon={Route} boxed>
              How it works
            </Eyebrow>
            <h2 className="mt-3 text-balance text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
              {HOW_IT_WORKS.title[0]}
              <span className="text-link">{HOW_IT_WORKS.title[1]}</span>
              {HOW_IT_WORKS.title[2]}
            </h2>
          </div>
          <div role="group" aria-label="Show the steps for" className="flex gap-2">
            <Chip selected={tab === "founder"} onClick={() => setTab("founder")}>
              For founders
            </Chip>
            <Chip selected={tab === "explorer"} onClick={() => setTab("explorer")}>
              For Explorers
            </Chip>
          </div>
        </div>
        {/* Both lists stay on the page, so search engines can read the hidden one too. */}
        {lists.map((l) => (
          <div key={l.name} className={cn("mt-8 gap-4 sm:grid-cols-2 xl:grid-cols-4", tab === l.name ? "grid" : "hidden")}>
            {l.steps.map((s, i) => (
              <InfoCard key={s.title} icon={l.icons[i]} step={i + 1} title={s.title} text={s.text} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
