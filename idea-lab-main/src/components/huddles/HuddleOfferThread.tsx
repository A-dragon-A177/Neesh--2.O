import React, { useEffect, useState } from 'react';
import { Clock, CheckCircle2, XCircle, Repeat, AlertCircle } from 'lucide-react';
import {
  acceptHuddleOffer,
  counterHuddleOffer,
  declineHuddleOffer,
  type HuddleDTO,
  type HuddleOfferDTO,
} from '@/lib/huddlesApi';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { HUDDLE_COPY } from './copy';
import { formatDurationLabel, formatRupees, HUDDLE_DURATIONS } from './money';

interface HuddleOfferThreadProps {
  huddle: HuddleDTO;
  offers: HuddleOfferDTO[];
  callerRole: 'FOUNDER' | 'EXPLORER';
  fixedPriceOnly?: boolean;
  minFloorPaiseByDuration?: Record<number, number>;
  onUpdated?: (res: { huddle: HuddleDTO; offer: HuddleOfferDTO }) => void;
}

function formatCountdown(targetIso: string | null | undefined, nowMs: number): string {
  if (!targetIso) return '—';
  const diff = new Date(targetIso).getTime() - nowMs;
  if (diff <= 0) return 'Expired';
  const totalSec = Math.floor(diff / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${h}h ${m}m ${s}s`;
}

export const HuddleOfferThread: React.FC<HuddleOfferThreadProps> = ({
  huddle,
  offers,
  callerRole,
  fixedPriceOnly = false,
  minFloorPaiseByDuration = {},
  onUpdated,
}) => {
  const [nowMs, setNowMs] = useState<number>(Date.now());
  const [showCounterForm, setShowCounterForm] = useState(false);
  const latestOffer = offers[offers.length - 1];

  const [counterDuration, setCounterDuration] = useState<number>(
    latestOffer?.duration_minutes || 30
  );
  const [counterRupees, setCounterRupees] = useState<string>(
    latestOffer ? String(Math.round(latestOffer.price_paise / 100)) : '299'
  );
  const [counterStartsAt, setCounterStartsAt] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!isHuddlesEnabled()) return null;

  const isMyTurn =
    huddle.state === 'NEGOTIATING' &&
    latestOffer?.status === 'OPEN' &&
    latestOffer.from_role !== callerRole;

  // Counter hidden on Round 3 AND when Explorer is fixedPriceOnly
  const canCounter = isMyTurn && !fixedPriceOnly && latestOffer.round < 3;

  const handleAccept = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await acceptHuddleOffer(huddle.id);
      onUpdated?.(res);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to accept offer');
    } finally {
      setBusy(false);
    }
  };

  const handleDecline = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await declineHuddleOffer(huddle.id);
      onUpdated?.(res);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to decline offer');
    } finally {
      setBusy(false);
    }
  };

  const handleCounterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const pricePaise = Math.round(Number(counterRupees) * 100);
    const minFloor = minFloorPaiseByDuration[counterDuration] ?? 19900;
    if (pricePaise !== 0 && pricePaise < minFloor) {
      setErrorMsg(`Minimum ${formatRupees(minFloor)} for ${formatDurationLabel(counterDuration)}.`);
      return;
    }

    const isShort = counterDuration === 30 || counterDuration === 60;
    const startsAtIso = isShort && counterStartsAt ? new Date(counterStartsAt).toISOString() : latestOffer?.starts_at;

    setBusy(true);
    try {
      const res = await counterHuddleOffer(huddle.id, {
        pricePaise,
        durationMinutes: counterDuration,
        startsAt: startsAtIso || null,
      });
      setShowCounterForm(false);
      onUpdated?.(res);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send counter-offer');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="bg-white border border-slate-200 rounded-sm p-5 space-y-4"
      data-testid="huddle-offer-thread"
    >
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-950">
            {HUDDLE_COPY.huddle} Offer Thread ({offers.length}/3)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            State: <strong className="text-[#0E7C86]">{huddle.state}</strong>
          </p>
        </div>
        {latestOffer?.status === 'OPEN' && (
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-sm">
            <Clock className="w-3.5 h-3.5" />
            Expires in {formatCountdown(latestOffer.expires_at, nowMs)}
          </div>
        )}
      </div>

      {/* Timeline */}
      <div className="space-y-2.5">
        {offers.map((offer) => (
          <div
            key={offer.id}
            className="p-3.5 rounded-sm border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
          >
            <div>
              <span className="font-extrabold text-slate-950">
                Round {offer.round} · {offer.from_role === callerRole ? 'You' : offer.from_role}
              </span>
              <span className="mx-2 text-slate-400">·</span>
              <span className="font-bold text-[#0E7C86]">
                {offer.price_paise === 0 ? 'Free' : formatRupees(offer.price_paise)}
              </span>
              <span className="mx-2 text-slate-400">·</span>
              <span className="text-slate-700">{formatDurationLabel(offer.duration_minutes)}</span>
              {offer.starts_at && (
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Slot: {new Date(offer.starts_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                </span>
              )}
            </div>
            <span className="px-2 py-0.5 rounded-sm text-[10px] font-bold uppercase bg-white border border-slate-200 text-slate-700 w-fit">
              {offer.status}
            </span>
          </div>
        ))}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-sm bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {isMyTurn && (
        <div className="pt-2 border-t border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleAccept}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Accept
            </button>

            {canCounter && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowCounterForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm border border-[#85CED1] bg-white hover:bg-[#85CED1]/15 text-[#0E7C86] text-xs font-bold disabled:opacity-50"
              >
                <Repeat className="w-3.5 h-3.5" /> Counter
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleDecline}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm border border-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-slate-700 text-xs font-bold disabled:opacity-50"
            >
              <XCircle className="w-3.5 h-3.5" /> Decline
            </button>
          </div>

          {showCounterForm && canCounter && (
            <form onSubmit={handleCounterSubmit} className="p-4 rounded-sm bg-slate-50 border border-slate-200 space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Counter Price (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={counterRupees}
                    onChange={(e) => setCounterRupees(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-sm px-3 py-2 text-xs font-bold text-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Length
                  </label>
                  <select
                    value={counterDuration}
                    onChange={(e) => setCounterDuration(Number(e.target.value))}
                    className="w-full bg-white border border-slate-200 rounded-sm px-3 py-2 text-xs font-bold text-slate-950"
                  >
                    {HUDDLE_DURATIONS.map((d) => (
                      <option key={d} value={d}>
                        {formatDurationLabel(d)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {(counterDuration === 30 || counterDuration === 60) && (
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    New Start Time (optional if keeping existing slot)
                  </label>
                  <input
                    type="datetime-local"
                    value={counterStartsAt}
                    onChange={(e) => setCounterStartsAt(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-sm px-3 py-2 text-xs text-slate-950"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold disabled:opacity-50"
              >
                {busy ? 'Sending Counter...' : `Send Counter (Round ${latestOffer.round + 1})`}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
