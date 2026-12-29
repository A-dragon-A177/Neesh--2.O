import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Clapperboard, Eye, FolderOpen, Loader2, MessageSquare, Plus, Star } from 'lucide-react';
import CreateProjectWizard from '@/components/project/CreateProjectWizard';
import { useProjects } from '@/hooks/useProjects';
import { useBlogs } from '@/hooks/useBlogs';
import apiClient from '@/lib/api';
import { generateShareableUrl } from '@/lib/slugify';
import { DomainChips, SearchBox } from '@/components/feed/DomainChips';
import { Avatar, Chip, ChipRow, Notice, PageHero } from '@/components/feed/FeedParts';
import { HowSpotlightsWork } from '@/components/feed/HowSpotlightsWork';
import { Button } from '@/components/ui/button';

interface PublicSpotlightItem {
  id: string;
  spotlightId: string | null;
  sparkId: string | null;
  title: string;
  slug: string;
  oneLineSummary: string | null;
  coverImageUrl: string | null;
  domain: string;
  status: string;
  views: number;
  interactionCount: number;
  interestCount: number;
  hasPitchVideo: boolean;
  authorId: string | null;
  authorName: string;
  authorProfileImageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

const SORTS = [
  { key: 'newest' as const, label: 'Newest' },
  { key: 'views' as const, label: 'Most viewed' },
  { key: 'interactions' as const, label: 'Most responses' },
];

const PITCH_FILTERS = [
  { key: 'all' as const, label: 'All Spotlights' },
  { key: 'pitch' as const, label: 'With Pitch Video' },
];

export const SpotlightsFeedContent: React.FC = () => {
  const navigate = useNavigate();
  const { createProject, updateProject } = useProjects();
  const { upsertBlog } = useBlogs();
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const [spotlights, setSpotlights] = useState<PublicSpotlightItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [sortBy, setSortBy] = useState<'newest' | 'views' | 'interactions'>('newest');
  const [pitchFilter, setPitchFilter] = useState<'all' | 'pitch'>('all');
  const [selectedDomain, setSelectedDomain] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');

  const PAGE_SIZE = 24;

  const fetchSpotlights = useCallback(
    async (offsetVal: number, append: boolean) => {
      try {
        if (append) setLoadingMore(true);
        else setLoading(true);
        setErrorMsg(null);

        const params = new URLSearchParams();
        params.set('sort', sortBy);
        params.set('limit', String(PAGE_SIZE));
        params.set('offset', String(offsetVal));
        if (selectedDomain) params.set('domain', selectedDomain);
        if (searchQuery.trim()) params.set('q', searchQuery.trim());

        const data = await apiClient.get<{
          spotlights: PublicSpotlightItem[];
          total: number;
          hasMore: boolean;
          nextOffset: number;
        }>(`/api/public/spotlights?${params.toString()}`);

        const incoming = data?.spotlights || [];
        setSpotlights((prev) => (append ? [...prev, ...incoming] : incoming));
        setHasMore(Boolean(data?.hasMore));
        setNextOffset(Number(data?.nextOffset ?? offsetVal + incoming.length));
      } catch (err: any) {
        if (!append) setSpotlights([]);
        setErrorMsg(err?.message || 'Could not load Spotlights.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [sortBy, selectedDomain, searchQuery]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchSpotlights(0, false);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [fetchSpotlights]);

  const visibleSpotlights =
    pitchFilter === 'pitch' ? spotlights.filter((s) => s.hasPitchVideo) : spotlights;

  const activeFilters = Number(!!selectedDomain) + Number(!!searchQuery.trim()) + Number(pitchFilter === 'pitch');
  const clearFilters = () => {
    setSelectedDomain('');
    setSearchQuery('');
    setPitchFilter('all');
  };

  return (
    <>
      <PageHero
        card
        icon={Star}
        label="Live Published Spotlights"
        title="Explore Published"
        accent="Startup Spotlights"
        text="Open any startup's full Spotlight page to read the story, watch the pitch, ask questions and connect with the founder."
        className="md:mt-2"
      >
        <Button type="button" size="lg" onClick={() => setIsCreateOpen(true)}>
          <Plus aria-hidden="true" /> Create Spotlight
        </Button>
        <Button asChild size="lg" variant="outline" className="px-6">
          <Link to="/pitch">
            <Clapperboard aria-hidden="true" /> Watch Pitch Reels
          </Link>
        </Button>
      </PageHero>

      <div className="mb-6 space-y-3">
        <div className="space-y-2 border-b border-border pb-3 lg:flex lg:items-center lg:justify-between lg:space-y-0">
          <ChipRow label="Sort">
            {SORTS.map((opt) => (
              <Chip key={opt.key} selected={sortBy === opt.key} onClick={() => setSortBy(opt.key)}>
                {opt.label}
              </Chip>
            ))}
          </ChipRow>
          <ChipRow label="Filter">
            {PITCH_FILTERS.map((opt) => (
              <Chip
                key={opt.key}
                tone="blue"
                selected={pitchFilter === opt.key}
                onClick={() => setPitchFilter(opt.key)}
                className="px-3 text-[13px]"
              >
                {opt.label}
              </Chip>
            ))}
          </ChipRow>
        </div>
        <SearchBox
          label="Search Spotlights"
          placeholder="Search Spotlights by name, domain or founder"
          value={searchQuery}
          onChange={setSearchQuery}
        />
        <DomainChips value={selectedDomain} onChange={setSelectedDomain} />
      </div>

      {loading ? (
        <div role="status" aria-label="Loading Spotlights" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="animate-pulse overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
              <div className="h-56 bg-muted" />
              <div className="space-y-3 p-4">
                <div className="h-5 w-2/3 rounded-lg bg-muted" />
                <div className="h-4 w-full rounded-lg bg-muted" />
              </div>
            </div>
          ))}
        </div>
      ) : errorMsg && spotlights.length === 0 ? (
        <Notice role="alert" title="Could not load Spotlights" text={errorMsg}>
          <Button onClick={() => fetchSpotlights(0, false)}>Try again</Button>
        </Notice>
      ) : visibleSpotlights.length === 0 ? (
        <Notice
          title="No Spotlights here yet"
          text={activeFilters ? 'Nothing matches these filters.' : 'Create your Spotlight directly or unlock one from a Spark after 5 rated Explorers.'}
        >
          {activeFilters > 0 && (
            <Button variant="secondary" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
          <Button type="button" onClick={() => setIsCreateOpen(true)}>
            <Plus aria-hidden="true" /> Create Spotlight
          </Button>
        </Notice>
      ) : (
        <>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleSpotlights.map((sp) => (
              <li
                key={sp.id}
                className="group relative flex flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-sm transition-[border-color,box-shadow] duration-200 focus-within:ring-2 focus-within:ring-ring hover:border-link/40 hover:shadow-md"
              >
                <div className="relative flex h-56 items-center justify-center overflow-hidden border-b border-border bg-muted/25 p-2">
                  {sp.coverImageUrl ? (
                    <img
                      src={sp.coverImageUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="max-h-full max-w-full rounded-xl object-contain"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  ) : (
                    <div aria-hidden="true" className="flex h-full flex-col items-center justify-center gap-1.5 text-link/50">
                      <FolderOpen className="h-12 w-12" />
                    </div>
                  )}
                  <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-link/25 bg-card/95 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-link shadow-sm">
                      {sp.domain || 'Startup'}
                    </span>
                    {sp.hasPitchVideo && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-foreground px-2 py-0.5 text-[11px] font-bold text-background shadow-sm">
                        <Clapperboard className="h-3 w-3 text-brand" aria-hidden="true" /> Pitch
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-col gap-2.5 p-4">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Eye className="h-3.5 w-3.5 text-icon" aria-hidden="true" />
                      <strong className="text-foreground">{sp.views}</strong> {sp.views === 1 ? 'View' : 'Views'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="h-3.5 w-3.5 text-icon" aria-hidden="true" />
                      <strong className="text-foreground">{sp.interactionCount}</strong> {sp.interactionCount === 1 ? 'Interaction' : 'Interactions'}
                    </span>
                  </div>
                  <div>
                    <h2 className="truncate text-base font-extrabold leading-snug tracking-tight transition-colors group-hover:text-link">
                      <Link
                        to={new URL(generateShareableUrl(sp.id, sp.title)).pathname}
                        className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                      >
                        {sp.title}
                      </Link>
                    </h2>
                    {sp.oneLineSummary && (
                      <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{sp.oneLineSummary}</p>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar name={sp.authorName} src={sp.authorProfileImageUrl} className="h-7 w-7" />
                      <span className="truncate text-xs font-semibold">{sp.authorName}</span>
                    </div>
                    <span aria-hidden="true" className="inline-flex shrink-0 items-center gap-1 rounded-full border border-brand bg-brand-soft px-3.5 py-1.5 text-xs font-extrabold text-brand-foreground">
                      Open <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {errorMsg && (
            <div className="mt-4">
              <Notice role="alert" title="Could not load more" text={errorMsg}>
                <Button onClick={() => fetchSpotlights(nextOffset, true)}>Try again</Button>
              </Notice>
            </div>
          )}
          {hasMore && !errorMsg && (
            <div className="mt-6 flex justify-center">
              <Button variant="secondary" disabled={loadingMore} onClick={() => fetchSpotlights(nextOffset, true)}>
                {loadingMore && <Loader2 className="animate-spin" aria-hidden="true" />}
                {loadingMore ? 'Loading' : 'Show more'}
              </Button>
            </div>
          )}
        </>
      )}

      {!loading && !hasMore && (
        <div className="mt-10">
          <HowSpotlightsWork onCreate={() => setIsCreateOpen(true)} />
        </div>
      )}

      {isCreateOpen && (
        <CreateProjectWizard
          onClose={() => setIsCreateOpen(false)}
          createProject={createProject}
          updateProject={updateProject}
          upsertBlog={upsertBlog}
          onProjectCreated={(createdProj) => {
            setIsCreateOpen(false);
            navigate(`/project/${createdProj.id}?tab=blog`);
          }}
          canCreateProject={true}
        />
      )}
    </>
  );
};
