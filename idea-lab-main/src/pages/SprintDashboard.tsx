import { CheckCircle2, Clock, MessageSquare, ShieldCheck, Zap } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Eyebrow, Notice, ResponseProgress, SectionTitle, Stat, Tag } from '@/components/feed/FeedParts';
import { GUARANTEE_TARGET, GUARANTEE_TEXT, moneyError, usd } from '@/components/money/MoneyParts';
import { Button } from '@/components/ui/button';
import apiClient from '@/lib/api';

interface SprintSession {
  id: string;
  spotlight_id: string;
  days_purchased: number;
  amount_paise: string;
  state: string;
  guarantee_eligible: boolean;
  pioneer_count: number;
  ends_at?: string;
  expires_at?: string;
  claim_window_closes_at?: string;
}

const STATE_LABEL: Record<string, string> = {
  PAYMENT_PENDING: 'Waiting for payment',
  PAYMENT_FAILED: 'Payment failed',
  ACTIVE: 'Running',
  GUARANTEE_CLAIMABLE: 'You can claim',
  GUARANTEE_CLAIMED: 'Claimed',
  COMPLETED: 'Finished',
};

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });

export const SprintDashboard: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [session, setSession] = useState<SprintSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      setSession(await apiClient.get<SprintSession>(`/api/sprints/${id}`));
    } catch {
      setSession(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    document.title = 'Your Sprint | Neesh';
    load();
  }, [load]);

  const handleClaimGuarantee = async () => {
    if (!id) return;
    setClaiming(true);
    setError(null);
    try {
      await apiClient.post(`/api/sprints/${id}/guarantee-claim`, {});
      setSession((prev) => (prev ? { ...prev, state: 'GUARANTEE_CLAIMED' } : prev));
    } catch (err: any) {
      setError(moneyError(err, 'The claim did not go through. Try again.'));
    } finally {
      setClaiming(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6">
        <div role="status" aria-label="Loading your Sprint" className="space-y-4">
          <div className="h-10 w-48 animate-pulse rounded-2xl bg-card" />
          <div className="h-56 animate-pulse rounded-3xl border border-border bg-card shadow-sm" />
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6">
        <h1 className="sr-only">Your Sprint</h1>
        <Notice role="alert" title="This Sprint did not load" text="The link may be wrong, or the server did not answer.">
          <Button onClick={load}>Try again</Button>
          <Button asChild variant="secondary">
            <Link to="/dashboard/founder">Go to My space</Link>
          </Button>
        </Notice>
      </main>
    );
  }

  const price = usd(Number(session.amount_paise) / 100);
  const count = session.pioneer_count || 0;
  const ends = session.ends_at || session.expires_at;
  const daysLeft = ends ? Math.max(0, Math.ceil((new Date(ends).getTime() - Date.now()) / 86400000)) : null;
  const running = session.state === 'ACTIVE';

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 text-foreground sm:px-6">
      <Eyebrow icon={Zap} boxed>
        Sprint
      </Eyebrow>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
          Your <span className="text-link">Sprint</span>
        </h1>
        <Tag tone={running ? 'lime' : session.state === 'GUARANTEE_CLAIMABLE' ? 'solid' : 'grey'}>
          {STATE_LABEL[session.state] || session.state.replace(/_/g, ' ').toLowerCase()}
        </Tag>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          {error}
        </p>
      )}

      {session.state === 'GUARANTEE_CLAIMABLE' && (
        <section className="hero-card mt-6 rounded-3xl border border-link/40 p-5 sm:p-6">
          <SectionTitle icon={ShieldCheck}>Get {price} back</SectionTitle>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {count === 1 ? '1 Rising or Pro Explorer' : `${count} Rising or Pro Explorers`} took part, fewer than the {GUARANTEE_TARGET} we promised. The full
            price goes to your balance as account credit.
            {session.claim_window_closes_at && ` Claim by ${day(session.claim_window_closes_at)}.`}
          </p>
          <Button size="lg" disabled={claiming} onClick={handleClaimGuarantee} className="mt-5 w-full sm:w-auto">
            {claiming ? 'Claiming' : `Claim ${price}`}
          </Button>
        </section>
      )}

      {session.state === 'GUARANTEE_CLAIMED' && (
        <section role="status" className="mt-6 rounded-3xl border border-brand bg-brand-soft/40 p-5 sm:p-6">
          <SectionTitle icon={CheckCircle2}>{price} is in your balance</SectionTitle>
          <p className="mt-2 text-sm">Your guarantee claim is done.</p>
          <Link to="/dashboard/wallet" className="mt-3 inline-flex min-h-11 items-center text-sm font-bold underline">
            Open wallet
          </Link>
        </section>
      )}

      {session.state === 'PAYMENT_PENDING' && (
        <section role="status" className="mt-6 rounded-3xl border border-link/25 bg-tint p-5 sm:p-6">
          <SectionTitle icon={Clock}>Waiting for your payment</SectionTitle>
          <p className="mt-2 text-sm leading-relaxed">Your Sprint starts once Cashfree confirms it. This can take a minute.</p>
          <Button variant="secondary" onClick={load} className="mt-4 bg-card">
            Check again
          </Button>
        </section>
      )}

      <dl className="mt-6 grid grid-cols-3 gap-2">
        <Stat value={session.days_purchased} label={session.days_purchased === 1 ? 'Day bought' : 'Days bought'} />
        <Stat value={running ? daysLeft ?? '-' : 0} label={running && daysLeft === 1 ? 'Day left' : 'Days left'} />
        <Stat value={price} label="Price" />
      </dl>

      <section aria-labelledby="guarantee" className="mt-4 space-y-4 rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-6">
        <SectionTitle id="guarantee" icon={ShieldCheck}>Sprint guarantee</SectionTitle>
        {session.guarantee_eligible ? (
          <>
            <ResponseProgress count={count} target={GUARANTEE_TARGET} label={`${count} of ${GUARANTEE_TARGET} Rising or Pro Explorers`} />
            <p className="text-sm leading-relaxed text-muted-foreground">An Explorer counts after you rate their response. {GUARANTEE_TEXT}</p>
          </>
        ) : (
          <p className="text-sm leading-relaxed text-muted-foreground">This Sprint is not covered. The guarantee starts at 7 days.</p>
        )}
      </section>

      <section className="mt-4 flex flex-col items-start justify-between gap-4 rounded-3xl border border-border bg-card shadow-sm p-5 sm:flex-row sm:items-center sm:p-6">
        <div>
          <SectionTitle icon={MessageSquare}>Responses</SectionTitle>
          <p className="mt-1 text-sm text-muted-foreground">Read, answer and rate them on your Spotlight and its Spark.</p>
        </div>
        <Button asChild variant="secondary" className="bg-tint text-link hover:bg-tint/70">
          <Link to={`/spotlight/${session.spotlight_id}?manage=1`}>Open Spotlight</Link>
        </Button>
      </section>
    </main>
  );
};

export default SprintDashboard;
