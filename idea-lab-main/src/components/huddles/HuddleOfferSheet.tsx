import React, { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Chip, ChoiceTick, Tag, choiceClass } from '@/components/feed/FeedParts';
import { cn } from '@/lib/utils';
import {
  createHuddleOffer,
  type ExplorerHuddleCardDTO,
  type HuddleDTO,
  type HuddleOfferDTO,
} from '@/lib/huddlesApi';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { HUDDLE_COPY } from './copy';
import { ErrorLine, FieldLabel } from './parts';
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
      setErrorMsg('Write your question first.');
      return;
    }

    if (isBelowFloor) {
      setErrorMsg(`Minimum ${formatRupees(floorPaise)} for this length.`);
      return;
    }
    if (isAboveMax) {
      setErrorMsg(`The most you can offer is ${formatRupees(HUDDLE_MAX_PAISE)}.`);
      return;
    }

    let startsAtIso: string | null = null;
    if (isShortDuration) {
      if (!startsAtLocal) {
        setErrorMsg('Pick a start time.');
        return;
      }
      const parsedDate = new Date(startsAtLocal);
      if (isNaN(parsedDate.getTime())) {
        setErrorMsg('Pick a valid date and time.');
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

  const option = (
    key: React.Key,
    checked: boolean,
    onChange: () => void,
    title: string,
    price: string,
    testId?: string
  ) => (
    <label key={key} data-testid={testId} className={cn(choiceClass(checked), 'flex min-h-14 cursor-pointer items-center gap-3 px-4 py-3')}>
      <input type="radio" name="huddle-offer-mode" checked={checked} onChange={onChange} className="sr-only" />
      <ChoiceTick on={checked} />
      <span className="min-w-0 flex-1 text-base font-semibold">{title}</span>
      <span className="text-base font-bold text-link">{price}</span>
    </label>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-5" data-testid="huddle-offer-sheet">
      <div>
        <h3 className="break-words text-xl font-bold tracking-tight">Your offer to {card.displayName}</h3>
        <p className="mt-1 text-base text-muted-foreground">You pay only after you both agree.</p>
        {card.fixedPriceOnly && (
          <div className="mt-2">
            <Tag>{HUDDLE_COPY.fixedPriceOnly}</Tag>
          </div>
        )}
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Length and price</legend>
        <div className="space-y-2">
          {isPaidHuddlesEnabled() &&
            card.paidHuddles &&
            card.prices.map((row) =>
              option(
                row.durationMinutes,
                mode === 'listed' && selectedDuration === row.durationMinutes,
                () => {
                  setMode('listed');
                  setSelectedDuration(row.durationMinutes);
                },
                formatDurationLabel(row.durationMinutes),
                formatRupees(row.usualPricePaise)
              )
            )}
          {card.freeHuddles &&
            option(
              'free',
              mode === 'free',
              () => {
                setMode('free');
                if (!(HUDDLE_DURATIONS as readonly number[]).includes(selectedDuration)) {
                  setSelectedDuration(30);
                }
              },
              `Free ${HUDDLE_COPY.huddle}`,
              '₹0',
              'free-huddle-option'
            )}
        </div>

        {isPaidHuddlesEnabled() && !card.fixedPriceOnly && card.paidHuddles && card.prices.length > 0 && (
          <Button
            type="button"
            variant="secondary"
            aria-pressed={mode === 'custom'}
            data-testid="propose-own-button"
            onClick={() => {
              setMode('custom');
              if (!selectedPriceRow && card.prices[0]) {
                setSelectedDuration(card.prices[0].durationMinutes);
              }
            }}
            className={cn('mt-2 w-full', mode === 'custom' && 'bg-foreground text-background hover:bg-foreground/90')}
          >
            {HUDDLE_COPY.proposeMyOwn}
          </Button>
        )}
      </fieldset>

      {(mode === 'free' || (mode === 'custom' && !card.fixedPriceOnly)) && (
        <div role="group" aria-label="Length">
          <p className="mb-2 text-sm font-semibold">Length</p>
          <div className="flex flex-wrap gap-2">
            {acceptedLengths.map((len) => (
              <Chip
                key={len}
                selected={selectedDuration === len}
                className={selectedDuration === len ? '' : 'bg-muted'}
                onClick={() => setSelectedDuration(len)}
              >
                {formatDurationLabel(len)}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {mode === 'custom' && !card.fixedPriceOnly && (
        <div>
          <FieldLabel htmlFor="huddle-custom-price">Your Offer Price (₹)</FieldLabel>
          <Input
            id="huddle-custom-price"
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            aria-invalid={isBelowFloor}
            aria-describedby="huddle-price-hint"
            value={customRupees}
            onChange={(e) => setCustomRupees(e.target.value)}
          />
          <p id="huddle-price-hint" className="mt-2 text-[13px] text-muted-foreground">
            Minimum {formatRupees(floorPaise)} for this length
          </p>
          {isBelowFloor && (
            <p className="mt-1 text-sm font-semibold text-destructive" role="alert">
              Offer cannot be below {formatRupees(floorPaise)} for this length.
            </p>
          )}
        </div>
      )}

      {isShortDuration && (
        <div>
          <FieldLabel htmlFor="huddle-starts-at">Start time</FieldLabel>
          <Input
            id="huddle-starts-at"
            type="datetime-local"
            aria-describedby="huddle-start-hint"
            value={startsAtLocal}
            onChange={(e) => setStartsAtLocal(e.target.value)}
          />
          <p id="huddle-start-hint" className="mt-2 text-[13px] text-muted-foreground">
            At least 2 hours from now, within 14 days.
            {availabilityHints.length > 0 && ` They are free (IST): ${availabilityHints.join(', ')}.`}
          </p>
        </div>
      )}

      <div>
        <FieldLabel htmlFor="huddle-question" count={`${question.length}/500`}>
          What do you want to ask?
        </FieldLabel>
        <Textarea
          id="huddle-question"
          rows={3}
          maxLength={500}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="The decision you need help with"
        />
      </div>

      <dl className="space-y-2 rounded-2xl border border-brand bg-brand-soft/40 p-4 text-base">
        <div className="flex justify-between gap-3">
          <dt>{HUDDLE_COPY.huddle} price</dt>
          <dd className="font-semibold">{effectivePricePaise === 0n ? 'Free' : formatRupees(effectivePricePaise, true)}</dd>
        </div>
        {effectivePricePaise > 0n && (
          <>
            <div className="flex justify-between gap-3 text-sm text-muted-foreground">
              <dt>Neesh fee (3%)</dt>
              <dd>{formatRupees(feePaise, true)}</dd>
            </div>
            <div className="flex justify-between gap-3 text-sm text-muted-foreground">
              <dt>GST on the fee (18%)</dt>
              <dd>{formatRupees(gstPaise, true)}</dd>
            </div>
          </>
        )}
        <div className="flex justify-between gap-3 border-t border-link/15 pt-2 font-bold">
          <dt>You pay if they accept</dt>
          <dd data-testid="offer-live-total">{effectivePricePaise === 0n ? '₹0' : formatRupees(totalPaise, true)}</dd>
        </div>
      </dl>

      {errorMsg && <ErrorLine>{errorMsg}</ErrorLine>}

      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="submit" disabled={submitting || isBelowFloor || isAboveMax} className="sm:order-2">
          {submitting && <Loader2 className="animate-spin" aria-hidden="true" />}
          {submitting ? 'Sending' : 'Send Offer'}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Back
          </Button>
        )}
      </div>
    </form>
  );
};
