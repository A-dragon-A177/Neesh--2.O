import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Lightbulb, Users, Zap, ShieldCheck, TrendingUp, Award } from "lucide-react";

const FOUNDER_STEPS = [
  {
    icon: Lightbulb,
    title: "Post your Spark",
    desc: "Write a one-sentence pitch and choose your domain. Your startup stays anonymous until you choose to reveal it.",
  },
  {
    icon: Zap,
    title: "Launch a Sprint",
    desc: "Pay $1/day to run a validation sprint. Minimum 3 Pioneers must engage — or your money back.",
  },
  {
    icon: TrendingUp,
    title: "Get domain feedback",
    desc: "Receive structured feedback from verified domain Pioneers with 3–15 years of industry experience.",
  },
  {
    icon: ShieldCheck,
    title: "Sprint Guarantee",
    desc: "If fewer than 3 Pioneers engage in your sprint, claim a full refund within 13 days of expiry.",
  },
];

const EXPLORER_STEPS = [
  {
    icon: Users,
    title: "Verify your domain",
    desc: "Connect LinkedIn to prove your domain experience. We detect your tenure and assign your Pioneer grade.",
  },
  {
    icon: Award,
    title: "Start as SCOUT",
    desc: "New Pioneers start at SCOUT grade. Senior Pioneers (5+ years) begin at PRO with an accelerated track.",
  },
  {
    icon: TrendingUp,
    title: "Engage with Sparks",
    desc: "Browse anonymous startup pitches in your domain. Leave structured feedback — founders pay for your expertise.",
  },
  {
    icon: ShieldCheck,
    title: "Earn & rank up",
    desc: "Each quality interaction earns commission credits and moves you toward MASTER and ELITE grades.",
  },
];

export default function HowItWorksV19Section() {
  const [tab, setTab] = useState<"founder" | "explorer">("founder");
  const steps = tab === "founder" ? FOUNDER_STEPS : EXPLORER_STEPS;

  return (
    <section className="relative bg-slate-50/70 py-20 px-4 overflow-hidden border-b border-[#85CED1]/30">
      <div
        className="absolute inset-0 opacity-[0.12] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />
      <div className="max-w-4xl mx-auto relative z-10">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="text-center mb-10"
        >
          <span className="inline-flex items-center gap-2 px-3 py-1 border border-[#85CED1] bg-[#85CED1]/15 text-xs font-bold tracking-widest text-[#0E7C86] uppercase mb-4 rounded-sm">
            How it works
          </span>
          <h2 className="text-3xl md:text-4xl font-extrabold text-slate-950 tracking-tight">
            Two sides. One validation loop.
          </h2>
        </motion.div>

        {/* Tab switcher */}
        <div className="flex justify-center mb-10">
          <div className="inline-flex rounded-sm border border-[#85CED1]/60 p-1 bg-white shadow-sm">
            {(["founder", "explorer"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-6 py-2 rounded-sm text-sm font-bold transition-all ${
                  tab === t
                    ? "bg-[#85CED1] text-slate-950 shadow-sm"
                    : "text-slate-600 hover:text-slate-950"
                }`}
              >
                {t === "founder" ? "For Founders" : "For Pioneers"}
              </button>
            ))}
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.3 }}
            className="grid gap-6 sm:grid-cols-2"
          >
            {steps.map((step, i) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.title}
                  className="rounded-sm border border-slate-200 hover:border-[#85CED1] bg-white p-6 flex gap-4 shadow-sm hover:shadow-[0_8px_24px_rgba(133,206,209,0.22)] transition-all"
                >
                  <div className="flex-shrink-0 w-10 h-10 rounded-sm bg-[#85CED1]/20 border border-[#85CED1]/40 flex items-center justify-center">
                    <Icon className="w-5 h-5 text-[#0E7C86]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs text-[#0E7C86] font-mono font-bold">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <h3 className="font-bold text-sm text-slate-950">{step.title}</h3>
                    </div>
                    <p className="text-sm text-slate-600 leading-relaxed">{step.desc}</p>
                  </div>
                </div>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
