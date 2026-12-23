import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, ArrowRight, CheckCircle2, TrendingUp, Award, Lock, Mail } from 'lucide-react';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { DomainProofWidget } from '@/components/DomainProofWidget';
import { PioneerGradeBadge } from '@/components/pioneer/PioneerGradeBadge';

export const ForExplorers: React.FC = () => {
  const [eliteEmail, setEliteEmail] = useState('');
  const [eliteInterestSent, setEliteInterestSent] = useState(false);

  const handleEliteInterest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!eliteEmail.trim()) return;
    window.location.href = `mailto:pioneers@neesh.ai?subject=Elite%20Pioneer%20Interest&body=Email%3A%20${encodeURIComponent(eliteEmail.trim())}`;
    setEliteInterestSent(true);
  };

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
    {
      title: "Set your own fee (grade-based)",
      description: "Charge between ₹100 and ₹10,000 per interaction based on your objective Pioneer Grade.",
    },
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

  // V20 Phase 1: Grade progression table with Scout unpaid entry tier
  const gradeRoadmap = [
    { grade: 'SCOUT', interactions: 0, war: '—', range: 'Free' },
    { grade: 'SEED', interactions: 3, war: '3.50+', range: '₹100–₹500' },
    { grade: 'RISING', interactions: 3, war: '3.80+', range: '₹300–₹1,500' },
    { grade: 'PRO', interactions: 10, war: '4.00+', range: '₹800–₹3,000' },
    { grade: 'MASTER', interactions: 25, war: '4.30+', range: '₹1,500–₹6,000' },
    { grade: 'ELITE', interactions: 50, war: '4.50+', range: '₹3,000–₹10,000' },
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
          <h2 className="text-2xl font-extrabold text-slate-950 mb-3">Pioneer Grade Progression & Fee Ceilings</h2>
          <p className="text-slate-600 text-sm mb-6 leading-relaxed">
            Your Pioneer grade grows with every interaction. All new Explorers start at Scout (free entry tier). Completing 3 free interactions with 3.50+ WAR graduates you to Seed Pioneer (₹100–₹500/interaction). Elite grade (50 completed paid interactions, 4.5+ average rating) unlocks ₹10,000/interaction and direct outreach from top-tier founders.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#85CED1]/50 text-slate-600 text-xs uppercase">
                  <th className="py-3 px-4 font-bold">Pioneer Grade</th>
                  <th className="py-3 px-4 font-bold">Interactions Required</th>
                  <th className="py-3 px-4 font-bold">WAR Required</th>
                  <th className="py-3 px-4 font-bold">Allowed Fee Range</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {gradeRoadmap.map((tier) => (
                  <tr key={tier.grade} className="hover:bg-[#85CED1]/10 transition-colors">
                    <td className="py-3 px-4 font-semibold">
                      <PioneerGradeBadge grade={tier.grade} size="sm" />
                    </td>
                    <td className="py-3 px-4 text-slate-700 font-medium">
                      {tier.grade === 'SCOUT'
                        ? '0 (Entry)'
                        : tier.grade === 'SEED'
                        ? '3 free interactions'
                        : `${tier.interactions}+ verified`}
                    </td>
                    <td className="py-3 px-4 text-slate-700 font-medium">
                      {tier.war}
                    </td>
                    <td className="py-3 px-4 text-[#0E7C86] font-bold">
                      {tier.range}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Elite Tier Roadmap Section */}
        <div className="mt-12 bg-gradient-to-br from-[#85CED1]/15 via-white to-slate-50 border border-[#85CED1] rounded-sm p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] text-[#0E7C86] text-xs font-bold uppercase tracking-wider">
              <Lock className="w-3 h-3" /> Currently in Beta
            </div>
          </div>

          <h2 className="text-2xl font-extrabold text-slate-950 mb-3 flex items-center gap-3">
            <Award className="w-6 h-6 text-[#0E7C86]" /> Elite Pioneer Tier
          </h2>
          <p className="text-slate-600 text-sm leading-relaxed mb-6 font-medium">
            Elite is the highest Pioneer grade — reserved for Explorers who have proven consistent, top-rated domain insight across 50+ verified interactions. It is currently in beta, meaning we are onboarding a small cohort and refining the tier mechanics before opening it broadly.
          </p>

          <div className="grid sm:grid-cols-2 gap-5 mb-8">
            <div className="p-5 rounded-sm bg-white border border-slate-200">
              <h3 className="text-sm font-bold uppercase tracking-wider text-[#0E7C86] mb-4">Requirements to Reach Elite</h3>
              <ul className="space-y-2.5 text-sm text-slate-700">
                <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-[#0E7C86] flex-shrink-0" />50+ verified paid interactions</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-[#0E7C86] flex-shrink-0" />4.50+ Weighted Average Rating (WAR)</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-[#0E7C86] flex-shrink-0" />6+ months of continuous active presence</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-[#0E7C86] flex-shrink-0" />No recent disputes or policy violations</li>
              </ul>
              <p className="text-xs text-slate-500 mt-4">
                Estimated time to reach Elite from Scout:{' '}
                <span className="text-slate-900 font-semibold">typically 8–18 months</span> of consistent activity.
              </p>
            </div>

            <div className="p-5 rounded-sm bg-white border border-slate-200">
              <h3 className="text-sm font-bold uppercase tracking-wider text-[#0E7C86] mb-4">What Elite Unlocks</h3>
              <ul className="space-y-2.5 text-sm text-slate-700">
                <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />Fee ceiling ₹3,000–₹10,000 / interaction</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />Priority matching with top-tier founders</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />Direct inbound requests from founders</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />Elite badge on public Pioneer profile</li>
              </ul>
            </div>
          </div>

          <div className="p-5 rounded-sm bg-white border border-[#85CED1]/60">
            <div className="flex items-center gap-2 mb-3">
              <Mail className="w-4 h-4 text-[#0E7C86]" />
              <h3 className="text-sm font-bold text-slate-950">Express Early Interest in Elite</h3>
            </div>
            <p className="text-xs text-slate-600 mb-4">
              We'll notify you when the Elite beta opens to new Pioneers and give you a head start on requirements.
            </p>
            {eliteInterestSent ? (
              <div className="flex items-center gap-2 text-sm text-emerald-700 font-semibold">
                <CheckCircle2 className="w-4 h-4" /> Interest noted — we'll reach out when Elite opens.
              </div>
            ) : (
              <form onSubmit={handleEliteInterest} className="flex gap-3 flex-col sm:flex-row">
                <input
                  type="email"
                  required
                  value={eliteEmail}
                  onChange={(e) => setEliteEmail(e.target.value)}
                  placeholder="your@email.com"
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-sm px-4 py-2.5 text-sm text-slate-950 placeholder-slate-400 focus:outline-none focus:border-[#0E7C86] transition-colors"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-bold text-sm transition-all whitespace-nowrap"
                >
                  Notify Me
                </button>
              </form>
            )}
          </div>
        </div>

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
