import { motion } from "framer-motion";
import { VISIBLE_GRADE_ROWS } from "@/constants/gradeLadder";

const GRADE_STYLE: Record<string, string> = {
  NEW: "bg-slate-100 text-slate-700 border-slate-200",
  SCOUT: "bg-slate-100 text-slate-700 border-slate-200",
  SEED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  RISING: "bg-[#85CED1]/20 text-[#0E7C86] border-[#85CED1]",
  PRO: "bg-sky-50 text-sky-700 border-sky-200",
};

const GRADE_DESC: Record<string, string> = {
  NEW: "Entry tier for new Explorers. Starts free while building real domain credibility.",
  SCOUT: "Consistent early feedback from verified Explorers in your domain.",
  SEED: "Trusted contributor unlocked through Signatures, Huddles, and founder ratings.",
  RISING: "Experienced Explorer with a sustained track record and active streak.",
  PRO: "High-bar domain specialist with strong ratings and completed Huddles.",
};

export default function PioneerGradeSection() {
  return (
    <section className="relative bg-white py-20 px-4 overflow-hidden border-b border-[#85CED1]/30">
      <div className="max-w-4xl mx-auto relative z-10">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="text-center mb-12"
        >
          <span className="inline-flex items-center gap-2 px-3 py-1 border border-[#85CED1] bg-[#85CED1]/15 text-xs font-bold tracking-widest text-[#0E7C86] uppercase mb-4 rounded-sm">
            Explorer grade ladder
          </span>
          <h2 className="text-3xl md:text-4xl font-extrabold text-slate-950 tracking-tight">
            Your expertise, earned step by step.
          </h2>
          <p className="text-slate-600 mt-3 max-w-xl mx-auto font-medium">
            Every Explorer starts at New Explorer. Signatures, completed Huddles, ratings, and active days move you up the ladder.
          </p>
        </motion.div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {VISIBLE_GRADE_ROWS.map((row, i) => (
            <motion.div
              key={row.grade}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.4, delay: i * 0.07 }}
              className="rounded-sm border border-slate-200 hover:border-[#85CED1] bg-white p-5 flex flex-col gap-3 shadow-sm hover:shadow-[0_8px_24px_rgba(133,206,209,0.2)] transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`px-2.5 py-1 rounded-sm border text-xs font-bold ${GRADE_STYLE[row.grade] || GRADE_STYLE.NEW}`}>
                  {row.grade}
                </span>
                <span className="text-xs text-slate-500 font-medium">
                  {row.founders} Signatures · {row.huddles} Huddles
                </span>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                {GRADE_DESC[row.grade] || "Build verified domain credibility through thoughtful feedback."}
              </p>
            </motion.div>
          ))}
        </div>

        <motion.p
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4, delay: 0.5 }}
          className="text-center text-xs text-slate-500 font-medium mt-8"
        >
          All grades are reviewed against objective activity, rating, and anti-abuse rules.
        </motion.p>
      </div>
    </section>
  );
}
