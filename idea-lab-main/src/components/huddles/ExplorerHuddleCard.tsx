import React from 'react';
import type { ExplorerHuddleCardDTO } from '@/lib/huddlesApi';
import { isHuddlesEnabled, isPaidHuddlesEnabled } from '@/lib/featureFlags';
import { Button } from '@/components/ui/button';
import { Stat, Tag } from '@/components/feed/FeedParts';
import { HUDDLE_COPY } from './copy';
import { formatDurationLabel, formatRupees } from './money';
import { ShowcaseNotes } from './ShowcaseNotes';

interface ExplorerHuddleCardProps {
  card: ExplorerHuddleCardDTO;
  onInvite?: () => void;
  inviteLabel?: string;
}

export const ExplorerHuddleCard: React.FC<ExplorerHuddleCardProps> = ({
  card,
  onInvite,
  inviteLabel = HUDDLE_COPY.inviteToHuddle,
}) => {
  if (!isHuddlesEnabled()) return null;
  const paid = isPaidHuddlesEnabled();
  const role = [card.role.title, card.role.company].filter(Boolean).join(', ');

  return (
    <div className="space-y-5" data-testid="explorer-huddle-card">
      <div>
        <h3 className="break-words text-xl font-bold tracking-tight">{card.displayName}</h3>
        {card.role.status !== 'NONE' && role && (
          <p className="mt-1 text-sm text-muted-foreground">
            {role} ({card.role.status === 'VERIFIED' ? 'checked by Neesh' : 'not checked'})
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-1.5 empty:hidden">
          {paid && card.paidHuddles && card.fromPricePaise !== null && <Tag tone="solid">From {formatRupees(card.fromPricePaise)}</Tag>}
          {card.freeHuddles && <Tag tone="blue">{HUDDLE_COPY.freeHuddles}</Tag>}
          {card.fixedPriceOnly && <Tag>{HUDDLE_COPY.fixedPrice}</Tag>}
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-2">
        <Stat value={card.assists} label={HUDDLE_COPY.assists} />
        <Stat value={card.huddles} label={HUDDLE_COPY.huddles} />
        <Stat value={card.domainHuddles?.count ?? 0} label={`In ${card.domainHuddles?.domainName || 'this field'}`} />
      </dl>

      {paid && card.prices.length > 0 && (
        <div>
          <h4 className="text-base font-bold">Prices</h4>
          <ul className="mt-1 divide-y divide-border">
            {card.prices.map((p) => (
              <li key={p.durationMinutes} className="flex justify-between gap-3 py-2.5 text-base">
                <span>{formatDurationLabel(p.durationMinutes)}</span>
                <span className="font-bold text-link">{formatRupees(p.usualPricePaise)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {card.latestReview && (
        <div className="rounded-2xl border border-brand bg-brand-soft/40 p-4">
          <p className="text-sm font-bold text-link">Latest review: {card.latestReview.rating} out of 5</p>
          {card.latestReview.text && <p className="mt-1 break-words text-base leading-relaxed">{card.latestReview.text}</p>}
        </div>
      )}

      <ShowcaseNotes notes={card.showcase} maxItems={3} />

      {onInvite && (card.paidHuddles || card.freeHuddles) && (
        <Button className="w-full" onClick={onInvite}>
          {inviteLabel}
        </Button>
      )}
    </div>
  );
};
