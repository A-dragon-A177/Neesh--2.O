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
              <h2 className="text-xl font-extrabold text-slate-950">How do New and Scout grades advance to paid Huddles?</h2>
            </div>
            <p className="text-slate-600 text-sm leading-relaxed">
              Every Explorer starts at New Pioneer (free Huddles only) and progresses through Scout (free only), Seed (up to ₹399), Rising (up to ₹799), and Pro (up to ₹1,999 when enabled) based on trusted founder Signatures, completed Huddles, rating, tenure, and streak—always approved by an admin.
            </p>
          </div>

          <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 shadow-sm">
            <h2 className="text-lg font-extrabold text-slate-950 mb-3">What are the Pioneer Grade requirements and max Huddle prices?</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[#85CED1]/50 text-slate-600 text-xs uppercase">
                    <th className="py-2.5 px-3 font-bold">Grade</th>
                    <th className="py-2.5 px-3 font-bold">Trusted Founders</th>
                    <th className="py-2.5 px-3 font-bold">Huddles / Paid</th>
                    <th className="py-2.5 px-3 font-bold">Rating / Days / Streak</th>
                    <th className="py-2.5 px-3 font-bold">Max Huddle Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-700">
                  <tr className="hover:bg-[#85CED1]/10">
                    <td className="py-2.5 px-3"><PioneerGradeBadge grade="NEW" size="sm" /></td>
                    <td className="py-2.5 px-3">0 (Entry)</td>
                    <td className="py-2.5 px-3">0 / 0</td>
                    <td className="py-2.5 px-3">—</td>
                    <td className="py-2.5 px-3 text-slate-500 font-medium">Free only</td>
                  </tr>
                  <tr className="hover:bg-[#85CED1]/10">
                    <td className="py-2.5 px-3"><PioneerGradeBadge grade="SCOUT" size="sm" /></td>
                    <td className="py-2.5 px-3">5</td>
                    <td className="py-2.5 px-3">2 / 0</td>
                    <td className="py-2.5 px-3">3.80+ / 14d / 7d</td>
                    <td className="py-2.5 px-3 text-slate-500 font-medium">Free only</td>
                  </tr>
                  <tr className="hover:bg-[#85CED1]/10">
                    <td className="py-2.5 px-3"><PioneerGradeBadge grade="SEED" size="sm" /></td>
                    <td className="py-2.5 px-3">16</td>
                    <td className="py-2.5 px-3">5 / 0</td>
                    <td className="py-2.5 px-3">4.10+ / 30d / 15d</td>
                    <td className="py-2.5 px-3 text-[#0E7C86] font-bold">Up to ₹399 (min ₹199)</td>
                  </tr>
                  <tr className="hover:bg-[#85CED1]/10">
                    <td className="py-2.5 px-3"><PioneerGradeBadge grade="RISING" size="sm" /></td>
                    <td className="py-2.5 px-3">36</td>
                    <td className="py-2.5 px-3">11 / 0</td>
                    <td className="py-2.5 px-3">4.15+ / 90d / 22d</td>
                    <td className="py-2.5 px-3 text-[#0E7C86] font-bold">Up to ₹799 (min ₹199)</td>
                  </tr>
                  <tr className="hover:bg-[#85CED1]/10">
                    <td className="py-2.5 px-3"><PioneerGradeBadge grade="PRO" size="sm" /></td>
                    <td className="py-2.5 px-3">65</td>
                    <td className="py-2.5 px-3">20 / 8 paid</td>
                    <td className="py-2.5 px-3">4.25+ / 150d / 27d</td>
                    <td className="py-2.5 px-3 text-[#0E7C86] font-bold">Up to ₹1,999 (min ₹199)</td>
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
              The first 65 Explorers platform-wide receive the Founding Explorer badge and 0% commission for their first 90 days, retaining 100% of their eligible interaction and Huddle fees.
            </p>
          </div>
        </div>
      </main>

      <FooterSection />
    </div>
  );
};

export default ExplorerFAQ;
