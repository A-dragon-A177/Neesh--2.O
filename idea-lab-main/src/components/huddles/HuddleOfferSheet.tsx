import React, { useMemo, useState } from 'react';
import { AlertCircle, CalendarClock, Lock, Send, Sparkles } from 'lucide-react';
import {
  createHuddleOffer,
  type ExplorerHuddleCardDTO,
  type HuddleDTO,
  type HuddleOfferDTO,
} from '@/lib/huddlesApi';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { HUDDLE_COPY } from './copy';
import { isPaidHuddlesEnabled } from '@/lib/featureFlags';
import {
  formatDurationLabel,
  formatRupees,
  founderFee,
  founderTotal,
  gstOn,
  HUDDLE_DURATIONS,
  HUDDLE_MAX_PAISE,
} from './money';

export interface HuddleOfferSheetProps {
  explorerId: string;
  sparkId: string;
  sourceInteractionId?: string;
  card: ExplorerHuddleCardDTO;
  availabilityHints?: string[];
  initialDurationMinutes?: number;
  initialPricePaise?: number;
  initialFree?: boolean;
  onSuccess?: (res: { huddle: HuddleDTO; offer: HuddleOfferDTO }) => void;
  onCancel?: () => void;
}

type OfferMode = 'listed' | 'free' | 'custom';

