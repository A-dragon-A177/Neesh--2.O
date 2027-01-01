import { shareLink } from '@/lib/share';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Flame, Layers, Loader2, Sparkles, Star } from 'lucide-react';
import { toast } from 'sonner';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { CardSkeletons, Chip, ChipRow, Notice, PageHero } from '@/components/feed/FeedParts';
import { DomainChips, SearchBox } from '@/components/feed/DomainChips';
import { HowSparksWork } from '@/components/feed/HowSparksWork';
import { SpotlightsFeedContent } from '@/components/feed/SpotlightsFeedContent';
import { SparkCard, type SparkItem } from '@/components/feed/SparkCard';
import { Button } from '@/components/ui/button';
import { useSeo } from '@/components/SeoHead';
import apiClient from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { SPARK_STATES } from '@/constants/sparkStates';
import { shareOrigin } from '@/lib/platform';

export { SPARK_STATES };

const TYPES = [
  { key: '', label: 'All types' },
  { key: 'idea', label: 'Ideas' },
  { key: 'problem', label: 'Problems' },
  { key: 'discussion', label: 'Discussions' },
] as const;

const TABS = [
  { key: 'new', label: 'New' },
  { key: 'active', label: 'Active' },
  { key: 'my_domain', label: 'My domain' },
] as const;

