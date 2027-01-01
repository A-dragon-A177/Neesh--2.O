import { Link } from "react-router-dom";
import { ArrowRight, Lightbulb, MessageSquare, Star, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "./FeedParts";

const STEPS = [
  { icon: Lightbulb, title: "Post a Spark", text: "A founder posts an idea or a problem." },
  { icon: MessageSquare, title: "Get responses", text: "Explorers respond, and the founder rates each response." },
  { icon: Star, title: "Open a Spotlight", text: "After 5 rated Explorers, the Spark can become a Spotlight." },
];

export function HowSparksWork() {
  return (
    <section className="rounded-3xl border border-border bg-card p-6 shadow-sm sm:p-10">
      <div className="text-center">
        <Eyebrow icon={Workflow}>From Spark to Spotlight</Eyebrow>
        <h2 className="mt-2 text-balance text-2xl font-extrabold tracking-tight sm:text-3xl">
          How a <span className="text-link">Spark</span> works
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
        <Button asChild>
          <Link to="/onboarding/founder">
            Post a Spark <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </section>
  );
}
