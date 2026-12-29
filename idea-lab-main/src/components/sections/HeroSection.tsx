import { Link } from "react-router-dom";
import { Flame, Rocket } from "lucide-react";
import { Eyebrow } from "@/components/feed/FeedParts";
import Globe from "@/components/ui/Globe";
import { Button } from "@/components/ui/button";
import { HERO } from "@/content/landing";

export default function HeroSection() {
  return (
    <section className="relative overflow-hidden border-b border-border bg-card">
      <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center opacity-70">
        <Globe
          oceanColor="#ffffff"
          dots={{ color: "#5AA5F2", size: 5, density: 8, allDots: false }}
          outlineColor="#94EB00"
          graticuleColor="#DDEBFA"
          markerConfig={{ markers: [], color: "#0068DE", size: 40 }}
        />
      </div>
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-card/85 via-card/60 to-card/90" />

      <div className="relative mx-auto flex max-w-4xl flex-col items-center px-4 pb-16 pt-28 text-center sm:px-6 md:pb-24 md:pt-36">
        <Eyebrow icon={Rocket} boxed>
          {HERO.label}
        </Eyebrow>
        <h1 className="mt-6 text-balance text-4xl font-extrabold leading-[1.1] tracking-tight md:text-6xl">
          {HERO.title[0]}
          <span className="text-link">{HERO.title[1]}</span>
          {HERO.title[2]}
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground md:text-xl">
          {HERO.text}
        </p>
        <div className="mt-8 flex w-full max-w-sm flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center">
          <Button asChild size="lg">
            <Link to="/onboarding/founder">
              <Flame aria-hidden="true" /> Post a Spark for Free
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to="/sparks">See live Sparks</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
