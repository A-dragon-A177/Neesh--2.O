import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, ArrowRight, CheckCircle2, TrendingUp } from 'lucide-react';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { DomainProofWidget } from '@/components/DomainProofWidget';
import { PioneerGradeBadge } from '@/components/pioneer/PioneerGradeBadge';
import { VISIBLE_GRADE_ROWS } from '@/constants/gradeLadder';
import { isPaidHuddlesEnabled } from '@/lib/featureFlags';

export const ForExplorers: React.FC = () => {
  useEffect(() => {
    document.title = "Neesh for Explorers — Monetize Your Domain Expertise";
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute(
        'content',
        'Become a verified Pioneer on Neesh. Review startup ideas in your domain, set your own fee, and build a permanent SEO-indexed profile.'
      );
    }
  }, []);

  // Section Z.4: Exactly 5 items in Explorer Offer Stack (no more, no less)
  const explorerOfferStack = [
    {
      title: "Browse 3 real Sparks before signing up",
      description: "Preview actual founder questions and hypotheses in your domain before creating an account.",
    },
    ...(isPaidHuddlesEnabled()
      ? [
          {
            title: "Build toward paid Huddles (grade-based)",
            description: "Max Huddle prices follow the official Explorer grade ladder as you advance.",
          },
        ]
      : [
          {
            title: "Earn Signatures in your domain",
            description: "Build a verified track record by helping founders validate real startup ideas.",
          },
        ]),
    {
      title: "Commission-free 90 days (Founding Explorer)",
      description: "The first 65 verified Explorers pay 0% platform commission on all earnings for 90 days.",
    },
    {
      title: "Founding Explorer badge & free Huddles",
      description: "Build verifiable domain proof with Signatures and Huddles while keeping your Founding Explorer status.",
    },
    {
      title: "Permanent Pioneer profile (public, SEO-indexed)",
      description: "A verifiable public profile showcasing your domain track record, points, and verified ratings.",
    },
  ];

  // Canonical v3 Explorer grade ladder read from shared config
  const gradeRoadmap = VISIBLE_GRADE_ROWS;

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col relative overflow-hidden">
      <div
        className="fixed inset-0 opacity-[0.14] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />
      <div className="fixed top-1/4 right-1/4 w-[480px] h-[480px] bg-[#85CED1]/20 blur-[140px] pointer-events-none" />

      <Navbar />

      <main className="relative z-10 flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full">
        {/* Hero Section */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-sm bg-[#85CED1]/15 border border-[#85CED1] text-[#0E7C86] text-xs font-bold uppercase tracking-widest mb-5">
            <Sparkles className="w-3.5 h-3.5" /> For Industry Explorers
          </div>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-950 mb-4">
            Monetize Your Domain Experience as a <span className="text-[#0E7C86]">Pioneer</span>
          </h1>
          <p className="text-slate-600 text-lg max-w-2xl mx-auto mb-8 font-medium">
            Review real startup hypotheses on your schedule. Build an enduring search-indexed record of your domain insight.
          </p>

          <div className="flex justify-center mb-8">
            <DomainProofWidget />
          </div>

          <div className="flex justify-center gap-4">
            <Link
              to="/onboarding/explorer"
              className="px-8 py-3.5 rounded-sm font-extrabold bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 transition-all animate-pulse-glow flex items-center gap-2"
            >
              Join as Explorer <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {/* Explorer Offer Stack (Strictly 5 Items - Section Z.4) */}
        <div className="mt-12 bg-white border border-[#85CED1]/60 rounded-sm p-8 shadow-[0_10px_32px_rgba(133,206,209,0.16)]">
          <div className="text-center mb-8">
            <h2 className="text-2xl font-extrabold text-slate-950 mb-2">The Explorer Value Stack</h2>
            <p className="text-sm text-slate-600 font-medium">Pure meritocracy: objective ratings, transparent fees, permanent credit.</p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            {explorerOfferStack.map((item, index) => (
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

        {/* Grade Progression Table */}
        <div className="mt-12 bg-white border border-[#85CED1]/60 rounded-sm p-8 shadow-[0_10px_32px_rgba(133,206,209,0.14)]">
          <div className="flex items-center gap-2 mb-2 text-[#0E7C86] font-bold text-xs uppercase tracking-wider">
            <TrendingUp className="w-4 h-4" /> Grade Progression
          </div>
          <h2 className="text-2xl font-extrabold text-slate-950 mb-3">Explorer Grade Ladder &amp; Huddle Price Caps</h2>
          <p className="text-slate-600 text-sm mb-6 leading-relaxed">
            Every new Explorer starts at <strong>New Explorer</strong> (free only). Earn Signatures, complete Huddles, keep a strong rating and active streak to advance through Scout, Seed, Rising, and Pro.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#85CED1]/50 text-slate-600 text-xs uppercase">
                  <th className="py-3 px-4 font-bold">Grade</th>
                  <th className="py-3 px-4 font-bold">Signatures</th>
                  <th className="py-3 px-4 font-bold">Huddles</th>
                  <th className="py-3 px-4 font-bold">Rating</th>
                  <th className="py-3 px-4 font-bold">Days / Streak</th>
                  {isPaidHuddlesEnabled() && <th className="py-3 px-4 font-bold">Max Huddle Price</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {gradeRoadmap.map((tier) => (
                  <tr key={tier.grade} className="hover:bg-[#85CED1]/10 transition-colors">
                    <td className="py-3 px-4 font-semibold">
                      <PioneerGradeBadge grade={tier.grade} size="sm" />
                    </td>
                    <td className="py-3 px-4 text-slate-700 font-medium">{tier.founders}</td>
                    <td className="py-3 px-4 text-slate-700 font-medium">
                      {tier.huddles}{tier.paidHuddles > 0 ? ` (${tier.paidHuddles} paid)` : ''}
                    </td>
                    <td className="py-3 px-4 text-slate-700 font-medium">
                      {tier.minRating !== null ? `${tier.minRating.toFixed(2)}+` : '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-700 font-medium">
                      {tier.days}d / {tier.streak}d
                    </td>
                    {isPaidHuddlesEnabled() && (
                      <td className="py-3 px-4 text-[#0E7C86] font-bold">
                        {tier.priceLabel}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Grade ladder ends at Pro; Master and Elite stay hidden until formally launched (J16). */}

        {/* Bottom CTA Banner */}
        <div className="mt-14 text-center bg-white border border-[#85CED1] rounded-sm p-10 shadow-[0_12px_36px_rgba(133,206,209,0.2)]">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950 mb-3">Ready to Monetize Your Domain Knowledge?</h2>
          <p className="text-slate-600 text-sm sm:text-base max-w-xl mx-auto mb-6 font-medium">
            Join the founding cohort of Pioneers. Review real sparks, set your own interaction fee, and build a lasting domain reputation.
          </p>
          <Link
            to="/onboarding/explorer"
            className="inline-flex items-center gap-2 px-8 py-3.5 rounded-sm font-extrabold bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 transition-all animate-pulse-glow text-sm sm:text-base"
          >
            Join as Explorer <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </main>

      <FooterSection />
    </div>
  );
};

export default ForExplorers;
