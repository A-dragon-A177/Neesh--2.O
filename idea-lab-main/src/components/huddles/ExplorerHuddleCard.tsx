import React from 'react';
import { Check, Star, MessageSquare, Lock, Gift, Briefcase } from 'lucide-react';
import type { ExplorerHuddleCardDTO } from '@/lib/huddlesApi';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { HUDDLE_COPY } from './copy';
import { isPaidHuddlesEnabled } from '@/lib/featureFlags';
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

  return (
    <div
      className="bg-white border border-[#85CED1]/70 rounded-sm p-5 sm:p-6 shadow-[0_8px_24px_rgba(133,206,209,0.14)] space-y-5"
      data-testid="explorer-huddle-card"
    >
      {/* Header: Display Name + Role + Badges */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-extrabold text-slate-950">{card.displayName}</h3>
          {card.role.status !== 'NONE' && (card.role.title || card.role.company) && (
            <div className="flex items-center gap-1.5 mt-1 text-xs">
              <Briefcase className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-semibold text-slate-800">
                {[card.role.title, card.role.company].filter(Boolean).join(', ')}
              </span>
              {card.role.status === 'VERIFIED' ? (
                <span
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold"
                  title="Verified role"
                >
                  <Check className="w-3 h-3" /> Verified
                </span>
              ) : (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-sm bg-slate-100 border border-slate-200 text-slate-500 text-[10px] font-medium">
                  self-reported
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {card.freeHuddles && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
              <Gift className="w-3 h-3" /> {HUDDLE_COPY.freeHuddles}
            </span>
          )}
          {card.fixedPriceOnly && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold">
              <Lock className="w-3 h-3" /> {HUDDLE_COPY.fixedPrice}
            </span>
          )}
          {isPaidHuddlesEnabled() && card.paidHuddles && card.fromPricePaise !== null && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] text-[#0E7C86] text-xs font-extrabold">
              from {formatRupees(card.fromPricePaise)}
            </span>
          )}
        </div>
      </div>

      {/* Proof Metrics */}
      <div className="grid grid-cols-3 gap-3 text-center">
        <div className="p-2.5 rounded-sm bg-slate-50 border border-slate-200/80">
          <span className="block text-[10px] uppercase tracking-wider font-bold text-slate-500">
            {HUDDLE_COPY.assists}
          </span>
          <span className="text-lg font-black text-slate-950">{card.assists}</span>
        </div>
        <div className="p-2.5 rounded-sm bg-slate-50 border border-slate-200/80">
          <span className="block text-[10px] uppercase tracking-wider font-bold text-slate-500">
            Total {HUDDLE_COPY.huddles}
          </span>
          <span className="text-lg font-black text-slate-950">{card.huddles}</span>
        </div>
        <div className="p-2.5 rounded-sm bg-[#85CED1]/10 border border-[#85CED1]/60">
          <span className="block text-[10px] uppercase tracking-wider font-bold text-[#0E7C86] truncate">
            {card.domainHuddles?.domainName || 'Domain'} {HUDDLE_COPY.huddles}
          </span>
          <span className="text-lg font-black text-[#0E7C86]">
            {card.domainHuddles?.count ?? 0}
          </span>
        </div>
      </div>

      {/* Accepted lengths */}
      {isPaidHuddlesEnabled() && card.prices.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 font-semibold">Accepted lengths:</span>
          {card.prices.map((p) => (
            <span
              key={p.durationMinutes}
              className="px-2 py-0.5 rounded-sm bg-white border border-slate-200 text-slate-800 font-semibold"
            >
              {formatDurationLabel(p.durationMinutes)} · {formatRupees(p.usualPricePaise)}
            </span>
          ))}
        </div>
      )}

      {/* Latest Review */}
      {card.latestReview && (
        <div className="p-3 rounded-sm bg-amber-50/70 border border-amber-200/80 text-xs flex items-start gap-2.5">
          <div className="inline-flex items-center gap-1 font-extrabold text-amber-700 shrink-0">
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
            {card.latestReview.rating}/5
          </div>
          {card.latestReview.text && (
            <p className="text-slate-700 italic leading-relaxed">"{card.latestReview.text}"</p>
          )}
        </div>
      )}

      {/* Consented Showcase Notes (max 3) */}
      <ShowcaseNotes notes={card.showcase} maxItems={3} />

      {/* Action */}
      {onInvite && (card.paidHuddles || card.freeHuddles) && (
        <div className="pt-2 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onInvite}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-xs shadow-sm transition-all"
          >
            <MessageSquare className="w-3.5 h-3.5" /> {inviteLabel}
          </button>
        </div>
      )}
    </div>
  );
};
