import React from 'react';
import { HeartHandshake, MessageSquare } from 'lucide-react';
import { Tag } from '@/components/feed/FeedParts';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { HUDDLE_COPY } from './copy';
import { formatRupees } from './money';

export interface ExplorerProofChipProps {
  role?: {
    title: string | null;
    company: string | null;
    status: 'VERIFIED' | 'SELF_REPORTED' | 'NONE';
  };
  assistsCount?: number;
  huddlesCount?: number;
  fromPricePaise?: number | null;
  freeHuddles?: boolean;
  fixedPriceOnly?: boolean;
  compact?: boolean;
}

export const ExplorerProofChip: React.FC<ExplorerProofChipProps> = ({
  role,
  assistsCount = 0,
  huddlesCount = 0,
  fromPricePaise,
  freeHuddles = false,
  fixedPriceOnly = false,
  compact = false,
}) => {
  if (!isHuddlesEnabled()) return null;

  const showRole =
    role && role.status !== 'NONE' && (Boolean(role.title) || Boolean(role.company));

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground">
      {showRole && (
        <span className="mr-1 font-medium text-foreground">
          {[role.title, role.company].filter(Boolean).join(', ')}
          {role.status === 'VERIFIED' ? (
            <span className="font-semibold text-link"> (verified)</span>
          ) : (
            <span className="font-normal text-muted-foreground"> (not verified)</span>
          )}
        </span>
      )}
      <Tag icon={HeartHandshake}>
        {assistsCount} {assistsCount === 1 ? HUDDLE_COPY.assist : HUDDLE_COPY.assists}
      </Tag>
      <Tag icon={MessageSquare}>
        {huddlesCount} {huddlesCount === 1 ? HUDDLE_COPY.huddle : HUDDLE_COPY.huddles}
      </Tag>
      {!compact && fromPricePaise !== null && fromPricePaise !== undefined && <Tag>From {formatRupees(fromPricePaise)}</Tag>}
      {freeHuddles && <Tag tone="lime">{HUDDLE_COPY.freeHuddles}</Tag>}
      {fixedPriceOnly && <Tag>{HUDDLE_COPY.fixedPrice}</Tag>}
    </div>
  );
};
