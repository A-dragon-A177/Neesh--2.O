import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Phone, ShieldCheck, XCircle, Linkedin } from 'lucide-react';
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

export const FounderTrustAdminTab: React.FC = () => {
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
      toast.error(err?.message || 'Failed to load Founder Trust queue');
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
        toast.success('Manual verification checks recorded.');
      }
      await loadFounders();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save checks');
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
      toast.success(`Founder status set to ${status}.`);
      await loadFounders();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update founder trust status');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-slate-400 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-cyan-400" /> Loading Founder Trust queue...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-cyan-400" /> Founder Trust Approvals ({founders.length})
        </h3>
        <div className="flex items-center gap-2 text-xs">
          {['ALL', 'PENDING', 'APPROVED', 'REVOKED'].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilterStatus(s)}
              className={`px-3 py-1 rounded border font-semibold ${
                filterStatus === s
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                  : 'border-slate-700 text-slate-400 hover:text-white'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {founders.length === 0 ? (
        <div className="p-8 rounded-lg border border-slate-700/60 bg-slate-900/50 text-center text-sm text-slate-400">
          No founders match this filter.
        </div>
      ) : (
        founders.map((f) => {
          const d = drafts[f.founder_id] || {
            phoneChecked: Boolean(f.phone_verified_at),
            phoneNote: f.phone_check_note || '',
            phoneIdentifier: '',
            linkedinChecked: Boolean(f.linkedin_checked_at),
            linkedinNote: f.linkedin_check_note || '',
            linkedinUrl: '',
            reason: f.reason || '',
          };
          const statusColor =
            f.status === 'APPROVED'
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
              : f.status === 'REVOKED'
              ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
              : 'bg-amber-500/20 text-amber-300 border-amber-500/40';

          return (
            <div
              key={f.founder_id}
              className="p-5 rounded-lg border border-slate-700/70 bg-slate-900/70 space-y-4 text-xs text-slate-200"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-white">
                    {f.name || f.email || f.founder_id}
                  </div>
                  <div className="text-slate-400">
                    {f.email || 'no email'} · ID: {f.founder_id.slice(0, 8)} · Method: {f.check_method}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded border font-bold ${statusColor}`}>
                    {f.status}
                  </span>
                  {f.isCurrentlyTrusted && (
                    <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold">
                      TRUSTED
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-950/50 p-3 rounded border border-slate-800">
                <div>
                  <span className="text-slate-400 block">Account Age</span>
                  <strong className={f.accountAgeDays >= 14 ? 'text-emerald-300' : 'text-amber-300'}>
                    {f.accountAgeDays}d (need 14+d)
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Sparks</span>
                  <strong className={f.sparksCount >= 1 ? 'text-emerald-300' : 'text-amber-300'}>
                    {f.sparksCount} (need 1+)
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Explorers Helped</span>
                  <strong className={f.distinctExplorersHelped >= 3 ? 'text-emerald-300' : 'text-amber-300'}>
                    {f.distinctExplorersHelped} (need 3+)
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Checks</span>
                  <strong>
                    Phone: {f.phone_verified_at ? 'Yes' : 'No'} · LI: {f.linkedin_checked_at ? 'Yes' : 'No'}
                  </strong>
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-3">
                <div className="p-3 rounded bg-slate-950/60 border border-slate-800 space-y-2">
                  <label className="flex items-center gap-2 font-semibold text-white">
                    <input
                      type="checkbox"
                      checked={d.phoneChecked}
                      onChange={(e) => updateDraft(f.founder_id, { phoneChecked: e.target.checked })}
                    />
                    <Phone className="w-3.5 h-3.5 text-cyan-400" /> Phone Verified (Manual)
                  </label>
                  <input
                    type="text"
                    value={d.phoneNote}
                    onChange={(e) => updateDraft(f.founder_id, { phoneNote: e.target.value })}
                    placeholder="How phone was checked (e.g., WhatsApp video call)"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                  />
                  <input
                    type="text"
                    required={d.phoneChecked}
                    value={d.phoneIdentifier}
                    onChange={(e) => updateDraft(f.founder_id, { phoneIdentifier: e.target.value })}
                    placeholder={
                      f.hasVerifiedPhoneHash
                        ? 'Enter new phone # to update (current phone hash saved)'
                        : 'Required: Phone number (10+ digits, HMAC-hashed on server)'
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                  />
                </div>

                <div className="p-3 rounded bg-slate-950/60 border border-slate-800 space-y-2">
                  <label className="flex items-center gap-2 font-semibold text-white">
                    <input
                      type="checkbox"
                      checked={d.linkedinChecked}
                      onChange={(e) => updateDraft(f.founder_id, { linkedinChecked: e.target.checked })}
                    />
                    <Linkedin className="w-3.5 h-3.5 text-cyan-400" /> LinkedIn Checked (Manual)
                  </label>
                  <input
                    type="text"
                    value={d.linkedinNote}
                    onChange={(e) => updateDraft(f.founder_id, { linkedinNote: e.target.value })}
                    placeholder="How LinkedIn was checked (e.g., matched founder DM)"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                  />
                  <input
                    type="text"
                    required={d.linkedinChecked}
                    value={d.linkedinUrl}
                    onChange={(e) => updateDraft(f.founder_id, { linkedinUrl: e.target.value })}
                    placeholder="Required: https://www.linkedin.com/in/username"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                  />
                </div>
              </div>

              {f.duplicateWarnings && f.duplicateWarnings.length > 0 && (
                <div className="p-3 rounded border border-amber-500/50 bg-amber-950/40 text-amber-200 space-y-1">
                  <div className="font-bold">Shared Account Warning</div>
                  {f.duplicateWarnings.map((w, idx) => (
                    <div key={`${w.code}-${idx}`}>
                      {w.message} (Account IDs: {w.matchingUserIds.map((id) => id.slice(0, 8)).join(', ')})
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                <button
                  type="button"
                  disabled={busyId === f.founder_id}
                  onClick={() => void handleSaveChecks(f.founder_id)}
                  className="px-3 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-white font-bold disabled:opacity-50"
                >
                  Save Checks
                </button>
                <input
                  type="text"
                  value={d.reason}
                  onChange={(e) => updateDraft(f.founder_id, { reason: e.target.value })}
                  placeholder="Approval / Revocation reason..."
                  className="flex-1 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                />
                <button
                  type="button"
                  disabled={busyId === f.founder_id}
                  onClick={() => void handleDecision(f.founder_id, 'APPROVED')}
                  className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                </button>
                <button
                  type="button"
                  disabled={busyId === f.founder_id}
                  onClick={() => void handleDecision(f.founder_id, 'REVOKED')}
                  className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" /> Revoke
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
};
