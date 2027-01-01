import { ArrowRight, Tag as TagIcon, Users } from "lucide-react";
import { PageHero, SectionTitle } from "@/components/feed/FeedParts";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import { SeoHead } from "../components/SeoHead";
import FooterSection from "../components/sections/FooterSection";
import { Button } from "../components/ui/button";
import { Tag } from "../components/feed/FeedParts";
import { GuaranteeNote, PriceLine, PriceOptions, usd } from "../components/money/MoneyParts";
import { PioneerGradeBadge } from "../components/pioneer/PioneerGradeBadge";
import { VISIBLE_GRADE_ROWS } from "../constants/gradeLadder";
import {
  ALLOWED_SPRINT_DAYS,
  CHATBOT_PACKS,
  PASS_HOURS_PER_DOLLAR,
  PASS_INVITES_PER_DOLLAR,
  PASS_MAX_DOLLARS,
  PASS_PRESET_DOLLARS,
  SPRINT_DAY_PRICE_CENTS,
} from "../constants/pricing";
import { isPaidHuddlesEnabled } from "../lib/featureFlags";
import { cn } from "../lib/utils";

const DAY_PRICE = Number(SPRINT_DAY_PRICE_CENTS) / 100;

function Plan({ name, headline, text, featured, children, action }: {
  name: string;
  headline: string;
  text: string;
  featured?: boolean;
  children: ReactNode;
  action: ReactNode;
}) {
  return (
    <section className={cn("flex flex-col rounded-3xl border p-5 sm:p-6", featured ? "hero-card border-link/40" : "border-border bg-card shadow-sm")}>
      <div>
        <Tag tone={featured ? "solid" : "blue"}>{name}</Tag>
      </div>
      <h2 className="mt-4 text-2xl font-extrabold tracking-tight">{headline}</h2>
      <p className="mt-2 text-base leading-relaxed text-muted-foreground">{text}</p>
      <div className="mt-6 flex flex-1 flex-col gap-3 border-t border-border pt-6">{children}</div>
      <div className="mt-6">{action}</div>
    </section>
  );
}

export default function PricingPage() {
  const [pass, setPass] = useState(1);
  const [days, setDays] = useState(7);
  const [pack, setPack] = useState(CHATBOT_PACKS[1].dollars);
  const credits = CHATBOT_PACKS.find((p) => p.dollars === pack)?.credits ?? 0;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SeoHead
        title="Pricing: Free to Post, Pay for Extras | Neesh AI"
        description="Posting a Spark is free. See the prices for the Invite Pass, Sprints and chatbot credits. Nothing renews by itself."
        path="/pricing"
      />
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 pb-16 pt-24 sm:px-6 sm:pt-28">
        <PageHero icon={TagIcon} label="Pricing" title="Start Free, Then" accent="Pay As You Go" text="Pay only when you want more. Nothing renews by itself." />

        <div className="grid gap-4 lg:grid-cols-3">
          <Plan
            featured
            name="Spark"
            headline="Free for 48 hours"
            text="Post your idea and any Explorer can respond. If you still have fewer than 5 responses after 48 hours, you can invite Explorers yourself."
            action={
              <Button asChild size="lg" className="w-full">
                <Link to="/onboarding/founder">
                  Post a Free Spark <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            }
          >
            <PriceOptions label="Invite Pass" value={pass} onChange={setPass} options={PASS_PRESET_DOLLARS.map((d) => ({ value: d, title: `$${d}` }))} />
            <PriceLine price={usd(pass)}>
              {pass * PASS_HOURS_PER_DOLLAR} hours
              <br />
              {pass * PASS_INVITES_PER_DOLLAR} invites
            </PriceLine>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Every $1 adds {PASS_HOURS_PER_DOLLAR} hours and {PASS_INVITES_PER_DOLLAR} invites, up to ${PASS_MAX_DOLLARS}. The pass ends when the time or the
              invites run out.
            </p>
          </Plan>

          <Plan
            name="Spotlight"
            headline="Free"
            text="A public page with your pitch video. Open one after 5 Explorers respond, or start here if you already have a prototype."
            action={
              <Button asChild variant="secondary" size="lg" className="w-full">
                <Link to="/spotlight">See Spotlights</Link>
              </Button>
            }
          >
            <PriceOptions
              label="Sprint days (optional)"
              value={days}
              onChange={setDays}
              options={ALLOWED_SPRINT_DAYS.map((d) => ({ value: d, title: String(d) }))}
            />
            <PriceLine price={usd(days * DAY_PRICE)}>
              {days === 1 ? "1 day" : `${days} days`}
              <br />
              {usd(DAY_PRICE)} a day
            </PriceLine>
            <GuaranteeNote active={days >= 7} />
          </Plan>

          <Plan
            name="Chatbot"
            headline="Pay for answers"
            text="Your chatbot answers Explorers from your own documents. 1 credit answers 1 question."
            action={
              <Button asChild variant="secondary" size="lg" className="w-full">
                <Link to="/dashboard/founder">Go to My space</Link>
              </Button>
            }
          >
            <PriceOptions
              label="Credit pack"
              className="grid-cols-4"
              value={pack}
              onChange={setPack}
              options={CHATBOT_PACKS.map((p) => ({ value: p.dollars, title: `$${p.dollars}` }))}
            />
            <PriceLine price={usd(pack)}>
              {credits.toLocaleString("en-US")} credits
              <br />
              {credits.toLocaleString("en-US")} answers
            </PriceLine>
            <p className="text-sm leading-relaxed text-muted-foreground">You buy a pack inside your startup's space. Uploading documents opens with your first pack.</p>
          </Plan>
        </div>

        <section aria-labelledby="grades" className="mt-12">
          <SectionTitle id="grades" icon={Users}>What Explorers can charge</SectionTitle>
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
            A Huddle is a private chat with an Explorer. The highest price depends on the Explorer's grade.
            {!isPaidHuddlesEnabled() && " Paid Huddles are not open yet, so every Huddle is free now."}
          </p>
          <ul className="mt-4 divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
            {VISIBLE_GRADE_ROWS.map((g) => (
              <li key={g.grade} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-5 py-4 sm:grid-cols-[180px_140px_1fr] sm:px-6">
                <span>
                  <PioneerGradeBadge grade={g.grade} size="sm" />
                </span>
                <span className="text-right text-base font-bold sm:text-left">{g.priceLabel}</span>
                <span className="col-span-2 text-sm leading-relaxed text-muted-foreground sm:col-span-1">
                  {g.founders === 0
                    ? "Every Explorer starts here"
                    : `${g.founders} Signatures, ${g.huddles} Huddles${g.paidHuddles > 0 ? ` (${g.paidHuddles} paid)` : ""}${
                        g.minRating !== null ? `, rated ${g.minRating.toFixed(2)} or more` : ""
                      }`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <FooterSection />
    </div>
  );
}
