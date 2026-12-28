import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Link } from "react-router-dom";
import PageLayout from "../components/PageLayout";
import { SeoHead } from "../components/SeoHead";
import { VISIBLE_GRADE_ROWS } from "../constants/gradeLadder";
import {
  Flame,
  Star,
  ChevronLeft,
  ChevronRight,
  Clock,
  Users,
  CheckCircle2,
  Bot,
  Database,
  Clapperboard,
  Globe,
  Sparkles,
  ArrowRight,
} from "lucide-react";

const SPARK_PASS_TIERS = [
  { dollars: 1, hours: 24, label: "1 Day", invites: 10, highlight: true, tag: "Starter" },
  { dollars: 2, hours: 48, label: "2 Days", invites: 20, highlight: false, tag: null },
  { dollars: 3, hours: 72, label: "3 Days", invites: 30, highlight: false, tag: null },
  { dollars: 5, hours: 120, label: "5 Days", invites: 50, highlight: false, tag: "Popular" },
  { dollars: 7, hours: 168, label: "7 Days", invites: 70, highlight: false, tag: "Max Boost" },
] as const;

const SPRINT_DURATIONS = [1, 3, 7, 14, 30] as const;

const BADGE_CLASS_BY_GRADE: Record<string, string> = {
  NEW: "bg-slate-100 text-slate-700",
  SCOUT: "bg-sky-100 text-sky-700",
  SEED: "bg-green-100 text-green-700",
  RISING: "bg-blue-100 text-blue-700",
  PRO: "bg-emerald-100 text-emerald-700",
};

