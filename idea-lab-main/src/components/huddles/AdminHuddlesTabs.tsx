import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  Flag,
  Loader2,
  Scale,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  decideAdminRole,
  getAdminHuddleDisputes,
  getAdminHuddleFlags,
  getAdminPendingRoles,
  getAdminRefundFailures,
  resolveAdminHuddleDispute,
  type AdminDisputedHuddleDTO,
  type AdminFraudFlagsDTO,
  type AdminPendingRoleDTO,
  type AdminRefundFailureDTO,
} from '@/lib/adminApi';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { HUDDLE_COPY } from './copy';
import { formatRupees } from './money';

interface AdminHuddlesTabsProps {
  activeSubTab: 'huddle-disputes' | 'huddle-roles' | 'huddle-flags';
}

export const AdminHuddlesTabs: React.FC<AdminHuddlesTabsProps> = ({ activeSubTab }) => {
  const [disputes, setDisputes] = useState<AdminDisputedHuddleDTO[]>([]);
  const [pendingRoles, setPendingRoles] = useState<AdminPendingRoleDTO[]>([]);
  const [flags, setFlags] = useState<AdminFraudFlagsDTO | null>(null);
  const [refundFailures, setRefundFailures] = useState<AdminRefundFailureDTO[]>([]);
  const [loading, setLoading] = useState(false);

  const [reasonsById, setReasonsById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadTab = async () => {
    if (!isHuddlesEnabled()) return;
    setLoading(true);
    try {
      if (activeSubTab === 'huddle-disputes') {
        const res = await getAdminHuddleDisputes();
        setDisputes(res.disputes || []);
      } else if (activeSubTab === 'huddle-roles') {
        const res = await getAdminPendingRoles();
        setPendingRoles(res.pending || []);
      } else if (activeSubTab === 'huddle-flags') {
        const [res, rf] = await Promise.all([
          getAdminHuddleFlags(),
          getAdminRefundFailures().catch(() => ({ failures: [] })),
        ]);
        setFlags(res);
        setRefundFailures(rf.failures || []);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to load Huddles admin data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTab();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSubTab]);

  if (!isHuddlesEnabled()) return null;

  const handleResolve = async (
    huddleId: string,
    outcome: 'PAY' | 'REFUND' | 'COUNT' | 'NOT_COUNT'
  ) => {
    const internalReason = (reasonsById[huddleId] || '').trim();
    if (internalReason.length < 3) {
      toast.error('Enter an internal reason (min 3 chars) before resolving.');
      return;
    }
    setBusyId(huddleId);
    try {
      await resolveAdminHuddleDispute(huddleId, outcome, internalReason);
      toast.success(`Resolved with outcome ${outcome}.`);
      setDisputes((prev) => prev.filter((d) => d.huddle.id !== huddleId));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not resolve dispute.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRoleDecision = async (explorerId: string, approve: boolean) => {
    setBusyId(explorerId);
    try {
      await decideAdminRole(explorerId, approve);
      toast.success(approve ? 'Role marked VERIFIED.' : 'Role verification cleared.');
      setPendingRoles((prev) => prev.filter((r) => r.explorerId !== explorerId));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not update role verification.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-slate-400 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-cyan-400" /> Loading {HUDDLE_COPY.huddles} admin data...
      </div>
    );
  }

  if (activeSubTab === 'huddle-disputes') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Scale className="w-5 h-5 text-cyan-400" /> Disputed {HUDDLE_COPY.closingNote}s ({disputes.length})
          </h3>
          <button
            type="button"
            onClick={() => void loadTab()}
            className="text-xs text-cyan-400 hover:underline font-semibold"
          >
            Refresh
          </button>
        </div>

        {disputes.length === 0 ? (
          <div className="p-8 rounded-lg border border-slate-700/60 bg-slate-900/50 text-center text-sm text-slate-400">
            No open disputes.
          </div>
        ) : (
          disputes.map((item) => {
            const isFree = Boolean(item.huddle.is_free);
            return (
              <div
                key={item.huddle.id}
                className="p-5 rounded-lg border border-slate-700/70 bg-slate-900/70 space-y-4 text-slate-200"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold">
                      DISPUTED
                    </span>
                    <span className="font-semibold text-white">
                      {isFree
                        ? 'Free Huddle'
                        : formatRupees(item.huddle.agreed_price_paise || 0)}
                    </span>
                    <span className="text-slate-400">
                      · Age: {item.ageWorkingDays} working day(s)
                    </span>
                  </div>
                  <div className="text-slate-400">
                    Counters: F {item.counters.founderMsgCount}/5 · E {item.counters.explorerMsgCount}/5
                  </div>
                </div>

                {item.reason && (
                  <div className="p-3 rounded bg-rose-950/40 border border-rose-800/50 text-xs">
                    <strong className="text-rose-300">Founder rejection reason:</strong>{' '}
                    {item.reason}
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-3 text-xs bg-slate-950/50 p-3 rounded border border-slate-800">
                  <div>
                    <div className="text-slate-400 font-semibold mb-1">What we found</div>
                    <p>{item.note.found || '—'}</p>
                  </div>
                  <div>
                    <div className="text-slate-400 font-semibold mb-1">What to do next</div>
                    <p>{item.note.nextSteps || '—'}</p>
                  </div>
                </div>

                <div className="max-h-48 overflow-y-auto bg-slate-950/70 p-3 rounded border border-slate-800 space-y-1.5 text-xs">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                    Chat Transcript ({item.messages.length} messages)
                  </div>
                  {item.messages.map((m) => (
                    <div key={m.id} className="text-slate-300">
                      <span className="text-slate-500 font-mono mr-1.5">
                        [{m.sender_id.slice(0, 6)}]
                      </span>
                      {m.body}
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={reasonsById[item.huddle.id] || ''}
                    onChange={(e) =>
                      setReasonsById((prev) => ({
                        ...prev,
                        [item.huddle.id]: e.target.value,
                      }))
                    }
                    placeholder="Internal audit reason..."
                    className="flex-1 px-3 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                  {isFree ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === item.huddle.id}
                        onClick={() => handleResolve(item.huddle.id, 'COUNT')}
                        className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50"
                      >
                        Count Huddle
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.huddle.id}
                        onClick={() => handleResolve(item.huddle.id, 'NOT_COUNT')}
                        className="px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold disabled:opacity-50"
                      >
                        Do Not Count
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busyId === item.huddle.id}
                        onClick={() => handleResolve(item.huddle.id, 'PAY')}
                        className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50"
                      >
                        Pay Explorer
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.huddle.id}
                        onClick={() => handleResolve(item.huddle.id, 'REFUND')}
                        className="px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold disabled:opacity-50"
                      >
                        Refund Founder
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    );
  }

  if (activeSubTab === 'huddle-roles') {
    return (
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <Briefcase className="w-5 h-5 text-cyan-400" /> Self-Reported LinkedIn Roles ({pendingRoles.length})
        </h3>
        {pendingRoles.length === 0 ? (
          <div className="p-8 rounded-lg border border-slate-700/60 bg-slate-900/50 text-center text-sm text-slate-400">
            No pending role verifications.
          </div>
        ) : (
          pendingRoles.map((role) => (
            <div
              key={role.explorerId}
              className="p-4 rounded-lg border border-slate-700/70 bg-slate-900/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-200"
            >
              <div className="space-y-1">
                <div className="font-bold text-white text-sm">
                  {role.displayName} (@{role.username})
                </div>
                <div className="text-cyan-300 font-semibold">
                  {role.roleTitle} @ {role.roleCompany}
                </div>
                {role.linkedinProfileUrl && (
                  <a
                    href={role.linkedinProfileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-slate-400 hover:text-cyan-300 underline"
                  >
                    LinkedIn Profile <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyId === role.explorerId}
                  onClick={() => handleRoleDecision(role.explorerId, true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                </button>
                <button
                  type="button"
                  disabled={busyId === role.explorerId}
                  onClick={() => handleRoleDecision(role.explorerId, false)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" /> Clear Role
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 text-slate-200">
      <h3 className="text-lg font-bold text-white flex items-center gap-2">
        <Flag className="w-5 h-5 text-amber-400" /> {HUDDLE_COPY.huddles} Fraud & Integrity Signals
      </h3>

      <div className="grid md:grid-cols-3 gap-4 text-xs">
        <div className="p-4 rounded-lg border border-slate-700/70 bg-slate-900/70 space-y-2">
          <div className="font-bold text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" /> Same IP / Device Pairs (
            {flags?.sameIpOrDevicePairs.length || 0})
          </div>
          {flags?.sameIpOrDevicePairs.length ? (
            flags.sameIpOrDevicePairs.map((p) => (
              <div key={p.huddleId} className="p-2 rounded bg-slate-950/60 border border-slate-800">
                Huddle {p.huddleId.slice(0, 8)} · {p.matchedSignal}
              </div>
            ))
          ) : (
            <p className="text-slate-400">None detected.</p>
          )}
        </div>

        <div className="p-4 rounded-lg border border-slate-700/70 bg-slate-900/70 space-y-2">
          <div className="font-bold text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" /> Free Burst (&gt;3 / 24h) (
            {flags?.freeBurstExplorers.length || 0})
          </div>
          {flags?.freeBurstExplorers.length ? (
            flags.freeBurstExplorers.map((b) => (
              <div key={b.explorerId} className="p-2 rounded bg-slate-950/60 border border-slate-800">
                Explorer {b.explorerId.slice(0, 8)} · {b.freeHuddlesLast24h} free Huddles
              </div>
            ))
          ) : (
            <p className="text-slate-400">None detected.</p>
          )}
        </div>

        <div className="p-4 rounded-lg border border-slate-700/70 bg-slate-900/70 space-y-2">
          <div className="font-bold text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" /> Young Founder (&lt;14d) Completions (
            {flags?.youngAccountCompletions.length || 0})
          </div>
          {flags?.youngAccountCompletions.length ? (
            flags.youngAccountCompletions.map((y) => (
              <div key={y.huddleId} className="p-2 rounded bg-slate-950/60 border border-slate-800">
                Huddle {y.huddleId.slice(0, 8)} · {y.founderAgeDays}d old
              </div>
            ))
          ) : (
            <p className="text-slate-400">None detected.</p>
          )}
        </div>
      </div>

      <div className="p-4 rounded-lg border border-rose-500/40 bg-slate-900/70 space-y-2 text-xs">
        <div className="font-bold text-rose-300 flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4" /> Failed Refund Retries ({refundFailures.length})
        </div>
        {refundFailures.length ? (
          refundFailures.map((rf) => (
            <div key={rf.id} className="p-2 rounded bg-slate-950/60 border border-slate-800 flex flex-wrap justify-between gap-2">
              <span>Huddle {rf.huddle_id.slice(0, 8)} · Attempts: {rf.attempts} · {rf.status}</span>
              <span className="text-rose-200">{rf.last_error || 'Retry scheduled'}</span>
            </div>
          ))
        ) : (
          <p className="text-slate-400">No failed refund retries.</p>
        )}
      </div>
    </div>
  );
};
