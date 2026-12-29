import { Link } from "react-router-dom";
import { ArrowRight, HelpCircle } from "lucide-react";
import { Eyebrow } from "@/components/feed/FeedParts";
import { QuestionList } from "@/components/QuestionList";
import { Button } from "@/components/ui/button";
import { QUESTIONS_TITLE } from "@/content/landing";
import { HOME_QUESTIONS } from "@/content/questions";

export default function QuestionsSection() {
  const [before, blue, after] = QUESTIONS_TITLE;
  return (
    <section className="mx-auto max-w-4xl px-4 pb-16 sm:px-6 lg:px-8">
      <Eyebrow icon={HelpCircle} boxed>
        Questions
      </Eyebrow>
      <h2 className="mb-8 mt-3 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
        {before}
        <span className="text-link">{blue}</span>
        {after}
      </h2>
      <QuestionList items={HOME_QUESTIONS} />
      <Button asChild variant="outline" className="mt-6">
        <Link to="/explorer-faq">
          See all questions <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </section>
  );
}
