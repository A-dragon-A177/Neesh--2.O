import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  CreditCard,
  Loader2,
  MessageSquare,
  Wallet,
} from 'lucide-react';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { listHuddles, type HuddleDTO } from '@/lib/huddlesApi';
import { HUDDLE_COPY } from './copy';
import { formatDurationLabel, formatRupees } from './money';

type InboxTab = 'offers' | 'upcoming' | 'open' | 'awaiting' | 'history' | 'earnings';

interface HuddlesInboxPanelProps {
  role: 'founder' | 'explorer';
}

const TAB_DEFS: Array<{ id: InboxTab; label: string; explorerOnly?: boolean }> = [
  { id: 'offers', label: 'Offers' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'open', label: 'Open' },
  { id: 'awaiting', label: 'Awaiting note' },
  { id: 'history', label: 'History' },
  { id: 'earnings', label: 'Earnings', explorerOnly: true },
];

export const HuddlesInboxPanel: React.FC<HuddlesInboxPanelProps> = ({ role }) => {
  const [huddles, setHuddles] = useState<HuddleDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<InboxTab>('offers');

  useEffect(() => {
    if (!isHuddlesEnabled()) return;
    setLoading(true);
    listHuddles(role)
      .then((res) => setHuddles(res.huddles || []))
      .catch(() => setHuddles([]))
      .finally(() => setLoading(false));
  }, [role]);

  const buckets = useMemo(() => {
    const map: Record<Exclude<InboxTab, 'earnings'>, HuddleDTO[]> = {
      offers: [],
      upcoming: [],
      open: [],
      awaiting: [],
      history: [],
    };
    for (const h of huddles) {
      if (h.state === 'NEGOTIATING' || h.state === 'AGREED') {
        map.offers.push(h);
      } else if (h.state === 'SCHEDULED') {
        map.upcoming.push(h);
      } else if (h.state === 'OPEN') {
        map.open.push(h);
      } else if (
        h.state === 'CLOSED_AWAITING_NOTE' ||
        h.state === 'NOTE_SUBMITTED' ||
        h.state === 'DISPUTED'
      ) {
        map.awaiting.push(h);
      } else {
        map.history.push(h);
      }
    }
    return map;
  }, [huddles]);

  const earningsRows = useMemo(
    () => huddles.filter((h) => h.state === 'COMPLETED' && !h.is_free && (h.agreed_price_paise || 0) > 0),
    [huddles]
  );

  if (!isHuddlesEnabled()) return null;

  const visibleTabs = TAB_DEFS.filter((t) => !t.explorerOnly || role === 'explorer');
  const activeItems = activeTab === 'earnings' ? [] : buckets[activeTab];

  const totalGrossPaise = earningsRows.reduce((acc, h) => acc + (h.agreed_price_paise || 0), 0);
  const totalCommissionPaise = earningsRows.reduce(
    (acc, h) => acc + (h.explorer_commission_paise || 0),
    0
  );
  const netEarningsPaise = Math.max(0, totalGrossPaise - totalCommissionPaise);

  return (
    <section className="mb-10 bg-white border border-slate-200 rounded-sm p-5 sm:p-6 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-[#0E7C86]" />
          <h2 className="text-xl font-extrabold text-slate-950">{HUDDLE_COPY.myHuddles}</h2>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {visibleTabs.map((tab) => {
            const count =
              tab.id === 'earnings' ? earningsRows.length : buckets[tab.id].length;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-sm text-xs font-bold transition-colors ${
                  active
                    ? 'bg-slate-950 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading {HUDDLE_COPY.huddles}...
        </div>
      ) : activeTab === 'earnings' ? (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-sm bg-slate-50 border border-slate-200">
              <div className="text-[11px] font-bold uppercase text-slate-500">Gross Paid Huddles</div>
              <div className="text-xl font-extrabold text-slate-950 mt-1">
                {formatRupees(totalGrossPaise)}
              </div>
            </div>
            <div className="p-4 rounded-sm bg-slate-50 border border-slate-200">
              <div className="text-[11px] font-bold uppercase text-slate-500">Platform Commission (2%)</div>
              <div className="text-xl font-extrabold text-slate-700 mt-1">
                -{formatRupees(totalCommissionPaise)}
              </div>
            </div>
            <div className="p-4 rounded-sm bg-emerald-50 border border-emerald-200">
              <div className="text-[11px] font-bold uppercase text-emerald-700 flex items-center gap-1">
                <Wallet className="w-3.5 h-3.5" /> Explorer Net Share (before TDS/TCS)
              </div>
              <div className="text-xl font-extrabold text-emerald-800 mt-1">
                {formatRupees(netEarningsPaise)}
              </div>
            </div>
          </div>

          {earningsRows.length === 0 ? (
            <p className="text-xs text-slate-500">No completed paid {HUDDLE_COPY.huddles} yet.</p>
          ) : (
            <div className="space-y-2">
              {earningsRows.map((h) => {
                const net = (h.agreed_price_paise || 0) - (h.explorer_commission_paise || 0);
                return (
                  <div
                    key={h.id}
                    className="p-3 rounded-sm border border-slate-200 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900">
                        {formatRupees(net)}
                      </span>{' '}
                      <span className="text-slate-500">
                        (Gross {formatRupees(h.agreed_price_paise || 0)} ·{' '}
                        {h.agreed_duration_minutes
                          ? formatDurationLabel(h.agreed_duration_minutes)
                          : '—'}
                        )
                      </span>
                    </div>
                    <Link
                      to={`/huddles/${h.id}`}
                      className="font-bold text-[#0E7C86] hover:underline"
                    >
                      View →
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : activeItems.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-sm">
          No {HUDDLE_COPY.huddles.toLowerCase()} in {activeTab}.
        </div>
      ) : (
        <div className="space-y-3">
          {activeItems.map((h) => {
            const needsPay = role === 'founder' && h.state === 'AGREED' && !h.is_free;
            return (
              <div
                key={h.id}
                className="p-4 rounded-sm border border-slate-200 hover:border-[#85CED1] flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] text-[#0E7C86] font-bold">
                      {h.state}
                    </span>
                    <span className="font-bold text-slate-950">
                      {h.is_free
                        ? 'Free'
                        : h.agreed_price_paise
                        ? formatRupees(h.agreed_price_paise)
                        : 'Pending terms'}
                    </span>
                    {h.agreed_duration_minutes && (
                      <span className="text-slate-500 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatDurationLabel(h.agreed_duration_minutes)}
                      </span>
                    )}
                    {(h.state === 'OPEN' || h.state === 'CLOSED_AWAITING_NOTE') && (
                      <span className="text-slate-500">
                        · Msgs: F {h.founder_msg_count}/5 · E {h.explorer_msg_count}/5
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-700 line-clamp-2">{h.message}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {needsPay && (
                    <Link
                      to={`/huddles/${h.id}/pay`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-sm bg-slate-950 hover:bg-slate-800 text-white text-xs font-bold"
                    >
                      <CreditCard className="w-3.5 h-3.5" /> Pay Now
                    </Link>
                  )}
                  <Link
                    to={`/huddles/${h.id}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold"
                  >
                    Open <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
