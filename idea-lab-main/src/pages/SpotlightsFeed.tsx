import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import CreateProjectWizard from '@/components/project/CreateProjectWizard';
import { useProjects } from '@/hooks/useProjects';
import { useBlogs } from '@/hooks/useBlogs';
import apiClient from '@/lib/api';
import { generateShareableUrl } from '@/lib/slugify';
import {
  BASIC_DOMAINS,
  ADVANCED_DOMAINS,
} from '@/lib/domains';
import {
  FolderOpen,
  Eye,
  MessageSquare,
  Search,
  Sparkles,
  ArrowRight,
  ChevronDown,
  Clapperboard,
  AlertCircle,
  Loader2,
  Star,
  User,
  Plus,
} from 'lucide-react';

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

const DOMAIN_FILTERS = [
  { slug: '', label: 'All Domains' },
  ...BASIC_DOMAINS.map((d) => ({ slug: d.slug, label: d.name })),
];

const ADVANCED_DOMAIN_FILTERS = ADVANCED_DOMAINS.map((d) => ({
  slug: d.slug,
  label: d.name,
}));

export const SpotlightsFeed: React.FC = () => {
  const navigate = useNavigate();
  const { createProject, updateProject } = useProjects();
  const { upsertBlog } = useBlogs();
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const [spotlights, setSpotlights] = useState<PublicSpotlightItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [sortBy, setSortBy] = useState<'newest' | 'views' | 'interactions'>('newest');
  const [selectedDomain, setSelectedDomain] = useState<string>('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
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
        setTotal(Number(data?.total || incoming.length));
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
    document.title = 'Spotlight Directory | Neesh';
    const timer = window.setTimeout(() => {
      fetchSpotlights(0, false);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [fetchSpotlights]);

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col relative overflow-hidden">
      <div
        className="fixed inset-0 opacity-[0.14] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: '60px 60px',
        }}
      />
      <div className="fixed top-20 right-1/4 w-[420px] h-[420px] bg-[#85CED1]/20 blur-[140px] pointer-events-none" />

      <Navbar />

      <main className="relative z-10 flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        {/* Hero Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 pb-8 border-b border-[#85CED1]/50">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] text-[#0E7C86] text-xs font-bold uppercase tracking-widest mb-3">
              <Star className="w-3.5 h-3.5" /> Public Spotlights ({total})
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950">
              Startup Spotlights
            </h1>
            <p className="text-slate-600 text-sm sm:text-base mt-2 max-w-2xl font-medium">
              Explore validated startup Spotlight folders across Neesh — inspect full startup pages, AI chatbots, views, and community interactions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-sm transition-all shadow-sm"
            >
              <Plus className="w-4 h-4" /> Create Spotlight
            </button>
            <Link
              to="/onboarding/founder"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-sm border border-[#85CED1] bg-white hover:bg-[#85CED1]/15 text-slate-900 font-bold text-sm transition-all"
            >
              <Sparkles className="w-4 h-4 text-[#0E7C86]" /> New Spark
            </Link>
            <Link
              to="/pitch"
              className="inline-flex items-center gap-2 px-4 py-3 rounded-sm border border-slate-200 bg-white hover:border-[#85CED1] text-slate-800 font-bold text-sm transition-all"
            >
              <Clapperboard className="w-4 h-4 text-[#0E7C86]" /> Pitch Reels
            </Link>
          </div>
        </div>

        {/* Sort + Search + Domain Filters */}
        <div className="space-y-4 mb-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { key: 'newest' as const, label: 'Newest' },
                { key: 'views' as const, label: 'Most Viewed' },
                { key: 'interactions' as const, label: 'Most Interactions' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSortBy(opt.key)}
                  className={`px-3.5 py-1.5 rounded-sm text-xs font-extrabold transition-all border ${
                    sortBy === opt.key
                      ? 'bg-slate-950 text-white border-slate-950'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-[#85CED1]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Spotlights by title, domain, founder..."
                className="w-full bg-white border border-slate-200 rounded-sm pl-10 pr-4 py-2 text-sm text-slate-950 placeholder-slate-400 focus:outline-none focus:border-[#0E7C86]"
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
                    type="button"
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
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${showAdvancedFilters ? 'rotate-180' : ''}`}
                />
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
                      type="button"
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

        {/* Spotlight Folder Grid */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3">
            <div className="w-8 h-8 border-2 border-[#0E7C86] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-slate-500 font-medium">Loading Spotlights...</p>
          </div>
        ) : errorMsg ? (
          <div className="text-center py-16 border border-red-200 rounded-sm bg-red-50/70 p-8 space-y-3">
            <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
            <h3 className="text-base font-bold text-slate-950">Could not load Spotlights</h3>
            <p className="text-xs text-red-700 max-w-md mx-auto">{errorMsg}</p>
            <button
              type="button"
              onClick={() => fetchSpotlights(0, false)}
              className="px-4 py-2 rounded-sm bg-slate-950 text-white text-xs font-bold hover:bg-slate-800"
            >
              Try again
            </button>
          </div>
        ) : spotlights.length === 0 ? (
          <div className="text-center py-20 border border-dashed border-[#85CED1] rounded-sm bg-slate-50/70 p-8">
            <FolderOpen className="w-12 h-12 text-[#85CED1] mx-auto mb-3" />
            <h3 className="text-lg font-bold text-slate-950">No Spotlights Found</h3>
            <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
              {searchQuery || selectedDomain
                ? 'No published Spotlights match your current filter.'
                : 'No Spotlights have been published yet. Post a Spark and collect 5 Explorer interactions to launch the first Spotlight!'}
            </p>
            <Link
              to="/sparks"
              className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold transition-all"
            >
              Browse Sparks <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {spotlights.map((sp) => {
                const publicPath = new URL(generateShareableUrl(sp.id, sp.title)).pathname;
                const coverImg = sp.coverImageUrl
                  ? sp.coverImageUrl.includes('supabase')
                    ? `${sp.coverImageUrl}${sp.coverImageUrl.includes('?') ? '&' : '?'}width=600&quality=75`
                    : sp.coverImageUrl
                  : null;

                return (
                  <Link
                    key={sp.id}
                    to={publicPath}
                    className="group block rounded-2xl border border-slate-200 hover:border-[#85CED1] bg-white overflow-hidden shadow-sm hover:shadow-[0_14px_34px_rgba(133,206,209,0.22)] hover:-translate-y-0.5 transition-all duration-300"
                  >
                    {/* Cover Image / Folder Header */}
                    <div className="relative h-44 overflow-hidden bg-gradient-to-br from-[#85CED1]/25 via-slate-50 to-white">
                      {coverImg ? (
                        <img
                          src={coverImg}
                          alt={sp.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-[#0E7C86]/45">
                          <FolderOpen className="w-12 h-12" />
                          <span className="text-[10px] font-bold uppercase tracking-widest">
                            Spotlight Folder
                          </span>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent" />

                      {/* Domain + Video Badges */}
                      <div className="absolute top-3 left-3 flex items-center gap-1.5 z-10">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-white/90 text-[#0E7C86] border border-[#85CED1]/60 backdrop-blur-sm">
                          {sp.domain || 'Spotlight'}
                        </span>
                        {sp.hasPitchVideo && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-extrabold bg-slate-950/80 text-white backdrop-blur-sm">
                            <Clapperboard className="w-3 h-3 text-[#85CED1]" /> Pitch
                          </span>
                        )}
                      </div>

                      {/* Views & Interactions Pills */}
                      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 z-10">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-white/90 backdrop-blur-md text-slate-900 shadow-sm">
                          <Eye className="w-3.5 h-3.5 text-[#0E7C86]" />
                          {sp.views} Views
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-white/90 backdrop-blur-md text-slate-900 shadow-sm">
                          <MessageSquare className="w-3.5 h-3.5 text-[#0E7C86]" />
                          {sp.interactionCount} Interactions
                        </span>
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="p-5">
                      <h3 className="text-lg font-extrabold text-slate-950 group-hover:text-[#0E7C86] transition-colors line-clamp-1 mb-1.5">
                        {sp.title}
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2 min-h-[2.25rem]">
                        {sp.oneLineSummary || 'Explore the Spotlight page, knowledge base, and AI chatbot.'}
                      </p>

                      <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-100">
                        <div className="flex items-center gap-2 min-w-0">
                          {sp.authorProfileImageUrl ? (
                            <img
                              src={sp.authorProfileImageUrl}
                              alt={sp.authorName}
                              className="w-6 h-6 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-6 h-6 rounded-full bg-[#85CED1]/25 flex items-center justify-center text-[#0E7C86] shrink-0">
                              <User className="w-3.5 h-3.5" />
                            </div>
                          )}
                          <span className="text-xs font-semibold text-slate-700 truncate">
                            {sp.authorName}
                          </span>
                        </div>

                        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#0E7C86] group-hover:translate-x-0.5 transition-transform shrink-0">
                          Open <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>

            {hasMore && (
              <div className="mt-8 flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => fetchSpotlights(nextOffset, true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm border border-[#85CED1] bg-white hover:bg-[#85CED1]/15 text-xs font-extrabold text-[#0E7C86] disabled:opacity-50"
                >
                  {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {loadingMore ? 'Loading more...' : 'Load more Spotlights'}
                </button>
              </div>
            )}
          </>
        )}
      </main>

      <FooterSection />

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
    </div>
  );
};

export default SpotlightsFeed;
