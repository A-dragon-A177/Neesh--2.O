import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, ArrowRight, CheckCircle2 } from 'lucide-react';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { DomainProofWidget } from '@/components/DomainProofWidget';

export const ForFounders: React.FC = () => {
  useEffect(() => {
    document.title = "Neesh for Founders — High-Velocity Startup Validation";

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute('content', 'Validate your startup with domain-specific Pioneers. 3 interactions guaranteed in 7 days or full credits back.');
    }
  }, []);

  // Section Z.4: Exactly 5 items in Founder Offer Stack (no more, no less)
  const founderOfferStack = [
    {
      title: "Post your Spark (free)",
      description: "Submit your idea and domain hypothesis to gather initial signals from verified domain professionals.",
    },
    {
      title: "Sprint $1/day",
      description: "Low-friction, high-velocity daily sprint acceleration for focused startup validation.",
    },
    {
      title: "2-day free period + 1 free Sprint day",
      description: "Experience immediate momentum with initial free days included before any commitment.",
    },
    {
      title: "3 Pioneer interactions guaranteed in 7 days or credits back",
      description: "Receive deep, actionable feedback from 3+ Rising Pioneers within a 7-day Sprint or get 100% of credits refunded.",
    },
    {
      title: "Direct Explorer Request",
      description: "Directly commission targeted deep-dive interactions with specific verified industry Pioneers.",
    },
  ];

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col relative overflow-hidden">
      <div
        className="fixed inset-0 opacity-[0.14] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />
      <div className="fixed top-1/4 left-1/4 w-[480px] h-[480px] bg-[#85CED1]/20 blur-[140px] pointer-events-none" />

      <Navbar />

      <main className="relative z-10 flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full">
        {/* Hero Section */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-sm bg-[#85CED1]/15 border border-[#85CED1] text-[#0E7C86] text-xs font-bold uppercase tracking-widest mb-5">
            <Sparkles className="w-3.5 h-3.5" /> For Startup Founders
          </div>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-950 mb-4">
            Real Feedback from Verified <span className="text-[#0E7C86]">Domain Pioneers</span>
          </h1>
          <p className="text-slate-600 text-lg max-w-2xl mx-auto mb-8 font-medium">
            Stop pitching into the void. Get structured, high-signal feedback from experienced practitioners in your exact industry.
          </p>

          <div className="flex justify-center mb-8">
            <DomainProofWidget />
          </div>

          <div className="flex justify-center gap-4">
            <Link
              to="/onboarding/founder"
              className="px-8 py-3.5 rounded-sm font-extrabold bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 transition-all animate-pulse-glow flex items-center gap-2"
            >
              Post your Spark (free) <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {/* Founder Offer Stack (Strictly 5 Items - Section Z.4) */}
        <div className="mt-14 bg-white border border-[#85CED1]/60 rounded-sm p-8 shadow-[0_10px_32px_rgba(133,206,209,0.16)]">
          <div className="text-center mb-8">
            <h2 className="text-2xl font-extrabold text-slate-950 mb-2">The Founder Guarantee & Offer Stack</h2>
            <p className="text-sm text-slate-600 font-medium">Everything you need to validate your hypothesis with zero risk.</p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            {founderOfferStack.map((item, index) => (
              <div
                key={index}
                className={`p-5 rounded-sm border border-slate-200 bg-slate-50/70 hover:border-[#85CED1] transition-all ${
                  index === 4 ? 'sm:col-span-2' : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#0E7C86] flex-shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-bold text-slate-950 text-base mb-1">{item.title}</h3>
                    <p className="text-slate-600 text-sm leading-relaxed">{item.description}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>

      <FooterSection />
    </div>
  );
};

export default ForFounders;
