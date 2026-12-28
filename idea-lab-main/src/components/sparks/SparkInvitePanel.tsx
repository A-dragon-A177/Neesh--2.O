import React, { useCallback, useEffect, useState } from 'react';
import apiClient from '@/lib/api';
import { PioneerGradeBadge, type PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import {
  Clock,
  Lock,
  Send,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Users,
  Sparkles,
  UserPlus,
} from 'lucide-react';

interface InvitePassInfo {
  id: string;
  amountDollars: number;
  hoursGranted: number;
  invitesLimit: number;
  invitesUsed: number;
  invitesRemaining: number;
  startsAt: string;
  expiresAt: string;
  status: 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'EXHAUSTED';
  paymentRef: string | null;
}

interface InviteStatusResponse {
  sparkId: string;
  serverNow: string;
  createdAt: string;
  freeWindowHours: number;
  freeWindowEndsAt: string;
  freeWindowOpen: boolean;
  distinctExplorerCount: number;
  requiredInteractions: number;
  spotlightEligible: boolean;
  subscriptionUnlocked: boolean;
  canSendInvites: boolean;
  pricing: {
    invitesPerDollar: number;
    hoursPerDollar: number;
    minDollars: number;
    maxDollars: number;
  };
  activePass: InvitePassInfo | null;
  invitedExplorerIds: string[];
  invitedExplorers: Array<{
    id: string;
    explorerId: string;
    username: string;
    displayName: string;
    grade: PioneerGrade;
    state: string;
    sentAt: string;
  }>;
  pastPasses: Array<{
    id: string;
    amountDollars: number;
    hoursGranted: number;
    invitesLimit: number;
    invitesUsed: number;
    expiresAt: string;
    status: string;
    createdAt: string;
  }>;
}

interface InvitableExplorer {
  id: string;
  username: string;
  displayName: string;
  sameDomain: boolean;
  grade: PioneerGrade;
  roleTitle: string | null;
  roleCompany: string | null;
  roleStatus: string;
  alreadyInvited: boolean;
}

function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return '00h 00m 00s';
  const totalSeconds = Math.floor(msRemaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) return `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
  return `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
}

const PRESET_DOLLARS = [1, 2, 3, 5, 7];

