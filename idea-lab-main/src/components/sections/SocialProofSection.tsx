import { Code2, Compass, GraduationCap, Megaphone, PackageCheck, Rocket, Users, Video } from "lucide-react";
import { Eyebrow } from "@/components/feed/FeedParts";
import { InfoCard } from "@/components/PublicPage";
import { WHO_FOR } from "@/content/landing";

const ICONS = [Rocket, Compass, PackageCheck, Code2, Megaphone, GraduationCap, Video];

/** Who Neesh is for. No quotes here until we have real ones. */
export default function SocialProofSection() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      <Eyebrow icon={Users} boxed>
        Who it is for
      </Eyebrow>
      <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
        {WHO_FOR.title[0]}
        <span className="text-link">{WHO_FOR.title[1]}</span>
      </h2>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Seven cards: the first is double width so the last row is full. */}
        {WHO_FOR.people.map((p, i) => (
          <InfoCard key={p.title} icon={ICONS[i]} {...p} className={i === 0 ? "sm:col-span-2" : undefined} />
        ))}
      </div>
    </section>
  );
}
