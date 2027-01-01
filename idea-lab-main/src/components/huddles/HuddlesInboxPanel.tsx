import { MessageSquare } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { CardSkeletons, Chip, ChipRow, Notice, SectionTitle, Stat, Tag } from '@/components/feed/FeedParts';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { listHuddles, type HuddleDTO } from '@/lib/huddlesApi';
import { HUDDLE_COPY } from './copy';
import { formatDurationLabel, formatRupees } from './money';
import { huddleStateLabel } from './parts';

type InboxTab = 'offers' | 'upcoming' | 'open' | 'awaiting' | 'history' | 'earnings';

interface HuddlesInboxPanelProps {
  role: 'founder' | 'explorer';
}

const TAB_DEFS: Array<{ id: InboxTab; label: string; explorerOnly?: boolean }> = [
  { id: 'offers', label: 'Offers' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'open', label: 'Open now' },
  { id: 'awaiting', label: 'Waiting for note' },
  { id: 'history', label: 'Past' },
  { id: 'earnings', label: 'Earnings', explorerOnly: true },
];

export const HuddlesInboxPanel: React.FC<HuddlesInboxPanelProps> = ({ role }) => {
  const [huddles, setHuddles] = useState<HuddleDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [activeTab, setActiveTab] = useState<InboxTab>('offers');

  const load = useCallback(() => {
    if (!isHuddlesEnabled()) return;
    setLoading(true);
    setFailed(false);
    listHuddles(role)
      .then((res) => setHuddles(res.huddles || []))
      .catch(() => {
        setHuddles([]);
        setFailed(true);
      })
      .finally(() => setLoading(false));
  }, [role]);

  useEffect(() => load(), [load]);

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
    <section className="mb-10">
      <SectionTitle icon={MessageSquare}>{HUDDLE_COPY.myHuddles}</SectionTitle>
      <ChipRow label={HUDDLE_COPY.myHuddles} className="mt-2">
        {visibleTabs.map((tab) => {
          const count = tab.id === 'earnings' ? earningsRows.length : buckets[tab.id].length;
          return (
            <Chip key={tab.id} selected={activeTab === tab.id} onClick={() => setActiveTab(tab.id)}>
              {tab.label}
              {count > 0 && ` (${count})`}
            </Chip>
          );
        })}
      </ChipRow>

      <div className="mt-3">
        {loading ? (
          <CardSkeletons count={2} label={`Loading ${HUDDLE_COPY.huddles}`} />
        ) : failed ? (
          <Notice role="alert" title={`Could not load your ${HUDDLE_COPY.huddles}`} text="Check your connection and try again.">
            <Button onClick={load}>Try again</Button>
          </Notice>
        ) : activeTab === 'earnings' ? (
          <div className="space-y-3">
            <dl className="grid gap-2 sm:grid-cols-3">
              <Stat value={formatRupees(netEarningsPaise)} label="You earned, before tax" className="bg-card" />
              <Stat value={formatRupees(totalGrossPaise)} label="Founders paid" className="bg-card" />
              <Stat value={formatRupees(totalCommissionPaise)} label="Neesh fee (2%)" className="bg-card" />
            </dl>
            {earningsRows.length === 0 ? (
              <p className="rounded-3xl border border-border bg-card shadow-sm p-6 text-base text-muted-foreground">No paid {HUDDLE_COPY.huddles} finished yet.</p>
            ) : (
              <ul className="divide-y divide-border rounded-3xl border border-border bg-card shadow-sm px-5 py-1">
                {earningsRows.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <p className="text-base font-bold">{formatRupees((h.agreed_price_paise || 0) - (h.explorer_commission_paise || 0))}</p>
                      {h.agreed_duration_minutes && <p className="text-sm text-muted-foreground">{formatDurationLabel(h.agreed_duration_minutes)}</p>}
                    </div>
                    <Button asChild variant="secondary">
                      <Link to={`/huddles/${h.id}`}>Open</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : activeItems.length === 0 ? (
          <Notice title="Nothing here" text={`${HUDDLE_COPY.huddles} are short private chats between a Founder and an Explorer.`} />
        ) : (
          <ul className="space-y-3">
            {activeItems.map((h) => {
              const needsPay = role === 'founder' && h.state === 'AGREED' && !h.is_free;
              const mine = role === 'founder' ? h.founder_msg_count : h.explorer_msg_count;
              const theirs = role === 'founder' ? h.explorer_msg_count : h.founder_msg_count;
              return (
                <li key={h.id} className="rounded-3xl border border-border bg-card shadow-sm p-5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Tag tone="blue">{huddleStateLabel(h.state)}</Tag>
                    {(h.is_free || h.agreed_price_paise) && <Tag>{h.is_free ? 'Free' : formatRupees(h.agreed_price_paise || 0)}</Tag>}
                    {h.agreed_duration_minutes && <Tag>{formatDurationLabel(h.agreed_duration_minutes)}</Tag>}
                  </div>
                  <p className="mt-3 line-clamp-2 break-words text-base font-semibold">{h.message}</p>
                  {(h.state === 'OPEN' || h.state === 'CLOSED_AWAITING_NOTE') && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      Messages: you {mine} of 5, {role === 'founder' ? 'Explorer' : 'Founder'} {theirs} of 5
                    </p>
                  )}
                  <div className="mt-4 flex gap-2">
                    {needsPay && (
                      <Button asChild>
                        <Link to={`/huddles/${h.id}/pay`}>Pay now</Link>
                      </Button>
                    )}
                    <Button asChild variant={needsPay ? 'secondary' : 'default'}>
                      <Link to={`/huddles/${h.id}`}>Open</Link>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
};
