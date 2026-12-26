import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { PioneerGradeBadge, PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import { FoundingExplorerBadge } from '@/components/FoundingExplorerBadge';
import apiClient from '@/lib/api';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { HuddlesInboxPanel } from '@/components/huddles/HuddlesInboxPanel';
import { AccessChatPanel } from '@/components/leads/AccessChatPanel';
import {
  MessageSquare,
  Clock,
  Wallet,
  ArrowRight,
  ShieldCheck,
  ExternalLink,
  KeyRound,
} from 'lucide-react';

interface ActiveInteraction {
  id: string;
  state: string;
  sparkDomain: string;
  founderRating?: number | null;
  fee_paise: string;
}

interface PendingDirectRequest {
  id: string;
  fee_paise: string;
  expiresAt: string;
}

interface AcceptedAccessGrant {
  projectId: string;
  projectTitle: string;
  projectSlug: string | null;
  accessMessage: string | null;
  accessLink: string | null;
  accessDecidedAt: string | null;
}

interface GradeProgressSummary {
  currentGrade: string;
  nextGrade: string | null;
  nextGradeLabel: string | null;
  progressPercent: number;
  nextMissingLine: string;
  underReview: boolean;
  uncountedSignatures: number;
  metrics: {
    signatures: number;
    signaturesRequired: number;
    huddles: number;
    huddlesRequired: number;
    paidHuddles: number;
    paidHuddlesRequired: number;
    rating: number;
    ratingRequired: number | null;
    daysOnNeesh: number;
    daysRequired: number;
    streakDays: number;
    streakRequired: number;
    missesLeft: number;
  };
}

interface WarningBannerData {
  active: boolean;
  currentRating: number | null;
  requiredRating: number | null;
  reviewDate: string | null;
  recentFeedback: string[];
}

interface ExplorerDashboardData {
  pioneerGrade: PioneerGrade;
  pioneerPoints: number;
  gradeProgressPercent: number;
  gradeProgress?: GradeProgressSummary;
  warningBanner?: WarningBannerData;
  activeInteractions: ActiveInteraction[];
  pendingDirectRequests: PendingDirectRequest[];
  acceptedAccessGrants?: AcceptedAccessGrant[];
  totalEarningsPaise: number;
  totalEarningsRupees?: number;
  commissionFreeUntil?: string | null;
  isFoundingExplorer: boolean;
}

export const ExplorerDashboard: React.FC = () => {
  const [data, setData] = useState<ExplorerDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accessChats, setAccessChats] = useState<Array<{ id: string; projectTitle: string; counterpartyName: string; status: string }>>([]);
  const [openChatId, setOpenChatId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const [json, chatsRes] = await Promise.all([
        apiClient.get<ExplorerDashboardData>('/api/dashboard/explorer'),
        apiClient.get<{ chats: any[] }>('/api/access-chats').catch(() => ({ chats: [] })),
      ]);
      setData(json);
      setAccessChats(chatsRes?.chats || []);
    } catch (err: any) {
      setError(err?.message || 'Could not load your Explorer dashboard. Please try again.');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    document.title = "Explorer Dashboard — Pioneer Operations | Neesh";
    fetchDashboard();
  }, []);

  const totalEarningsRupees = (data?.totalEarningsPaise || 0) / 100;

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

      <main className="relative z-10 flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto w-full">
        {/* Header & Overview Grid */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 mb-8">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-sm bg-[#85CED1]/15 border border-[#85CED1] text-[#0E7C86] text-xs font-bold uppercase tracking-wider mb-2">
              <ShieldCheck className="w-3.5 h-3.5" /> Verified Pioneer
            </div>
            <h1 className="text-3xl font-extrabold text-slate-950">Explorer Operations</h1>
          </div>

          <div className="flex items-center gap-4 bg-white border border-[#85CED1] rounded-sm p-4 sm:px-6 shadow-[0_6px_20px_rgba(133,206,209,0.16)]">
            <div className="w-10 h-10 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] flex items-center justify-center text-[#0E7C86]">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider text-slate-500 font-bold block">
                Total Earnings
              </span>
              <span className="text-xl font-black text-slate-950">
                ₹{loading ? '...' : totalEarningsRupees.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <Link
              to="/dashboard/wallet"
              className="ml-2 text-xs text-[#0E7C86] hover:underline font-bold transition-colors"
            >
              Wallet →
            </Link>
          </div>
        </div>

        {/* Warning Banner (Item 31) */}
        {data?.warningBanner?.active && (
          <div className="mb-8 rounded-sm border border-amber-400 bg-amber-50 p-5 text-amber-950 space-y-2">
            <div className="font-extrabold text-sm">Rating warning — action needed before review</div>
            <p className="text-sm">
              Current rating: <strong>{data.warningBanner.currentRating?.toFixed(2) ?? '—'}</strong> ·
              Rating needed: <strong>{data.warningBanner.requiredRating?.toFixed(2) ?? '—'}</strong>
              {data.warningBanner.reviewDate ? ` · Review date: ${data.warningBanner.reviewDate}` : ''}
            </p>
            {data.warningBanner.recentFeedback.length > 0 && (
              <div className="pt-1 text-xs space-y-1">
                <div className="font-bold uppercase tracking-wider text-amber-800">Recent anonymized feedback:</div>
                {data.warningBanner.recentFeedback.map((fb, idx) => (
                  <p key={idx} className="italic">“{fb}”</p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Honest Error State */}
        {!loading && error && (
          <div className="mb-8 p-6 rounded-sm border border-rose-200 bg-rose-50 text-center space-y-3">
            <p className="text-sm font-medium text-rose-900">{error}</p>
            <button
              type="button"
              onClick={fetchDashboard}
              className="px-4 py-2 rounded-sm bg-white border border-rose-300 text-xs font-bold text-rose-800 hover:bg-rose-100"
            >
              Try again
            </button>
          </div>
        )}

        {/* Explorer Grade & Progress Card (Item 30) */}
        <div className="mb-10 bg-white border border-[#85CED1]/70 rounded-sm p-6 sm:p-8 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-wrap">
              <PioneerGradeBadge grade={data?.pioneerGrade || 'NEW'} size="md" />
              {data?.gradeProgress?.underReview && (
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-100 text-indigo-800">
                  Under review
                </span>
              )}
              {data?.isFoundingExplorer && (
                <FoundingExplorerBadge
                  position={12}
                  commissionFreeUntil={data.commissionFreeUntil}
                />
              )}
            </div>

            <Link
              to="/sparks"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-xs transition-colors"
            >
              Do today&apos;s action <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="text-lg sm:text-xl font-extrabold text-slate-950">
            {loading ? 'Loading progress...' : (data?.gradeProgress?.nextMissingLine || 'Respond to a Spark to get started.')}
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-slate-600 font-semibold">
                {data?.gradeProgress?.nextGradeLabel ? `Progress to ${data.gradeProgress.nextGradeLabel}` : 'Grade Progress'}
              </span>
              <span className="font-bold text-[#0E7C86]">{data?.gradeProgressPercent ?? 0}% Complete</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-[#85CED1] transition-all duration-500"
                style={{ width: `${data?.gradeProgressPercent ?? 0}%` }}
              />
            </div>
          </div>

          {data?.gradeProgress?.metrics && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
              <div className="p-3 rounded-sm border border-slate-200 bg-slate-50">
                <div className="text-[11px] font-bold text-slate-500 uppercase">Signatures</div>
                <div className="text-base font-black text-slate-950">
                  {data.gradeProgress.metrics.signatures} / {data.gradeProgress.metrics.signaturesRequired}
                </div>
              </div>
              <div className="p-3 rounded-sm border border-slate-200 bg-slate-50">
                <div className="text-[11px] font-bold text-slate-500 uppercase">Huddles</div>
                <div className="text-base font-black text-slate-950">
                  {data.gradeProgress.metrics.huddles} / {data.gradeProgress.metrics.huddlesRequired}
                </div>
              </div>
              <div className="p-3 rounded-sm border border-slate-200 bg-slate-50">
                <div className="text-[11px] font-bold text-slate-500 uppercase">Rating</div>
                <div className="text-base font-black text-slate-950">
                  {data.gradeProgress.metrics.rating > 0 ? data.gradeProgress.metrics.rating.toFixed(2) : '—'}
                  {data.gradeProgress.metrics.ratingRequired ? ` / ${data.gradeProgress.metrics.ratingRequired.toFixed(2)}` : ''}
                </div>
              </div>
              <div className="p-3 rounded-sm border border-slate-200 bg-slate-50">
                <div className="text-[11px] font-bold text-slate-500 uppercase">Days</div>
                <div className="text-base font-black text-slate-950">
                  {data.gradeProgress.metrics.daysOnNeesh} / {data.gradeProgress.metrics.daysRequired}
                </div>
              </div>
              <div className="p-3 rounded-sm border border-slate-200 bg-slate-50">
                <div className="text-[11px] font-bold text-slate-500 uppercase">Streak</div>
                <div className="text-base font-black text-slate-950">
                  {data.gradeProgress.metrics.streakDays} / {data.gradeProgress.metrics.streakRequired}d
                </div>
                <div className="text-[11px] text-slate-600">{data.gradeProgress.metrics.missesLeft} misses left</div>
              </div>
            </div>
          )}

          {Boolean(data?.gradeProgress?.uncountedSignatures && data.gradeProgress.uncountedSignatures > 0) && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-sm px-3 py-2">
              {data?.gradeProgress?.uncountedSignatures} Signature(s) pending — Counts once this founder is verified.
            </p>
          )}
        </div>

        {/* Huddles Inbox (S10) */}
        {isHuddlesEnabled() && <HuddlesInboxPanel role="explorer" />}

        {/* Legacy Pending Direct Requests (hidden when Huddles are enabled) */}
        {!isHuddlesEnabled() && data?.pendingDirectRequests && data.pendingDirectRequests.length > 0 && (
          <div className="mb-10">
            <h2 className="text-xl font-extrabold text-slate-950 mb-4 flex items-center gap-2">
              <Clock className="w-5 h-5 text-amber-600" /> Pending Direct Requests (48h Action Required)
            </h2>
            <div className="space-y-3">
              {data.pendingDirectRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-5 rounded-sm border border-amber-300 bg-amber-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                        Targeted Review Request
                      </span>
                      <span className="text-xs text-slate-600">· Fee: ₹{Number(req.fee_paise) / 100}</span>
                    </div>
                    <p className="text-xs text-slate-700">
                      A founder has commissioned your direct review. Accept or decline within 48 hours.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button className="px-4 py-2 rounded-sm bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700">
                      Decline
                    </button>
                    <button className="px-4 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-xs font-extrabold text-slate-950 shadow-sm">
                      Accept & Review
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Accepted Spotlight Access Grants (H7) */}
        {data?.acceptedAccessGrants && data.acceptedAccessGrants.length > 0 && (
          <div id="accepted-access-grants" className="mb-10">
            <h2 className="text-lg font-extrabold text-slate-950 flex items-center gap-2 mb-4">
              <KeyRound className="w-5 h-5 text-[#0E7C86]" /> Spotlight Access Granted
            </h2>
            <div className="space-y-3">
              {data.acceptedAccessGrants.map((grant) => (
                <div
                  key={grant.projectId}
                  className="p-5 rounded-sm border border-[#85CED1] bg-[#E6F7F8]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-sm bg-emerald-100 text-emerald-800 border border-emerald-200">
                        Access Approved
                      </span>
                      <Link
                        to={`/p/${grant.projectSlug ? `${grant.projectSlug}-` : ''}${grant.projectId}`}
                        className="text-sm font-extrabold text-slate-950 hover:text-[#0E7C86] underline-offset-2 hover:underline"
                      >
                        {grant.projectTitle}
                      </Link>
                    </div>
                    {grant.accessMessage && (
                      <p className="text-sm text-slate-800 whitespace-pre-wrap break-words bg-white/90 border border-[#85CED1]/50 rounded-sm px-3 py-2">
                        {grant.accessMessage}
                      </p>
                    )}
                    {grant.accessLink && (
                      <a
                        href={grant.accessLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0E7C86] hover:underline break-all"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        {grant.accessLink}
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Private Access 1:1 Chats (Item 14) */}
        {accessChats.length > 0 && (
          <div className="mb-10 space-y-3">
            <h2 className="text-lg font-extrabold text-slate-950 flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[#0E7C86]" /> Private Startup Chats
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {accessChats.map((c) => (
                <div key={c.id} className="border border-slate-200 rounded-sm p-4 bg-white space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-extrabold text-slate-950">{c.projectTitle}</div>
                      <div className="text-xs text-slate-500">With {c.counterpartyName} · {c.status}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOpenChatId((prev) => (prev === c.id ? null : c.id))}
                      className="px-3 py-1.5 rounded-sm bg-slate-950 text-white text-xs font-bold"
                    >
                      {openChatId === c.id ? 'Hide Chat' : 'Open Chat'}
                    </button>
                  </div>
                  {openChatId === c.id && <AccessChatPanel chatId={c.id} />}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Active Interactions List */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-extrabold text-slate-950 flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[#0E7C86]" /> Active Interactions
            </h2>
            <Link
              to="/sparks"
              className="text-xs font-bold text-[#0E7C86] hover:underline transition-colors"
            >
              Browse Public Feed →
            </Link>
          </div>

          {loading ? (
            <div className="h-32 bg-slate-100 border border-slate-200 rounded-sm animate-pulse" />
          ) : data?.activeInteractions && data.activeInteractions.length > 0 ? (
            <div className="space-y-3">
              {data.activeInteractions.map((int) => (
                <div
                  key={int.id}
                  className="p-5 rounded-sm border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-[#85CED1] transition-all shadow-sm"
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[#0E7C86] bg-[#85CED1]/20 px-2 py-0.5 rounded-sm border border-[#85CED1]">
                        {int.sparkDomain}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">
                        State: <strong className="text-slate-950">{int.state}</strong>
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {int.state === 'PENDING'
                        ? 'Requires your response to submit to founder.'
                        : 'Response submitted. Awaiting founder rating.'}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-600 font-semibold">
                      Payout: ₹{Number(int.fee_paise) / 100}
                    </span>
                    <button className="px-3.5 py-1.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-xs font-extrabold text-slate-950">
                      Open Interaction
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-10 rounded-sm border border-dashed border-[#85CED1] bg-slate-50/70 text-center">
              <MessageSquare className="w-10 h-10 text-[#0E7C86] mx-auto mb-3" />
              <h3 className="text-base font-extrabold text-slate-950 mb-1">No active interactions</h3>
              <p className="text-xs text-slate-600 max-w-sm mx-auto mb-6">
                Check the Sparks feed to find live founder questions in your domain and submit verified reviews.
              </p>
              <Link
                to="/sparks"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm shadow-sm"
              >
                Browse Sparks Feed <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}
        </div>
      </main>

      <FooterSection />
    </div>
  );
};
export default ExplorerDashboard;