export default function PricingPage() {
  const [activeSlide, setActiveSlide] = useState<"spark" | "spotlight">("spark");

  return (
    <PageLayout>
      <SeoHead
        title="Pricing – Spark Invite Passes & Spotlights | Neesh AI"
        description="Start free for 48 hours on every Spark. Unlock Invite Passes from $1 (24 hrs & 10 personal Explorer invites). Graduate to a full Spotlight with Knowledge Base, AI Chatbot, and Pitch Reels."
        canonicalUrl="https://neeshglobal.com/pricing"
      />

      <section className="relative bg-white/70 pt-28 sm:pt-32 pb-16 overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.14] pointer-events-none"
          style={{
            backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
            backgroundSize: "60px 60px",
          }}
        />
        <div className="absolute top-1/3 left-1/4 w-[500px] h-[500px] bg-[#85CED1]/20 blur-[150px] pointer-events-none" />

        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 w-full">
          {/* Page Heading */}
          <div className="text-center mb-10">
            <div className="text-[#0E7C86] text-xs font-extrabold tracking-widest uppercase mb-3">
              Neesh AI Pricing
            </div>
            <h1 className="text-3xl sm:text-5xl font-extrabold text-slate-950 leading-[1.1] tracking-tight mb-4">
              Simple, Pay-As-You-Go <span className="text-[#0E7C86]">Pricing</span>
            </h1>
            <p className="text-slate-600 text-sm sm:text-lg max-w-2xl mx-auto font-medium">
              No recurring subscriptions. Switch between <strong>Spark Invite Passes</strong> and <strong>Spotlight Plans</strong> below.
            </p>
          </div>

          {/* Slide Switcher */}
          <div className="flex items-center justify-center gap-3 mb-10">
            <button
              type="button"
              onClick={() => setActiveSlide("spark")}
              aria-label="Previous slide"
              className="w-9 h-9 rounded-sm border border-[#85CED1] bg-white hover:bg-[#85CED1]/15 flex items-center justify-center text-[#0E7C86] transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="inline-flex p-1 rounded-sm bg-slate-100 border border-slate-200 gap-1">
              <button
                type="button"
                onClick={() => setActiveSlide("spark")}
                className={`inline-flex items-center gap-2 px-4 sm:px-6 py-2.5 rounded-sm text-xs sm:text-sm font-extrabold transition-all ${
                  activeSlide === "spark"
                    ? "bg-[#85CED1] text-slate-950 shadow-sm"
                    : "text-slate-600 hover:text-slate-950"
                }`}
              >
                <Flame className="w-4 h-4" /> Slide 1: Spark Subscription
              </button>
              <button
                type="button"
                onClick={() => setActiveSlide("spotlight")}
                className={`inline-flex items-center gap-2 px-4 sm:px-6 py-2.5 rounded-sm text-xs sm:text-sm font-extrabold transition-all ${
                  activeSlide === "spotlight"
                    ? "bg-[#85CED1] text-slate-950 shadow-sm"
                    : "text-slate-600 hover:text-slate-950"
                }`}
              >
                <Star className="w-4 h-4" /> Slide 2: Spotlight &amp; Sprints
              </button>
            </div>

            <button
              type="button"
              onClick={() => setActiveSlide("spotlight")}
              aria-label="Next slide"
              className="w-9 h-9 rounded-sm border border-[#85CED1] bg-white hover:bg-[#85CED1]/15 flex items-center justify-center text-[#0E7C86] transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Slide Dots */}
          <div className="flex items-center justify-center gap-2 mb-8">
            <button
              type="button"
              onClick={() => setActiveSlide("spark")}
              aria-label="Show Spark pricing slide"
              className={`h-2 rounded-full transition-all ${activeSlide === "spark" ? "w-8 bg-[#0E7C86]" : "w-2 bg-slate-300"}`}
            />
            <button
              type="button"
              onClick={() => setActiveSlide("spotlight")}
              aria-label="Show Spotlight pricing slide"
              className={`h-2 rounded-full transition-all ${activeSlide === "spotlight" ? "w-8 bg-[#0E7C86]" : "w-2 bg-slate-300"}`}
            />
          </div>

          {/* Animated Slides */}
          <AnimatePresence mode="wait">
            {activeSlide === "spark" ? (
              <motion.div
                key="spark-slide"
                initial={{ opacity: 0, x: -24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 24 }}
                transition={{ duration: 0.25 }}
                className="bg-white border border-[#85CED1] rounded-sm p-6 sm:p-10 shadow-[0_14px_40px_rgba(133,206,209,0.2)] space-y-8"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200">
                  <div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest text-[#0E7C86] mb-1">
                      <Flame className="w-3.5 h-3.5" /> Slide 1 of 2 · Spark Invite Pass
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950">
                      Every Spark Starts Free for 48 Hours
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 mt-2 max-w-2xl leading-relaxed">
                      Post your Spark free and collect organic Explorer feedback during the <strong>48-hour open window</strong>. Only if you still have fewer than <strong>5 Explorer responses</strong> after 48 hours, unlock a pay-per-use <strong>Invite Pass</strong> to personally invite Explorers.
                    </p>
                  </div>
                  <div className="bg-[#85CED1]/20 border border-[#85CED1] rounded-sm px-5 py-4 text-center shrink-0">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0E7C86]">Starts At</div>
                    <div className="text-4xl font-black text-slate-950">$1</div>
                    <div className="text-xs font-bold text-slate-700">24 hrs · 10 invites</div>
                  </div>
                </div>

                {/* Highlighted $1 + scaling pricing cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  {SPARK_PASS_TIERS.map((tier) => (
                    <div
                      key={tier.dollars}
                      className={`relative rounded-sm border p-5 text-center transition-all ${
                        tier.highlight
                          ? "border-[#0E7C86] bg-[#85CED1]/20 shadow-[0_0_24px_rgba(14,124,134,0.22)] ring-2 ring-[#85CED1]"
                          : "border-slate-200 bg-slate-50/70 hover:border-[#85CED1]"
                      }`}
                    >
                      {tier.tag && (
                        <span className={`inline-block mb-2 px-2 py-0.5 rounded-sm text-[10px] font-extrabold uppercase tracking-wider ${
                          tier.highlight ? "bg-[#0E7C86] text-white" : "bg-[#85CED1]/30 text-[#0E7C86]"
                        }`}>
                          {tier.tag}
                        </span>
                      )}
                      <div className="text-3xl font-black text-slate-950">${tier.dollars}</div>
                      <div className="text-xs font-bold text-slate-600 mt-1 flex items-center justify-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[#0E7C86]" /> {tier.hours} hrs ({tier.label})
                      </div>
                      <div className="mt-3 pt-3 border-t border-slate-200/80 text-sm font-extrabold text-[#0E7C86] flex items-center justify-center gap-1">
                        <Users className="w-4 h-4" /> {tier.invites} Invites
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="p-4 rounded-sm bg-emerald-50/70 border border-emerald-200 space-y-1">
                    <div className="font-extrabold text-emerald-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Free 48-Hour Window
                    </div>
                    <p className="text-emerald-800 leading-relaxed">
                      Every Spark stays open for 2 days so Explorers can respond organically at $0. Personal invites stay locked until the countdown ends.
                    </p>
                  </div>
                  <div className="p-4 rounded-sm bg-[#F6FBFC] border border-[#85CED1]/60 space-y-1">
                    <div className="font-extrabold text-slate-900 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#0E7C86]" /> Linear Scaling ($N)
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      Need more reach? Every extra <strong>$1</strong> adds <strong>+24 hours</strong> and <strong>+10 personal Explorer invites</strong> (up to $30 per pass).
                    </p>
                  </div>
                  <div className="p-4 rounded-sm bg-slate-50 border border-slate-200 space-y-1">
                    <div className="font-extrabold text-slate-900 flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-[#0E7C86]" /> Auto-Closes Cleanly
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      Inviting closes automatically when your pass timer ends or all invites are sent. Nothing auto-renews.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200">
                  <Link
                    to="/onboarding/founder"
                    className="inline-flex items-center gap-2 bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold py-3 px-7 text-sm rounded-sm shadow-sm transition-colors"
                  >
                    Post a Free Spark <ArrowRight className="w-4 h-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setActiveSlide("spotlight")}
                    className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#0E7C86] hover:underline"
                  >
                    Next Slide: Spotlight &amp; Sprints <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="spotlight-slide"
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.25 }}
                className="bg-white border border-[#85CED1] rounded-sm p-6 sm:p-10 shadow-[0_14px_40px_rgba(133,206,209,0.2)] space-y-8"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200">
                  <div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest text-[#0E7C86] mb-1">
                      <Star className="w-3.5 h-3.5" /> Slide 2 of 2 · Spotlight &amp; Sprints
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950">
                      Turn Your Startup Into a Public Spotlight
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 mt-2 max-w-2xl leading-relaxed">
                      Create a Spotlight free after <strong>5 Explorer responses</strong> on a Spark — or directly if you are already at Prototype, Beta, or Launched stage. Add optional Sprint days at <strong>$1/day</strong> for accelerated validation.
                    </p>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-sm px-5 py-4 text-center shrink-0">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">Spotlight Base</div>
                    <div className="text-3xl font-black text-emerald-900">Free</div>
                    <div className="text-xs font-bold text-emerald-700">Optional $1/day Sprint</div>
                  </div>
                </div>

                {/* What's included in Spotlight */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  {[
                    { icon: Globe, title: "Public Spotlight Page", desc: "Shareable folder page with views, interactions, and interest tracking." },
                    { icon: Database, title: "Knowledge Base", desc: "Upload docs, FAQs, and product context for visitors and search." },
                    { icon: Bot, title: "Startup AI Chatbot", desc: "Visitors ask questions and get answers grounded in your content." },
                    { icon: Clapperboard, title: "Elevator Pitch Reels", desc: "Showcase your pitch video (30–60s recommended) in the /pitch feed." },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.title} className="p-4 rounded-sm bg-[#F6FBFC] border border-[#85CED1]/60 space-y-1.5">
                        <Icon className="w-5 h-5 text-[#0E7C86]" />
                        <div className="font-extrabold text-slate-950">{item.title}</div>
                        <p className="text-slate-600 leading-relaxed">{item.desc}</p>
                      </div>
                    );
                  })}
                </div>

                {/* Sprint pricing cards */}
                <div>
                  <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-700 mb-3">
                    Optional Spotlight Sprint Windows ($1/day)
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                    {SPRINT_DURATIONS.map((days) => (
                      <div
                        key={days}
                        className={`border p-5 text-center rounded-sm ${
                          days === 7
                            ? "border-[#0E7C86] shadow-[0_0_24px_rgba(133,206,209,0.28)] bg-[#85CED1]/20 ring-2 ring-[#85CED1]"
                            : "border-slate-200 bg-slate-50/70"
                        }`}
                      >
                        <div className="text-2xl font-extrabold text-slate-950">{days}d</div>
                        <div className="text-xs text-slate-500 font-semibold mt-0.5 mb-2">Sprint</div>
                        <div className="text-xl font-black text-[#0E7C86]">${days}</div>
                        {days === 7 && (
                          <div className="mt-2 text-[10px] font-extrabold tracking-widest uppercase text-[#0E7C86]">
                            Popular
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border border-emerald-200 bg-emerald-50 px-5 py-4 rounded-sm flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <p className="text-xs sm:text-sm text-emerald-800">
                    <strong>Sprint Guarantee:</strong> Buy 7+ days and don&apos;t get at least 3 qualifying interactions? We refund 100% of your Sprint — no questions asked.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setActiveSlide("spark")}
                    className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#0E7C86] hover:underline"
                  >
                    <ChevronLeft className="w-4 h-4" /> Back to Spark Subscription
                  </button>
                  <Link
                    to="/spotlight"
                    className="inline-flex items-center gap-2 bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold py-3 px-7 text-sm rounded-sm shadow-sm transition-colors"
                  >
                    Explore &amp; Create Spotlight <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>

      {/* Explorer Grade Ladder & Huddle Price Caps */}
      <section className="bg-slate-50 py-16">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-8">
            <div className="text-[#0E7C86] text-xs font-extrabold tracking-widest uppercase mb-2">
              Explorer Grade Ladder
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950 mb-2">
              Explorer Earnings &amp; Huddle Price Caps
            </h2>
            <p className="text-slate-600 text-sm max-w-xl mx-auto">
              Every Explorer starts at New Explorer (free only) and unlocks higher Huddle price ceilings as they advance.
            </p>
          </div>

          <div className="overflow-x-auto bg-white border border-slate-200 rounded-sm">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="text-left py-3 px-4 font-bold text-slate-700">Grade</th>
                  <th className="text-left py-3 px-4 font-bold text-slate-700">Max Huddle Price</th>
                  <th className="text-left py-3 px-4 font-bold text-slate-700">Signatures / Huddles</th>
                  <th className="text-left py-3 px-4 font-bold text-slate-700">Min. Rating</th>
                </tr>
              </thead>
              <tbody>
                {VISIBLE_GRADE_ROWS.map((g) => (
                  <tr key={g.grade} className="border-b border-slate-100 hover:bg-[#85CED1]/5">
                    <td className="py-3 px-4">
                      <span className={`inline-block text-xs font-bold px-2 py-0.5 rounded ${BADGE_CLASS_BY_GRADE[g.grade] || "bg-slate-100 text-slate-700"}`}>
                        {g.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-extrabold text-[#0E7C86]">{g.priceLabel}</td>
                    <td className="py-3 px-4 text-slate-600">
                      {g.founders} Signatures · {g.huddles} Huddles{g.paidHuddles > 0 ? ` (${g.paidHuddles} paid)` : ""}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {g.minRating !== null ? `${g.minRating.toFixed(2)}+` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </PageLayout>
  );
}