export const HuddleOfferSheet: React.FC<HuddleOfferSheetProps> = ({
  explorerId,
  sparkId,
  sourceInteractionId,
  card,
  availabilityHints = [],
  initialDurationMinutes,
  initialPricePaise,
  initialFree = false,
  onSuccess,
  onCancel,
}) => {
  const defaultMode: OfferMode = useMemo(() => {
    if (initialFree && card.freeHuddles) return 'free';
    const paidOn = isPaidHuddlesEnabled() && card.paidHuddles;
    if (paidOn && card.prices.length > 0) return 'listed';
    if (card.freeHuddles) return 'free';
    return 'listed';
  }, [initialFree, card.freeHuddles, card.paidHuddles, card.prices.length]);

  const [mode, setMode] = useState<OfferMode>(defaultMode);
  const [selectedDuration, setSelectedDuration] = useState<number>(() => {
    if (initialDurationMinutes) return initialDurationMinutes;
    return card.prices[0]?.durationMinutes ?? 30;
  });
  const [customRupees, setCustomRupees] = useState<string>(() => {
    if (initialPricePaise && initialPricePaise > 0) {
      return String(Math.round(initialPricePaise / 100));
    }
    const matching = card.prices.find((p) => p.durationMinutes === (initialDurationMinutes || 30));
    const fallback = matching?.usualPricePaise ?? card.prices[0]?.usualPricePaise ?? 49900;
    return String(Math.round(fallback / 100));
  });
  const [startsAtLocal, setStartsAtLocal] = useState<string>('');
  const [question, setQuestion] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isShortDuration = selectedDuration === 30 || selectedDuration === 60;
  const acceptedLengths =
    mode === 'free'
      ? [...HUDDLE_DURATIONS]
      : card.prices.map((p) => p.durationMinutes);

  const selectedPriceRow = card.prices.find((p) => p.durationMinutes === selectedDuration);
  const floorPaise = selectedPriceRow ? BigInt(selectedPriceRow.floorPaise) : 19900n;

  const effectivePricePaise: bigint = useMemo(() => {
    if (mode === 'free') return 0n;
    if (mode === 'listed' || card.fixedPriceOnly) {
      return selectedPriceRow ? BigInt(selectedPriceRow.usualPricePaise) : 0n;
    }
    const parsedNum = Number(customRupees);
    if (!Number.isFinite(parsedNum) || parsedNum <= 0) return 0n;
    return BigInt(Math.round(parsedNum * 100));
  }, [mode, card.fixedPriceOnly, selectedPriceRow, customRupees]);

  if (!isHuddlesEnabled()) return null;

  const isBelowFloor =
    mode === 'custom' &&
    !card.fixedPriceOnly &&
    selectedPriceRow !== undefined &&
    effectivePricePaise < floorPaise;
  const isAboveMax = effectivePricePaise > HUDDLE_MAX_PAISE;

  const feePaise = founderFee(effectivePricePaise);
  const gstPaise = gstOn(feePaise);
  const totalPaise = founderTotal(effectivePricePaise);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedQuestion = question.trim();
    if (!trimmedQuestion || trimmedQuestion.length > 500) {
      setErrorMsg('Please write your question for the Explorer (1–500 characters).');
      return;
    }

    if (isBelowFloor) {
      setErrorMsg(`Minimum ${formatRupees(floorPaise)} for this length.`);
      return;
    }
    if (isAboveMax) {
      setErrorMsg(`Maximum allowed price is ${formatRupees(HUDDLE_MAX_PAISE)}.`);
      return;
    }

    let startsAtIso: string | null = null;
    if (isShortDuration) {
      if (!startsAtLocal) {
        setErrorMsg('Please pick a start time for 30 or 60 minute Huddles.');
        return;
      }
      const parsedDate = new Date(startsAtLocal);
      if (isNaN(parsedDate.getTime())) {
        setErrorMsg('Please enter a valid start date and time.');
        return;
      }
      startsAtIso = parsedDate.toISOString();
    }

    setSubmitting(true);
    try {
      const payload =
        mode === 'custom' && !card.fixedPriceOnly
          ? {
              explorerId,
              sparkId,
              sourceInteractionId,
              question: trimmedQuestion,
              offer: {
                custom: {
                  pricePaise: Number(effectivePricePaise),
                  durationMinutes: selectedDuration,
                  startsAt: startsAtIso,
                },
              },
            }
          : {
              explorerId,
              sparkId,
              sourceInteractionId,
              question: trimmedQuestion,
              offer: {
                listedDurationMinutes: selectedDuration,
                free: mode === 'free',
                startsAt: startsAtIso,
              },
            };

      const res = await createHuddleOffer(payload);
      onSuccess?.(res);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send offer.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-[#85CED1] rounded-sm p-5 sm:p-6 space-y-5 shadow-sm"
      data-testid="huddle-offer-sheet"
    >
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <div>
          <h3 className="text-base font-extrabold text-slate-950">
            {HUDDLE_COPY.inviteToHuddle} with {card.displayName}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Pay only after both sides agree. Funds stay held until completion.
          </p>
        </div>
        {card.fixedPriceOnly && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold">
            <Lock className="w-3 h-3" /> {HUDDLE_COPY.fixedPriceOnly}
          </span>
        )}
      </div>

      {/* Mode Selection: Listed Paid Radio Cards + Free Option (when enabled) + Propose my own (when NOT fixedPriceOnly) */}
      <div className="space-y-3">
        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
          Choose Terms
        </label>

        <div className="grid sm:grid-cols-2 gap-2.5">
          {isPaidHuddlesEnabled() && card.paidHuddles &&
            card.prices.map((row) => {
              const checked = mode === 'listed' && selectedDuration === row.durationMinutes;
              return (
                <label
                  key={row.durationMinutes}
                  className={`flex items-center justify-between p-3 rounded-sm border cursor-pointer transition-all ${
                    checked
                      ? 'border-[#0E7C86] bg-[#85CED1]/15'
                      : 'border-slate-200 hover:border-[#85CED1]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="huddle-offer-mode"
                      checked={checked}
                      onChange={() => {
                        setMode('listed');
                        setSelectedDuration(row.durationMinutes);
                      }}
                    />
                    <div>
                      <span className="text-sm font-bold text-slate-950 block">
                        {formatDurationLabel(row.durationMinutes)}
                      </span>
                      <span className="text-[11px] text-slate-500">Listed rate</span>
                    </div>
                  </div>
                  <span className="text-sm font-extrabold text-[#0E7C86]">
                    {formatRupees(row.usualPricePaise)}
                  </span>
                </label>
              );
            })}

          {card.freeHuddles && (
            <label
              data-testid="free-huddle-option"
              className={`flex items-center justify-between p-3 rounded-sm border cursor-pointer transition-all ${
                mode === 'free'
                  ? 'border-emerald-600 bg-emerald-50'
                  : 'border-slate-200 hover:border-emerald-300'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <input
                  type="radio"
                  name="huddle-offer-mode"
                  checked={mode === 'free'}
                  onChange={() => {
                    setMode('free');
                    if (!(HUDDLE_DURATIONS as readonly number[]).includes(selectedDuration)) {
                      setSelectedDuration(30);
                    }
                  }}
                />
                <div>
                  <span className="text-sm font-bold text-emerald-900 block">
                    Free {HUDDLE_COPY.huddle}
                  </span>
                  <span className="text-[11px] text-emerald-700">₹0 · No fee</span>
                </div>
              </div>
              <span className="text-sm font-extrabold text-emerald-700">Free</span>
            </label>
          )}
        </div>

        {/* Propose my own button — HIDDEN if fixedPriceOnly */}
        {isPaidHuddlesEnabled() && !card.fixedPriceOnly && card.paidHuddles && card.prices.length > 0 && (
          <button
            type="button"
            data-testid="propose-own-button"
            onClick={() => {
              setMode('custom');
              if (!selectedPriceRow && card.prices[0]) {
                setSelectedDuration(card.prices[0].durationMinutes);
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm border text-xs font-bold transition-all ${
              mode === 'custom'
                ? 'bg-[#85CED1] border-[#85CED1] text-slate-950'
                : 'bg-white border-dashed border-[#85CED1] text-[#0E7C86] hover:bg-[#85CED1]/10'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> {HUDDLE_COPY.proposeMyOwn}
          </button>
        )}
      </div>

      {/* Length Chips for Free or Custom */}
      {(mode === 'free' || (mode === 'custom' && !card.fixedPriceOnly)) && (
        <div className="space-y-2">
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
            Accepted Lengths
          </label>
          <div className="flex flex-wrap gap-2">
            {acceptedLengths.map((len) => (
              <button
                key={len}
                type="button"
                onClick={() => setSelectedDuration(len)}
                className={`px-3 py-1.5 rounded-sm border text-xs font-bold transition-all ${
                  selectedDuration === len
                    ? 'bg-[#85CED1] border-[#85CED1] text-slate-950'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-[#85CED1]'
                }`}
              >
                {formatDurationLabel(len)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Custom Price Input with Floor Hint + Blocking Error */}
      {mode === 'custom' && !card.fixedPriceOnly && (
        <div className="space-y-1.5">
          <label
            htmlFor="huddle-custom-price"
            className="block text-xs font-bold uppercase tracking-wider text-slate-700"
          >
            Your Offer Price (₹)
          </label>
          <input
            id="huddle-custom-price"
            type="number"
            min={1}
            step={1}
            value={customRupees}
            onChange={(e) => setCustomRupees(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-sm px-3.5 py-2.5 text-sm font-bold text-slate-950 focus:outline-none focus:border-[#0E7C86]"
          />
          <p className="text-xs text-slate-500">
            Minimum {formatRupees(floorPaise)} for this length
          </p>
          {isBelowFloor && (
            <p className="text-xs font-bold text-red-600" role="alert">
              Offer cannot be below {formatRupees(floorPaise)} for this length.
            </p>
          )}
        </div>
      )}

      {/* Slot Picker for 30 / 60 min Huddles */}
      {isShortDuration && (
        <div className="space-y-1.5">
          <label
            htmlFor="huddle-starts-at"
            className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700"
          >
            <CalendarClock className="w-3.5 h-3.5 text-[#0E7C86]" />
            Preferred Start Time (at least 2h ahead, within 14 days)
          </label>
          <input
            id="huddle-starts-at"
            type="datetime-local"
            value={startsAtLocal}
            onChange={(e) => setStartsAtLocal(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-sm px-3.5 py-2 text-sm text-slate-950 focus:outline-none focus:border-[#0E7C86]"
          />
          {availabilityHints.length > 0 && (
            <p className="text-[11px] text-[#0E7C86] font-medium">
              Explorer availability (IST): {availabilityHints.join(', ')}
            </p>
          )}
        </div>
      )}

      {/* Question Box (max 500 chars) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="huddle-question"
            className="text-xs font-bold uppercase tracking-wider text-slate-700"
          >
            Your Core Question
          </label>
          <span className="text-[11px] text-slate-500">{question.length}/500</span>
        </div>
        <textarea
          id="huddle-question"
          rows={3}
          maxLength={500}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="What decision are you trying to make in this Huddle?"
          className="w-full bg-slate-50 border border-slate-200 rounded-sm px-3.5 py-2.5 text-sm text-slate-950 focus:outline-none focus:border-[#0E7C86]"
        />
      </div>

      {/* Live Total Breakdown */}
      <div className="p-4 rounded-sm bg-slate-50 border border-[#85CED1]/60 space-y-1.5 text-xs">
        <div className="flex justify-between text-slate-600">
          <span>Agreed {HUDDLE_COPY.huddle} Price</span>
          <span className="font-bold text-slate-900">
            {effectivePricePaise === 0n ? 'Free' : formatRupees(effectivePricePaise, true)}
          </span>
        </div>
        {effectivePricePaise > 0n && (
          <>
            <div className="flex justify-between text-slate-600">
              <span>Founder Platform Fee (3%)</span>
              <span>{formatRupees(feePaise, true)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>GST on Fee (18%)</span>
              <span>{formatRupees(gstPaise, true)}</span>
            </div>
          </>
        )}
        <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-extrabold text-slate-950">
          <span>Total Due If Agreed</span>
          <span data-testid="offer-live-total">
            {effectivePricePaise === 0n ? '₹0' : formatRupees(totalPaise, true)}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-sm bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex items-center justify-end gap-2.5 pt-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-sm border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting || isBelowFloor || isAboveMax}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-xs shadow-sm disabled:opacity-50"
        >
          <Send className="w-3.5 h-3.5" />
          {submitting ? 'Sending...' : 'Send Offer'}
        </button>
      </div>
    </form>
  );
};
