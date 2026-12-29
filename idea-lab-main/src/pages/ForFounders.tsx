import { Link } from "react-router-dom";
import { Bot, Clapperboard, Flame, Gift, MessageSquare, Rocket, ShieldCheck, UserPlus, Users } from "lucide-react";
import { PageHero, SectionTitle } from "@/components/feed/FeedParts";
import { InfoCard, PublicPage, panel } from "@/components/PublicPage";
import { useSeo } from "@/components/SeoHead";
import { Button } from "@/components/ui/button";
import { isStoreApp } from "@/lib/platform";

const FREE = [
  { icon: Flame, title: "Post your Spark", text: "Share an idea, a problem or a question in a few lines." },
  { icon: MessageSquare, title: "Hear from 5 Explorers", text: "People who know your field can answer for free in the first 48 hours." },
  { icon: Clapperboard, title: "Show your Spotlight", text: "Get your own page and a short pitch video people can scroll through." },
  { icon: Bot, title: "Let a chatbot answer", text: "Add your documents. Visitors ask, the chatbot answers, you see the questions." },
  { icon: Users, title: "Meet your first leads", text: "See who is interested and say hello." },
];
const PAID = [
  { icon: UserPlus, title: "Invite Pass, $1", text: "Did not reach 5 Explorers in 48 hours? Invite 10 more within 24 hours." },
  { icon: Rocket, title: "Sprint, $1 a day", text: "Keep your Spotlight in front of more Explorers for the days you choose." },
];

export const ForFounders = () => {
  useSeo({
    title: "Test Your Startup Idea With Real People | Neesh AI",
    description: "Post your startup idea for free, hear from people who know the market, then open a page for your startup with a pitch video.",
    path: "/for-founders",
  });

  const selling = !isStoreApp();

  return (
    <PublicPage>
      <PageHero
        card
        icon={Rocket}
        label="For founders"
        title="Find Out if People"
        accent="Want It"
        text="Get honest answers from people who work in your field, before you spend months building."
      >
        <Button asChild size="lg">
          <Link to="/onboarding/founder">
            <Flame aria-hidden="true" /> Post Your Spark
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link to="/sparks">See examples</Link>
        </Button>
      </PageHero>

      <section className="space-y-5">
        <SectionTitle icon={Gift}>What you get for free</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FREE.map((f, i) => (
            <InfoCard key={f.title} {...f} step={i + 1} />
          ))}
        </div>
      </section>

      {selling && (
        <section className="space-y-5">
          <SectionTitle icon={Rocket}>When you want more</SectionTitle>
          <div className="grid gap-4 sm:grid-cols-2">
            {PAID.map((f) => (
              <InfoCard key={f.title} {...f} />
            ))}
          </div>
          <div className={`${panel} flex flex-col gap-4 sm:flex-row sm:items-center`}>
            <ShieldCheck className="h-8 w-8 shrink-0 text-icon" aria-hidden="true" />
            <div className="flex-1">
              <h3 className="text-lg font-extrabold">Sprint Guarantee</h3>
              <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">
                For Sprints of 7 days or more. If fewer than 3 Rising or Pro Explorers take part, you can claim the full price back as credit within 13 days.
              </p>
            </div>
            <Button asChild variant="outline">
              <Link to="/pricing">See prices</Link>
            </Button>
          </div>
        </section>
      )}
    </PublicPage>
  );
};

export default ForFounders;
