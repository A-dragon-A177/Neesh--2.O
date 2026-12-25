import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, Star } from 'lucide-react';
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
      setErrMsg('Please explain why (at least 10 characters) for a 1 or 2 star rating.');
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
      setErrMsg(err instanceof Error ? err.message : 'Failed to save review');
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
          ? 'Please remove contact details before showing this note.'
          : nextConsent
          ? 'Showcase consent saved.'
          : 'Showcase consent withdrawn.'
      );
    } catch (err: unknown) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to update showcase consent');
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
      setErrMsg(err instanceof Error ? err.message : 'Unable to load Explorer card for rebooking');
    }
  };

  return (
    <div className="bg-white border border-emerald-200 rounded-sm p-5 sm:p-6 space-y-6">
      <div className="flex items-center gap-2 text-emerald-700 text-sm font-extrabold">
        <CheckCircle2 className="w-5 h-5" />
        {HUDDLE_COPY.huddle} Completed
      </div>

      {/* Review section (Founder once) */}
      {callerRole === 'FOUNDER' && !huddle.review_rating && (
        <form onSubmit={handleReviewSubmit} className="space-y-3 border-b border-slate-200 pb-5">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
            Rate this {HUDDLE_COPY.huddle}
          </h4>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((star) => (
              <button key={star} type="button" onClick={() => setRating(star)}>
                <Star
                  className={`w-5 h-5 ${
                    rating >= star ? 'text-amber-400 fill-amber-400' : 'text-slate-300'
                  }`}
                />
              </button>
            ))}
          </div>
          <input
            type="text"
            maxLength={140}
            required={rating <= 2}
            value={reviewText}
            onChange={(e) => setReviewText(e.target.value)}
            placeholder={
              rating <= 2
                ? 'Required reason for 1-2 star rating (min 10 chars, max 140)'
                : 'Optional one-line review (max 140 chars)'
            }
            className="w-full bg-slate-50 border border-slate-200 rounded-sm px-3 py-2 text-xs"
          />
          {rating <= 2 && (
            <p className="text-[11px] text-amber-700">
              A reason of at least 10 characters is required for 1 or 2 star ratings.
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold"
          >
            Submit Review
          </button>
        </form>
      )}

      {huddle.review_rating && (
        <div className="p-3 rounded-sm bg-amber-50 border border-amber-200 text-xs">
          <strong>Review ({huddle.review_rating}/5 ★):</strong> {huddle.review_text || 'No comment'}
        </div>
      )}

      {/* Showcase Consent */}
      {!huddle.ever_disputed && (
        <div className="space-y-3">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
            Show this {HUDDLE_COPY.closingNote} on the Explorer&apos;s card?
          </h4>
          {callerRole === 'FOUNDER' && (
            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  name="showcase-attr"
                  checked={attribution === 'ANONYMOUS'}
                  onChange={() => setAttribution('ANONYMOUS')}
                />
                Anonymous (Founder · Domain)
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  name="showcase-attr"
                  checked={attribution === 'NAMED'}
                  onChange={() => setAttribution('NAMED')}
                />
                Named (Your Name &amp; Startup)
              </label>
            </div>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleConsentSave(true)}
              className={`px-3.5 py-1.5 rounded-sm text-xs font-bold border ${
                consent
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-800 border-slate-300'
              }`}
            >
              Yes, Show Note
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleConsentSave(false)}
              className="px-3.5 py-1.5 rounded-sm text-xs font-bold border border-slate-200 text-slate-600"
            >
              No / Withdraw
            </button>
            {visibleInShowcase && (
              <span className="text-[11px] font-bold text-emerald-700">✓ Visible in showcase</span>
            )}
          </div>
          {contentFailed && (
            <p className="text-xs font-bold text-red-600">
              Remove contact details to show this note.
            </p>
          )}
        </div>
      )}

      {msg && <p className="text-xs font-semibold text-[#0E7C86]">{msg}</p>}
      {errMsg && (
        <div className="p-2.5 rounded-sm bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4" /> <span>{errMsg}</span>
        </div>
      )}

      {/* Huddle again */}
      {callerRole === 'FOUNDER' && (
        <div className="pt-3 border-t border-slate-200">
          {!showHuddleAgain ? (
            <button
              type="button"
              onClick={openHuddleAgain}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-sm bg-slate-950 text-white text-xs font-bold hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" /> {HUDDLE_COPY.huddleAgain}
            </button>
          ) : (
            card &&
            huddle.spark_id && (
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
            )
          )}
        </div>
      )}
    </div>
  );
};
