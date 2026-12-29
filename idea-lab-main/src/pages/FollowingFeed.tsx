import { shareLink } from '@/lib/share';
import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { useAuth } from '@/hooks/useAuth';
import { useSeo } from '@/components/SeoHead';
import apiClient from '@/lib/api';
import { Heart } from 'lucide-react';
import { Avatar, CardSkeletons, Chip, ChipRow, Notice, PageHero } from '@/components/feed/FeedParts';
import { SparkCard, type SparkItem } from '@/components/feed/SparkCard';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { generateShareableUrl } from '@/lib/slugify';
import { shareOrigin } from '@/lib/platform';

interface FollowedProject {
  id: string;
  title: string;
  slug: string;
  one_line_summary?: string | null;
  industry?: string | null;
  owner_id?: string | null;
  elevator_pitch_thumbnail?: string | null;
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
  const [sparks, setSparks] = useState<SparkItem[]>([]);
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
        sparks: SparkItem[];
        bookmarks: BookmarkEntry[];
      }>('/api/me/following-feed');
      setProjects(data?.projects || []);
      setSparks(data?.sparks || []);
      setBookmarks(data?.bookmarks || []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Please try again.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useSeo({
    title: 'Following | Neesh AI',
    description: 'New posts from the startups you follow.',
    path: '/following',
    noindex: true,
  });

  useEffect(() => {
    if (!authLoading) fetchFeed();
  }, [authLoading, fetchFeed]);

  const handleUnfollow = async (projectId: string) => {
    try {
      await apiClient.delete(`/api/projects/${projectId}/follow`);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
    } catch {
      toast.error('Could not unfollow. Please try again.');
    }
  };

  const handleRemoveBookmark = async (targetType: 'SPARK' | 'SPOTLIGHT', targetId: string) => {
    try {
      await apiClient.delete(`/api/bookmarks/${targetType}/${targetId}`);
      setBookmarks((prev) =>
        prev.filter((b) => !(b.targetType === targetType && b.targetId === targetId))
      );
    } catch {
      toast.error('Could not remove it. Please try again.');
    }
  };

  const share = (id: string) => shareLink(`${shareOrigin()}/spark/${id}`);

  const savedSparks = new Set(bookmarks.filter((b) => b.targetType === 'SPARK').map((b) => b.targetId));

  const toggleSave = async (spark: SparkItem) => {
    if (savedSparks.has(spark.id)) {
      handleRemoveBookmark('SPARK', spark.id);
      return;
    }
    try {
      await apiClient.post('/api/bookmarks', { targetType: 'SPARK', targetId: spark.id });
      setBookmarks((prev) => [
        { targetType: 'SPARK', targetId: spark.id, createdAt: new Date().toISOString(), item: spark },
        ...prev,
      ]);
    } catch {
      toast.error('Could not save. Please try again.');
    }
  };

  const spotlightPath = (id: string, title?: string) => new URL(generateShareableUrl(id, title || 'spotlight')).pathname;

  const startupRow = (id: string, title: string, line: string | null | undefined, path: string, action: string, onAction: () => void) => (
    <li key={id} className="flex items-center gap-3 rounded-3xl border border-border bg-card shadow-sm p-4 sm:p-5">
      <Avatar name={title} />
      <div className="min-w-0 flex-1">
        <Link to={path} className="flex min-h-11 items-center break-words text-base font-bold hover:underline">
          {title}
        </Link>
        {line && <p className="line-clamp-2 break-words text-sm text-muted-foreground">{line}</p>}
      </div>
      <Button variant="secondary" onClick={onAction} aria-label={`${action} ${title}`}>
        {action}
      </Button>
    </li>
  );

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-16 sm:px-6 lg:px-8">
        <PageHero
          icon={Heart}
          label="Your list"
          title="Startups You"
          accent="Follow"
          text="Startups you follow, and the Sparks and Spotlights you saved."
          className="md:pt-2"
        />
        <div className="w-full">
          {user && (
            <ChipRow label="Show" className="mb-4">
              <Chip selected={activeTab === 'following'} onClick={() => setActiveTab('following')}>
                Following ({projects.length})
              </Chip>
              <Chip selected={activeTab === 'saved'} onClick={() => setActiveTab('saved')}>
                Saved ({bookmarks.length})
              </Chip>
            </ChipRow>
          )}

          {!user && !authLoading ? (
            <Notice title="Sign in to see who you follow" text="Startups you follow and Sparks you save show up here.">
              <Button asChild>
                <Link to="/login?returnTo=/following">Sign in</Link>
              </Button>
            </Notice>
          ) : loading ? (
            <CardSkeletons label="Loading" />
          ) : errorMsg ? (
            <Notice role="alert" title="Could not load this page" text={errorMsg}>
              <Button onClick={fetchFeed}>Try again</Button>
            </Notice>
          ) : activeTab === 'following' ? (
            projects.length === 0 && sparks.length === 0 ? (
              <Notice title="You do not follow anyone yet" text="Follow a startup from its pitch or Spotlight.">
                <Button asChild>
                  <Link to="/pitch">See pitches</Link>
                </Button>
              </Notice>
            ) : (
              <div className="space-y-6">
                {projects.length > 0 && (
                  <ul className="grid gap-4 lg:grid-cols-2">
                    {projects.map((p) =>
                      startupRow(p.id, p.title, p.one_line_summary || p.industry, spotlightPath(p.id, p.title), 'Unfollow', () => handleUnfollow(p.id))
                    )}
                  </ul>
                )}
                {sparks.length > 0 && (
                  <section aria-labelledby="new-sparks">
                    <h2 id="new-sparks" className="mb-3 text-xl font-extrabold tracking-tight">
                      Sparks from founders you follow
                    </h2>
                    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                      {sparks.map((s) => (
                        <SparkCard key={s.id} spark={s} saved={savedSparks.has(s.id)} onSave={() => toggleSave(s)} onShare={() => share(s.id)} />
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )
          ) : bookmarks.length === 0 ? (
            <Notice title="Nothing saved yet" text="Save a Spark or a Spotlight to find it here later.">
              <Button asChild>
                <Link to="/sparks">See Sparks</Link>
              </Button>
            </Notice>
          ) : (
            <ul className="grid gap-4 lg:grid-cols-2">
              {bookmarks.map((bm) =>
                startupRow(
                  `${bm.targetType}_${bm.targetId}`,
                  bm.item?.title || 'Saved item',
                  bm.item?.content || bm.item?.one_line_summary,
                  bm.targetType === 'SPARK' ? `/spark/${bm.targetId}` : spotlightPath(bm.targetId, bm.item?.title),
                  'Remove',
                  () => handleRemoveBookmark(bm.targetType, bm.targetId)
                )
              )}
            </ul>
          )}
        </div>
      </main>
      <FooterSection />
    </div>
  );
};

export default FollowingFeed;
