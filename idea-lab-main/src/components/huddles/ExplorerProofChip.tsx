import React from 'react';
import { Briefcase, Check, Gift, HeartHandshake, Lock, MessageSquare } from 'lucide-react';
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
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
      {showRole && (
        <span className="inline-flex items-center gap-1 text-slate-800 font-medium">
          <Briefcase className="w-3 h-3 text-slate-400" />
          <span>{[role.title, role.company].filter(Boolean).join(', ')}</span>
          {role.status === 'VERIFIED' ? (
            <span
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold"
              title="Verified role"
            >
              <Check className="w-2.5 h-2.5" />
            </span>
          ) : (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-sm bg-slate-100 border border-slate-200 text-slate-500 text-[10px]">
              self-reported
            </span>
          )}
        </span>
      )}

      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-slate-100 border border-slate-200 text-slate-700 font-semibold">
        <HeartHandshake className="w-3 h-3 text-[#0E7C86]" />
        {assistsCount} {HUDDLE_COPY.assists}
      </span>

      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-slate-100 border border-slate-200 text-slate-700 font-semibold">
        <MessageSquare className="w-3 h-3 text-[#0E7C86]" />
        {huddlesCount} {HUDDLE_COPY.huddles}
      </span>

      {!compact && fromPricePaise !== null && fromPricePaise !== undefined && (
        <span className="px-2 py-0.5 rounded-sm bg-[#85CED1]/15 border border-[#85CED1] text-slate-900 font-bold">
          from {formatRupees(fromPricePaise)}
        </span>
      )}

      {freeHuddles && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
          <Gift className="w-3 h-3" /> {HUDDLE_COPY.freeHuddles}
        </span>
      )}

      {fixedPriceOnly && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
          <Lock className="w-3 h-3" /> {HUDDLE_COPY.fixedPrice}
        </span>
      )}
    </div>
  );
};