export const SparksFeed: React.FC<{ initialMode?: 'sparks' | 'spotlights' }> = ({
  initialMode = 'sparks',
}) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const modeParam = searchParams.get('view');
  const feedMode: 'sparks' | 'spotlights' =
    modeParam === 'spotlights'
      ? 'spotlights'
      : modeParam === 'sparks'
      ? 'sparks'
      : initialMode;

  const setFeedMode = (nextMode: 'sparks' | 'spotlights') => {
    navigate(nextMode === 'spotlights' ? '/sparks?view=spotlights' : '/sparks', { replace: true });
  };
  const [sparks, setSparks] = useState<SparkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [feedTab, setFeedTab] = useState<(typeof TABS)[number]['key']>('new');
  const [selectedType, setSelectedType] = useState<(typeof TYPES)[number]['key']>('');
  const [selectedDomain, setSelectedDomain] = useState<string>('');
  const [searchText, setSearchText] = useState('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const requestRef = useRef(0);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const PAGE_SIZE = 12;

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchQuery(searchText), 300);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const fetchSparksPage = useCallback(async (offsetVal: number, append: boolean) => {
    const request = ++requestRef.current;
    try {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setErrorMsg(null);

      const params = new URLSearchParams();
      params.set('tab', feedTab);
      params.set('limit', String(PAGE_SIZE));
      params.set('offset', String(offsetVal));
      if (selectedDomain) params.set('domain', selectedDomain);
      if (selectedType) params.set('spark_type', selectedType);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const data = await apiClient.get<any>(`/api/sparks?${params.toString()}`);
      if (request !== requestRef.current) return;
      const list: SparkItem[] = data.sparks || [];
      setSparks((prev) => {
        if (!append) return list;
        const existing = new Set(prev.map((s) => s.id));
        return [...prev, ...list.filter((s) => !existing.has(s.id))];
      });
      setHasMore(Boolean(data.hasMore));
      setNextOffset(Number(data.nextOffset ?? offsetVal + list.length));
    } catch (err: any) {
      if (request !== requestRef.current) return;
      setErrorMsg(err?.message || 'Failed to load Sparks. Please try again.');
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [feedTab, selectedDomain, selectedType, searchQuery]);

  useSeo(
    feedMode === 'spotlights'
      ? {
          title: 'Discover New Startups | Neesh AI',
          description: 'Browse pages made by startup founders. Read the story, watch the pitch and ask questions.',
          path: '/spotlight',
        }
      : {
          title: 'New Startup Ideas and Problems | Neesh AI',
          description: "Read new startup ideas and problems in the founder's own words, and tell them what you think.",
          path: '/sparks',
        },
  );

  useEffect(() => {
    if (feedMode !== 'sparks') return;
    fetchSparksPage(0, false);
  }, [fetchSparksPage, feedMode]);

  useEffect(() => {
    if (!hasMore || loadingMore || loading || errorMsg) return;
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        fetchSparksPage(nextOffset, true);
      }
    }, { rootMargin: '200px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loadingMore, loading, errorMsg, nextOffset, fetchSparksPage]);

  useEffect(() => {
    if (!user) {
      setSavedIds(new Set());
      return;
    }
    let active = true;
    apiClient
      .get<{ savedSparks?: string[] }>('/api/me/connections')
      .then((c) => active && setSavedIds(new Set(c?.savedSparks || [])))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  const toggleSave = async (id: string) => {
    if (!user) {
      navigate('/login?returnTo=/sparks');
      return;
    }
    const saved = savedIds.has(id);
    try {
      if (saved) await apiClient.delete(`/api/bookmarks/SPARK/${id}`);
      else await apiClient.post('/api/bookmarks', { targetType: 'SPARK', targetId: id });
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (saved) next.delete(id);
        else next.add(id);
        return next;
      });
    } catch {
      toast.error('Could not save. Please try again.');
    }
  };

  const share = (id: string) => shareLink(`${shareOrigin()}/spark/${id}`);

  const activeFilters = Number(feedTab !== 'new') + Number(!!selectedDomain) + Number(!!searchQuery.trim());
  const needsSignIn = feedTab === 'my_domain' && !user;
  const clearFilters = () => {
    setFeedTab('new');
    setSelectedType('');
    setSelectedDomain('');
    setSearchText('');
    setSearchQuery('');
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-16 sm:px-6 lg:px-8">
        {/* Unified Home Feed Toggle Switch: Sparks <-> Spotlights */}
        <div className="mb-4 mt-2 flex items-center justify-center sm:justify-start">
          <div
            role="group"
            aria-label="Switch between Sparks and Spotlights"
            className="inline-flex items-center rounded-full border border-border bg-card p-1 shadow-sm"
          >
            <button
              type="button"
              onClick={() => setFeedMode('sparks')}
              aria-pressed={feedMode === 'sparks'}
              className={`inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-extrabold transition-all ${
                feedMode === 'sparks'
                  ? 'bg-brand text-brand-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Flame className="h-4 w-4" aria-hidden="true" />
              Sparks
            </button>
            <button
              type="button"
              onClick={() => setFeedMode('spotlights')}
              aria-pressed={feedMode === 'spotlights'}
              className={`inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-extrabold transition-all ${
                feedMode === 'spotlights'
                  ? 'bg-brand text-brand-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Star className="h-4 w-4" aria-hidden="true" />
              Spotlights
            </button>
          </div>
        </div>

        {feedMode === 'spotlights' ? (
          <SpotlightsFeedContent />
        ) : (
        <>
        <PageHero
          card
          icon={Flame}
          label="Live Startup Sparks Feed"
          title="Explore Early-Stage"
          accent="Startup Sparks"
          text="Read new startup ideas and problems in the founder's own words. Explorers who know the market respond, and the best ones grow into Spotlights."
          className="md:mt-2"
        >
          <Button asChild size="lg">
            <Link to="/onboarding/founder">
              <Sparkles aria-hidden="true" /> Post Your Spark (Free)
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="px-6">
            <Link to="/for-explorers">
              <Layers aria-hidden="true" /> Review as an Explorer
            </Link>
          </Button>
        </PageHero>

        <div className="mb-6 space-y-3">
          <div className="space-y-2 border-b border-border pb-3 lg:flex lg:items-center lg:justify-between lg:space-y-0">
            <ChipRow label="Show">
              {TABS.map((t) => (
                <Chip key={t.key} selected={feedTab === t.key} onClick={() => setFeedTab(t.key)}>
                  {t.label}
                </Chip>
              ))}
            </ChipRow>
            <ChipRow label="Kind of Spark">
              {TYPES.map((t) => (
                <Chip key={t.key} tone="blue" selected={selectedType === t.key} onClick={() => setSelectedType(t.key)} className="px-3 text-[13px]">
                  {t.label}
                </Chip>
              ))}
            </ChipRow>
          </div>
          <SearchBox label="Search Sparks" placeholder="Search Sparks by name, idea or problem" value={searchText} onChange={setSearchText} />
          <DomainChips value={selectedDomain} onChange={setSelectedDomain} />
        </div>

            {loading ? (
              <CardSkeletons label="Loading Sparks" className="grid grid-cols-1 gap-5 space-y-0 md:grid-cols-2 xl:grid-cols-3" />
            ) : errorMsg && sparks.length === 0 ? (
              <Notice role="alert" title="Could not load Sparks" text={errorMsg}>
                <Button onClick={() => fetchSparksPage(0, false)}>Try again</Button>
              </Notice>
            ) : sparks.length === 0 ? (
              needsSignIn ? (
                <Notice title="Sign in to see your domain" text="We use the domain on your profile to pick these Sparks.">
                  <Button asChild>
                    <Link to="/login?returnTo=/sparks">Sign in</Link>
                  </Button>
                </Notice>
              ) : (
                <Notice
                  title="No Sparks here yet"
                  text={activeFilters || selectedType ? 'Nothing matches these filters.' : 'Be the first to post one.'}
                >
                  {(activeFilters > 0 || selectedType) && (
                    <Button variant="secondary" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  )}
                  <Button asChild>
                    <Link to="/onboarding/founder">Post a Spark</Link>
                  </Button>
                </Notice>
              )
            ) : (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                  {sparks.map((s) => (
                    <SparkCard key={s.id} spark={s} saved={savedIds.has(s.id)} onSave={() => toggleSave(s.id)} onShare={() => share(s.id)} />
                  ))}
                </div>
                {errorMsg && (
                  <Notice role="alert" title="Could not load more" text={errorMsg}>
                    <Button onClick={() => fetchSparksPage(nextOffset, true)}>Try again</Button>
                  </Notice>
                )}
                {hasMore && !errorMsg && (
                  <div ref={sentinelRef} className="flex justify-center py-4">
                    <Button variant="secondary" disabled={loadingMore} onClick={() => fetchSparksPage(nextOffset, true)}>
                      {loadingMore && <Loader2 className="animate-spin" aria-hidden="true" />}
                      {loadingMore ? 'Loading' : 'Show more'}
                    </Button>
                  </div>
                )}
              </div>
            )}

            {!loading && !hasMore && (
              <div className="mt-10">
                <HowSparksWork />
              </div>
            )}
        </>
        )}
      </main>

      <FooterSection />
    </div>
  );
};

export default SparksFeed;
