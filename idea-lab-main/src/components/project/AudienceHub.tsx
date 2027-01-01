import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bookmark, Users } from 'lucide-react';
import { toast } from 'sonner';
import apiClient from '@/lib/api';
import { cn } from '@/lib/utils';
import { timeAgo } from '@/lib/timeAgo';
import { Avatar, CardSkeletons, Chip, ChipRow, Notice, PageHero, Tag } from '@/components/feed/FeedParts';
import { Button } from '@/components/ui/button';
import { PioneerGradeBadge, type PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import ResponseTab from '@/components/project/ResponseTab';
import NotificationTab from '@/components/project/NotificationTab';
import { VisitorQuestionsPanel } from '@/components/project/VisitorQuestionsPanel';
import AudienceInsights from '@/components/project/AudienceInsights';
import { ChatbotQuestions } from '@/components/project/ChatbotQuestions';
import {
  ExplorerQuickProfile,
  ExplorerQuickProfileModal,
  type AudienceExplorerEntry,
} from '@/components/project/ExplorerQuickProfileModal';

type AudienceSubTab =
  | 'viewers'
  | 'interacted'
  | 'shortlist'
  | 'feedback'
  | 'questions'
  | 'notifications'
  | 'insights';

interface DirectoryResponse {
  viewers: AudienceExplorerEntry[];
  interacted: AudienceExplorerEntry[];
  shortlisted: AudienceExplorerEntry[];
  tags: Array<{ label: string; count: number }>;
}

const TAB_GROUPS: Array<{ label: string; tabs: Array<{ id: AudienceSubTab; label: string }> }> = [
  {
    label: 'People',
    tabs: [
      { id: 'viewers', label: 'Viewers' },
      { id: 'interacted', label: 'Interacted' },
      { id: 'shortlist', label: 'Shortlist' },
    ],
  },
  {
    label: 'Conversations',
    tabs: [
      { id: 'feedback', label: 'Feedback & Responses' },
      { id: 'questions', label: 'Chatbot Q&A' },
      { id: 'notifications', label: 'Notifications' },
    ],
  },
  { label: 'Numbers', tabs: [{ id: 'insights', label: 'Insights' }] },
];

const EMPTY: Record<string, { title: string; text: string }> = {
  viewers: { title: 'No views yet', text: 'Share your Spotlight or Pitch. Explorers who open it show up here.' },
  interacted: { title: 'Nobody here yet', text: 'Explorers who ask, reply or say they are interested show up here.' },
  shortlist: { title: 'Your Shortlist is empty', text: 'Save people from Viewers or Interacted, then start a Huddle with them.' },
};

const WIDE = '(min-width: 1024px)';

/** Wide screens show the profile beside the list. Smaller ones open it on top. */
function useIsWide() {
  const [wide, setWide] = useState(() => Boolean(window.matchMedia?.(WIDE).matches));
  useEffect(() => {
    const query = window.matchMedia?.(WIDE);
    if (!query) return;
    const update = () => setWide(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return wide;
}

export const AudienceHub: React.FC<{ projectId: string }> = ({ projectId }) => {
  const [searchParams] = useSearchParams();
  const validSubs: AudienceSubTab[] = [
    'viewers',
    'interacted',
    'shortlist',
    'feedback',
    'questions',
    'notifications',
    'insights',
  ];
  const initialSub = searchParams.get('sub') as AudienceSubTab | null;
  const [subTab, setSubTab] = useState<AudienceSubTab>(
    initialSub && validSubs.includes(initialSub) ? initialSub : 'viewers'
  );

  useEffect(() => {
    const paramSub = searchParams.get('sub') as AudienceSubTab | null;
    if (paramSub && validSubs.includes(paramSub)) {
      setSubTab(paramSub);
    }
  }, [searchParams]);
  const [directory, setDirectory] = useState<DirectoryResponse>({
    viewers: [],
    interacted: [],
    shortlisted: [],
    tags: [],
  });
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const isWide = useIsWide();
  const tabsRef = useRef<HTMLDivElement>(null);
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [selectedEntry, setSelectedEntry] = useState<AudienceExplorerEntry | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadDirectory = useCallback(async () => {
    if (!projectId) return;
    try {
      setLoading(true);
      setFailed(false);
      const data = await apiClient.get<DirectoryResponse>(
        `/api/projects/${projectId}/audience-directory`
      );
      setDirectory({
        viewers: data?.viewers || [],
        interacted: data?.interacted || [],
        shortlisted: data?.shortlisted || [],
        tags: data?.tags || [],
      });
    } catch (err: any) {
      setFailed(true);
      toast.error(err?.message || 'Could not load your audience.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  const handleToggleShortlist = async (entry: AudienceExplorerEntry) => {
    const nextVal = !entry.shortlisted;
    setTogglingId(entry.id);
    try {
      await apiClient.post(`/api/projects/${projectId}/audience-directory/shortlist`, {
        memberId: entry.id,
        shortlisted: nextVal,
      });
      toast.success(nextVal ? `Saved ${entry.name} to your Shortlist` : `Removed ${entry.name} from your Shortlist`);
      await loadDirectory();
      setSelectedEntry((prev) =>
        prev && prev.id === entry.id ? { ...prev, shortlisted: nextVal } : prev
      );
    } catch (err: any) {
      toast.error(err?.message || 'Could not update your Shortlist.');
    } finally {
      setTogglingId(null);
    }
  };

  const filteredInteracted = useMemo(() => {
    if (!selectedTag) return directory.interacted;
    return directory.interacted.filter((e) => e.interestTagLabel === selectedTag);
  }, [directory.interacted, selectedTag]);

  const lists: Partial<Record<AudienceSubTab, AudienceExplorerEntry[]>> = {
    viewers: directory.viewers,
    interacted: filteredInteracted,
    shortlist: directory.shortlisted,
  };
  const people = lists[subTab];
  const counts: Partial<Record<AudienceSubTab, number>> = {
    viewers: directory.viewers.length,
    interacted: directory.interacted.length,
    shortlist: directory.shortlisted.length,
  };
  // The profile beside the list always belongs to someone in that list.
  const shown = people?.find((e) => e.id === selectedEntry?.id) || people?.[0] || null;

  // Keep the open tab in sight when the row scrolls sideways.
  useEffect(() => {
    const row = tabsRef.current;
    const tab = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && tab) row.scrollLeft = tab.offsetLeft - row.offsetLeft - 16;
  }, [subTab]);

  const renderRow = (entry: AudienceExplorerEntry) => {
    const current = isWide && shown?.id === entry.id;
    return (
      <li
        key={entry.id}
        className={cn(
          'relative rounded-3xl border bg-card p-4 shadow-sm transition-colors',
          current ? 'border-link ring-1 ring-link' : 'border-border hover:border-link/40',
        )}
      >
        <div className="flex items-start gap-3">
          <Avatar name={entry.name} className="h-12 w-12 text-lg" />
          <div className="min-w-0 flex-1">
            <button
              type="button"
              aria-current={current ? 'true' : undefined}
              onClick={() => setSelectedEntry(entry)}
              className="max-w-full break-words text-left text-base font-bold leading-snug after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
            >
              {entry.name}
            </button>
            <p className="truncate text-[13px] text-muted-foreground">
              {[entry.domainName || entry.occupation, entry.lastSeenAt && timeAgo(entry.lastSeenAt)].filter(Boolean).join(', ')}
            </p>
          </div>
          <button
            type="button"
            aria-pressed={Boolean(entry.shortlisted)}
            aria-label={`Save ${entry.name}`}
            disabled={togglingId === entry.id}
            onClick={() => handleToggleShortlist(entry)}
            className={cn(
              'relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-icon transition-colors disabled:opacity-50',
              entry.shortlisted ? 'border-link/40 bg-tint' : 'border-border bg-card hover:border-link/40',
            )}
          >
            <Bookmark className={cn('h-5 w-5', entry.shortlisted && 'fill-current')} aria-hidden="true" />
          </button>
        </div>
        {(entry.grade || entry.interestTagLabel || entry.hasExplicitIntent) && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {entry.grade && <PioneerGradeBadge grade={entry.grade as PioneerGrade} size="sm" />}
            {entry.interestTagLabel && <Tag tone="blue">{entry.interestTagLabel}</Tag>}
            {entry.hasExplicitIntent && <Tag tone="lime">Interested</Tag>}
          </div>
        )}
        {subTab === 'shortlist' && entry.username && (
          <Button asChild className="relative z-10 mt-3 w-full">
            <Link to={`/explorer/${entry.username}`}>Interact / Huddle</Link>
          </Button>
        )}
      </li>
    );
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHero icon={Users} label="Audience" title="Meet Your" accent="Audience" text="Who looked at your startup, and what they said." className="mb-0" />

      <div ref={tabsRef} className="scrollbar-hide -mx-4 mt-4 flex gap-5 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6">
        {TAB_GROUPS.map((group) => (
          <div key={group.label} role="group" aria-label={group.label} className="shrink-0">
            <p aria-hidden="true" className="mb-1.5 pl-1 text-xs font-bold uppercase tracking-wider text-link">
              {group.label}
            </p>
            <div className="flex gap-2">
              {group.tabs.map((t) => {
                const active = subTab === t.id;
                return (
                  <Chip key={t.id} selected={active} onClick={() => setSubTab(t.id)}>
                    {t.label}
                    {counts[t.id] !== undefined && (
                      <span className={cn('rounded-full px-2 py-0.5 text-[13px]', active ? 'bg-brand text-brand-foreground' : 'bg-tint text-link')}>{counts[t.id]}</span>
                    )}
                  </Chip>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5">
        {people && (
          <>
            {subTab === 'interacted' && directory.tags.length > 0 && (
              <ChipRow label="Interest" className="mb-3">
                <Chip tone="blue" selected={!selectedTag} onClick={() => setSelectedTag('')}>
                  All ({directory.interacted.length})
                </Chip>
                {directory.tags.map((tg) => (
                  <Chip key={tg.label} tone="blue" selected={selectedTag === tg.label} onClick={() => setSelectedTag(tg.label)}>
                    {tg.label} ({tg.count})
                  </Chip>
                ))}
              </ChipRow>
            )}
            {loading && people.length === 0 ? (
              <CardSkeletons label="Loading your audience" />
            ) : failed ? (
              <Notice role="alert" title="Could not load your audience" text="Check your connection and try again.">
                <Button onClick={loadDirectory}>Try again</Button>
              </Notice>
            ) : people.length === 0 ? (
              <Notice {...EMPTY[subTab]} />
            ) : (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-6">
                <ul className="min-w-0 space-y-3">{people.map(renderRow)}</ul>
                {isWide && shown && (
                  <section aria-label="Profile" className="sticky top-24 self-start rounded-3xl border border-border bg-card shadow-sm p-6">
                    <ExplorerQuickProfile entry={shown} onToggleShortlist={handleToggleShortlist} togglingShortlist={togglingId === shown.id} />
                  </section>
                )}
              </div>
            )}
          </>
        )}

        {subTab === 'feedback' && <ResponseTab projectId={projectId} />}
        {subTab === 'questions' && <VisitorQuestionsPanel projectId={projectId} />}
        {subTab === 'notifications' && <NotificationTab projectId={projectId} />}
        {subTab === 'insights' && (
          <div className="space-y-8">
            <ChatbotQuestions projectId={projectId} />
            <AudienceInsights projectId={projectId} />
          </div>
        )}
      </div>

      {!isWide && (
        <ExplorerQuickProfileModal
          entry={selectedEntry}
          onClose={() => setSelectedEntry(null)}
          onToggleShortlist={handleToggleShortlist}
          togglingShortlist={Boolean(selectedEntry && togglingId === selectedEntry.id)}
        />
      )}
    </div>
  );
};

export default AudienceHub;
