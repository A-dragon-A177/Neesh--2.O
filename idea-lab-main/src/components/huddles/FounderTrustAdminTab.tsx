import { useEffect, useState } from 'react';
import { Check, ShieldCheck } from 'lucide-react';
import { Field } from '@/components/auth/AuthParts';
import { CardSkeletons, Chip, ChipRow, Notice, SectionTitle, Tag } from '@/components/feed/FeedParts';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import {
  decideFounderTrust,
  getAdminFounderTrust,
  recordFounderTrustChecks,
  type AdminFounderTrustDTO,
} from '@/lib/adminApi';

interface CheckDraft {
  phoneChecked: boolean;
  phoneNote: string;
  phoneIdentifier: string;
  linkedinChecked: boolean;
  linkedinNote: string;
  linkedinUrl: string;
  reason: string;
}

export const FounderTrustAdminTab = () => {
  const [founders, setFounders] = useState<AdminFounderTrustDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [drafts, setDrafts] = useState<Record<string, CheckDraft>>({});

  const loadFounders = async () => {
    setLoading(true);
    try {
      const res = await getAdminFounderTrust(filterStatus);
      const list = res.founders || [];
      setFounders(list);
      setDrafts((prev) => {
        const next = { ...prev };
        for (const f of list) {
          if (!next[f.founder_id]) {
            next[f.founder_id] = {
              phoneChecked: Boolean(f.phone_verified_at),
              phoneNote: f.phone_check_note || '',
              phoneIdentifier: '',
              linkedinChecked: Boolean(f.linkedin_checked_at),
              linkedinNote: f.linkedin_check_note || '',
              linkedinUrl: f.verified_linkedin_url || '',
              reason: f.reason || '',
            };
          }
        }
        return next;
      });
    } catch (err: any) {
      toast.error(err?.message || 'We could not load the founders.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFounders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterStatus]);

  const updateDraft = (founderId: string, patch: Partial<CheckDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [founderId]: {
        ...(prev[founderId] || {
          phoneChecked: false,
          phoneNote: '',
          phoneIdentifier: '',
          linkedinChecked: false,
          linkedinNote: '',
          linkedinUrl: '',
          reason: '',
        }),
        ...patch,
      },
    }));
  };

  const handleSaveChecks = async (founderId: string) => {
    const d = drafts[founderId];
    if (!d) return;
    setBusyId(founderId);
    try {
      const res = await recordFounderTrustChecks(founderId, {
        phoneChecked: d.phoneChecked,
        phoneNote: d.phoneNote,
        phoneIdentifier: d.phoneIdentifier || undefined,
        linkedinChecked: d.linkedinChecked,
        linkedinNote: d.linkedinNote,
        linkedinUrl: d.linkedinUrl || undefined,
      });
      if (res.warnings && res.warnings.length > 0) {
        toast.warning(res.warnings.map((w) => w.message).join(' '));
      } else {
        toast.success('Checks saved.');
      }
      await loadFounders();
    } catch (err: any) {
      toast.error(err?.message || 'We could not save the checks.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDecision = async (founderId: string, status: 'APPROVED' | 'REVOKED') => {
    const d = drafts[founderId];
    setBusyId(founderId);
    try {
      await decideFounderTrust(founderId, {
        status,
        reason: d?.reason || undefined,
      });
      toast.success(status === 'APPROVED' ? 'Founder approved.' : 'Trust stopped.');
      await loadFounders();
    } catch (err: any) {
      toast.error(err?.message || 'We could not save your decision.');
    } finally {
      setBusyId(null);
    }
  };

  const filters = [
    { id: 'ALL', label: 'All' },
    { id: 'PENDING', label: 'Waiting' },
    { id: 'APPROVED', label: 'Approved' },
    { id: 'REVOKED', label: 'Stopped' },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <SectionTitle icon={ShieldCheck}>Founders ({founders.length})</SectionTitle>
        <ChipRow label="Filter founders">
          {filters.map((f) => (
            <Chip key={f.id} tone="lime" selected={filterStatus === f.id} onClick={() => setFilterStatus(f.id)}>
              {f.label}
            </Chip>
          ))}
        </ChipRow>
      </div>

      {loading ? (
        <CardSkeletons count={2} label="Loading founders" />
      ) : founders.length === 0 ? (
        <Notice title="Nobody here" text="No founder matches this filter." />
      ) : (
        <ul className="space-y-4">
          {founders.map((f) => {
            const d = drafts[f.founder_id] || {
              phoneChecked: Boolean(f.phone_verified_at),
              phoneNote: f.phone_check_note || '',
              phoneIdentifier: '',
              linkedinChecked: Boolean(f.linkedin_checked_at),
              linkedinNote: f.linkedin_check_note || '',
              linkedinUrl: '',
              reason: f.reason || '',
            };
            const busy = busyId === f.founder_id;
            const needs = [
              { label: 'Days on Neesh', value: `${f.accountAgeDays} of 14`, ok: f.accountAgeDays >= 14 },
              { label: 'Sparks', value: `${f.sparksCount} of 1`, ok: f.sparksCount >= 1 },
              { label: 'Explorers helped', value: `${f.distinctExplorersHelped} of 3`, ok: f.distinctExplorersHelped >= 3 },
              { label: 'Phone', value: f.phone_verified_at ? 'Checked' : 'Not checked', ok: Boolean(f.phone_verified_at) },
              { label: 'LinkedIn', value: f.linkedin_checked_at ? 'Checked' : 'Not checked', ok: Boolean(f.linkedin_checked_at) },
            ];
            return (
              <li key={f.founder_id} className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="break-words text-lg font-extrabold">{f.name || f.email || f.founder_id}</h3>
                    <p className="break-all text-sm text-muted-foreground">
                      {f.email || 'No email'}, ID {f.founder_id.slice(0, 8)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Tag tone={f.status === 'APPROVED' ? 'lime' : f.status === 'REVOKED' ? 'grey' : 'blue'}>{filters.find((x) => x.id === f.status)?.label || f.status}</Tag>
                    {f.isCurrentlyTrusted && <Tag tone="lime">Trusted now</Tag>}
                  </div>
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
                  {needs.map((n) => (
                    <div key={n.label} className="rounded-2xl border border-border p-3">
                      <dt className="text-sm text-muted-foreground">{n.label}</dt>
                      <dd className="flex items-center gap-1.5 font-bold">
                        {n.ok && <Check className="h-4 w-4 shrink-0 text-icon" aria-label="Done" />} {n.value}
                      </dd>
                    </div>
                  ))}
                </dl>

                {f.duplicateWarnings && f.duplicateWarnings.length > 0 && (
                  <div className="mt-4 rounded-2xl border border-warning bg-warning/10 p-4 text-[15px]">
                    <h4 className="font-bold">This may be the same person as another account</h4>
                    {f.duplicateWarnings.map((w, idx) => (
                      <p key={`${w.code}-${idx}`} className="mt-1 break-words">
                        {w.message} (IDs: {w.matchingUserIds.map((id) => id.slice(0, 8)).join(', ')})
                      </p>
                    ))}
                  </div>
                )}

                <div className="mt-5 grid gap-4 md:grid-cols-2">
                  <fieldset className="space-y-4 rounded-2xl border border-border p-4">
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
                      <input type="checkbox" className="h-5 w-5 accent-link" checked={d.phoneChecked} onChange={(e) => updateDraft(f.founder_id, { phoneChecked: e.target.checked })} />I checked the phone number
                    </label>
                    <Field label="How you checked it" value={d.phoneNote} onChange={(e) => updateDraft(f.founder_id, { phoneNote: e.target.value })} placeholder="WhatsApp video call" />
                    <Field
                      label={f.hasVerifiedPhoneHash ? 'New number, if it changed' : 'Phone number'}
                      type="tel"
                      autoComplete="off"
                      required={d.phoneChecked}
                      value={d.phoneIdentifier}
                      onChange={(e) => updateDraft(f.founder_id, { phoneIdentifier: e.target.value })}
                    />
                  </fieldset>
                  <fieldset className="space-y-4 rounded-2xl border border-border p-4">
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
                      <input type="checkbox" className="h-5 w-5 accent-link" checked={d.linkedinChecked} onChange={(e) => updateDraft(f.founder_id, { linkedinChecked: e.target.checked })} />I checked their LinkedIn
                    </label>
                    <Field label="How you checked it" value={d.linkedinNote} onChange={(e) => updateDraft(f.founder_id, { linkedinNote: e.target.value })} placeholder="They messaged me from it" />
                    <Field
                      label="LinkedIn link"
                      type="url"
                      required={d.linkedinChecked}
                      value={d.linkedinUrl}
                      onChange={(e) => updateDraft(f.founder_id, { linkedinUrl: e.target.value })}
                      placeholder="https://www.linkedin.com/in/name"
                    />
                  </fieldset>
                </div>
                <Button variant="outline" className="mt-4" disabled={busy} onClick={() => void handleSaveChecks(f.founder_id)}>
                  Save checks
                </Button>

                <div className="mt-5 border-t border-border pt-5">
                  <Field label="Reason for your decision" value={d.reason} onChange={(e) => updateDraft(f.founder_id, { reason: e.target.value })} />
                  <div className="mt-4 flex flex-wrap gap-3">
                    <Button disabled={busy} onClick={() => void handleDecision(f.founder_id, 'APPROVED')}>
                      Approve
                    </Button>
                    <Button variant="outline" disabled={busy} onClick={() => void handleDecision(f.founder_id, 'REVOKED')}>
                      Stop trust
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
