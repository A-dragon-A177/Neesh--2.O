import { Zap } from 'lucide-react';
import { PageHero } from '@/components/feed/FeedParts';
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Bill, GuaranteeNote, PriceOptions, moneyError, usd } from '@/components/money/MoneyParts';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { SPRINT_DAY_PRICE_PAISE, ALLOWED_SPRINT_DAYS } from '@/constants/pricing';
import apiClient from '@/lib/api';

export const SprintCheckout: React.FC = () => {
  const { spotlightId } = useParams<{ spotlightId: string }>();
  const navigate = useNavigate();

  const [days, setDays] = useState<number>(7);
  const [applyBalance, setApplyBalance] = useState<boolean>(true);
  const [accountBalanceDollars, setAccountBalanceDollars] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const sprintDayPriceDollars = Number(SPRINT_DAY_PRICE_PAISE) / 100;
  const totalAmountDollars = days * sprintDayPriceDollars;

  const creditsAppliedDollars = applyBalance
    ? Math.min(accountBalanceDollars, totalAmountDollars)
    : 0;
  const chargeAmountDollars = Math.max(0, totalAmountDollars - creditsAppliedDollars);
  const isGuaranteeEligible = days >= 7;

  // The server takes the balance off the price, so show it before paying.
  useEffect(() => {
    document.title = 'Start a Sprint | Neesh';
    apiClient
      .get<{ balancePaise: number }>('/api/wallet')
      .then((wallet) => setAccountBalanceDollars(Math.max(0, wallet.balancePaise / 100)))
      .catch(() => setAccountBalanceDollars(0));
  }, []);

  const handlePurchase = async () => {
    if (!spotlightId) {
      setError('This link has no Spotlight. Open your Spotlight and start again.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const data = await apiClient.post<any>('/api/sprints/purchase', {
        spotlightId,
        days,
        applyCredits: applyBalance,
      });

      if (data.state === 'ACTIVE' || data.paidWithBalance || data.chargeAmountPaise === '0') {
        navigate(`/sprint/${data.sprintSessionId}?status=success`);
      } else if (data.cashfreeOrderId) {
        if (data.paymentSessionId && (window as any).Cashfree) {
          const cashfree = (window as any).Cashfree({ mode: 'sandbox' });
          cashfree.checkout({
            paymentSessionId: data.paymentSessionId,
            redirectTarget: '_self',
          });
        } else {
          navigate(`/sprint/${data.sprintSessionId}?simulated=true`);
        }
      }
    } catch (err: any) {
      setError(moneyError(err, 'The payment did not start. Try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 text-foreground sm:px-6">
      <PageHero icon={Zap} label="Sprint" title="Start a" accent="Sprint" text="A Sprint asks Explorers to look at your Spotlight for the days you choose." />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="space-y-4 rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-6">
          <PriceOptions
            label="How many days?"
            value={days}
            onChange={setDays}
            options={ALLOWED_SPRINT_DAYS.map((d) => ({ value: d, title: String(d), note: usd(d * sprintDayPriceDollars) }))}
          />
          <GuaranteeNote active={isGuaranteeEligible} />
        </section>

        <section aria-label="Payment" className="space-y-5 hero-card rounded-3xl border border-link/40 p-5 sm:p-6">
          {accountBalanceDollars > 0 && (
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
              <span>
                <span className="block text-sm font-semibold">Use my balance</span>
                <span className="block text-[13px] text-muted-foreground">You have {usd(accountBalanceDollars)}</span>
              </span>
              <Switch checked={applyBalance} onCheckedChange={setApplyBalance} />
            </label>
          )}
          <Bill
            rows={[
              [`${days === 1 ? '1 day' : `${days} days`} at ${usd(sprintDayPriceDollars)} a day`, usd(totalAmountDollars)],
              ...(creditsAppliedDollars > 0 ? [['From your balance', `-${usd(creditsAppliedDollars)}`] as [string, string]] : []),
            ]}
            total={['To pay', usd(chargeAmountDollars)]}
          />
          {error && (
            <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
              {error}
            </p>
          )}
          <Button size="lg" disabled={loading} onClick={handlePurchase} className="w-full">
            {loading ? 'Starting' : chargeAmountDollars === 0 ? 'Start with my balance' : `Pay ${usd(chargeAmountDollars)}`}
          </Button>
          <p className="text-center text-[13px] text-muted-foreground">
            {chargeAmountDollars === 0 ? 'No card needed.' : 'You pay on Cashfree. Nothing renews by itself.'}
          </p>
        </section>
      </div>
    </main>
  );
};

export default SprintCheckout;
