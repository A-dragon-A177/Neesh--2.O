import { motion } from "framer-motion";

const GRADES = [
  {
    name: "SCOUT",
    min: 0,
    max: 4,
    color: "bg-slate-100 text-slate-700 border-slate-200",
    desc: "Entry-level Pioneer. Builds domain credibility through first interactions.",
  },
  {
    name: "SEED",
    min: 5,
    max: 14,
    color: "bg-emerald-50 text-emerald-700 border-emerald-200",
    desc: "Established voice. Founders begin to seek out SEED Pioneers by name.",
  },
  {
    name: "RISING",
    min: 15,
    max: 29,
    color: "bg-[#85CED1]/20 text-[#0E7C86] border-[#85CED1]",
    desc: "High-impact feedback. Unlocks priority access to new Sprints.",
  },
  {
    name: "PRO",
    min: 30,
    max: 59,
    color: "bg-sky-50 text-sky-700 border-sky-200",
    desc: "Senior Pioneers fast-track here. Consistently shapes startup direction.",
  },
  {
    name: "MASTER",
    min: 60,
    max: 99,
    color: "bg-amber-50 text-amber-800 border-amber-200",
    desc: "Top 5% of domain Pioneers. Invitation to exclusive founder syncs.",
  },
  {
    name: "ELITE",
    min: 100,
    max: null,
    color: "bg-rose-50 text-rose-700 border-rose-200",
    desc: "Lifetime domain authority. Commission-free earnings for top contributors.",
  },
];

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
            Pioneer grade ladder
          </span>
          <h2 className="text-3xl md:text-4xl font-extrabold text-slate-950 tracking-tight">
            Your expertise, ranked.
          </h2>
          <p className="text-slate-600 mt-3 max-w-xl mx-auto font-medium">
            Every interaction moves you up the grade ladder. Higher grades unlock better commission rates and exclusive access.
          </p>
        </motion.div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {GRADES.map((grade, i) => (
            <motion.div
              key={grade.name}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.4, delay: i * 0.07 }}
              className="rounded-sm border border-slate-200 hover:border-[#85CED1] bg-white p-5 flex flex-col gap-3 shadow-sm hover:shadow-[0_8px_24px_rgba(133,206,209,0.2)] transition-all"
            >
              <div className="flex items-center justify-between">
                <span className={`px-2.5 py-1 rounded-sm border text-xs font-bold ${grade.color}`}>
                  {grade.name}
                </span>
                <span className="text-xs text-slate-500 font-medium">
                  {grade.max ? `${grade.min}–${grade.max} interactions` : `${grade.min}+ interactions`}
                </span>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">{grade.desc}</p>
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
          Senior Pioneers (5+ years LinkedIn experience) start at PRO grade directly.
        </motion.p>
      </div>
    </section>
  );
}
