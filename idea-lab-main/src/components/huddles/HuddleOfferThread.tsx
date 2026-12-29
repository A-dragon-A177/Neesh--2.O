import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tag } from '@/components/feed/FeedParts';
import {
  acceptHuddleOffer,
  counterHuddleOffer,
  declineHuddleOffer,
  type HuddleDTO,
  type HuddleOfferDTO,
} from '@/lib/huddlesApi';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { ErrorLine, FieldLabel, formatIst, HuddleCard, offerStatusLabel, selectClass } from './parts';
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
  if (!targetIso) return '';
  const diff = new Date(targetIso).getTime() - nowMs;
  if (diff <= 0) return 'Expired';
  const totalSec = Math.floor(diff / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h > 0 ? `${h}h ${m}m left` : `${m}m ${s}s left`;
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
      setErrorMsg(err instanceof Error ? err.message : 'Could not accept. Please try again.');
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
      setErrorMsg(err instanceof Error ? err.message : 'Could not decline. Please try again.');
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
      setErrorMsg(err instanceof Error ? err.message : 'Could not send your offer. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const otherRole = callerRole === 'FOUNDER' ? 'The Explorer' : 'The Founder';

  return (
    <div data-testid="huddle-offer-thread">
      <HuddleCard
        title="Offers"
        aside={latestOffer?.status === 'OPEN' && <Tag tone="blue">{formatCountdown(latestOffer.expires_at, nowMs)}</Tag>}
      >
        <ol className="space-y-2">
          {offers.map((offer) => {
            const mine = offer.from_role === callerRole;
            return (
              <li key={offer.id} className={mine ? 'rounded-2xl border border-brand bg-brand-soft/40 p-4' : 'rounded-2xl bg-muted p-4'}>
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm text-muted-foreground">{mine ? 'You offered' : `${otherRole} offered`}</p>
                  <span className="text-[13px] font-semibold text-muted-foreground">{offerStatusLabel(offer.status)}</span>
                </div>
                <p className="mt-0.5 text-lg font-bold">
                  {offer.price_paise === 0 ? 'Free' : formatRupees(offer.price_paise)} for {formatDurationLabel(offer.duration_minutes)}
                </p>
                {offer.starts_at && <p className="text-sm text-muted-foreground">{formatIst(offer.starts_at)}</p>}
              </li>
            );
          })}
        </ol>

        {errorMsg && <ErrorLine>{errorMsg}</ErrorLine>}

        {huddle.state === 'NEGOTIATING' && latestOffer?.status === 'OPEN' && !isMyTurn && (
          <p className="text-base text-muted-foreground">Waiting for a reply.</p>
        )}

        {isMyTurn && (
          <>
            <div className="grid gap-2 sm:flex">
              <Button disabled={busy} onClick={handleAccept}>
                Accept
              </Button>
              {canCounter && (
                <Button variant="secondary" disabled={busy} aria-expanded={showCounterForm} onClick={() => setShowCounterForm((prev) => !prev)}>
                  Change the offer
                </Button>
              )}
              <Button variant="secondary" disabled={busy} onClick={handleDecline}>
                Decline
              </Button>
            </div>

            {showCounterForm && canCounter && (
              <form onSubmit={handleCounterSubmit} className="space-y-4 border-t border-border pt-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <FieldLabel htmlFor="counter-price">Price (₹)</FieldLabel>
                    <Input id="counter-price" type="number" inputMode="numeric" min={0} value={counterRupees} onChange={(e) => setCounterRupees(e.target.value)} />
                  </div>
                  <div>
                    <FieldLabel htmlFor="counter-length">Length</FieldLabel>
                    <select id="counter-length" value={counterDuration} onChange={(e) => setCounterDuration(Number(e.target.value))} className={selectClass}>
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
                    <FieldLabel htmlFor="counter-start">New start time (leave empty to keep the old one)</FieldLabel>
                    <Input id="counter-start" type="datetime-local" value={counterStartsAt} onChange={(e) => setCounterStartsAt(e.target.value)} />
                  </div>
                )}
                {latestOffer.round === 2 && <p className="text-sm text-muted-foreground">This is the last offer. They can only accept or decline it.</p>}
                <Button type="submit" disabled={busy}>
                  {busy ? 'Sending' : 'Send new offer'}
                </Button>
              </form>
            )}
          </>
        )}
      </HuddleCard>
    </div>
  );
};
