import React, { useEffect } from 'react';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { HelpCircle } from 'lucide-react';
import { PioneerGradeBadge } from '@/components/pioneer/PioneerGradeBadge';

export const ExplorerFAQ: React.FC = () => {
  useEffect(() => {
    document.title = "Explorer FAQ — Pioneer Grades & Economics | Neesh";
  }, []);

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col relative overflow-hidden">
      <div
        className="fixed inset-0 opacity-[0.14] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />

      <Navbar />

      <main className="relative z-10 flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto w-full">
        <div className="text-center mb-12">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-sm bg-[#85CED1]/15 border border-[#85CED1] text-[#0E7C86] text-xs font-bold uppercase tracking-widest mb-4">
            <HelpCircle className="w-3.5 h-3.5" /> Explorer Knowledge Base
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 mb-3">
            Frequently Asked <span className="text-[#0E7C86]">Questions</span>
          </h1>
          <p className="text-slate-600 text-sm font-medium">
            Everything you need to know about Pioneer Grades, verification, and economics on Neesh.
          </p>
        </div>

        <div className="space-y-6">
          <div className="bg-white border border-slate-200 hover:border-[#85CED1] rounded-sm p-6 shadow-sm transition-colors">
            <div className="flex items-center gap-3 mb-3">
              <PioneerGradeBadge grade="SCOUT" size="sm" />
              <h2 className="text-xl font-extrabold text-slate-950">What is Scout Pioneer grade and how do I graduate to Seed grade?</h2>
            </div>
            <p className="text-slate-600 text-sm leading-relaxed">
              All new Explorers start at Scout grade as an unpaid entry tier. Scout interactions are completely free (₹0 fee, no escrow, no payment). Founders still rate your feedback on a 1–5 scale, which computes toward your Weighted Average Rating (WAR). Once you complete at least 3 free interactions with a WAR of 3.50 or higher and verified LinkedIn, you automatically graduate to Seed Pioneer grade and can begin charging founders ₹100–₹500 per interaction.
            </p>
          </div>

          <div className="bg-white border border-slate-200 hover:border-[#85CED1] rounded-sm p-6 shadow-sm transition-colors">
            <div className="flex items-center gap-3 mb-3">
              <PioneerGradeBadge grade="ELITE" size="sm" />
              <h2 className="text-xl font-extrabold text-slate-950">How do I reach Elite grade?</h2>
            </div>
            <p className="text-slate-600 text-sm leading-relaxed">
              Elite is the highest Pioneer grade on Neesh. Reaching Elite requires 50 completed paid interactions and a weighted average rating of 4.5 or above. Reaching Master first (30 interactions, 4.3+ rating) is required, after which your final advancement to Elite includes admin review.
            </p>
          </div>

          <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 shadow-sm">
            <h2 className="text-lg font-extrabold text-slate-950 mb-3">What are the Pioneer Grade requirements and fee ranges?</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[#85CED1]/50 text-slate-600 text-xs uppercase">
                    <th className="py-2.5 px-3 font-bold">Grade</th>
                    <th className="py-2.5 px-3 font-bold">Interactions Required</th>
                    <th className="py-2.5 px-3 font-bold">WAR Required</th>
                    <th className="py-2.5 px-3 font-bold">Fee Range</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-700">
                  <tr className="hover:bg-[#85CED1]/10">
                    <td className="py-2.5 px-3"><PioneerGradeBadge grade="SCOUT" size="sm" /></td>
                    <td className="py-2.5 px-3">0 (Entry)</td>
                    <td className="py-2.5 px-3">—</td>
                    <td className="py-2.5 px-3 text-slate-500 font-medium">Free (Unpaid)</td>
                  </tr>
                  <tr className="hover:bg-[#85CED1]/10">
                    <td className="py-2.5 px-3"><PioneerGradeBadge grade="SEED" size="sm" /></td>
                    <td className="py-2.5 px-3">3 free</td>
                    <td className="py-2.5 px-3">3.50+</td>
                    <td className="py-2.5 px-3 text-[#0E7C86] font-bold">₹100–₹500</td>
                  </tr>
                  <tr className="hover:bg-[#85CED1]/10">
                    <td className="py-2.5 px-3"><PioneerGradeBadge grade="RISING" size="sm" /></td>
                    <td className="py-2.5 px-3">5</td>
                    <td className="py-2.5 px-3">3.80+</td>
                    <td className="py-2.5 px-3 text-[#0E7C86] font-bold">₹200–₹800</td>
                  </tr>
                  <tr className="hover:bg-[#85CED1]/10">
                    <td className="py-2.5 px-3"><PioneerGradeBadge grade="PRO" size="sm" /></td>
                    <td className="py-2.5 px-3">15</td>
                    <td className="py-2.5 px-3">4.00+</td>
                    <td className="py-2.5 px-3 text-[#0E7C86] font-bold">₹800–₹3,000</td>
                  </tr>
                  <tr className="hover:bg-[#85CED1]/10">
                    <td className="py-2.5 px-3"><PioneerGradeBadge grade="MASTER" size="sm" /></td>
                    <td className="py-2.5 px-3">30</td>
                    <td className="py-2.5 px-3">4.30+</td>
                    <td className="py-2.5 px-3 text-[#0E7C86] font-bold">₹3,000–₹6,000</td>
                  </tr>
                  <tr className="hover:bg-[#85CED1]/10">
                    <td className="py-2.5 px-3"><PioneerGradeBadge grade="ELITE" size="sm" /></td>
                    <td className="py-2.5 px-3">50</td>
                    <td className="py-2.5 px-3">4.50+</td>
                    <td className="py-2.5 px-3 text-[#0E7C86] font-bold">₹6,000–₹10,000</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 hover:border-[#85CED1] rounded-sm p-6 shadow-sm transition-colors">
            <h2 className="text-lg font-extrabold text-slate-950 mb-2">How are fees paid out?</h2>
            <p className="text-slate-600 text-sm leading-relaxed">
              Fees for Direct Requests are held in platform escrow upon founder payment. When you submit your feedback and the founder rates or completes the interaction, the escrow is released and your net payout is credited to your ledger account balance.
            </p>
          </div>

          <div className="bg-white border border-slate-200 hover:border-[#85CED1] rounded-sm p-6 shadow-sm transition-colors">
            <h2 className="text-lg font-extrabold text-slate-950 mb-2">What is the Founding Explorer benefit?</h2>
            <p className="text-slate-600 text-sm leading-relaxed">
              The first 65 Explorers platform-wide receive 0% commission for their first 90 days, retaining 100% of all founder fees. Furthermore, Neesh guarantees a ₹2,500 earnings baseline at Day 30: if you complete your commitments and earn less than ₹2,500, we credit the shortfall.
            </p>
          </div>
        </div>
      </main>

      <FooterSection />
    </div>
  );
};

export default ExplorerFAQ;
