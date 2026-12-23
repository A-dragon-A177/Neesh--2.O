import { motion } from "framer-motion";
import { ShieldCheck, Zap } from "lucide-react";
import { Link } from "react-router-dom";

const DAYS = [
  { days: 1, label: "1 day", popular: false },
  { days: 3, label: "3 days", popular: false },
  { days: 7, label: "7 days", popular: true },
  { days: 14, label: "14 days", popular: false },
  { days: 30, label: "30 days", popular: false },
];

const DAY_PRICE_USD = 1;

export default function SprintPricingSection() {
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
          className="text-center mb-12"
        >
          <span className="inline-flex items-center gap-2 px-3 py-1 border border-[#85CED1] bg-[#85CED1]/15 text-xs font-bold tracking-widest text-[#0E7C86] uppercase mb-4 rounded-sm">
            Sprint pricing
          </span>
          <h2 className="text-3xl md:text-4xl font-extrabold text-slate-950 tracking-tight">
            <span className="text-[#0E7C86]">$1/day.</span> No hidden fees.
          </h2>
          <p className="text-slate-600 mt-3 max-w-xl mx-auto font-medium">
            Pick the duration that fits your validation window. 7-day and longer sprints are eligible for the
            Sprint Guarantee.
          </p>
        </motion.div>

        <div className="grid gap-4 sm:grid-cols-5">
          {DAYS.map((tier, i) => {
            const total = tier.days * DAY_PRICE_USD;
            return (
              <motion.div
                key={tier.days}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: i * 0.08 }}
                className={`rounded-sm border p-5 flex flex-col gap-3 relative transition-all ${
                  tier.popular
                    ? "border-[#85CED1] bg-[#85CED1]/10 shadow-[0_0_24px_rgba(133,206,209,0.28)]"
                    : "border-slate-200 bg-white hover:border-[#85CED1]"
                }`}
              >
                {tier.popular && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#85CED1] text-slate-950 text-[11px] font-extrabold px-3 py-0.5 rounded-sm whitespace-nowrap shadow-sm">
                    Most popular
                  </span>
                )}
                <div className="text-center">
                  <p className="text-2xl font-extrabold text-slate-950">${total}</p>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">{tier.label}</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-[#0E7C86] font-bold">
                    ${DAY_PRICE_USD}/day
                  </p>
                  {tier.days >= 7 && (
                    <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-semibold mt-1">
                      <ShieldCheck className="w-3 h-3" /> Guarantee eligible
                    </span>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4, delay: 0.5 }}
          className="mt-10 rounded-sm border border-[#85CED1]/60 bg-white p-6 flex flex-col sm:flex-row items-start sm:items-center gap-4 shadow-sm"
        >
          <div className="w-10 h-10 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] flex items-center justify-center flex-shrink-0">
            <ShieldCheck className="w-6 h-6 text-[#0E7C86]" />
          </div>
          <div className="flex-1">
            <p className="font-bold text-slate-950">Sprint Guarantee</p>
            <p className="text-sm text-slate-600 mt-1">
              If your Sprint ends with fewer than 3 Pioneer engagements, claim a full refund within 13 days.
              Applies to all Sprints of 7 days or longer.
            </p>
          </div>
          <Link
            to="/for-founders"
            className="text-sm text-[#0E7C86] font-bold flex items-center gap-1 hover:underline flex-shrink-0"
          >
            Learn more <Zap className="w-3.5 h-3.5" />
          </Link>
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4, delay: 0.6 }}
          className="text-center mt-8"
        >
          <Link
            to="/onboarding/founder"
            className="inline-flex items-center gap-2 bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 px-8 py-3.5 rounded-sm font-extrabold text-sm transition-all animate-pulse-glow"
          >
            <Zap className="w-4 h-4" /> Start your first Sprint
          </Link>
        </motion.div>
      </div>
    </section>
  );
}
