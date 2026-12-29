import { Link } from "react-router-dom";
import { Clapperboard, Flame, Info, Star } from "lucide-react";
import { Eyebrow } from "@/components/feed/FeedParts";
import { InfoCard } from "@/components/PublicPage";
import { WHAT_IS } from "@/content/landing";

const ICONS = [Flame, Star, Clapperboard];

/** Says what Neesh is in plain words, for people and for AI tools. */
export default function WhatIsSection() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      <Eyebrow icon={Info} boxed>
        What it is
      </Eyebrow>
      <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
        What Is <span className="text-link">Neesh</span>?
      </h2>
      <p className="mt-4 max-w-3xl text-lg leading-relaxed text-muted-foreground">{WHAT_IS.text}</p>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {WHAT_IS.cards.map((c, i) => (
          <Link key={c.title} to={c.to} className="rounded-3xl">
            <InfoCard icon={ICONS[i]} title={c.title} text={c.text} className="h-full transition-colors hover:border-link/40" />
          </Link>
        ))}
      </div>
    </section>
  );
}
