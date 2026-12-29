import { CheckCircle2, CreditCard } from 'lucide-react';
import React, { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { Notice, PageHero, SectionTitle, Tag } from '@/components/feed/FeedParts';
import { Bill, moneyError } from '@/components/money/MoneyParts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { isHuddlesEnabled, isPaidHuddlesEnabled } from '@/lib/featureFlags';
import {
  getHuddleDetails,
  initiateHuddlePayment,
  type HuddleDTO,
} from '@/lib/huddlesApi';
import { formatDurationLabel, formatRupees, founderFee, founderTotal, gstOn } from './money';
import { ErrorLine, FieldLabel } from './parts';

function formatCountdown(targetIso: string | null | undefined, nowMs: number): string {
  if (!targetIso) return '';
  const diff = new Date(targetIso).getTime() - nowMs;
  if (diff <= 0) return '';
  const sec = Math.floor(diff / 1000);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}h ${m}m ${s}s`;
}

const Shell = ({ children }: { children: ReactNode }) => (
  <div className="min-h-screen bg-background text-foreground">
    <Navbar />
    <main className="mx-auto w-full max-w-xl px-4 pb-16 pt-6 sm:px-6">
      <PageHero icon={CreditCard} label="Payment" title="Pay for Your" accent="Huddle" />
      {children}
    </main>
    <FooterSection />
  </div>
);

export const HuddlePayPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();

  const [huddle, setHuddle] = useState<HuddleDTO | null>(null);
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [polling, setPolling] = useState(Boolean(searchParams.get('order_id')));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const fetchState = useCallback(async () => {
    if (!id) return;
    try {
      const data = await getHuddleDetails(id);
      setHuddle(data.huddle);
      if (data.huddle.state === 'SCHEDULED' || data.huddle.state === 'OPEN') {
        setPolling(false);
      }
    } catch (err: unknown) {
      setErrorMsg(moneyError(err, 'The link may be wrong, or the server did not answer.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!isHuddlesEnabled()) return;
    void fetchState();
  }, [fetchState]);

  // Never mark paid on the client: poll server state after redirect/checkout
  useEffect(() => {
    if (!polling || !id) return;
    const interval = setInterval(() => {
      void fetchState();
    }, 2500);
    return () => clearInterval(interval);
  }, [polling, id, fetchState]);

  if (!isHuddlesEnabled()) return null;

  if (!isPaidHuddlesEnabled()) {
    return (
      <Shell>
        <Notice title="Paid Huddles are not open yet" text="Every Huddle is free for now, so there is nothing to pay.">
          <Button asChild>
            <Link to="/dashboard/founder">Go to My space</Link>
          </Button>
        </Notice>
      </Shell>
    );
  }

  const pricePaise = BigInt(huddle?.agreed_price_paise || 0);
  const feePaise = founderFee(pricePaise);
  const gstPaise = gstOn(feePaise);
  const totalPaise = founderTotal(pricePaise);

  const handlePayNow = async () => {
    if (!id) return;
    const cleanedPhone = phone.replace(/^\+91/, '').replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
      setErrorMsg('Enter a 10-digit Indian mobile number.');
      return;
    }
    setErrorMsg(null);
    setPaying(true);
    try {
      const res = await initiateHuddlePayment(id, cleanedPhone);
      const cfSdk = (
        window as unknown as {
          Cashfree?: (opts: { mode: string }) => {
            checkout: (opts: { paymentSessionId: string; redirectTarget: string }) => Promise<void>;
          };
        }
      ).Cashfree;
      if (typeof cfSdk === 'function') {
        const cashfree = cfSdk({
          mode: import.meta.env.VITE_CASHFREE_ENV === 'production' ? 'production' : 'sandbox',
        });
        await cashfree.checkout({
          paymentSessionId: res.paymentSessionId,
          redirectTarget: '_self',
        });
      }
      // Start polling backend state for webhook confirmation
      setPolling(true);
    } catch (err: unknown) {
      setErrorMsg(moneyError(err, 'The payment did not start. Try again.'));
    } finally {
      setPaying(false);
    }
  };

  const timeLeft = formatCountdown(huddle?.pay_by, nowMs);

  return (
    <Shell>
      {loading ? (
        <div role="status" aria-label="Loading payment" className="h-80 animate-pulse rounded-3xl border border-border bg-card shadow-sm" />
      ) : !huddle ? (
        <Notice role="alert" title="This Huddle did not load" text={errorMsg || 'The link may be wrong.'}>
          <Button onClick={fetchState}>Try again</Button>
        </Notice>
      ) : huddle.state === 'SCHEDULED' || huddle.state === 'OPEN' ? (
        <section role="status" className="rounded-3xl border border-brand bg-brand-soft/40 p-6 text-center [&_h2]:justify-center">
          <SectionTitle icon={CheckCircle2}>Payment done</SectionTitle>
          <p className="mt-2 text-base">{huddle.state === 'OPEN' ? 'Your chat is open now.' : 'Your Huddle is booked.'}</p>
          <Button asChild size="lg" className="mt-6 bg-foreground text-background hover:bg-foreground/90">
            <Link to={`/huddles/${huddle.id}`}>Open Huddle</Link>
          </Button>
        </section>
      ) : (
        <section className="space-y-6 hero-card rounded-3xl border border-link/40 p-5 sm:p-6">
          <div className="flex flex-wrap gap-2">
            <Tag>{formatDurationLabel(huddle.agreed_duration_minutes || 30)}</Tag>
            {huddle.pay_by && <Tag tone="blue">{timeLeft ? `${timeLeft} left to pay` : 'Time to pay is over'}</Tag>}
          </div>

          <Bill
            rows={[
              ['Huddle price', formatRupees(pricePaise, true)],
              ['Neesh fee (3%)', formatRupees(feePaise, true)],
              ['GST on the fee (18%)', formatRupees(gstPaise, true)],
            ]}
            total={['To pay', formatRupees(totalPaise, true)]}
          />

          <div>
            <FieldLabel htmlFor="founder-pay-phone">Mobile number</FieldLabel>
            <Input
              id="founder-pay-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              maxLength={14}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10 digits"
              aria-describedby="founder-pay-phone-help"
            />
            <p id="founder-pay-phone-help" className="mt-2 text-[13px] text-muted-foreground">Cashfree needs it to take the payment.</p>
          </div>

          {polling && (
            <div role="status" className="flex items-center justify-between gap-3 rounded-2xl bg-tint px-4 py-2 text-sm">
              <span className="font-semibold">Waiting for Cashfree to confirm</span>
              <Button variant="ghost" onClick={fetchState} className="text-link">
                Check again
              </Button>
            </div>
          )}

          {errorMsg && <ErrorLine>{errorMsg}</ErrorLine>}

          <div className="space-y-2">
            <Button size="lg" disabled={paying || huddle.state !== 'AGREED'} onClick={handlePayNow} className="w-full">
              {paying ? 'Starting' : `Pay ${formatRupees(totalPaise, true)}`}
            </Button>
            <Button asChild variant="ghost" className="w-full text-link">
              <Link to={`/huddles/${huddle.id}`}>Back to Huddle</Link>
            </Button>
          </div>
        </section>
      )}
    </Shell>
  );
};

export default HuddlePayPage;