export const SparkInvitePanel: React.FC<{ sparkId: string }> = ({ sparkId }) => {
  const [status, setStatus] = useState<InviteStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Pass purchase state
  const [selectedDollars, setSelectedDollars] = useState<number>(1);
  const [purchasing, setPurchasing] = useState(false);

  // Explorer directory & invite state
  const [explorers, setExplorers] = useState<InvitableExplorer[]>([]);
  const [loadingExplorers, setLoadingExplorers] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [personalNote, setPersonalNote] = useState('');
  const [invitingId, setInvitingId] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      setErrorMsg(null);
      const data = await apiClient.get<InviteStatusResponse>(`/api/sparks/${sparkId}/invite-status`);
      setStatus(data);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load Spark invitation status.');
    } finally {
      setLoading(false);
    }
  }, [sparkId]);

  const loadExplorers = useCallback(async (q = '') => {
    setLoadingExplorers(true);
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
      const data = await apiClient.get<{ explorers: InvitableExplorer[] }>(
        `/api/sparks/${sparkId}/invitable-explorers${qs}`
      );
      setExplorers(data.explorers || []);
    } catch {
      setExplorers([]);
    } finally {
      setLoadingExplorers(false);
    }
  }, [sparkId]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  // Live 1-second ticker for the 48h countdown & active pass countdown
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Re-fetch once when free 48h window or active pass crosses zero
  useEffect(() => {
    if (!status) return;
    if (status.freeWindowOpen && new Date(status.freeWindowEndsAt).getTime() <= nowMs) {
      loadStatus();
    } else if (status.activePass && new Date(status.activePass.expiresAt).getTime() <= nowMs) {
      loadStatus();
    }
  }, [nowMs, status, loadStatus]);

  // Load invitable explorers whenever an invite pass is active
  useEffect(() => {
    if (status?.canSendInvites) {
      loadExplorers(searchQuery);
    }
  }, [status?.canSendInvites, searchQuery, loadExplorers]);

  const handlePurchasePass = async () => {
    setPurchasing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiClient.post<{ status: InviteStatusResponse; mockActivated?: boolean }>(
        `/api/sparks/${sparkId}/invite-pass`,
        { amountDollars: selectedDollars }
      );
      setStatus(res.status);
      setSuccessMsg(
        `Invite Pass activated: $${selectedDollars} for ${selectedDollars * 24} hours and ${selectedDollars * 10} personal Explorer invites${res.mockActivated ? ' (local sandbox).' : '.'}`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not activate invite pass.');
    } finally {
      setPurchasing(false);
    }
  };

  const handleSendInvite = async (explorerId: string, name: string) => {
    setInvitingId(explorerId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiClient.post<{ status: InviteStatusResponse }>(
        `/api/sparks/${sparkId}/invites`,
        {
          explorerId,
          message: personalNote.trim() || undefined,
        }
      );
      setStatus(res.status);
      setExplorers((prev) =>
        prev.map((e) => (e.id === explorerId ? { ...e, alreadyInvited: true } : e))
      );
      setSuccessMsg(`Personal Spark invite sent to ${name}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to send invite.');
    } finally {
      setInvitingId(null);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 shadow-sm flex items-center gap-2 text-xs text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-[#0E7C86]" /> Loading Spark window & invitation status...
      </div>
    );
  }

  if (!status) {
    return errorMsg ? (
      <div className="bg-red-50 border border-red-200 rounded-sm p-4 text-xs text-red-700 flex items-center gap-2">
        <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
      </div>
    ) : null;
  }

  const freeMsLeft = Math.max(0, new Date(status.freeWindowEndsAt).getTime() - nowMs);
  const passMsLeft = status.activePass
    ? Math.max(0, new Date(status.activePass.expiresAt).getTime() - nowMs)
    : 0;
  const progressPct = Math.min(
    100,
    Math.round((status.distinctExplorerCount / status.requiredInteractions) * 100)
  );
  const hoursPerDollar = status.pricing?.hoursPerDollar ?? 24;
  const invitesPerDollar = status.pricing?.invitesPerDollar ?? 10;

  return (
    <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 shadow-sm space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="text-lg font-extrabold text-slate-950 flex items-center gap-2">
          <UserPlus className="w-5 h-5 text-[#0E7C86]" /> Spark Window & Explorer Invitations
        </h2>
        {status.spotlightEligible ? (
          <span className="px-2.5 py-1 rounded-sm text-[10px] font-bold uppercase tracking-wider bg-emerald-50 border border-emerald-200 text-emerald-700">
            5/5 Reached
          </span>
        ) : status.freeWindowOpen ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm text-[10px] font-bold uppercase tracking-wider bg-[#85CED1]/20 border border-[#85CED1] text-[#0E7C86]">
            <Clock className="w-3 h-3" /> 48h Open Window
          </span>
        ) : status.activePass ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm text-[10px] font-bold uppercase tracking-wider bg-emerald-50 border border-emerald-200 text-emerald-700">
            <Sparkles className="w-3 h-3" /> Invite Pass Active
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm text-[10px] font-bold uppercase tracking-wider bg-amber-50 border border-amber-200 text-amber-700">
            Invite Pass Unlocked
          </span>
        )}
      </div>

      {/* Organic interaction progress */}
      <div className="p-4 rounded-sm bg-slate-50 border border-slate-200 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-700 font-semibold">Distinct Explorer Interactions</span>
          <span className="font-extrabold text-slate-950">
            {status.distinctExplorerCount} / {status.requiredInteractions}
          </span>
        </div>
        <div className="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
          <div
            className={`h-2.5 rounded-full transition-all duration-500 ${
              status.spotlightEligible ? 'bg-emerald-500' : 'bg-[#85CED1]'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="p-3 rounded-sm bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* STATE 1: Reached 5 interactions */}
      {status.spotlightEligible && (
        <div className="p-5 rounded-sm bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 leading-relaxed">
          Your Spark reached <strong>{status.distinctExplorerCount} distinct Explorer interactions</strong>. Personal invite passes are not needed — use the <strong>Create your Spotlight</strong> button above to graduate this Spark.
        </div>
      )}

      {/* STATE 2: Inside free 48-hour open window (invites locked) */}
      {!status.spotlightEligible && status.freeWindowOpen && (
        <div className="p-5 rounded-sm bg-[#85CED1]/10 border border-[#85CED1] space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0E7C86] uppercase tracking-wider">
              <Lock className="w-4 h-4" /> Personal Invites Locked During 48h Window
            </div>
            <div className="font-mono text-base sm:text-lg font-extrabold text-slate-950 bg-white border border-[#85CED1] px-3 py-1 rounded-sm">
              {formatCountdown(freeMsLeft)}
            </div>
          </div>
          <p className="text-xs text-slate-700 leading-relaxed">
            Your Spark is currently open for free organic feedback from Explorers. You cannot send personal invitations until the <strong>48-hour (2-day) countdown ends</strong>. If it still has fewer than {status.requiredInteractions} Explorer interactions after that, the <strong>Invite Pass subscription</strong> will unlock here (<strong>$1 = 24 hrs & 10 invites</strong>, <strong>$2 = 48 hrs & 20 invites</strong>, and so on).
          </p>
        </div>
      )}

      {/* STATE 3: 48h window ended, < 5 interactions, no active pass -> subscription tab */}
      {status.subscriptionUnlocked && !status.activePass && (
        <div className="p-5 rounded-sm bg-amber-50/60 border border-amber-200 space-y-4">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800 block mb-1">
              48-Hour Window Ended · {status.distinctExplorerCount}/{status.requiredInteractions} Interactions
            </span>
            <h3 className="text-base font-extrabold text-slate-950">
              Unlock Personal Explorer Invitations
            </h3>
            <p className="text-xs text-slate-700 mt-1 leading-relaxed">
              Choose how long to keep personal invites open for this Spark. Every <strong>$1</strong> unlocks <strong>24 hours</strong> and <strong>10 personal Explorer invites</strong>. Once the timer ends or all invites are used, inviting closes automatically.
            </p>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {PRESET_DOLLARS.map((d) => {
              const active = selectedDollars === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelectedDollars(d)}
                  className={`p-3 rounded-sm border text-center transition-all ${
                    active
                      ? 'border-[#0E7C86] bg-[#85CED1]/25 text-slate-950 ring-2 ring-[#85CED1]/40'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-[#85CED1]'
                  }`}
                >
                  <div className="text-base font-extrabold">${d}</div>
                  <div className="text-[11px] text-slate-600">{d * hoursPerDollar}h</div>
                  <div className="text-[11px] font-bold text-[#0E7C86]">{d * invitesPerDollar} invites</div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-amber-200/80">
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <span>Custom ($1–$30):</span>
              <input
                type="number"
                min={status.pricing.minDollars}
                max={status.pricing.maxDollars}
                step={1}
                value={selectedDollars}
                onChange={(e) => {
                  const val = Math.floor(Number(e.target.value));
                  if (Number.isFinite(val)) {
                    setSelectedDollars(
                      Math.min(status.pricing.maxDollars, Math.max(status.pricing.minDollars, val))
                    );
                  }
                }}
                className="w-16 bg-white border border-slate-300 rounded-sm px-2 py-1 text-xs font-bold text-slate-950"
              />
              <span className="font-semibold text-slate-900">
                = {selectedDollars * hoursPerDollar} hrs · {selectedDollars * invitesPerDollar} invites
              </span>
            </div>

            <button
              type="button"
              disabled={purchasing}
              onClick={handlePurchasePass}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] disabled:opacity-50 text-slate-950 font-extrabold text-xs sm:text-sm transition-all shadow-sm"
            >
              {purchasing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Activating...
                </>
              ) : (
                <>
                  Unlock Invite Pass (${selectedDollars}) →
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* STATE 4: Active Invite Pass -> show live window + quota + explorer list */}
      {status.activePass && (
        <div className="space-y-4">
          <div className="p-4 rounded-sm bg-emerald-50/70 border border-emerald-200 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <div>
              <div className="text-[11px] font-bold uppercase text-emerald-800">Active Pass</div>
              <div className="text-sm font-extrabold text-slate-950">
                ${status.activePass.amountDollars} · {status.activePass.hoursGranted}h Window
              </div>
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase text-emerald-800">Time Remaining</div>
              <div className="font-mono text-sm font-extrabold text-slate-950">
                {formatCountdown(passMsLeft)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase text-emerald-800">Invites Left</div>
              <div className="text-sm font-extrabold text-slate-950">
                {status.activePass.invitesRemaining} / {status.activePass.invitesLimit} remaining
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Explorers by name or role..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-sm text-xs text-slate-900 focus:outline-none focus:border-[#0E7C86]"
                />
              </div>
              <input
                type="text"
                maxLength={300}
                value={personalNote}
                onChange={(e) => setPersonalNote(e.target.value)}
                placeholder="Optional personal note with invite..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-sm text-xs text-slate-900 focus:outline-none focus:border-[#0E7C86]"
              />
            </div>

            {loadingExplorers ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-[#0E7C86]" /> Loading Explorers...
              </div>
            ) : explorers.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-sm">
                <Users className="w-5 h-5 mx-auto mb-1 text-slate-400" />
                No matching Explorers found.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-sm max-h-80 overflow-y-auto">
                {explorers.map((exp) => (
                  <div
                    key={exp.id}
                    className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-extrabold text-slate-950 truncate">
                          {exp.displayName}
                        </span>
                        <PioneerGradeBadge grade={exp.grade} size="sm" />
                        {exp.sameDomain && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-[#85CED1]/20 text-[#0E7C86]">
                            Same Domain
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        @{exp.username}
                        {exp.roleTitle ? ` · ${exp.roleTitle}${exp.roleCompany ? ` at ${exp.roleCompany}` : ''}` : ''}
                      </div>
                    </div>

                    {exp.alreadyInvited ? (
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Invited
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={invitingId === exp.id || status.activePass!.invitesRemaining <= 0}
                        onClick={() => handleSendInvite(exp.id, exp.displayName)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-slate-950 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-bold shrink-0 transition-colors"
                      >
                        {invitingId === exp.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        Send Invite
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sent invites summary */}
      {status.invitedExplorers.length > 0 && (
        <div className="pt-3 border-t border-slate-200">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Sent Invites ({status.invitedExplorers.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {status.invitedExplorers.map((inv) => (
              <span
                key={inv.id}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-slate-100 border border-slate-200 text-[11px] text-slate-700 font-semibold"
              >
                @{inv.username} · {new Date(inv.sentAt).toLocaleDateString()}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
