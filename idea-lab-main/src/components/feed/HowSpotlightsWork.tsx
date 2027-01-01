import { ArrowRight, Clapperboard, Layers, Rocket, Users, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "./FeedParts";

const STEPS = [
  {
    icon: Layers,
    title: "Create or convert",
    text: "Start directly with Create Spotlight or convert a Spark once 5 Explorers are rated.",
  },
  {
    icon: Clapperboard,
    title: "Build & publish",
    text: "Write your story, add a cover image and pitch reel, then publish your Spotlight page.",
  },
  {
    icon: Users,
    title: "Engage & grow",
    text: "Track viewers, interacted Explorers, shortlist promising people, and answer questions.",
  },
];

export function HowSpotlightsWork({ onCreate }: { onCreate: () => void }) {
  return (
    <section className="rounded-3xl border border-border bg-card p-6 shadow-sm sm:p-10">
      <div className="text-center">
        <Eyebrow icon={Workflow}>From Idea to Public Page</Eyebrow>
        <h2 className="mt-2 text-balance text-2xl font-extrabold tracking-tight sm:text-3xl">
          How a <span className="text-link">Spotlight</span> works
        </h2>
      </div>
      <ol className="mt-8 grid gap-4 md:grid-cols-3">
        {STEPS.map(({ icon: Icon, title, text }, i) => (
          <li key={title} className="rounded-2xl border border-border bg-background p-5">
            <div className="flex items-center justify-between">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-link/25 bg-tint text-icon">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span aria-hidden="true" className="text-2xl font-extrabold text-link">
                {i + 1}
              </span>
            </div>
            <h3 className="mt-4 text-base font-extrabold">{title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{text}</p>
          </li>
        ))}
      </ol>
      <div className="mt-8 flex justify-center">
        <Button type="button" onClick={onCreate}>
          <Rocket aria-hidden="true" /> Create Spotlight <ArrowRight aria-hidden="true" />
        </Button>
      </div>
    </section>
  );
}
