import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ShieldCheck, CheckCircle2, AlertCircle, ArrowRight, Wallet, Sparkles } from 'lucide-react';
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

  useEffect(() => {
    setAccountBalanceDollars(0);
  }, []);

  const handlePurchase = async () => {
    if (!spotlightId) {
      setError('Spotlight ID is missing');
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
      setError(err.message || 'Payment initiation failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-950 py-12 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      <div
        className="fixed inset-0 opacity-[0.14] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />

      <div className="relative z-10 max-w-2xl mx-auto bg-white border border-[#85CED1] rounded-sm shadow-[0_14px_40px_rgba(133,206,209,0.2)] overflow-hidden p-6 sm:p-8">
        {/* Header */}
        <div className="border-b border-slate-200 pb-6 mb-6">
          <div className="flex items-center gap-2 text-[#0E7C86] font-bold text-xs mb-1 uppercase tracking-wider">
            <Sparkles className="w-4 h-4" /> Neesh V19 Sprint
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950">Configure Sprint Duration</h1>
          <p className="text-slate-600 text-sm mt-1 font-medium">
            Activate high-velocity validation from verified domain Pioneers.
          </p>
        </div>

        {error && (
          <div className="mb-6 p-4 rounded-sm bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-3">
            <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-500" />
            <span>{error}</span>
          </div>
        )}

        {/* Days Selector */}
        <div className="mb-6">
          <label className="block text-sm font-bold text-slate-800 mb-3">
            Select Sprint Duration ($1/day)
          </label>
          <div className="grid grid-cols-5 gap-2 sm:gap-3">
            {ALLOWED_SPRINT_DAYS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`py-3 rounded-sm border text-center transition-all ${
                  days === d
                    ? 'border-[#85CED1] bg-[#85CED1]/25 text-slate-950 font-extrabold ring-2 ring-[#85CED1]/40'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-[#85CED1]'
                }`}
              >
                <div className="text-lg font-extrabold">{d}</div>
                <div className="text-xs opacity-80">Days</div>
              </button>
            ))}
          </div>
        </div>

        {/* Guarantee Banner */}
        <div
          className={`mb-6 p-4 rounded-sm border transition-all ${
            isGuaranteeEligible
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-slate-50 border-slate-200 text-slate-600'
          }`}
        >
          <div className="flex items-start gap-3">
            <ShieldCheck className={`w-5 h-5 mt-0.5 ${isGuaranteeEligible ? 'text-emerald-600' : 'text-slate-400'}`} />
            <div>
              <div className="font-bold text-sm">
                {isGuaranteeEligible
                  ? '3+ Rising Pioneer Guarantee Active'
                  : 'Guarantee Unlocks at 7+ Days'}
              </div>
              <p className="text-xs mt-0.5 opacity-90">
                {isGuaranteeEligible
                  ? 'If fewer than 3 verified Rising+ Pioneers engage during your Sprint, you qualify for an immediate 100% account credit refund.'
                  : 'Select 7 days or more to activate our 3+ Rising Pioneer satisfaction guarantee.'}
              </p>
            </div>
          </div>
        </div>

        {/* Account Balance Toggle */}
        {accountBalanceDollars > 0 && (
          <div className="mb-6 p-4 rounded-sm bg-slate-50 border border-[#85CED1]/60 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Wallet className="w-5 h-5 text-[#0E7C86]" />
              <div>
                <div className="text-sm font-bold text-slate-950">Use Account Balance</div>
                <div className="text-xs text-slate-600">
                  Available: ${accountBalanceDollars.toFixed(2)}
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={applyBalance}
              onChange={(e) => setApplyBalance(e.target.checked)}
              className="w-5 h-5 accent-[#0E7C86] rounded border-slate-300"
            />
          </div>
        )}

        {/* Price Breakdown */}
        <div className="bg-slate-50 rounded-sm p-4 border border-slate-200 space-y-2 mb-6 text-sm">
          <div className="flex justify-between text-slate-600">
            <span>Sprint Duration</span>
            <span className="font-semibold text-slate-900">{days} days × ${sprintDayPriceDollars.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Gross Total</span>
            <span className="font-semibold text-slate-900">${totalAmountDollars.toFixed(2)}</span>
          </div>
          {creditsAppliedDollars > 0 && (
            <div className="flex justify-between text-emerald-700 font-semibold">
              <span>Account Credits Applied</span>
              <span>-${creditsAppliedDollars.toFixed(2)}</span>
            </div>
          )}
          <div className="border-t border-slate-200 pt-2 flex justify-between font-extrabold text-base text-slate-950">
            <span>Amount Due</span>
            <span className="text-[#0E7C86]">${chargeAmountDollars.toFixed(2)}</span>
          </div>
        </div>

        {/* Submit Button */}
        <button
          type="button"
          disabled={loading}
          onClick={handlePurchase}
          className="w-full py-4 px-6 rounded-sm font-extrabold text-slate-950 bg-[#85CED1] hover:bg-[#6EC0C4] transition-all flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? (
            'Processing...'
          ) : chargeAmountDollars === 0 ? (
            <>
              Confirm With Balance ($0 Due) <CheckCircle2 className="w-5 h-5" />
            </>
          ) : (
            <>
              Pay ${chargeAmountDollars.toFixed(2)} with Cashfree <ArrowRight className="w-5 h-5" />
            </>
          )}
        </button>
      </div>
    </div>
  );
};

export default SprintCheckout;
