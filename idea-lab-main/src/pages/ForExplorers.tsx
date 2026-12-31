import { Link } from "react-router-dom";
import { Award, Compass, Flame, Handshake, IdCard, PenLine, Search, Sparkles, TrendingUp } from "lucide-react";
import { PageHero, SectionTitle } from "@/components/feed/FeedParts";
import { GradeTable } from "@/components/GradeTable";
import { InfoCard, PublicPage, panel } from "@/components/PublicPage";
import { useSeo } from "@/components/SeoHead";
import { Button } from "@/components/ui/button";
import { FOUNDING_EXPLORER_COMMISSION_FREE_DAYS, FOUNDING_EXPLORER_MAX_CAP } from "@/constants/pricing";
import { isPaidHuddlesEnabled } from "@/lib/featureFlags";
import { isStoreApp } from "@/lib/platform";

export const ForExplorers = () => {
  useSeo({
    title: "Discover Startups and Help Founders | Neesh AI",
    description: "Read new startup ideas in the field you know, tell founders what you think and build a public profile for good advice.",
    path: "/for-explorers",
  });

  const paid = isPaidHuddlesEnabled() && !isStoreApp();
  const cards = [
    { icon: Search, title: "Look before you join", text: "Read real Sparks in your field without an account." },
    { icon: PenLine, title: "Earn Signatures", text: "A founder signs your answer when it helps. Signatures move you up." },
    { icon: IdCard, title: "Get a public profile", text: "Your answers, ratings and grade in one page you can share." },
    paid
      ? { icon: Handshake, title: "Work up to paid Huddles", text: "From Seed grade you can set a price for one to one talks." }
      : { icon: Handshake, title: "Talk in Huddles", text: "Meet founders one to one and help them decide." },
    { icon: Award, title: "Founding Explorer", text: paid ? `The first ${FOUNDING_EXPLORER_MAX_CAP} Explorers get a badge and pay no commission for ${FOUNDING_EXPLORER_COMMISSION_FREE_DAYS} days.` : "The first 65 Explorers get a badge on their profile." },
  ];

  return (
    <PublicPage>
      <PageHero
        card
        icon={Compass}
        label="For Explorers"
        title="Help Startups in the"
        accent="Field You Know"
        text="Read a new idea, say what you think, and build a name for good advice."
      >
        <Button asChild size="lg">
          <Link to="/onboarding/explorer">
            <Compass aria-hidden="true" /> Join as an Explorer
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link to="/sparks">
            <Flame aria-hidden="true" /> Read Sparks
          </Link>
        </Button>
      </PageHero>

      <section className="space-y-5">
        <SectionTitle icon={Sparkles}>What you get</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((c) => (
            <InfoCard key={c.title} {...c} />
          ))}
        </div>
      </section>

      <section className={panel}>
        <SectionTitle icon={TrendingUp}>How you move up</SectionTitle>
        <p className="mb-5 mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
          Everyone starts as a New Explorer. Signatures, Huddles, good ratings and active days take you to Scout, Seed, Rising and Pro.
        </p>
        <GradeTable />
      </section>
    </PublicPage>
  );
};

export default ForExplorers;
