import { isStoreApp } from '@/lib/platform';
import React, { useCallback, useEffect, useState } from 'react';
import apiClient from '@/lib/api';
import { PioneerGradeBadge, type PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import { Avatar, SectionTitle, Stat, Tag } from '@/components/feed/FeedParts';
import { PriceLine, moneyError, usd } from '@/components/money/MoneyParts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { Loader2, UserPlus } from 'lucide-react';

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
      setErrorMsg(moneyError(err, 'Your invites did not load. Try again.'));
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
        `Your Invite Pass is on: ${selectedDollars * 24} hours and ${selectedDollars * 10} invites${res.mockActivated ? ' (test payment, no money taken).' : '.'}`
      );
    } catch (err: any) {
      setErrorMsg(moneyError(err, 'The pass did not start. Try again.'));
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
      setSuccessMsg(`Invite sent to ${name}.`);
    } catch (err: any) {
      setErrorMsg(moneyError(err, 'The invite was not sent. Try again.'));
    } finally {
      setInvitingId(null);
    }
  };

  if (loading) {
    return <div role="status" aria-label="Loading invites" className="h-32 animate-pulse rounded-3xl border border-border bg-card shadow-sm" />;
  }

  if (!status) {
    return errorMsg ? (
      <section className="rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-6">
        <SectionTitle icon={UserPlus}>Invite Explorers</SectionTitle>
        <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{errorMsg}</p>
        <Button variant="secondary" onClick={loadStatus} className="mt-4">
          Try again
        </Button>
      </section>
    ) : null;
  }

  // The store apps do not sell passes. A pass bought on the website still works there.
  const canBuy = !isStoreApp();
  if (!canBuy && !status.activePass && !status.spotlightEligible && status.invitedExplorers.length === 0) return null;

  const freeMsLeft = Math.max(0, new Date(status.freeWindowEndsAt).getTime() - nowMs);
  const passMsLeft = status.activePass
    ? Math.max(0, new Date(status.activePass.expiresAt).getTime() - nowMs)
    : 0;
  const hoursPerDollar = status.pricing?.hoursPerDollar ?? 24;
  const invitesPerDollar = status.pricing?.invitesPerDollar ?? 10;

  return (
    <section
      aria-labelledby="invite-title"
      className={cn('rounded-3xl border bg-card p-5 shadow-sm sm:p-6', status.subscriptionUnlocked && !status.activePass ? 'border-link/40' : 'border-border')}
    >
      <SectionTitle id="invite-title" icon={UserPlus}>Invite Explorers</SectionTitle>

      {errorMsg && (
        <p role="alert" className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          {errorMsg}
        </p>
      )}
      {successMsg && (
        <p role="status" className="mt-3 rounded-2xl border border-brand bg-brand-soft/40 px-4 py-3 text-sm font-semibold">
          {successMsg}
        </p>
      )}

      {/* Enough Explorers have responded: invites are not needed */}
      {status.spotlightEligible && (
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {status.distinctExplorerCount} Explorers have responded, so you do not need invites. Rate their responses to open a Spotlight.
        </p>
      )}

      {/* First 48 hours: invites are locked */}
      {canBuy && !status.spotlightEligible && status.freeWindowOpen && (
        <>
          <p className="mt-3 rounded-2xl border border-link/25 bg-tint px-4 py-3 text-center font-mono text-2xl font-bold tabular-nums text-link">{formatCountdown(freeMsLeft)}</p>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            until you can invite Explorers yourself. Anyone can respond now, for free. If you still need responses after that, an
            Invite Pass is $1 for {hoursPerDollar} hours and {invitesPerDollar} invites.
          </p>
        </>
      )}

      {/* After 48 hours with fewer than 5 responses: pick a pass */}
      {canBuy && status.subscriptionUnlocked && !status.activePass && (
        <div className="mt-2">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Every $1 gives you {hoursPerDollar} hours and {invitesPerDollar} personal invites. The pass ends when the time or the invites run out.
          </p>

          <div role="group" aria-label="Invite Pass" className="mt-4 grid grid-cols-3 gap-2">
            {PRESET_DOLLARS.map((d) => {
              const active = selectedDollars === d;
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedDollars(d)}
                  className={cn(
                    'rounded-2xl border p-3 text-center transition-colors',
                    active ? 'border-brand bg-brand text-brand-foreground shadow-glow' : 'border-border bg-card hover:border-link/40'
                  )}
                >
                  <span className="block text-xl font-extrabold">${d}</span>
                  <span className="block text-[13px]">{d * hoursPerDollar} hours</span>
                  <span className="block text-[13px]">{d * invitesPerDollar} invites</span>
                </button>
              );
            })}
            <label className="flex flex-col items-center justify-center rounded-2xl border border-border bg-card p-2 text-[13px]">
              Other ($)
              <input
                type="number"
                min={status.pricing.minDollars}
                max={status.pricing.maxDollars}
                step={1}
                value={selectedDollars}
                onChange={(e) => {
                  const val = Math.floor(Number(e.target.value));
                  if (Number.isFinite(val)) {
                    setSelectedDollars(Math.min(status.pricing.maxDollars, Math.max(status.pricing.minDollars, val)));
                  }
                }}
                className="mt-1 h-11 w-full rounded-xl border border-input bg-card px-2 text-center text-base font-bold"
              />
            </label>
          </div>

          <div className="mt-4">
            <PriceLine price={usd(selectedDollars)}>
              {selectedDollars * hoursPerDollar} hours
              <br />
              {selectedDollars * invitesPerDollar} invites
            </PriceLine>
          </div>
          <Button size="lg" disabled={purchasing} onClick={handlePurchasePass} className="mt-4 w-full">
            {purchasing && <Loader2 className="animate-spin" aria-hidden="true" />}
            {purchasing ? 'Starting' : `Get the pass for $${selectedDollars}`}
          </Button>
          <p className="mt-2 text-center text-[13px] text-muted-foreground">It does not renew by itself.</p>
        </div>
      )}

      {/* Pass running: time and invites left, and the people to invite */}
      {status.activePass && (
        <div className="mt-4">
          <dl className="grid grid-cols-2 gap-2">
            <Stat value={<span className="text-lg tabular-nums">{formatCountdown(passMsLeft)}</span>} label="Time left" />
            <Stat value={<span className="text-lg">{status.activePass.invitesRemaining} of {status.activePass.invitesLimit}</span>} label="Invites left" />
          </dl>

          <div className="mt-4 space-y-2">
            <Input type="search" aria-label="Search Explorers" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search by name or role" />
            <Input aria-label="Note to send with the invite" maxLength={300} value={personalNote} onChange={(e) => setPersonalNote(e.target.value)} placeholder="Add a note (optional)" />
          </div>

          {loadingExplorers ? (
            <div role="status" aria-label="Loading Explorers" className="flex justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            </div>
          ) : explorers.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No Explorers found.</p>
          ) : (
            <ul className="mt-2 max-h-96 divide-y divide-border overflow-y-auto">
              {explorers.map((exp) => (
                <li key={exp.id} className="flex items-center gap-3 py-3">
                  <Avatar name={exp.displayName} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{exp.displayName}</p>
                    <p className="truncate text-[13px] text-muted-foreground">
                      {exp.roleTitle ? `${exp.roleTitle}${exp.roleCompany ? ` at ${exp.roleCompany}` : ''}` : `@${exp.username}`}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <PioneerGradeBadge grade={exp.grade} size="sm" />
                      {exp.sameDomain && <Tag tone="blue">Your domain</Tag>}
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    disabled={exp.alreadyInvited || invitingId === exp.id || status.activePass!.invitesRemaining <= 0}
                    onClick={() => handleSendInvite(exp.id, exp.displayName)}
                    aria-label={exp.alreadyInvited ? `${exp.displayName} is invited` : `Invite ${exp.displayName}`}
                  >
                    {exp.alreadyInvited ? 'Invited' : invitingId === exp.id ? 'Sending' : 'Invite'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {status.invitedExplorers.length > 0 && (
        <div className="mt-5 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">Invited ({status.invitedExplorers.length})</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {status.invitedExplorers.map((inv) => (
              <li key={inv.id}>
                <Tag>@{inv.username}</Tag>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
