import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ChoiceTick, Tag, choiceClass } from '@/components/feed/FeedParts';
import { cn } from '@/lib/utils';
import {
  getExplorerHuddleCard,
  submitHuddleReview,
  updateShowcaseConsent,
  type ExplorerHuddleCardDTO,
  type HuddleDTO,
} from '@/lib/huddlesApi';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { HUDDLE_COPY } from './copy';
import { HuddleOfferSheet } from './HuddleOfferSheet';
import { ErrorLine, FieldLabel, HuddleCard } from './parts';

interface HuddleWrapUpProps {
  huddle: HuddleDTO;
  callerRole: 'FOUNDER' | 'EXPLORER';
  onUpdated?: (huddle: HuddleDTO) => void;
}

export const HuddleWrapUp: React.FC<HuddleWrapUpProps> = ({
  huddle,
  callerRole,
  onUpdated,
}) => {
  const [rating, setRating] = useState<number>(5);
  const [reviewText, setReviewText] = useState('');
  const [consent, setConsent] = useState(false);
  const [attribution, setAttribution] = useState<'ANONYMOUS' | 'NAMED'>('ANONYMOUS');
  const [contentFailed, setContentFailed] = useState(false);
  const [visibleInShowcase, setVisibleInShowcase] = useState(false);
  const [showHuddleAgain, setShowHuddleAgain] = useState(false);
  const [card, setCard] = useState<ExplorerHuddleCardDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  if (!isHuddlesEnabled() || huddle.state !== 'COMPLETED') return null;

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    const trimmed = reviewText.trim();
    if (rating <= 2 && trimmed.length < 10) {
      setErrMsg('Tell us why in at least 10 letters.');
      return;
    }
    setBusy(true);
    try {
      const res = await submitHuddleReview(huddle.id, {
        rating,
        text: trimmed || undefined,
        ...(rating <= 2 ? { reason: trimmed } : {}),
      });
      onUpdated?.(res.huddle);
      setMsg('Review saved.');
    } catch (err: unknown) {
      setErrMsg(err instanceof Error ? err.message : 'Could not save your review. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleConsentSave = async (nextConsent: boolean) => {
    setErrMsg(null);
    setBusy(true);
    try {
      const res = await updateShowcaseConsent(huddle.id, {
        consent: nextConsent,
        ...(callerRole === 'FOUNDER' ? { attribution } : {}),
      });
      setConsent(nextConsent);
      setContentFailed(res.contentCheckFailed);
      setVisibleInShowcase(res.visibleInShowcase);
      setMsg(
        res.contentCheckFailed
          ? 'Take out the contact details before you show this note.'
          : nextConsent
          ? 'Saved. You said yes.'
          : 'Saved. This note stays private.'
      );
    } catch (err: unknown) {
      setErrMsg(err instanceof Error ? err.message : 'Could not save this. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const openHuddleAgain = async () => {
    setErrMsg(null);
    try {
      const c = await getExplorerHuddleCard(
        huddle.explorer_id,
        huddle.spark_id || undefined
      );
      setCard(c);
      setShowHuddleAgain(true);
    } catch (err: unknown) {
      setErrMsg(err instanceof Error ? err.message : 'Could not open the invite. Please try again.');
    }
  };

  return (
    <HuddleCard title={`This ${HUDDLE_COPY.huddle} is done`} className="space-y-6">
      {callerRole === 'FOUNDER' && !huddle.review_rating && (
        <form onSubmit={handleReviewSubmit} className="space-y-3">
          <fieldset>
            <legend className="text-base font-bold">How was it?</legend>
            <div className="-ml-2 mt-1 flex">
              {[1, 2, 3, 4, 5].map((star) => (
                <label key={star} className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
                  <input
                    type="radio"
                    name="huddle-rating"
                    checked={rating === star}
                    onChange={() => setRating(star)}
                    aria-label={`${star} out of 5`}
                    className="sr-only"
                  />
                  <Star aria-hidden="true" className={cn('h-8 w-8', rating >= star ? 'fill-icon text-icon' : 'text-input')} />
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <FieldLabel htmlFor="huddle-review" count={`${reviewText.length}/140`}>
              {rating <= 2 ? 'What went wrong?' : 'A short review (optional)'}
            </FieldLabel>
            <Input id="huddle-review" maxLength={140} required={rating <= 2} value={reviewText} onChange={(e) => setReviewText(e.target.value)} />
          </div>
          <Button type="submit" disabled={busy}>
            Send review
          </Button>
        </form>
      )}

      {huddle.review_rating && (
        <div className="rounded-2xl border border-brand bg-brand-soft/40 p-4">
          <p className="text-sm font-bold text-link">Review: {huddle.review_rating} out of 5</p>
          {huddle.review_text && <p className="mt-1 break-words text-base">{huddle.review_text}</p>}
        </div>
      )}

      {!huddle.ever_disputed && (
        <div className="space-y-3">
          <h3 className="text-base font-bold">Show this {HUDDLE_COPY.closingNote} on the Explorer&apos;s card?</h3>
          {callerRole === 'FOUNDER' && (
            <fieldset className="grid gap-2 sm:grid-cols-2">
              <legend className="sr-only">How your name appears</legend>
              {(
                [
                  ['ANONYMOUS', 'Hide my name'],
                  ['NAMED', 'Show my name and startup'],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className={cn(choiceClass(attribution === value), 'flex min-h-14 cursor-pointer items-center gap-3 px-4 py-3')}>
                  <input type="radio" name="showcase-attr" checked={attribution === value} onChange={() => setAttribution(value)} className="sr-only" />
                  <ChoiceTick on={attribution === value} />
                  <span className="text-sm font-semibold">{label}</span>
                </label>
              ))}
            </fieldset>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" disabled={busy} aria-pressed={consent} onClick={() => handleConsentSave(true)} className={cn(consent && 'bg-foreground text-background hover:bg-foreground/90')}>
              Yes, show it
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => handleConsentSave(false)}>
              No, keep it private
            </Button>
            {visibleInShowcase && <Tag tone="blue">Showing now</Tag>}
          </div>
          {contentFailed && <ErrorLine>Take out the contact details to show this note.</ErrorLine>}
        </div>
      )}

      {msg && (
        <p role="status" className="text-sm font-semibold text-link">
          {msg}
        </p>
      )}
      {errMsg && <ErrorLine>{errMsg}</ErrorLine>}

      {callerRole === 'FOUNDER' &&
        (!showHuddleAgain ? (
          <Button variant="secondary" onClick={openHuddleAgain}>
            {HUDDLE_COPY.huddleAgain}
          </Button>
        ) : (
          card &&
          huddle.spark_id && (
            <div className="border-t border-border pt-5">
              <HuddleOfferSheet
                explorerId={huddle.explorer_id}
                sparkId={huddle.spark_id}
                card={card}
                initialDurationMinutes={huddle.agreed_duration_minutes || 30}
                initialPricePaise={huddle.agreed_price_paise || 0}
                initialFree={huddle.is_free}
                onCancel={() => setShowHuddleAgain(false)}
                onSuccess={() => setShowHuddleAgain(false)}
              />
            </div>
          )
        ))}
    </HuddleCard>
  );
};
