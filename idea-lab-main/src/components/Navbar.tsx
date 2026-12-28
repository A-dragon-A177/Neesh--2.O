import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Home, Layers, Eye, CreditCard, LogIn, ArrowRight, Sparkles, PlusCircle, LayoutDashboard, Flame, Heart, Search, Clapperboard } from "lucide-react";
import { BetaBadgeLight } from "./BetaBadge";
import { NeeshLogo } from "./NeeshLogo";
import { useAuth } from "@/hooks/useAuth";
import { NotificationBell } from "./NotificationBell";

const NAV_ITEMS = [
  { label: "Home", to: "/", icon: Home },
  { label: "Sparks", to: "/sparks", icon: Flame },
  { label: "Spotlight", to: "/spotlight", icon: Eye },
  { label: "Pitch", to: "/pitch", icon: Clapperboard },
  { label: "Explorers", to: "/explorers", icon: Layers },
  { label: "For Founders", to: "/for-founders", icon: Sparkles },
  { label: "For Explorers", to: "/for-explorers", icon: Layers },
  { label: "Pricing", to: "/pricing", icon: CreditCard },
];

export default function Navbar() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navQuery, setNavQuery] = useState("");
  const location = useLocation();

  const handleNavSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = navQuery.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
    setMobileOpen(false);
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [mobileOpen]);

  // Close on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const closeMobile = useCallback(() => setMobileOpen(false), []);

  return (
    <motion.nav
      initial={{ y: -80, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.6, ease: "easeOut" }}
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled
          ? "bg-white border-b border-slate-200 shadow-md"
          : "bg-white border-b border-slate-200/80 shadow-sm"
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-4 md:px-6 h-14 md:h-16 flex items-center justify-between overflow-visible">
        <div className="flex items-center gap-2 h-full overflow-hidden">
          <Link to="/" className="flex items-center shrink-0 max-h-full">
            <NeeshLogo size="sm" showText={false} />
          </Link>
          <BetaBadgeLight variant="glow" type="beta" />
        </div>

        <div className="hidden md:flex items-center gap-3 xl:gap-5 h-full min-w-0">
          {NAV_ITEMS.map((item) => {
            const isActive = location.pathname === item.to;
            return (
              <Link
                key={item.label}
                to={item.to}
                className={`text-sm whitespace-nowrap shrink-0 transition-all duration-200 font-semibold relative py-1.5 ${
                  isActive 
                    ? "text-[#0E7C86] font-extrabold" 
                    : "text-slate-700 hover:text-slate-950"
                }`}
              >
                {item.label}
                {isActive && (
                  <motion.div
                    layoutId="activeNavLine"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#85CED1]"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  />
                )}
              </Link>
            );
          })}
        </div>

        <div className="hidden md:flex items-center gap-2 shrink-0">
          <form onSubmit={handleNavSearch} className="relative shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={navQuery}
              onChange={(e) => setNavQuery(e.target.value)}
              placeholder="Search startups..."
              aria-label="Search startups and Sparks"
              className="h-8 w-36 xl:w-48 rounded-sm border border-slate-200 bg-slate-50/70 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#85CED1] focus:bg-white focus:outline-none"
            />
          </form>
          {user ? (
            <>
              <NotificationBell />
              <Link
                to="/following"
                className="flex items-center gap-1 whitespace-nowrap shrink-0 px-2.5 py-2 rounded-sm border border-slate-200 bg-white text-slate-700 hover:border-[#85CED1] font-semibold text-xs transition-colors"
                title="Following & Saved"
              >
                <Heart className="w-3.5 h-3.5 text-[#0E7C86]" /> Following
              </Link>
              <Link
                to="/onboarding/founder"
                className="flex items-center gap-1.5 whitespace-nowrap shrink-0 px-3.5 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-xs shadow-sm transition-all"
              >
                <PlusCircle className="w-3.5 h-3.5" /> Post Spark
              </Link>
              <Link
                to="/dashboard/founder"
                className="flex items-center gap-1.5 whitespace-nowrap shrink-0 px-3 py-2 rounded-sm border border-[#85CED1]/60 bg-white text-slate-800 hover:bg-[#85CED1]/15 font-semibold text-xs transition-colors"
              >
                <LayoutDashboard className="w-3.5 h-3.5 text-[#0E7C86]" /> Dashboard
              </Link>
            </>
          ) : (
            <>
              <Link
                to="/onboarding/founder"
                className="flex items-center gap-1.5 whitespace-nowrap shrink-0 px-4 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-xs transition-all shadow-sm"
              >
                <PlusCircle className="w-3.5 h-3.5" /> Post a Spark
              </Link>
              <Link to="/login" className="text-slate-700 hover:text-[#0E7C86] text-sm whitespace-nowrap shrink-0 transition-colors px-3 py-2 font-semibold">
                Sign in
              </Link>
            </>
          )}
        </div>

        {/* Mobile bell + hamburger */}
        <div className="md:hidden flex items-center gap-1.5">
          {user && <NotificationBell />}
          <button
            className="text-slate-800 w-10 h-10 flex flex-col items-center justify-center gap-1.5 focus:outline-none"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle Menu"
          >
          <div className={`w-6 h-0.5 bg-slate-900 transition-all duration-300 ${mobileOpen ? "rotate-45 translate-y-2" : ""}`} />
          <div className={`w-6 h-0.5 bg-slate-900 transition-all duration-300 ${mobileOpen ? "opacity-0" : ""}`} />
          <div className={`w-6 h-0.5 bg-slate-900 transition-all duration-300 ${mobileOpen ? "-rotate-45 -translate-y-2" : ""}`} />
        </button>
        </div>
      </div>

      {/* ── Mobile Bottom Sheet Menu ── */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="md:hidden fixed inset-0 bg-black/40 backdrop-blur-sm z-40"
              onClick={closeMobile}
            />

            {/* Sheet */}
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-slate-200 rounded-t-[20px] shadow-[0_-4px_32px_rgba(0,0,0,0.15)] overflow-hidden"
              style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
            >
              {/* Drag handle */}
              <div className="flex justify-center pt-3 pb-2">
                <div className="w-9 h-1 bg-slate-300 rounded-full" />
              </div>

              {/* Navigation links */}
              <div className="px-5 pb-2">
                <form onSubmit={handleNavSearch} className="pb-3 mb-2 border-b border-slate-100">
                  <div className="relative flex gap-2">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={navQuery}
                      onChange={(e) => setNavQuery(e.target.value)}
                      placeholder="Search tools, startups..."
                      aria-label="Search startups mobile"
                      className="flex-1 h-10 rounded-sm border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 focus:border-[#85CED1] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-3 h-10 rounded-sm bg-[#85CED1] text-slate-950 font-bold text-xs"
                    >
                      Go
                    </button>
                  </div>
                </form>
                {NAV_ITEMS.map((item) => {
                  const isActive = location.pathname === item.to;
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.label}
                      to={item.to}
                      className={`flex items-center gap-4 py-4 border-b border-slate-100 last:border-b-0 transition-colors ${
                        isActive ? "text-[#0E7C86]" : "text-slate-900"
                      }`}
                      onClick={closeMobile}
                    >
                      <div className={`w-10 h-10 rounded-sm flex items-center justify-center ${
                        isActive ? "bg-[#85CED1]/20 border border-[#85CED1]" : "bg-slate-100"
                      }`}>
                        <Icon className={`w-5 h-5 ${isActive ? "text-[#0E7C86]" : "text-slate-700"}`} />
                      </div>
                      <span className={`text-base font-sans ${isActive ? "font-bold text-[#0E7C86]" : "font-semibold text-slate-900"}`}>
                        {item.label}
                      </span>
                      {isActive && (
                        <div className="ml-auto w-2 h-2 rounded-full bg-[#85CED1] shadow-[0_0_8px_#85CED1]" />
                      )}
                    </Link>
                  );
                })}
              </div>

              {/* CTA buttons */}
              <div className="px-5 pt-3 pb-4 space-y-3 border-t border-slate-100">
                <div className="flex gap-3">
                  {user ? (
                    <>
                      <Link
                        to="/onboarding/founder"
                        className="flex-1 flex items-center justify-center gap-2 py-3.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all active:scale-[0.98]"
                        onClick={closeMobile}
                      >
                        <PlusCircle className="w-4 h-4" />
                        Post Spark
                      </Link>
                      <Link
                        to="/dashboard/founder"
                        className="flex-1 flex items-center justify-center gap-2 py-3.5 rounded-sm border border-[#85CED1]/60 text-slate-900 font-semibold text-sm transition-colors active:bg-[#85CED1]/10"
                        onClick={closeMobile}
                      >
                        <LayoutDashboard className="w-4 h-4 text-[#0E7C86]" />
                        Dashboard
                      </Link>
                    </>
                  ) : (
                    <>
                      <Link
                        to="/login"
                        className="flex-1 flex items-center justify-center gap-2 py-3.5 rounded-sm border border-slate-200 text-slate-900 font-semibold text-sm transition-colors active:bg-slate-100"
                        onClick={closeMobile}
                      >
                        <LogIn className="w-4 h-4" />
                        Sign in
                      </Link>
                      <Link
                        to="/onboarding/founder"
                        className="flex-1 flex items-center justify-center gap-2 py-3.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all active:scale-[0.98]"
                        onClick={closeMobile}
                      >
                        Post Spark
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </motion.nav>
  );
}
