import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { BookOpen, Scale, Bot, Check, ChevronDown, Eye, Lightbulb, MessageSquare, Rocket, Route, User } from "lucide-react";
import Navbar from "@/components/Navbar";
import FooterSection from "@/components/sections/FooterSection";
import { Eyebrow, Notice, SectionTitle, Tag } from "@/components/feed/FeedParts";
import { CharacterAvatar } from "@/components/aiCharacters/CharacterAvatar";
import { Button } from "@/components/ui/button";
import { useSeo } from "@/components/SeoHead";
import { findCharacter } from "@/content/aiCharacters";

const Panel = ({ children }: { children: ReactNode }) => (
  <section className="rounded-3xl border border-border bg-card p-6 shadow-sm">{children}</section>
);

const Ticks = ({ items }: { items: string[] }) => (
  <ul className="mt-4 space-y-2.5">
    {items.map((t) => (
      <li key={t} className="flex gap-2.5 text-base leading-relaxed text-muted-foreground">
        <Check className="mt-1 h-4 w-4 shrink-0 text-icon" aria-hidden="true" />
        {t}
      </li>
    ))}
  </ul>
);

const Details = ({ items }: { items: { title: string; text: string }[] }) => (
  <div className="mt-3 divide-y divide-border">
    {items.map((k) => (
      <details key={k.title} className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2.5 text-base font-bold [&::-webkit-details-marker]:hidden">
          {k.title}
          <ChevronDown className="h-4 w-4 shrink-0 text-icon transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
        </summary>
        <p className="pb-4 text-base leading-relaxed text-muted-foreground">{k.text}</p>
      </details>
    ))}
  </div>
);

export default function AiCharacterPage() {
  const { slug } = useParams<{ slug: string }>();
  const c = findCharacter(slug);
  useSeo({ title: `${c?.name ?? "AI character"} | Neesh AI`, description: "An AI character made by Neesh.", path: `/explorers/ai/${slug}`, noindex: true });

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-2 sm:px-6 lg:px-8">
        {!c ? (
          <Notice title="This AI character does not exist" text="Go back and choose another one." />
        ) : (
          <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-6">
            <section className="hero-card rounded-3xl border border-border p-6 text-center lg:sticky lg:top-20 lg:self-start">
              <Eyebrow icon={Bot} boxed className="mb-5">AI character</Eyebrow>
              <CharacterAvatar name={c.name} className="mx-auto h-24 w-24 text-3xl" />
              <h1 className="mt-4 break-words text-2xl font-extrabold tracking-tight">{c.name}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{c.focus}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                {c.allDomains && <Tag tone="blue">Every domain</Tag>}
                {c.domains.map((d) => <Tag key={d} tone="blue">{d}</Tag>)}
              </div>
              <Button asChild size="lg" className="mt-5 w-full">
                <Link to={`/explorers/ai/${c.slug}/huddle`}>
                  <MessageSquare aria-hidden="true" /> Start free Huddle
                </Link>
              </Button>
              <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
                Made by Neesh. Not a real person, and not approved by or connected to anyone. Lessons come from public interviews and books.
              </p>
            </section>

            <div className="min-w-0 space-y-4">
              <Panel>
                <SectionTitle icon={User}>Who is <span className="text-link">behind the lessons</span></SectionTitle>
                <p className="mt-4 text-lg font-bold leading-snug">{c.inspiredBy}.</p>
                <p className="mt-3 text-base leading-relaxed text-muted-foreground">{c.story}</p>
                <p className="mt-3 text-sm text-muted-foreground">This is the real founder's story, not the AI's own life. We do not share the name.</p>
                <h3 className="mt-5 text-base font-bold">Can help you <span className="text-link">with</span></h3>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {c.expertise.map((e) => <Tag key={e} tone="blue">{e}</Tag>)}
                </div>
              </Panel>
              <Panel>
                <SectionTitle icon={Rocket}>Known <span className="text-link">for</span></SectionTitle>
                <Ticks items={c.works} />
              </Panel>
              <Panel>
                <SectionTitle icon={Eye}>You may also <span className="text-link">remember</span></SectionTitle>
                <Ticks items={c.clues} />
              </Panel>
              <Panel>
                <SectionTitle icon={Route}>The real founder's <span className="text-link">path</span></SectionTitle>
                <ol className="mt-4 space-y-3">
                  {c.path.map((p) => (
                    <li key={p.what} className="gap-4 text-base leading-relaxed sm:flex">
                      <span className="block shrink-0 font-extrabold text-link sm:w-32">{p.when}</span>
                      <span className="text-muted-foreground">{p.what}</span>
                    </li>
                  ))}
                </ol>
              </Panel>
              <Panel>
                <SectionTitle icon={Lightbulb}>How {c.name.split(" ")[0]} thinks</SectionTitle>
                <p className="mt-4 text-base leading-relaxed">{c.mind}</p>
                <Ticks items={c.beliefs.slice(0, 5)} />
              </Panel>
              <Panel>
                <SectionTitle icon={Scale}>How {c.name.split(" ")[0]} <span className="text-link">judges an idea</span></SectionTitle>
                <p className="mt-4 text-base leading-relaxed">{c.lens.lead}</p>
                <Details items={c.lens.points} />
                <h3 className="mt-5 text-base font-bold">Questions to <span className="text-link">prepare for</span></h3>
                <Ticks items={c.lens.questions} />
                <p className="mt-4 text-sm text-muted-foreground">Ask for a review in the Huddle when you want a score out of 10.</p>
              </Panel>
              <Panel>
                <SectionTitle icon={BookOpen}>Knows its <span className="text-link">field</span></SectionTitle>
                <p className="mt-3 text-sm text-muted-foreground">General knowledge of the field, written by Neesh. Open one to read it.</p>
                <Details items={c.knowledge} />
              </Panel>
            </div>
          </div>
        )}
      </main>
      <FooterSection />
    </div>
  );
}
