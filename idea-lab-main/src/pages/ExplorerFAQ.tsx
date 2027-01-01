import { Link } from "react-router-dom";
import { HelpCircle, TrendingUp } from "lucide-react";
import { PageHero, SectionTitle } from "@/components/feed/FeedParts";
import { GradeTable } from "@/components/GradeTable";
import { PublicPage, panel } from "@/components/PublicPage";
import { QuestionList } from "@/components/QuestionList";
import { useSeo } from "@/components/SeoHead";
import { Button } from "@/components/ui/button";
import { HOME_QUESTIONS, MORE_QUESTIONS } from "@/content/questions";
import { FOUNDING_EXPLORER_COMMISSION_FREE_DAYS, FOUNDING_EXPLORER_MAX_CAP } from "@/constants/pricing";
import { isPaidHuddlesEnabled } from "@/lib/featureFlags";
import { isStoreApp } from "@/lib/platform";

const ALL = [...HOME_QUESTIONS, ...MORE_QUESTIONS];
const PAID = [
  { q: "How do I get paid?", a: "The founder pays first and the money is held. When the talk is finished, your share is added to your balance." },
  { q: "What does a Founding Explorer get?", a: `The first ${FOUNDING_EXPLORER_MAX_CAP} Explorers get a badge and pay no commission for their first ${FOUNDING_EXPLORER_COMMISSION_FREE_DAYS} days.` },
];

export const ExplorerFAQ = () => {
  useSeo({
    title: "Questions About Neesh, Answered | Neesh AI",
    description: "What is a Spark? How does a Spotlight open? What does Neesh cost? Short answers to the things people ask most.",
    path: "/explorer-faq",
  });
  const items = isPaidHuddlesEnabled() && !isStoreApp() ? [...ALL, ...PAID] : ALL;

  return (
    <PublicPage narrow>
      <PageHero card icon={HelpCircle} label="Help" title="Questions and" accent="Answers" text="Short answers to the things people ask most.">
        <Button asChild variant="outline" size="lg">
          <Link to="/contact">Contact us</Link>
        </Button>
      </PageHero>
      <QuestionList items={items} />
      <section className={panel}>
        <SectionTitle icon={TrendingUp} className="mb-5">
          What each grade needs
        </SectionTitle>
        <GradeTable />
      </section>
    </PublicPage>
  );
};

export default ExplorerFAQ;
