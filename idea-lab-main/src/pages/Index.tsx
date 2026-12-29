import { Link } from "react-router-dom";
import { Icon, LandingStory, Title } from "../components/landing3d/LandingStory";
import { QuestionList } from "../components/QuestionList";
import FooterSection from "../components/sections/FooterSection";
import { useSeo } from "../components/SeoHead";
import LandingWorkspace from "../components/workspace/LandingWorkspace";
import { HOW_IT_WORKS, QUESTIONS_TITLE, SAMPLES_NOTE, WHAT_IS } from "../content/landing";
import { HOME_QUESTIONS } from "../content/questions";
import { useAuth } from "../hooks/useAuth";

const Steps = ({ items }: { items: { title: string; text: string }[] }) => (
  <ol>
    {items.map((s, i) => (
      <li key={s.title}>
        <i aria-hidden="true">{i + 1}</i>
        <span>
          <b>{s.title}</b>
          <span>{s.text}</span>
        </span>
      </li>
    ))}
  </ol>
);

function Index() {
  const { user } = useAuth();
  useSeo({
    title: "Neesh AI: The Social App for Startups",
    description: "Neesh is a social app for startups. Post an idea, share a short pitch video and hear from people who know the market. Posting is free.",
    path: "/",
  });
  return (
    <LandingStory signedIn={Boolean(user)}>
      {user && (
        <div className="mx-auto mb-16 max-w-6xl rounded-3xl bg-background text-foreground">
          <LandingWorkspace />
        </div>
      )}
      <div className="wrap">
        <section className="what">
          <h2>
            <Title parts={WHAT_IS.title} />
          </h2>
          <p>{WHAT_IS.text}</p>
        </section>
        <h2>
          <Title parts={HOW_IT_WORKS.title} />
        </h2>
        <div className="two">
          <div className="card g">
            <h3>For founders</h3>
            <Steps items={HOW_IT_WORKS.founder} />
            <Link className="btn g" to="/onboarding/founder">
              <Icon id="fire" />
              Post a Spark for Free
            </Link>
          </div>
          <div className="card">
            <h3>For Explorers</h3>
            <Steps items={HOW_IT_WORKS.explorer} />
            <Link className="btn w" to="/onboarding/explorer">
              <Icon id="users" />
              Join as an Explorer
            </Link>
          </div>
        </div>
        <h2>
          <Title parts={QUESTIONS_TITLE} />
        </h2>
        <div className="night mt-8 text-foreground">
          <QuestionList items={HOME_QUESTIONS} />
          <Link to="/explorer-faq" className="mt-4 inline-flex min-h-11 items-center font-semibold text-link hover:underline">
            See all questions
          </Link>
        </div>
        <p className="mt-10 text-sm text-[color:var(--mut)]">{SAMPLES_NOTE}</p>
      </div>
      <div className="night -mx-6 mt-16 text-foreground">
        <FooterSection onDark />
      </div>
    </LandingStory>
  );
}

export default Index;
