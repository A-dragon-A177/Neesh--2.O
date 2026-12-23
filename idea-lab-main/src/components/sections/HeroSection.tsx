import { motion, useScroll, useTransform } from "framer-motion";
import { Link } from "react-router-dom";

import Globe from "@/components/ui/Globe";

export default function HeroSection() {
  const { scrollYProgress } = useScroll();
  const opacity = useTransform(scrollYProgress, [0, 0.15], [1, 0]);
  const y = useTransform(scrollYProgress, [0, 0.15], [0, -80]);

  return (
    <section
      style={{ position: "relative" }}
      className="relative min-h-[88vh] bg-white flex items-center overflow-hidden"
    >
      {/* ── 3D Globe Background (White + Pantone 14-4812 Aqua Splash) ── */}
      <div className="absolute inset-0 w-full h-full z-0 flex items-center justify-center opacity-85">
        <Globe
          oceanColor="#ffffff"
          dots={{ color: "#58B9BE", size: 5, density: 8, allDots: false }}
          outlineColor="#85CED1"
          graticuleColor="#D4EFF0"
          markerConfig={{ markers: [], color: "#0E7C86", size: 40 }}
        />
      </div>

      {/* ── Soft White + Aqua Splash wash for crisp text legibility ── */}
      <div className="absolute inset-0 z-[1] bg-gradient-to-b from-white/80 via-white/55 to-white/90 pointer-events-none" />

      {/* Subtle Aqua Splash grid */}
      <div
        className="absolute inset-0 z-[2] opacity-[0.18] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />

      {/* Radial Aqua Splash glow accents */}
      <div className="absolute top-1/3 left-1/4 w-[500px] h-[500px] bg-[#85CED1]/25 blur-[140px] pointer-events-none z-[2]" />
      <div className="absolute bottom-1/4 right-1/3 w-72 h-72 bg-[#85CED1]/20 blur-[100px] pointer-events-none z-[2]" />

      {/* ── Hero Content ── */}
      <motion.div
        style={{ opacity, y, zIndex: 10, position: "relative" }}
        className="max-w-[1440px] mx-auto px-6 pt-32 pb-20 w-full text-center"
      >
        <div className="flex flex-col items-center">
          <div className="max-w-4xl mx-auto">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15, duration: 0.6 }}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 border border-[#85CED1] bg-[#85CED1]/15 backdrop-blur-md mb-8 rounded-sm"
            >
              <div className="w-1.5 h-1.5 bg-[#0E7C86] animate-pulse" />
              <span className="text-[#0E7C86] text-xs font-bold tracking-widest uppercase">
                AI-Powered Startup Development and Validation Platform
              </span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25, duration: 0.7 }}
              className="text-4xl md:text-5xl lg:text-6xl xl:text-7xl font-extrabold text-slate-950 leading-[1.1] tracking-tight mb-6"
            >
              With Great{" "}
              <span className="text-[#0E7C86] font-extrabold drop-shadow-[0_4px_18px_rgba(133,206,209,0.55)]">
                Ideas
              </span>{" "}
              Comes Great{" "}
              <span className="text-[#0E7C86] font-extrabold drop-shadow-[0_4px_18px_rgba(133,206,209,0.55)]">
                Responsibility
              </span>
            </motion.h1>

            <motion.h2
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35, duration: 0.6 }}
              className="text-2xl md:text-3xl lg:text-4xl font-extrabold text-slate-800 mb-6"
            >
              Find Your <span className="text-[#0E7C86]">Neesh</span> (Niche) in a Tailor-Made Startup Ecosystem
            </motion.h2>

            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.45, duration: 0.6 }}
              className="text-slate-600 text-lg md:text-xl leading-relaxed mb-10 max-w-3xl mx-auto font-medium"
            >
              Where founders build, validate, and launch — powered by real audience signals, short-form pitch reels, and community momentum.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.55, duration: 0.6 }}
              className="flex flex-col sm:flex-row gap-3 sm:gap-4 justify-center items-center w-full max-w-md sm:max-w-none mx-auto"
            >
              <Link
                to="/onboarding/founder"
                className="w-full sm:w-auto bg-[#85CED1] text-slate-950 font-extrabold px-8 py-4 text-sm hover:bg-[#6EC0C4] transition-all duration-200 animate-pulse-glow inline-block text-center rounded-sm"
              >
                Start Validating for Free
              </Link>
              <Link
                to="/sparks"
                className="w-full sm:w-auto border border-[#85CED1] bg-white/90 backdrop-blur-md text-slate-950 font-bold px-8 py-4 text-sm hover:bg-[#85CED1]/15 transition-all duration-200 inline-block text-center rounded-sm"
              >
                Explore Sparks
              </Link>
            </motion.div>
          </div>
        </div>
      </motion.div>

      {/* Bottom border line */}
      <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-[#85CED1] to-transparent z-10" />
    </section>
  );
}
