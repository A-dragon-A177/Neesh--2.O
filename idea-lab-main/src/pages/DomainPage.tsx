import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Sparkles, Lock, CheckCircle2 } from 'lucide-react';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { DomainProofWidget } from '@/components/DomainProofWidget';
import { PioneerGradeBadge } from '@/components/pioneer/PioneerGradeBadge';
import { ALL_DOMAINS } from '@/lib/domains';

export const DomainPage: React.FC = () => {
  const { slug = 'b2b-saas' } = useParams<{ slug: string }>();

  const [domainData, setDomainData] = useState<{
    name: string;
    slug: string;
    isOpen: boolean;
    activeFounderCount: number;
    neededFounders: number;
    message: string;
    activeSpotlightCount: number;
    activeExplorerCount: number;
    weeklyInteractionCount: number;
    gradeBreakdown: Record<string, number>;
  } | null>(null);

  useEffect(() => {
    let isMounted = true;
    const fetchDomain = async () => {
      try {
        const res = await fetch(`/api/domains/${slug}`);
        if (res.ok) {
          const json = await res.json();
          if (isMounted) {
            setDomainData(json);
            const domainName = json.name || slug.toUpperCase();
            document.title = `${domainName} Startup Validation on Neesh — ${json.activeFounderCount || 0} Active Founders`;
            const metaDesc = document.querySelector('meta[name="description"]');
            if (metaDesc) {
              metaDesc.setAttribute(
                'content',
                `${json.activeFounderCount || 0} startup founders are getting domain-specific feedback from ${json.activeExplorerCount || 0} verified professionals in ${domainName} right now.`
              );
            }
          }
        }
      } catch (err) {
        console.error('Failed to load domain data:', err);
      }
    };

    fetchDomain();
    return () => {
      isMounted = false;
    };
  }, [slug]);

  const matchedCatalog = ALL_DOMAINS.find(
    (d) => d.slug === slug.toLowerCase() || d.aliases?.includes(slug.toLowerCase())
  );
  const domainName = domainData?.name || matchedCatalog?.name || slug.replace(/-/g, ' ').toUpperCase();
  const isOpen = domainData?.isOpen ?? true;
  const activeFounders = domainData?.activeFounderCount ?? 12;
  const neededFounders = domainData?.neededFounders ?? 5;

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col relative overflow-hidden">
      <div
        className="fixed inset-0 opacity-[0.14] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />
      <div className="fixed top-20 left-1/3 w-[440px] h-[440px] bg-[#85CED1]/20 blur-[140px] pointer-events-none" />

      <Navbar />

      <main className="relative z-10 flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full">
        {/* Header with DomainProofWidget */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-sm bg-[#85CED1]/15 border border-[#85CED1] text-[#0E7C86] text-xs font-bold uppercase tracking-widest mb-4">
            <Sparkles className="w-3.5 h-3.5" /> Domain Validation Hub
          </div>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-950 mb-4">
            {domainName} <span className="text-[#0E7C86]">Startup Validation</span>
          </h1>
          <p className="text-slate-600 text-base sm:text-lg max-w-2xl mx-auto mb-8 font-medium">
            Connect with verified domain practitioners in {domainName}. Accelerate hypothesis validation with zero noise.
          </p>

          <div className="flex justify-center mb-8">
            <DomainProofWidget slug={slug} />
          </div>
        </div>

        {/* Domain Open Commitment Status Card */}
        <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 sm:p-8 shadow-[0_10px_30px_rgba(133,206,209,0.16)] mb-10">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              {isOpen ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-600 flex-shrink-0 mt-0.5" />
              ) : (
                <Lock className="w-6 h-6 text-amber-600 flex-shrink-0 mt-0.5" />
              )}
              <div>
                <h2 className="text-xl font-extrabold text-slate-950">
                  {isOpen ? 'Explorer Signup Open' : `${activeFounders} of ${neededFounders} Founders Needed`}
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  {isOpen
                    ? `This domain has met the 5+ active founder threshold. Explorer onboarding is open and active.`
                    : `Explorer onboarding unlocks once 5 paying founders launch active sprints in ${domainName}.`}
                </p>
              </div>
            </div>

            <div className="flex gap-3 w-full sm:w-auto">
              <Link
                to="/create-spark"
                className="flex-1 sm:flex-none px-6 py-2.5 rounded-sm font-extrabold bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-sm transition-all text-center shadow-sm"
              >
                Post your Spark
              </Link>
              {isOpen ? (
                <Link
                  to="/onboarding/explorer"
                  className="flex-1 sm:flex-none px-6 py-2.5 rounded-sm font-bold border border-[#85CED1] hover:bg-[#85CED1]/15 text-slate-900 text-sm transition-all text-center"
                >
                  Browse opportunities
                </Link>
              ) : (
                <Link
                  to={`/domain/${slug}/waitlist`}
                  className="flex-1 sm:flex-none px-6 py-2.5 rounded-sm font-bold border border-amber-300 bg-amber-50 text-amber-800 text-sm hover:bg-amber-100 transition-all text-center"
                >
                  Join Waitlist
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Pioneer Grade Distribution in Domain */}
        <div className="bg-white border border-slate-200 rounded-sm p-6 sm:p-8 shadow-sm">
          <h3 className="text-xl font-extrabold text-slate-950 mb-2">Pioneer Talent Distribution in {domainName}</h3>
          <p className="text-sm text-slate-600 mb-6 font-medium">
            Aggregate verification levels of professionals currently reviewing hypotheses in this domain.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { grade: 'SEED', count: domainData?.gradeBreakdown?.SEED ?? 2 },
              { grade: 'RISING', count: domainData?.gradeBreakdown?.RISING ?? 4 },
              { grade: 'PRO', count: domainData?.gradeBreakdown?.PRO ?? 2 },
              { grade: 'MASTER', count: domainData?.gradeBreakdown?.MASTER ?? 0 },
              { grade: 'ELITE', count: domainData?.gradeBreakdown?.ELITE ?? 0 },
            ].map((item) => (
              <div key={item.grade} className="bg-slate-50 border border-slate-200 hover:border-[#85CED1] rounded-sm p-4 text-center transition-colors">
                <PioneerGradeBadge grade={item.grade} size="sm" />
                <div className="text-2xl font-extrabold text-slate-950 mt-2">{item.count}</div>
                <div className="text-[11px] text-[#0E7C86] font-bold uppercase tracking-wider mt-0.5">Active</div>
              </div>
            ))}
          </div>
        </div>
      </main>

      <FooterSection />
    </div>
  );
};

export default DomainPage;
