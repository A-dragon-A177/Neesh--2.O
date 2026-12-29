import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Flame } from "lucide-react";
import { SectionTitle } from "@/components/feed/FeedParts";
import { SparkCard, type SparkItem } from "@/components/feed/SparkCard";
import { Button } from "@/components/ui/button";
import apiClient from "@/lib/api";

/** Real Sparks from the feed. Shows nothing when there are none. */
export default function LiveSparksSection() {
  const [sparks, setSparks] = useState<SparkItem[]>([]);

  useEffect(() => {
    let live = true;
    apiClient
      .get<{ sparks?: SparkItem[] }>("/api/sparks?limit=3", { skipAuth: true })
      .then((d) => live && setSparks((d?.sparks || []).slice(0, 3)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (sparks.length === 0) return null;

  return (
    <section aria-labelledby="live-sparks" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <SectionTitle icon={Flame} id="live-sparks">
          New Startup Ideas on Neesh
        </SectionTitle>
        <Button asChild variant="outline">
          <Link to="/sparks">
            See All Sparks <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {sparks.map((s) => (
          <SparkCard key={s.id} spark={s} />
        ))}
      </div>
    </section>
  );
}
