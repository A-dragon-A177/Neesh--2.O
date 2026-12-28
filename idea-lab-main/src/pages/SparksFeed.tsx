import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import apiClient from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { SPARK_STATES, type SparkState } from '@/constants/sparkStates';
import {
  BASIC_DOMAINS,
  ADVANCED_DOMAINS,
  getDomainBadgeClass,
} from '@/lib/domains';
import {
  Sparkles,
  Search,
  Clock,
  ArrowRight,
  Flame,
  Layers,
  MessageSquare,
  TrendingUp,
  Star,
  ChevronDown,
  AlertCircle,
  Loader2,
} from 'lucide-react';

interface SparkItem {
  id: string;
  title: string;
  startup_name?: string;
  content: string;
  one_sentence_pitch?: string;
  domain: string;
  domain_slug: string;
  domain_id?: string;
  spark_type?: 'idea' | 'problem' | 'discussion';
  state: SparkState;
  interaction_count: number;
  comment_count?: number;
  created_at: string;
}

const SPARK_TYPE_META: Record<string, { label: string; cls: string }> = {
  idea: { label: 'Idea', cls: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  problem: { label: 'Problem', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
  discussion: { label: 'Discussion', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
};

export { SPARK_STATES };

const DOMAIN_FILTERS = [
  { slug: '', label: 'All Domains' },
  ...BASIC_DOMAINS.map((d) => ({ slug: d.slug, label: d.name })),
];

const ADVANCED_DOMAIN_FILTERS = ADVANCED_DOMAINS.map((d) => ({
  slug: d.slug,
  label: d.name,
}));

function formatTimeAgo(isoString: string): string {
  try {
    const diffMs = Date.now() - new Date(isoString).getTime();
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    if (diffHours < 1) return 'Just now';
    if (diffHours === 1) return '1 hour ago';
    if (diffHours < 24) return `${diffHours} hours ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return '1 day ago';
    return `${diffDays} days ago`;
  } catch {
    return 'Recently';
  }
}

function getDomainColor(slug: string): string {
  switch (slug) {
    case 'b2b-saas':
      return 'bg-[#85CED1]/20 text-[#0E7C86] border-[#85CED1]';
    case 'fintech':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'healthtech':
      return 'bg-teal-50 text-teal-700 border-teal-200';
    case 'ai-developer-tools':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'edtech':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    default:
      return 'bg-[#85CED1]/20 text-[#0E7C86] border-[#85CED1]';
  }
}

export const SparksFeed: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [sparks, setSparks] = useState<SparkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [feedTab, setFeedTab] = useState<'new' | 'active' | 'my_domain'>('new');
  const [selectedType, setSelectedType] = useState<'' | 'idea' | 'problem' | 'discussion'>('');
  const [selectedDomain, setSelectedDomain] = useState<string>('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const PAGE_SIZE = 12;

  const fetchSparksPage = useCallback(async (offsetVal: number, append: boolean) => {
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
      const list: SparkItem[] = data.sparks || [];
      setSparks((prev) => {
        if (!append) return list;
        const existing = new Set(prev.map((s) => s.id));
        return [...prev, ...list.filter((s) => !existing.has(s.id))];
      });
      setHasMore(Boolean(data.hasMore));
      setNextOffset(Number(data.nextOffset ?? offsetVal + list.length));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load Sparks. Please try again.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [feedTab, selectedDomain, selectedType, searchQuery]);

  useEffect(() => {
    document.title = "Explore Startup Sparks — Public Feed | Neesh";
    fetchSparksPage(0, false);
  }, [fetchSparksPage]);

  useEffect(() => {
    if (!hasMore || loadingMore || loading) return;
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        fetchSparksPage(nextOffset, true);
      }
    }, { rootMargin: '200px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loadingMore, loading, nextOffset, fetchSparksPage]);

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col relative overflow-hidden selection:bg-[#85CED1]/40">
      <div
        className="fixed inset-0 opacity-[0.14] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />
      <div className="fixed top-20 right-1/4 w-[480px] h-[480px] bg-[#85CED1]/20 blur-[140px] pointer-events-none" />

      <Navbar />

      <main className="relative z-10 flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        {/* Header Hero Section */}
        <div className="relative rounded-sm p-8 sm:p-12 mb-10 overflow-hidden border border-[#85CED1] bg-gradient-to-br from-white via-[#F4FAFB] to-[#E6F5F6] shadow-[0_12px_36px_rgba(133,206,209,0.2)]">
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] text-[#0E7C86] text-xs font-bold uppercase tracking-widest mb-4">
                <Flame className="w-3.5 h-3.5 text-[#0E7C86] animate-pulse" />
                Live Startup Sparks Feed
              </div>
              <h1 className="text-3xl sm:text-5xl font-extrabold text-slate-950 tracking-tight leading-tight">
                Explore Early-Stage <span className="text-[#0E7C86]">Startup Sparks</span>
              </h1>
              <p className="text-sm sm:text-base text-slate-600 mt-4 leading-relaxed font-medium">
                Browse raw 3-sentence startup hypotheses submitted by founders across all industry domains. Verified Pioneers review, test, and guide these ideas before they advance to full Spotlight sprints.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <Link
                to="/onboarding/founder"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm animate-pulse-glow transition-all active:scale-95"
              >
                <Sparkles className="w-4 h-4" />
                + Post Your Spark (Free)
              </Link>
              <Link
                to="/for-explorers"
                className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-sm border border-[#85CED1] bg-white hover:bg-[#85CED1]/15 text-slate-900 font-bold text-sm transition-all"
              >
                <Layers className="w-4 h-4 text-[#0E7C86]" />
                Review as Pioneer
              </Link>
            </div>
          </div>
        </div>

        {/* Feed Tabs + Search & Domain Filter Toolbar */}
        <div className="space-y-4 mb-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2 flex-wrap" role="tablist" aria-label="Sparks feed tabs">
              {[
                { key: 'new' as const, label: 'New' },
                { key: 'active' as const, label: 'Active' },
                { key: 'my_domain' as const, label: 'My domain' },
              ].map((t) => {
                const isActive = feedTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setFeedTab(t.key)}
                    className={`px-4 py-2 rounded-sm text-xs font-extrabold transition-all border ${
                      isActive
                        ? 'bg-slate-950 text-white border-slate-950'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-[#85CED1]'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { value: '' as const, label: 'All types' },
                { value: 'idea' as const, label: 'Idea' },
                { value: 'problem' as const, label: 'Problem' },
                { value: 'discussion' as const, label: 'Discussion' },
              ].map((tp) => (
                <button
                  key={tp.value || 'all'}
                  type="button"
                  onClick={() => setSelectedType(tp.value)}
                  className={`px-2.5 py-1 rounded-sm text-[11px] font-bold border transition-colors ${
                    selectedType === tp.value
                      ? 'bg-[#85CED1]/25 text-[#0E7C86] border-[#0E7C86]'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-[#85CED1]'
                  }`}
                >
                  {tp.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Sparks by startup name, idea, or problem..."
                className="w-full bg-white border border-slate-200 rounded-sm pl-10 pr-4 py-2.5 text-sm text-slate-950 placeholder-slate-400 focus:outline-none focus:border-[#0E7C86] transition-colors"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
              {DOMAIN_FILTERS.map((df) => {
                const active = selectedDomain === df.slug;
                return (
                  <button
                    key={df.slug}
                    onClick={() => setSelectedDomain(df.slug)}
                    className={`px-4 py-2 rounded-sm text-xs font-bold whitespace-nowrap transition-all border ${
                      active
                        ? 'bg-[#85CED1] text-slate-950 border-[#85CED1] shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-[#85CED1] hover:text-slate-950'
                    }`}
                  >
                    {df.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setShowAdvancedFilters((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm text-xs font-bold whitespace-nowrap transition-all border ${
                  showAdvancedFilters || ADVANCED_DOMAIN_FILTERS.some((a) => a.slug === selectedDomain)
                    ? 'bg-[#85CED1]/25 text-[#0E7C86] border-[#85CED1]'
                    : 'bg-slate-50 text-[#0E7C86] border-[#85CED1]/70 hover:bg-[#85CED1]/15'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Advanced Domains ({ADVANCED_DOMAIN_FILTERS.length})
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showAdvancedFilters ? 'rotate-180' : ''}`} />
              </button>
            </div>

            {showAdvancedFilters && (
              <div className="flex flex-wrap items-center gap-2 p-3 rounded-sm bg-slate-50 border border-[#85CED1]/60">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0E7C86] mr-1">
                  Advanced:
                </span>
                {ADVANCED_DOMAIN_FILTERS.map((df) => {
                  const active = selectedDomain === df.slug;
                  return (
                    <button
                      key={df.slug}
                      onClick={() => setSelectedDomain(df.slug)}
                      className={`px-3.5 py-1.5 rounded-sm text-xs font-bold whitespace-nowrap transition-all border ${
                        active
                          ? 'bg-[#85CED1] text-slate-950 border-[#85CED1] shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-[#85CED1] hover:text-slate-950'
                      }`}
                    >
                      {df.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Sparks Grid */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3">
            <div className="w-8 h-8 border-2 border-[#0E7C86] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-slate-500 font-medium">Loading community Sparks...</p>
          </div>
        ) : errorMsg ? (
          <div className="text-center py-16 border border-red-200 rounded-sm bg-red-50/70 p-8 space-y-3">
            <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
            <h3 className="text-base font-bold text-slate-950">Could not load Sparks</h3>
            <p className="text-xs text-red-700 max-w-md mx-auto">{errorMsg}</p>
            <button
              type="button"
              onClick={() => fetchSparksPage(0, false)}
              className="px-4 py-2 rounded-sm bg-slate-950 text-white text-xs font-bold hover:bg-slate-800"
            >
              Try again
            </button>
          </div>
        ) : sparks.length === 0 ? (
          <div className="text-center py-20 border border-dashed border-[#85CED1] rounded-sm bg-slate-50/70 p-8">
            <Flame className="w-12 h-12 text-[#85CED1] mx-auto mb-3" />
            <h3 className="text-lg font-bold text-slate-950">
              {feedTab === 'my_domain' && !user ? 'Sign in to see your domain Sparks' : 'No Sparks Found'}
            </h3>
            <p className="text-sm text-slate-600 mt-1 max-w-sm mx-auto">
              {feedTab === 'my_domain'
                ? 'Choose your domain during onboarding or post a Spark to tailor this feed.'
                : 'No startup sparks match your current filter. Be the first founder to post a spark!'}
            </p>
            <Link
              to={feedTab === 'my_domain' && !user ? '/login' : '/onboarding/founder'}
              className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold transition-all"
            >
              <Sparkles className="w-4 h-4" /> {feedTab === 'my_domain' && !user ? 'Sign in' : 'Post a Spark'}
            </Link>
          </div>
        ) : (
          <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {sparks.map((spark) => {
              const count = spark.interaction_count || 0;
              const commentCount = spark.comment_count || 0;
              const typeMeta = SPARK_TYPE_META[spark.spark_type || 'idea'] || SPARK_TYPE_META.idea;
              const isSpotlight = spark.state === 'SPOTLIGHT';
              const progressPct = Math.min((count / 5) * 100, 100);

              return (
                <div
                  key={spark.id}
                  onClick={() => navigate(`/spark/${spark.id}`)}
                  className="cursor-pointer group relative rounded-sm border border-slate-200 bg-white hover:border-[#85CED1] p-6 flex flex-col justify-between transition-all duration-200 shadow-sm hover:shadow-[0_10px_28px_rgba(133,206,209,0.25)]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-sm border ${getDomainBadgeClass(
                            spark.domain_slug
                          )}`}
                        >
                          {spark.domain}
                        </span>
                        <span className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-sm border ${typeMeta.cls}`}>
                          {typeMeta.label}
                        </span>
                      </div>

                      {isSpotlight ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-sm bg-amber-50 text-amber-700 border border-amber-200">
                          <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                          Spotlight
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          Live Spark
                        </span>
                      )}
                    </div>

                    <h3 className="text-lg font-extrabold text-slate-950 group-hover:text-[#0E7C86] transition-colors line-clamp-1 mb-2">
                      {spark.title}
                    </h3>

                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-4 mb-4">
                      {spark.content}
                    </p>
                  </div>

                  <div>
                    <div className="mb-4 pt-3 border-t border-slate-100">
                      <div className="flex items-center justify-between text-[11px] mb-1.5">
                        <span className="text-slate-500 font-medium flex items-center gap-1">
                          <TrendingUp className="w-3 h-3 text-[#0E7C86]" />
                          Spotlight Milestone
                        </span>
                        <span className="font-bold text-slate-800">
                          {count >= 5 ? 'Eligible for Spotlight ★' : `${count}/5 Signals`}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            count >= 5 ? 'bg-amber-400' : 'bg-[#85CED1]'
                          }`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                      <div className="flex items-center gap-3 text-slate-500 font-medium">
                        <span className="flex items-center gap-1" title="Rated Explorer Signals">
                          <Star className="w-3.5 h-3.5 text-amber-500" />
                          {count}
                        </span>
                        <span className="flex items-center gap-1" title="Discussion Comments">
                          <MessageSquare className="w-3.5 h-3.5 text-[#0E7C86]" />
                          {commentCount}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          {formatTimeAgo(spark.created_at)}
                        </span>
                      </div>

                      <Link
                        to={`/spark/${spark.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 font-bold text-[#0E7C86] hover:text-[#095a61] group-hover:translate-x-0.5 transition-all"
                      >
                        Explore <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {hasMore && (
            <div ref={sentinelRef} className="mt-8 flex justify-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => fetchSparksPage(nextOffset, true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm border border-[#85CED1] bg-white hover:bg-[#85CED1]/15 text-xs font-extrabold text-[#0E7C86] disabled:opacity-50"
              >
                {loadingMore ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                {loadingMore ? 'Loading more...' : 'Load more Sparks'}
              </button>
            </div>
          )}
          </>
        )}

        {/* Explainer: The Spark to Spotlight Pipeline */}
        <div className="mt-16 rounded-sm border border-[#85CED1]/70 bg-slate-50/80 p-8 sm:p-10">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="text-xs font-bold uppercase tracking-widest text-[#0E7C86]">
              Platform Architecture
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950 mt-1">
              How a Spark Converts to a Spotlight
            </h2>
            <p className="text-sm text-slate-600 mt-2 font-medium">
              Neesh turns early ideas into validated Spotlights in three clear steps:
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-sm bg-white border border-slate-200 flex flex-col justify-between shadow-sm">
              <div>
                <div className="w-10 h-10 rounded-sm bg-[#85CED1]/25 border border-[#85CED1] flex items-center justify-center text-[#0E7C86] font-extrabold mb-4">
                  1
                </div>
                <h3 className="text-base font-bold text-slate-950 mb-2">Stage 1: The Spark (48h Open Window)</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Founders post their startup idea (at least 50 characters, no upper limit) into their domain pool for free. It stays open for <strong>48 hours (2 days)</strong> for organic Explorer feedback — personal invites stay locked during this window.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-emerald-700 font-bold">
                ✓ Free 48-hour open window
              </div>
            </div>

            <div className="p-6 rounded-sm bg-white border border-slate-200 flex flex-col justify-between shadow-sm">
              <div>
                <div className="w-10 h-10 rounded-sm bg-[#85CED1]/25 border border-[#85CED1] flex items-center justify-center text-[#0E7C86] font-extrabold mb-4">
                  2
                </div>
                <h3 className="text-base font-bold text-slate-950 mb-2">Stage 2: Feedback & Invite Passes</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Explorers share feedback of any length with <strong>clickable links, images, and GIFs</strong>. If the Spark has fewer than 5 responses after 48 hours, <strong>Invite Passes</strong> unlock (<strong>$1 = 24 hrs & 10 invites</strong>, <strong>$2 = 48 hrs & 20 invites</strong>, scaling per dollar).
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-[#0E7C86] font-bold">
                ✓ Organic feedback + optional Invite Pass
              </div>
            </div>

            <div className="p-6 rounded-sm bg-white border border-slate-200 flex flex-col justify-between shadow-sm">
              <div>
                <div className="w-10 h-10 rounded-sm bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 font-extrabold mb-4">
                  3
                </div>
                <h3 className="text-base font-bold text-slate-950 mb-2">Stage 3: Spotlight Conversion</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Once <strong>5 different Explorers</strong> respond, the founder can convert the Spark into a <strong>Spotlight</strong> with a public startup page, knowledge base, AI chatbot, and an <strong>elevator pitch reel</strong> (30–60s recommended).
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-amber-700 font-bold">
                ✓ Unlocks Spotlight, Chatbot & Reels
              </div>
            </div>
          </div>
        </div>
      </main>

      <FooterSection />
    </div>
  );
};

export default SparksFeed;
