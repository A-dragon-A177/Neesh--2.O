import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { useAuth } from '@/hooks/useAuth';
import apiClient from '@/lib/api';
import { Loader2, AlertCircle, Heart, Bookmark, ArrowRight, Flame, Star } from 'lucide-react';
import { generateShareableUrl } from '@/lib/slugify';

interface FollowedProject {
  id: string;
  title: string;
  slug: string;
  one_line_summary?: string | null;
  industry?: string | null;
  owner_id?: string | null;
  elevator_pitch_thumbnail?: string | null;
}

interface FeedSpark {
  id: string;
  title: string;
  content: string;
  domain: string;
  spark_type?: string;
  state: string;
  interaction_count: number;
  comment_count?: number;
  created_at: string;
}

interface BookmarkEntry {
  targetType: 'SPARK' | 'SPOTLIGHT';
  targetId: string;
  createdAt: string;
  item: any;
}

export const FollowingFeed: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [projects, setProjects] = useState<FollowedProject[]>([]);
  const [sparks, setSparks] = useState<FeedSpark[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>([]);
  const [activeTab, setActiveTab] = useState<'following' | 'saved'>('following');

  const fetchFeed = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setErrorMsg(null);
      const data = await apiClient.get<{
        projects: FollowedProject[];
        sparks: FeedSpark[];
        bookmarks: BookmarkEntry[];
      }>('/api/me/following-feed');
      setProjects(data?.projects || []);
      setSparks(data?.sparks || []);
      setBookmarks(data?.bookmarks || []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load your Following feed.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    document.title = 'Following & Saved | Neesh';
    if (!authLoading) fetchFeed();
  }, [authLoading, fetchFeed]);

  const handleUnfollow = async (projectId: string) => {
    try {
      await apiClient.delete(`/api/projects/${projectId}/follow`);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
    } catch {}
  };

  const handleRemoveBookmark = async (targetType: 'SPARK' | 'SPOTLIGHT', targetId: string) => {
    try {
      await apiClient.delete(`/api/bookmarks/${targetType}/${targetId}`);
      setBookmarks((prev) =>
        prev.filter((b) => !(b.targetType === targetType && b.targetId === targetId))
      );
    } catch {}
  };

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col">
      <Navbar />
      <main className="flex-1 pt-24 pb-20 px-4 sm:px-6 max-w-6xl mx-auto w-full">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950">Following &amp; Saved</h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Keep track of startups you follow and Sparks or Spotlights you bookmarked.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('following')}
              className={`px-4 py-2 rounded-sm text-xs font-extrabold border ${
                activeTab === 'following'
                  ? 'bg-slate-950 text-white border-slate-950'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              Following ({projects.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('saved')}
              className={`px-4 py-2 rounded-sm text-xs font-extrabold border ${
                activeTab === 'saved'
                  ? 'bg-slate-950 text-white border-slate-950'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              Saved ({bookmarks.length})
            </button>
          </div>
        </div>

        {!user && !authLoading ? (
          <div className="p-10 text-center border border-dashed border-[#85CED1] rounded-sm bg-slate-50">
            <Heart className="w-10 h-10 text-[#0E7C86] mx-auto mb-3" />
            <h2 className="text-lg font-bold text-slate-950">Sign in to view your Following feed</h2>
            <p className="text-xs text-slate-600 mt-1 mb-5">
              Follow startups from reels or Spotlights and bookmark Sparks for later.
            </p>
            <Link
              to="/login?returnTo=/following"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sm bg-[#85CED1] text-slate-950 text-xs font-extrabold"
            >
              Sign in <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : loading ? (
          <div className="py-16 flex justify-center items-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-[#0E7C86]" /> Loading feed...
          </div>
        ) : errorMsg ? (
          <div className="p-8 border border-red-200 rounded-sm bg-red-50 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
            <p className="text-xs text-red-700">{errorMsg}</p>
            <button
              type="button"
              onClick={fetchFeed}
              className="px-4 py-2 bg-slate-950 text-white rounded-sm text-xs font-bold"
            >
              Retry
            </button>
          </div>
        ) : activeTab === 'following' ? (
          projects.length === 0 ? (
            <div className="p-10 text-center border border-dashed border-slate-200 rounded-sm bg-slate-50 space-y-3">
              <Star className="w-10 h-10 text-[#85CED1] mx-auto" />
              <h3 className="text-base font-bold text-slate-900">You aren&apos;t following any startups yet</h3>
              <p className="text-xs text-slate-600">Browse Spotlight Reels or Sparks and tap Follow to see updates here.</p>
              <Link
                to="/spotlight"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-[#85CED1] text-slate-950 text-xs font-extrabold"
              >
                Explore Spotlight Reels <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <div className="space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {projects.map((p) => {
                  const path = new URL(generateShareableUrl(p.id, p.title)).pathname;
                  return (
                    <div key={p.id} className="border border-slate-200 rounded-sm p-5 flex flex-col justify-between bg-white shadow-sm">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#0E7C86]">
                          {p.industry || 'Spotlight'}
                        </span>
                        <h3 className="text-base font-extrabold text-slate-950 mt-1">{p.title}</h3>
                        {p.one_line_summary && (
                          <p className="text-xs text-slate-600 mt-2 line-clamp-3">{p.one_line_summary}</p>
                        )}
                      </div>
                      <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-100">
                        <Link to={path} className="text-xs font-extrabold text-[#0E7C86] hover:underline">
                          Open Spotlight →
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleUnfollow(p.id)}
                          className="text-[11px] font-bold text-slate-500 hover:text-red-600"
                        >
                          Unfollow
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {sparks.length > 0 && (
                <div>
                  <h2 className="text-lg font-extrabold text-slate-950 mb-4 flex items-center gap-2">
                    <Flame className="w-5 h-5 text-[#0E7C86]" /> Recent Sparks from Followed Founders
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {sparks.map((s) => (
                      <Link
                        key={s.id}
                        to={`/spark/${s.id}`}
                        className="border border-slate-200 hover:border-[#85CED1] rounded-sm p-4 bg-slate-50/50 transition-colors"
                      >
                        <div className="text-[11px] font-bold text-[#0E7C86] mb-1">{s.domain}</div>
                        <div className="text-sm font-extrabold text-slate-950">{s.title}</div>
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">{s.content}</p>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        ) : bookmarks.length === 0 ? (
          <div className="p-10 text-center border border-dashed border-slate-200 rounded-sm bg-slate-50 space-y-3">
            <Bookmark className="w-10 h-10 text-[#85CED1] mx-auto" />
            <h3 className="text-base font-bold text-slate-900">No saved Sparks or Spotlights</h3>
            <p className="text-xs text-slate-600">Tap Save on any Spark or Spotlight to keep it in your list.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {bookmarks.map((bm) => {
              const targetUrl =
                bm.targetType === 'SPARK'
                  ? `/spark/${bm.targetId}`
                  : new URL(generateShareableUrl(bm.targetId, bm.item?.title || 'spotlight')).pathname;
              return (
                <div key={`${bm.targetType}_${bm.targetId}`} className="border border-slate-200 rounded-sm p-5 flex flex-col justify-between bg-white">
                  <div>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-sm bg-slate-100 text-slate-700">
                      {bm.targetType}
                    </span>
                    <h3 className="text-base font-extrabold text-slate-950 mt-2">{bm.item?.title || 'Saved item'}</h3>
                    <p className="text-xs text-slate-600 mt-1 line-clamp-3">
                      {bm.item?.content || bm.item?.one_line_summary || ''}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-100">
                    <Link to={targetUrl} className="text-xs font-extrabold text-[#0E7C86] hover:underline">
                      Open →
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleRemoveBookmark(bm.targetType, bm.targetId)}
                      className="text-[11px] font-bold text-slate-500 hover:text-red-600"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
      <FooterSection />
    </div>
  );
};

export default FollowingFeed;
