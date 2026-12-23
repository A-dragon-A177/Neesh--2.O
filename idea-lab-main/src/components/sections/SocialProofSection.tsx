import { motion } from "framer-motion";
import { useInView } from "../../hooks/useScrollProgress";

const PERSONAS = [
  {
    role: "Founders",
    title: "Startup Founder & CEO",
    quote: "I showcase my 30s elevator pitch and collect audience POVs before writing any code.",
    avatar: "/avatars/founder.png",
  },
  {
    role: "Product Managers",
    title: "Lead Product Manager",
    quote: "I test feature demand and value propositions in the Sparks Arena directly.",
    avatar: "/avatars/pm.png",
  },
  {
    role: "Developers",
    title: "Full-Stack Engineer",
    quote: "I verify user pain points and demand signals before committing to architecture.",
    avatar: "/avatars/dev.png",
  },
  {
    role: "Marketers",
    title: "Growth Strategist",
    quote: "I refine startup hooks and copy by testing them with industry Pioneers.",
    avatar: "/avatars/marketer.png",
  },
  {
    role: "Students & Faculty",
    title: "Academic Builder",
    quote: "We showcase our build concepts to secure support and early-stage interest.",
    avatar: "/avatars/student.png",
  },
  {
    role: "Content Creators",
    title: "Tech SaaS Creator",
    quote: "I pitch new SaaS and content business models to build early user lists.",
    avatar: "/avatars/creator.png",
  },
];

function PersonaChip({ persona, index }: { persona: (typeof PERSONAS)[0]; index: number }) {
  const { ref, inView } = useInView(0.1);

  return (
    <motion.div
      ref={ref as React.RefObject<HTMLDivElement>}
      initial={{ opacity: 0, y: 30, scale: 0.95 }}
      animate={inView ? { opacity: 1, y: 0, scale: 1 } : {}}
      transition={{ duration: 0.5, delay: (index % 3) * 0.08 }}
      className="relative group w-full"
    >
      <div
        className="h-full border border-slate-200 p-5 bg-white rounded-sm transition-all duration-300 group-hover:border-[#85CED1] group-hover:shadow-[0_10px_30px_rgba(133,206,209,0.25)] group-hover:-translate-y-1 relative overflow-hidden flex flex-col justify-between"
      >
        {/* Top Header: 3D Avatar Profile Picture on Left + Occupation/Title on Right */}
        <div className="flex items-center gap-4">
          <div className="relative w-16 h-16 rounded-full p-0.5 bg-gradient-to-tr from-[#85CED1] via-[#6EC0C4] to-[#0E7C86] shadow-[0_0_15px_rgba(133,206,209,0.45)] flex-shrink-0">
            <img
              src={persona.avatar}
              alt={persona.role}
              className="w-full h-full object-cover rounded-full bg-slate-100"
            />
          </div>

          <div className="flex-1 min-w-0">
            <div className="text-base font-black text-slate-950 leading-tight">
              {persona.role}
            </div>
            <div className="text-xs font-bold text-[#0E7C86] mt-0.5 tracking-wide">
              {persona.title}
            </div>
          </div>
        </div>

        {/* Message below */}
        <div className="mt-4 p-3.5 bg-slate-50 border-l-4 border-[#85CED1] rounded-r-sm text-slate-700 text-xs font-semibold leading-relaxed">
          "{persona.quote}"
        </div>
      </div>
    </motion.div>
  );
}

export default function SocialProofSection() {
  const { ref: headerRef, inView: headerInView } = useInView(0.1);

  return (
    <section className="relative bg-white py-16 md:py-20 overflow-hidden border-b border-[#85CED1]/30">
      {/* Background decorations */}
      <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-[#85CED1]/15 rounded-full blur-[120px] -translate-y-1/2 translate-x-1/2 pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-[400px] h-[400px] bg-[#85CED1]/10 rounded-full blur-[100px] translate-y-1/2 -translate-x-1/2 pointer-events-none" />

      <div className="max-w-[1440px] mx-auto px-4 md:px-6 relative z-10">
        <div ref={headerRef as React.RefObject<HTMLDivElement>} className="text-center mb-10 md:mb-12">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={headerInView ? { opacity: 1, y: 0 } : {}}
            className="inline-flex items-center gap-2 px-3 py-1 border border-[#85CED1] bg-[#85CED1]/15 text-[#0E7C86] text-xs font-bold tracking-[0.2em] uppercase mb-4 rounded-sm"
          >
            Built For Builders
          </motion.div>
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            animate={headerInView ? { opacity: 1, y: 0 } : {}}
            transition={{ delay: 0.1 }}
            className="text-4xl md:text-5xl font-extrabold text-slate-950 mb-4 tracking-tight"
          >
            Who uses{" "}
            <span className="text-[#0E7C86]">Neesh AI?</span>
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={headerInView ? { opacity: 1, y: 0 } : {}}
            transition={{ delay: 0.2 }}
            className="text-slate-600 max-w-lg mx-auto font-medium"
          >
            From solo founders to product teams — anyone who wants to stop guessing and start building with confidence.
          </motion.p>
        </div>

        {/* Persona Grid — responsive 3 column grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {PERSONAS.map((persona, i) => (
            <div key={persona.role} className="flex">
              <PersonaChip persona={persona} index={i} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
