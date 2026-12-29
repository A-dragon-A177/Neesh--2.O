import { useEffect, useState } from 'react';
import { Briefcase, ExternalLink, Flag, Scale } from 'lucide-react';
import { Field } from '@/components/auth/AuthParts';
import { CardSkeletons, Notice, SectionTitle, Tag } from '@/components/feed/FeedParts';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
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

const card = 'rounded-3xl border border-border bg-card p-5 shadow-sm';

interface AdminHuddlesTabsProps {
  activeSubTab: 'huddle-disputes' | 'huddle-roles' | 'huddle-flags';
}

export const AdminHuddlesTabs = ({ activeSubTab }: AdminHuddlesTabsProps) => {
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
      toast.error(err instanceof Error ? err.message : 'We could not load this list.');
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
      toast.error('Write your reason first.');
      return;
    }
    setBusyId(huddleId);
    try {
      await resolveAdminHuddleDispute(huddleId, outcome, internalReason);
      toast.success('Decision saved.');
      setDisputes((prev) => prev.filter((d) => d.huddle.id !== huddleId));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'We could not save your decision.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRoleDecision = async (explorerId: string, approve: boolean) => {
    setBusyId(explorerId);
    try {
      await decideAdminRole(explorerId, approve);
      toast.success(approve ? 'Job marked as checked.' : 'Job removed.');
      setPendingRoles((prev) => prev.filter((r) => r.explorerId !== explorerId));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'We could not save your decision.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <CardSkeletons count={2} label="Loading" />;

  if (activeSubTab === 'huddle-disputes') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <SectionTitle icon={Scale}>
            Closing notes they do not agree on ({disputes.length})
          </SectionTitle>
          <Button variant="outline" onClick={() => void loadTab()}>
            Reload
          </Button>
        </div>
        {disputes.length === 0 ? (
          <Notice title="Nothing to decide" text="You see a case here when a founder says no to a note." />
        ) : (
          <ul className="space-y-4">
            {disputes.map((item) => {
              const isFree = Boolean(item.huddle.is_free);
              const busy = busyId === item.huddle.id;
              return (
                <li key={item.huddle.id} className={card}>
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <Tag tone={isFree ? 'lime' : 'blue'}>{isFree ? 'Free' : formatRupees(item.huddle.agreed_price_paise || 0)}</Tag>
                    <span>
                      Open for {item.ageWorkingDays} working {item.ageWorkingDays === 1 ? 'day' : 'days'}
                    </span>
                    <span>
                      Messages: founder {item.counters.founderMsgCount} of 5, Explorer {item.counters.explorerMsgCount} of 5
                    </span>
                  </div>
                  {item.reason && (
                    <p className="mt-4 rounded-2xl border border-warning bg-warning/10 p-4 text-[15px]">
                      <strong>Why the founder said no:</strong> {item.reason}
                    </p>
                  )}
                  <dl className="mt-4 grid gap-4 text-[15px] sm:grid-cols-2">
                    <div>
                      <dt className="font-bold">What they found</dt>
                      <dd className="break-words">{item.note.found || 'Nothing written'}</dd>
                    </div>
                    <div>
                      <dt className="font-bold">Next steps</dt>
                      <dd className="break-words">{item.note.nextSteps || 'Nothing written'}</dd>
                    </div>
                  </dl>
                  <details className="mt-4 rounded-2xl border border-border">
                    <summary className="flex min-h-11 cursor-pointer items-center px-4 font-bold">Read the chat ({item.messages.length})</summary>
                    <ul className="max-h-72 space-y-2 overflow-y-auto border-t border-border p-4 text-[15px]" tabIndex={0} aria-label="Chat messages">
                      {item.messages.map((m) => (
                        <li key={m.id} className="break-words">
                          <strong className="text-link">{m.sender_id.slice(0, 6)}:</strong> {m.body}
                        </li>
                      ))}
                    </ul>
                  </details>
                  <div className="mt-4">
                    <Field label="Your reason (only admins see it)" value={reasonsById[item.huddle.id] || ''} onChange={(e) => setReasonsById((prev) => ({ ...prev, [item.huddle.id]: e.target.value }))} />
                  </div>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <Button disabled={busy} onClick={() => handleResolve(item.huddle.id, isFree ? 'COUNT' : 'PAY')}>
                      {isFree ? 'Count it' : 'Pay the Explorer'}
                    </Button>
                    <Button variant="outline" disabled={busy} onClick={() => handleResolve(item.huddle.id, isFree ? 'NOT_COUNT' : 'REFUND')}>
                      {isFree ? 'Do not count it' : 'Pay the founder back'}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  if (activeSubTab === 'huddle-roles') {
    return (
      <div className="space-y-4">
        <SectionTitle icon={Briefcase}>Jobs to check ({pendingRoles.length})</SectionTitle>
        {pendingRoles.length === 0 ? (
          <Notice title="Nothing to check" text="New jobs from Explorers show up here." />
        ) : (
          <ul className="space-y-4">
            {pendingRoles.map((role) => (
              <li key={role.explorerId} className={cn(card, 'flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between')}>
                <div className="min-w-0">
                  <h3 className="break-words font-extrabold">
                    {role.displayName} <span className="font-normal text-muted-foreground">@{role.username}</span>
                  </h3>
                  <p className="break-words text-[15px]">
                    {role.roleTitle} at {role.roleCompany}
                  </p>
                  {role.linkedinProfileUrl && (
                    <a href={role.linkedinProfileUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-link hover:underline">
                      LinkedIn <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    </a>
                  )}
                </div>
                <div className="flex gap-3">
                  <Button disabled={busyId === role.explorerId} onClick={() => handleRoleDecision(role.explorerId, true)}>
                    It is true
                  </Button>
                  <Button variant="outline" disabled={busyId === role.explorerId} onClick={() => handleRoleDecision(role.explorerId, false)}>
                    Remove it
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  const signals = [
    { title: 'Same device or network', rows: (flags?.sameIpOrDevicePairs || []).map((p) => ({ id: p.huddleId, text: `${HUDDLE_COPY.huddle} ${p.huddleId.slice(0, 8)}: ${p.matchedSignal}` })) },
    { title: 'More than 3 free in a day', rows: (flags?.freeBurstExplorers || []).map((b) => ({ id: b.explorerId, text: `Explorer ${b.explorerId.slice(0, 8)}: ${b.freeHuddlesLast24h} free` })) },
    { title: 'Founder joined less than 14 days ago', rows: (flags?.youngAccountCompletions || []).map((y) => ({ id: y.huddleId, text: `${HUDDLE_COPY.huddle} ${y.huddleId.slice(0, 8)}: ${y.founderAgeDays} days` })) },
    { title: 'Refunds that did not go through', rows: refundFailures.map((rf) => ({ id: rf.id, text: `${HUDDLE_COPY.huddle} ${rf.huddle_id.slice(0, 8)}: tried ${rf.attempts} times. ${rf.last_error || 'We will try again.'}` })) },
  ];

  return (
    <div className="space-y-4">
      <SectionTitle icon={Flag}>Things that look odd</SectionTitle>
      <div className="grid gap-4 md:grid-cols-2">
        {signals.map((sig) => (
          <section key={sig.title} aria-label={sig.title} className={card}>
            <h3 className="font-extrabold">
              {sig.title} ({sig.rows.length})
            </h3>
            {sig.rows.length === 0 ? (
              <p className="mt-2 text-[15px] text-muted-foreground">None.</p>
            ) : (
              <ul className="mt-2 divide-y divide-border text-[15px]">
                {sig.rows.map((r) => (
                  <li key={r.id} className="break-words py-2">
                    {r.text}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
};
