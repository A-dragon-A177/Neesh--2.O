import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Clock, CreditCard, Loader2, RefreshCw } from 'lucide-react';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { isHuddlesEnabled, isPaidHuddlesEnabled } from '@/lib/featureFlags';
import {
  getHuddleDetails,
  initiateHuddlePayment,
  type HuddleDTO,
} from '@/lib/huddlesApi';
import { HUDDLE_COPY } from './copy';
import { formatDurationLabel, formatRupees, founderFee, founderTotal, gstOn } from './money';

function formatCountdown(targetIso: string | null | undefined, nowMs: number): string {
  if (!targetIso) return '—';
  const diff = new Date(targetIso).getTime() - nowMs;
  if (diff <= 0) return 'Expired';
  const sec = Math.floor(diff / 1000);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}h ${m}m ${s}s`;
}

export const HuddlePayPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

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
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Huddle payment details');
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
      <div className="min-h-screen bg-white flex flex-col">
        <Navbar />
        <main className="flex-1 pt-28 pb-16 px-4 max-w-xl mx-auto text-center space-y-4">
          <h1 className="text-2xl font-extrabold text-slate-950">Paid Huddles are not available</h1>
          <p className="text-sm text-slate-600">
            Free Huddles are active during this launch phase. No payment is required.
          </p>
          <Link to="/dashboard/founder" className="inline-block text-sm font-bold text-[#0E7C86] hover:underline">
            Back to Dashboard
          </Link>
        </main>
        <FooterSection />
      </div>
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
      setErrorMsg('Please enter a valid 10-digit Indian mobile number for Cashfree checkout.');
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
      setErrorMsg(err instanceof Error ? err.message : 'Failed to initiate Cashfree payment');
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col">
      <Navbar />
      <main className="flex-1 pt-28 pb-20 px-4 max-w-xl mx-auto w-full">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-[#0E7C86]" />
          </div>
        ) : !huddle ? (
          <div className="p-6 rounded-sm border border-red-200 bg-red-50 text-red-700 text-sm">
            {errorMsg || `${HUDDLE_COPY.huddle} not found.`}
          </div>
        ) : huddle.state === 'SCHEDULED' || huddle.state === 'OPEN' ? (
          <div className="p-8 rounded-sm border border-emerald-200 bg-emerald-50 text-center space-y-4">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <h1 className="text-xl font-extrabold text-slate-950">Payment Confirmed</h1>
            <p className="text-xs text-emerald-900">
              Your {HUDDLE_COPY.huddle} is now <strong>{huddle.state}</strong>.
            </p>
            <button
              type="button"
              onClick={() => navigate(`/huddles/${huddle.id}`)}
              className="px-6 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold"
            >
              Open {HUDDLE_COPY.huddle} →
            </button>
          </div>
        ) : (
          <div className="bg-white border border-[#85CED1] rounded-sm p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#0E7C86]">
                  Checkout · Cashfree Sandbox
                </span>
                <h1 className="text-2xl font-extrabold text-slate-950 mt-1">
                  Pay for {HUDDLE_COPY.huddle}
                </h1>
                <p className="text-xs text-slate-600 mt-1">
                  Length: {formatDurationLabel(huddle.agreed_duration_minutes || 30)}
                </p>
              </div>
              {huddle.pay_by && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-sm bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                  <Clock className="w-3.5 h-3.5" />
                  Pay within {formatCountdown(huddle.pay_by, nowMs)}
                </div>
              )}
            </div>

            <div className="p-4 rounded-sm bg-slate-50 border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between text-slate-700">
                <span>Agreed {HUDDLE_COPY.huddle} Price</span>
                <span className="font-bold">{formatRupees(pricePaise, true)}</span>
              </div>
              <div className="flex justify-between text-slate-700">
                <span>Founder Fee (3%)</span>
                <span>{formatRupees(feePaise, true)}</span>
              </div>
              <div className="flex justify-between text-slate-700">
                <span>GST on Fee (18%)</span>
                <span>{formatRupees(gstPaise, true)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-base font-black text-slate-950">
                <span>Total Payable</span>
                <span>{formatRupees(totalPaise, true)}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="founder-pay-phone" className="block text-xs font-bold text-slate-700">
                10-Digit Mobile Number (Required by Cashfree)
              </label>
              <input
                id="founder-pay-phone"
                type="tel"
                maxLength={14}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9876543210"
                className="w-full px-3 py-2 text-sm rounded-sm border border-slate-300 bg-white font-mono"
              />
            </div>

            {polling && (
              <div className="p-3.5 rounded-sm bg-[#85CED1]/15 border border-[#85CED1] text-xs text-[#0E7C86] flex items-center justify-between">
                <span className="flex items-center gap-2 font-semibold">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Waiting for Cashfree webhook confirmation...
                </span>
                <button
                  type="button"
                  onClick={fetchState}
                  className="underline font-bold"
                >
                  Refresh
                </button>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-sm bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <Link to={`/huddles/${huddle.id}`} className="text-xs font-bold text-slate-600 hover:underline">
                ← Back to {HUDDLE_COPY.huddle}
              </Link>
              <button
                type="button"
                disabled={paying || huddle.state !== 'AGREED'}
                onClick={handlePayNow}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold shadow-sm disabled:opacity-50"
              >
                <CreditCard className="w-4 h-4" />
                {paying ? 'Creating Order...' : `Pay ${formatRupees(totalPaise, true)}`}
              </button>
            </div>
          </div>
        )}
      </main>
      <FooterSection />
    </div>
  );
};

export default HuddlePayPage;
