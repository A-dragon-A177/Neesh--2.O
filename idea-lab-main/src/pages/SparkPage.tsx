import React, { useEffect, useRef, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { PioneerGradeBadge, PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import { useAuth } from '@/hooks/useAuth';
import { shortText, useSeo } from '@/components/SeoHead';
import apiClient from '@/lib/api';
import { supabase } from '@/integrations/supabase/client';
import { RichFeedbackText, isValidHttpUrl } from '@/lib/richText';
import { SPARK_STATES, type SparkState } from '@/constants/sparkStates';
import { isHuddlesEnabled } from '@/lib/featureFlags';
import { ExplorerProofChip } from '@/components/huddles/ExplorerProofChip';
import { HelpedButton } from '@/components/huddles/HelpedButton';
import { HuddleInviteModal } from '@/components/huddles/HuddleInviteModal';
import { HUDDLE_COPY } from '@/components/huddles/copy';
import { SparkDiscussionSection, type SparkCommentItem } from '@/components/sparks/SparkDiscussionSection';
import { SparkInvitePanel } from '@/components/sparks/SparkInvitePanel';
import { ReportButton } from '@/components/safety/ReportButton';
import { Avatar, CardSkeletons, Chip, Eyebrow, Notice, ResponseProgress, SectionTitle, Tag } from '@/components/feed/FeedParts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { isStoreApp } from '@/lib/platform';
import { useManageView } from '@/lib/sharedLink';
import { cn } from '@/lib/utils';
import { timeAgo } from '@/lib/timeAgo';
import { Bookmark, CheckCircle2, ChevronDown, Flame, Image as ImageIcon, Link2, Loader2, MessageSquare, PenLine, Sparkles, Star, X } from 'lucide-react';

interface SparkData {
  id: string;
  founder_id: string;
  domain_id: string;
  domain: string;
  domain_slug: string;
  title: string;
  startup_name?: string;
  one_sentence_pitch: string;
  problem_solving?: string;
  current_traction?: string;
  biggest_unknown?: string;
  content: string;
  spark_type?: 'idea' | 'problem' | 'discussion';
  comment_count?: number;
  comments?: SparkCommentItem[];
  state: SparkState;
  interactionCount: number;
  ratedCount?: number;
  ratedTarget?: number;
  feedback_tags?: string[];
  created_at: string;
  spotlightId?: string | null;
  projectId?: string | null;
  projectSlug?: string | null;
  projectStatus?: string | null;
  isSpotlight?: boolean;
  activeSprint?: {
    id: string;
    pioneerCount: number;
    targetPioneers: number;
    endsAt?: string;
  } | null;
  interactions?: Array<{
    id: string;
    explorerId?: string;
    interactionType?: string;
    helped?: boolean;
    role?: {
      title: string | null;
      company: string | null;
      status: 'VERIFIED' | 'SELF_REPORTED' | 'NONE';
    };
    assistsCount?: number;
    huddlesCount?: number;
    paidHuddlesEnabled?: boolean;
    freeHuddlesEnabled?: boolean;
    fixedPriceOnly?: boolean;
    status: string;
    rating?: number;
    founder_rating?: number | null;
    founder_response?: string | null;
    content: string;
    media_url?: string | null;
    media_type?: 'image' | 'gif' | null;
    created_at: string;
    explorerUsername: string;
    explorerGrade: PioneerGrade;
  }>;
}

const FEEDBACK_TAGS = [
  'Market Feasibility',
  'Pricing & WTP',
  'Competitor Moat',
  'GTM Strategy',
  'Technical Architecture',
];

export const SparkPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [spark, setSpark] = useState<SparkData | null>(null);
  const [creatingSpotlight, setCreatingSpotlight] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [feedbackContent, setFeedbackContent] = useState('');
  const [feedbackRating, setFeedbackRating] = useState<number>(5);
  const [selectedTag, setSelectedTag] = useState<string>('Market Feasibility');
  const [customReviewerTag, setCustomReviewerTag] = useState<string>('');
  const [showCustomTagInput, setShowCustomTagInput] = useState<boolean>(false);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackSuccess, setFeedbackSuccess] = useState(false);
  const [explorerGrade, setExplorerGrade] = useState<PioneerGrade>('SEED');
  const [feedbackMediaUrl, setFeedbackMediaUrl] = useState<string | null>(null);
  const [feedbackMediaType, setFeedbackMediaType] = useState<'image' | 'gif' | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [showMediaUrlInput, setShowMediaUrlInput] = useState(false);
  const [mediaUrlDraft, setMediaUrlDraft] = useState('');
  const [mediaError, setMediaError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Founder tag customization & reply state
  const [editableTags, setEditableTags] = useState<string[]>(FEEDBACK_TAGS);
  const [founderTagInput, setFounderTagInput] = useState<string>('');
  const [savingTags, setSavingTags] = useState<boolean>(false);
  const [tagsSavedMsg, setTagsSavedMsg] = useState<boolean>(false);
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState<string>('');
  const [submittingReply, setSubmittingReply] = useState<boolean>(false);
  const [lowRatingTarget, setLowRatingTarget] = useState<{ interactionId: string; rating: number } | null>(null);
  const [lowRatingReason, setLowRatingReason] = useState<string>('');
  const [submittingLowRating, setSubmittingLowRating] = useState<boolean>(false);
  const [inviteTarget, setInviteTarget] = useState<{
    explorerId: string;
    interactionId: string;
  } | null>(null);

  const [savedBookmark, setSavedBookmark] = useState(false);
  const [formInView, setFormInView] = useState(false);
  const respondRef = useRef<HTMLElement | null>(null);

  const toggleSaveSpark = async () => {
    if (!user || !spark?.id) {
      navigate(`/login?returnTo=/spark/${id}`);
      return;
    }
    try {
      if (savedBookmark) {
        await apiClient.delete(`/api/bookmarks/SPARK/${spark.id}`);
        setSavedBookmark(false);
      } else {
        await apiClient.post('/api/bookmarks', { targetType: 'SPARK', targetId: spark.id });
        setSavedBookmark(true);
      }
    } catch { }
  };

  useSeo(
    spark
      ? {
          title: `${shortText(spark.title, 70) || 'Spark'} | Neesh AI`,
          description: shortText(spark.one_sentence_pitch || spark.content) || 'Read this startup idea and tell the founder what you think.',
          path: `/spark/${id}`,
        }
      : null,
  );

  const loadSpark = async () => {
    if (!id) return;
    try {
      const data = await apiClient.get<any>(`/api/sparks/${id}`);
      setSpark(data);
      const tags = Array.isArray(data?.feedback_tags) && data.feedback_tags.length > 0
        ? data.feedback_tags
        : FEEDBACK_TAGS;
      setEditableTags(tags);
      setSelectedTag((prev) => (tags.includes(prev) ? prev : tags[0]));
    } catch (err: any) {
      setSpark(null);
      setErrorMsg(err?.message || 'Spark not found or failed to load.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    loadSpark();
  }, [id]);

  useEffect(() => {
    const fetchExplorerInfo = async () => {
      if (!user) return;
      try {
        const [data, conn] = await Promise.all([
          apiClient.get<any>('/api/explorer/founding-status').catch(() => null),
          apiClient.get<{ savedSparks?: string[] }>('/api/me/connections').catch(() => null),
        ]);
        if (data?.grade) setExplorerGrade(data.grade);
        if (conn?.savedSparks && id) {
          setSavedBookmark(conn.savedSparks.includes(id));
        }
      } catch {
        setExplorerGrade('SEED');
      }
    };
    fetchExplorerInfo();
  }, [user]);

  const clearFeedbackMedia = () => {
    setFeedbackMediaUrl(null);
    setFeedbackMediaType(null);
    setMediaError(null);
    setMediaUrlDraft('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleMediaFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setMediaError(null);

    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      setMediaError('Please select a JPG, PNG, WebP, or GIF file.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setMediaError('Image or GIF must be 10 MB or smaller.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploadingMedia(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || (file.type === 'image/gif' ? 'gif' : 'png');
      const path = `${user.id}/interactions/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await supabase.storage.from('blog-media').upload(path, file, {
        cacheControl: '31536000',
        upsert: false,
      });
      if (error) throw new Error(error.message);

      const { data } = supabase.storage.from('blog-media').getPublicUrl(path);
      setFeedbackMediaUrl(data.publicUrl);
      setFeedbackMediaType(file.type === 'image/gif' ? 'gif' : 'image');
      setShowMediaUrlInput(false);
    } catch (err: any) {
      setMediaError(err?.message || 'Failed to upload image or GIF. Please try again.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleAttachMediaUrl = () => {
    const trimmed = mediaUrlDraft.trim();
    if (!trimmed) return;
    if (!isValidHttpUrl(trimmed)) {
      setMediaError('Please paste a valid http:// or https:// image or GIF link.');
      return;
    }
    const normalized = trimmed.startsWith('www.') ? `https://${trimmed}` : trimmed;
    setMediaError(null);
    setFeedbackMediaUrl(normalized);
    setFeedbackMediaType(/\.gif(\?|$)/i.test(normalized) ? 'gif' : 'image');
    setShowMediaUrlInput(false);
    setMediaUrlDraft('');
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedText = feedbackContent.trim();
    if (!trimmedText && !feedbackMediaUrl) {
      setErrorMsg('Please write feedback or attach an image or GIF.');
      return;
    }

    setSubmittingFeedback(true);
    setErrorMsg(null);

    const activeTag = (selectedTag || 'General').trim();
    const formattedContent = trimmedText ? `[${activeTag}] ${trimmedText}` : '';

    try {
      await apiClient.post('/api/interactions', {
        sparkId: spark?.id,
        spark_id: spark?.id,
        founderId: spark?.founder_id,
        founder_id: spark?.founder_id,
        content: formattedContent,
        mediaUrl: feedbackMediaUrl,
        mediaType: feedbackMediaType,
        rating: feedbackRating,
      });

      setFeedbackSuccess(true);
      setFeedbackContent('');
      clearFeedbackMedia();
      setShowMediaUrlInput(false);
      setCustomReviewerTag('');
      setShowCustomTagInput(false);
      await loadSpark();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save feedback. Please verify you are signed in and try again.');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handleSaveFounderTags = async () => {
    if (!spark?.id || editableTags.length === 0) return;
    setSavingTags(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.put<{ feedback_tags: string[] }>(`/api/sparks/${spark.id}/tags`, {
        feedback_tags: editableTags,
      });
      setSpark({ ...spark, feedback_tags: res.feedback_tags });
      setTagsSavedMsg(true);
      setTimeout(() => setTagsSavedMsg(false), 2500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update review focus categories.');
    } finally {
      setSavingTags(false);
    }
  };

  const handleFounderReply = async (interactionId: string) => {
    if (!replyText.trim()) return;
    setSubmittingReply(true);
    setErrorMsg(null);
    try {
      await apiClient.post(`/api/interactions/${interactionId}/respond`, {
        responseText: replyText.trim(),
      });
      setReplyingToId(null);
      setReplyText('');
      await loadSpark();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save founder response.');
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleFounderRate = async (interactionId: string, rating: number, reason?: string) => {
    setErrorMsg(null);
    if (rating <= 2 && !reason) {
      setLowRatingTarget({ interactionId, rating });
      setLowRatingReason('');
      return;
    }
    if (rating <= 2 && reason && reason.trim().length < 10) {
      setErrorMsg('A reason of at least 10 characters is required for 1 or 2 star ratings.');
      return;
    }
    setSubmittingLowRating(true);
    try {
      await apiClient.post(`/api/interactions/${interactionId}/rate`, {
        rating,
        ...(reason ? { reason: reason.trim() } : {}),
      });
      setLowRatingTarget(null);
      setLowRatingReason('');
      await loadSpark();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to submit rating.');
    } finally {
      setSubmittingLowRating(false);
    }
  };

  const handleCreateSpotlight = async () => {
    if (!spark?.id || creatingSpotlight) return;
    setCreatingSpotlight(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.post<{ projectId: string }>(`/api/sparks/${spark.id}/spotlight`, {});
      if (res?.projectId) {
        await loadSpark();
        navigate(`/project/${res.projectId}?fromSpark=true`);
      } else {
        throw new Error('Missing Spotlight workspace ID from server.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to create Spotlight.');
    } finally {
      setCreatingSpotlight(false);
    }
  };

  const isExplorer = (user as any)?.role === 'EXPLORER' || (user as any)?.user_metadata?.role === 'EXPLORER';
  const manage = useManageView();
  const isOwner = Boolean(user && spark?.founder_id && user.id === spark.founder_id);
  // Extra management panels (tags/pass/etc.) open in manage mode; response actions (rate, Signature, Huddle, reply) always show for the Spark creator.
  const isOwnerFounder = isOwner && manage;
  const canRespond = !!spark && !isOwner;

  // "Respond" on a card or in a link opens the page at the form.
  useEffect(() => {
    if (!spark?.id || window.location.hash !== '#respond') return;
    const timer = window.setTimeout(() => goToRespond(), 100);
    return () => window.clearTimeout(timer);
  }, [spark?.id]);

  // The fixed button steps aside once the form itself is on screen.
  useEffect(() => {
    const form = respondRef.current;
    if (!form || typeof IntersectionObserver === 'undefined') return;
    const watcher = new IntersectionObserver(([entry]) => setFormInView(entry.isIntersecting), { rootMargin: '0px 0px -40% 0px' });
    watcher.observe(form);
    return () => watcher.disconnect();
  }, [spark?.id, canRespond]);

  const goToRespond = () => {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    respondRef.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    document.getElementById('spark-response')?.focus({ preventScroll: true });
  };

  const addFounderTag = () => {
    const next = founderTagInput.trim();
    if (next && editableTags.length < 8 && !editableTags.some((t) => t.toLowerCase() === next.toLowerCase())) {
      setEditableTags((prev) => [...prev, next]);
      setFounderTagInput('');
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <Navbar />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-16 sm:px-6 lg:px-8">
          <CardSkeletons count={2} label="Loading this Spark" className="max-w-[720px]" />
        </main>
      </div>
    );
  }

  if (!spark) {
    return (
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <Navbar />
        <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-16 sm:px-6">
          <h1 className="sr-only">Spark</h1>
          <Notice role="alert" title="We could not open this Spark" text="It may have been removed, or the connection failed.">
            <Button variant="secondary" onClick={() => { setLoading(true); loadSpark(); }}>
              Try again
            </Button>
            <Button asChild>
              <Link to="/sparks">Back to Home</Link>
            </Button>
          </Notice>
        </main>
      </div>
    );
  }

  const rated = spark.ratedCount ?? 0;
  const target = spark.ratedTarget ?? 5;
  const readyForSpotlight =
    spark.state === SPARK_STATES.SPOTLIGHT_ELIGIBLE || (spark.state === SPARK_STATES.SPOTLIGHT && !spark.projectId);
  const spotlightPath =
    String(spark.projectStatus || '').toLowerCase() === 'published'
      ? `/p/${spark.projectSlug ? `${spark.projectSlug}-` : ''}${spark.projectId}`
      : null;
  const loginHref = `/login?returnTo=${encodeURIComponent(`/spark/${spark.id}`)}`;
  const topics = Array.from(
    new Set([
      ...(spark.feedback_tags?.length ? spark.feedback_tags : FEEDBACK_TAGS),
      ...(customReviewerTag && !showCustomTagInput ? [customReviewerTag] : []),
    ])
  );
  const facts = [
    { title: 'The problem', text: spark.problem_solving },
    { title: 'What the founder wants to know', text: spark.biggest_unknown },
    { title: 'Where it is now', text: spark.current_traction },
  ].filter((f) => f.text && f.text !== (spark.one_sentence_pitch || spark.content));

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-28 sm:px-6 lg:px-8 lg:pb-16">
        {isOwner && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-3 shadow-sm">
            <p className="text-sm">{manage ? 'Only you can see the tools on this page.' : 'This is what people see when you share the link.'}</p>
            <Button asChild variant="secondary">
              <Link to={manage ? `/spark/${spark.id}` : `/spark/${spark.id}?manage=1`} replace>
                {manage ? 'See it as a visitor' : 'Manage this Spark'}
              </Link>
            </Button>
          </div>
        )}
        {errorMsg && isOwner && (
          <p role="alert" className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-semibold text-red-800">
            {errorMsg}
          </p>
        )}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr] lg:gap-x-6">
          {/* The post */}
          <article className="hero-card min-w-0 rounded-3xl border border-border p-5 sm:p-8 lg:col-start-1">
            <div className="flex items-center gap-3">
              <Avatar name={spark.title} />
              <div className="min-w-0 text-[13px] text-muted-foreground">
                {isOwnerFounder ? (
                  <p className="text-sm font-semibold text-foreground">Your Spark</p>
                ) : spark.founder_id ? (
                  <Link to={`/founder/${spark.founder_id}`} className="text-sm font-semibold text-link hover:underline">
                    See the founder
                  </Link>
                ) : null}
                <p>{timeAgo(spark.created_at)}</p>
              </div>
              <div className="ml-auto flex items-center gap-2">
                {!isOwner && (
                  <ReportButton targetType="SPARK" targetId={spark.id} blockUserId={spark.founder_id} compact={false} />
                )}
                <button
                  type="button"
                  onClick={toggleSaveSpark}
                  aria-pressed={savedBookmark}
                  aria-label={savedBookmark ? 'Remove saved Spark' : 'Save Spark'}
                  className={cn(
                    'flex h-11 w-11 items-center justify-center rounded-xl border text-icon transition-colors',
                    savedBookmark ? 'border-link/40 bg-tint' : 'border-border bg-card hover:border-link/40'
                  )}
                >
                  <Bookmark className={cn('h-5 w-5', savedBookmark && 'fill-current')} aria-hidden="true" />
                </button>
              </div>
            </div>

            <Eyebrow icon={Flame} boxed className="mt-5">
              {spark.domain} Spark
            </Eyebrow>
            <h1 className="mt-3 break-words text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">{spark.title}</h1>
            <p className="mt-3 whitespace-pre-wrap break-words text-base leading-relaxed text-foreground">
              {spark.one_sentence_pitch || spark.content}
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              <Tag tone="blue">
                {spark.spark_type === 'problem' ? 'Problem' : spark.spark_type === 'discussion' ? 'Discussion' : 'Idea'}
              </Tag>
              <Tag>{spark.domain}</Tag>
              {spark.state === SPARK_STATES.CLOSED && <Tag>Closed</Tag>}
            </div>

            {facts.length > 0 && (
              <dl className="mt-6 space-y-5 border-t border-border pt-6">
                {facts.map((f) => (
                  <div key={f.title}>
                    <dt className="text-xs font-bold uppercase tracking-wider text-link">{f.title}</dt>
                    <dd className="mt-1 whitespace-pre-wrap break-words text-base leading-relaxed">{f.text}</dd>
                  </div>
                ))}
              </dl>
            )}
          </article>

          {/* Progress, and the founder's own tools */}
          <aside aria-label={isOwnerFounder ? 'Progress' : 'Take part'} className="min-w-0 space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <div className="space-y-4 lg:sticky lg:top-20">
              <section className="rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-6">
                {isOwnerFounder && <div className="mb-3"><ResponseProgress count={rated} target={target} label={`${Math.min(rated, target)} of ${target} rated Explorers`} /></div>}
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {spark.isSpotlight
                    ? 'This Spark is now a Spotlight.'
                    : !isOwnerFounder
                      ? 'Tell the founder what you think. An honest answer helps most.'
                      : rated >= target
                        ? 'This Spark can become a Spotlight.'
                        : 'Rate each response you get. After 5 rated Explorers you can open a Spotlight. Comments do not count.'}
                </p>

                {isOwnerFounder && readyForSpotlight && (
                  <div className="mt-5 border-t border-border pt-5">
                    <SectionTitle icon={Star}>Ready for a Spotlight</SectionTitle>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                      Make a page for your startup, add a short pitch video and collect interested people.
                    </p>
                    <Button id="create-spotlight-btn" size="lg" disabled={creatingSpotlight} onClick={handleCreateSpotlight} className="mt-4 w-full">
                      {creatingSpotlight ? 'Creating' : 'Create your Spotlight'}
                    </Button>
                  </div>
                )}

                {isOwnerFounder && spark.state === SPARK_STATES.SPOTLIGHT && spark.projectId && (
                  <div className="mt-5 flex flex-col gap-2">
                    <Button asChild size="lg">
                      <Link to={`/project/${spark.projectId}`}>Open your workspace</Link>
                    </Button>
                    <Button asChild size="lg" variant="secondary">
                      <Link to={spotlightPath || `/project/${spark.projectId}/preview`}>See the Spotlight page</Link>
                    </Button>
                    {!isStoreApp() && (
                      <Button asChild size="lg" variant="outline">
                        <Link to={`/spotlight/${spark.id}?manage=1`}>See the Sprint</Link>
                      </Button>
                    )}
                  </div>
                )}

                {!isOwnerFounder && spotlightPath && (
                  <Button asChild size="lg" variant="secondary" className="mt-5 w-full">
                    <Link to={spotlightPath}>See the Spotlight</Link>
                  </Button>
                )}

                {canRespond && !spark.isSpotlight && !feedbackSuccess && (
                  <Button size="lg" onClick={goToRespond} className="mt-5 hidden w-full lg:inline-flex">
                    Respond
                  </Button>
                )}
              </section>

              {isOwnerFounder && <SparkInvitePanel sparkId={spark.id} />}

              {isOwnerFounder && (
                <details className="group rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-6">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-lg font-bold tracking-tight [&::-webkit-details-marker]:hidden">
                    Topics to respond on
                    <ChevronDown className="h-5 w-5 transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <p className="mt-1 text-sm text-muted-foreground">Explorers pick one of these when they respond.</p>
                  <ul className="mt-4 flex flex-wrap gap-2">
                    {editableTags.map((tag) => (
                      <li key={tag} className="inline-flex min-h-11 items-center rounded-full bg-muted pl-4 pr-1 text-sm font-semibold">
                        {tag}
                        {editableTags.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => setEditableTags((prev) => prev.filter((t) => t !== tag))}
                            className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-secondary"
                            aria-label={`Remove ${tag}`}
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        ) : (
                          <span className="w-3" />
                        )}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 flex gap-2">
                    <Input
                      aria-label="New topic"
                      maxLength={32}
                      value={founderTagInput}
                      onChange={(e) => setFounderTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addFounderTag();
                        }
                      }}
                      placeholder="New topic"
                    />
                    <Button type="button" variant="secondary" disabled={editableTags.length >= 8} onClick={addFounderTag} className="h-12">
                      Add
                    </Button>
                  </div>
                  <Button type="button" variant="secondary" disabled={savingTags} onClick={handleSaveFounderTags} className="mt-3 w-full">
                    {savingTags ? 'Saving' : tagsSavedMsg ? 'Saved' : 'Save topics'}
                  </Button>
                </details>
              )}
            </div>
          </aside>

          <div className="min-w-0 space-y-4 lg:col-start-1">
            {/* Respond */}
            {canRespond && (
              <section ref={respondRef} id="respond" aria-labelledby="respond-title" className="scroll-mt-20 rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-8">
                {feedbackSuccess ? (
                  <div role="status" className="py-4 text-center">
                    <SectionTitle id="respond-title" icon={CheckCircle2}>Response sent</SectionTitle>
                    <p className="mx-auto mt-2 max-w-md text-base text-muted-foreground">
                      The founder can see it now. It counts towards the Spotlight once they rate it.
                    </p>
                    <Button variant="secondary" onClick={() => setFeedbackSuccess(false)} className="mt-6">
                      Send another
                    </Button>
                  </div>
                ) : user ? (
                  <form onSubmit={handleFeedbackSubmit} className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <SectionTitle id="respond-title" icon={PenLine}>Your response</SectionTitle>
                      <PioneerGradeBadge grade={explorerGrade} size="sm" />
                    </div>

                    <fieldset>
                      <legend className="mb-2 text-sm font-semibold">Topic</legend>
                      <div className="flex flex-wrap gap-2">
                        {topics.map((tag) => (
                          <Chip key={tag} selected={selectedTag === tag} onClick={() => setSelectedTag(tag)} className={selectedTag === tag ? '' : 'bg-muted'}>
                            {tag}
                          </Chip>
                        ))}
                        <Chip aria-pressed={undefined} aria-expanded={showCustomTagInput} onClick={() => setShowCustomTagInput((prev) => !prev)} className="bg-muted text-link">
                          Other
                        </Chip>
                      </div>
                      {showCustomTagInput && (
                        <div className="mt-3 flex gap-2">
                          <Input
                            aria-label="Your own topic"
                            maxLength={32}
                            value={customReviewerTag}
                            onChange={(e) => setCustomReviewerTag(e.target.value)}
                            placeholder="Your own topic"
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            className="h-12"
                            onClick={() => {
                              const val = customReviewerTag.trim();
                              if (val) {
                                setCustomReviewerTag(val);
                                setSelectedTag(val);
                                setShowCustomTagInput(false);
                              }
                            }}
                          >
                            Use
                          </Button>
                        </div>
                      )}
                    </fieldset>

                    <fieldset>
                      <legend className="mb-1 text-sm font-semibold">How promising is it?</legend>
                      <div className="-ml-2 flex items-center">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            aria-label={`${star} of 5`}
                            aria-pressed={feedbackRating === star}
                            onClick={() => setFeedbackRating(star)}
                            className="flex h-11 w-11 items-center justify-center rounded-full"
                          >
                            <Star className={cn('h-7 w-7', star <= feedbackRating ? 'fill-foreground text-foreground' : 'text-muted-foreground/50')} aria-hidden="true" />
                          </button>
                        ))}
                        <span className="ml-2 text-sm text-muted-foreground">{feedbackRating} of 5</span>
                      </div>
                    </fieldset>

                    <div>
                      <label htmlFor="spark-response" className="mb-2 block text-sm font-semibold">
                        What would you tell this founder?
                      </label>
                      <Textarea
                        id="spark-response"
                        rows={5}
                        value={feedbackContent}
                        onChange={(e) => setFeedbackContent(e.target.value)}
                        placeholder="What works, what does not, and why"
                      />

                      {feedbackMediaUrl && (
                        <div className="relative mt-3 inline-block max-w-sm overflow-hidden rounded-2xl bg-muted">
                          <img src={feedbackMediaUrl} alt="Your attachment" className="block max-h-60 w-auto object-contain" />
                          <button
                            type="button"
                            onClick={clearFeedbackMedia}
                            aria-label="Remove attachment"
                            className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full bg-foreground text-background"
                          >
                            <X className="h-5 w-5" aria-hidden="true" />
                          </button>
                        </div>
                      )}

                      {showMediaUrlInput && (
                        <div className="mt-3 flex gap-2">
                          <Input
                            type="url"
                            aria-label="Image or GIF link"
                            value={mediaUrlDraft}
                            onChange={(e) => setMediaUrlDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAttachMediaUrl();
                              }
                            }}
                            placeholder="https://"
                          />
                          <Button type="button" variant="secondary" onClick={handleAttachMediaUrl} className="h-12">
                            Attach
                          </Button>
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap gap-2">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={handleMediaFileSelect}
                          className="hidden"
                        />
                        <Button type="button" variant="secondary" disabled={uploadingMedia} onClick={() => fileInputRef.current?.click()}>
                          {uploadingMedia ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ImageIcon aria-hidden="true" />}
                          {uploadingMedia ? 'Uploading' : 'Add a picture'}
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          aria-expanded={showMediaUrlInput}
                          onClick={() => {
                            setShowMediaUrlInput((prev) => !prev);
                            setMediaError(null);
                          }}
                        >
                          <Link2 aria-hidden="true" /> Add a picture link
                        </Button>
                      </div>
                      {mediaError && (
                        <p role="alert" className="mt-2 text-sm font-semibold text-red-700">
                          {mediaError}
                        </p>
                      )}
                    </div>

                    {errorMsg && (
                      <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-semibold text-red-800">
                        {errorMsg}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                      <Button
                        type="submit"
                        size="lg"
                        disabled={submittingFeedback || uploadingMedia || (!feedbackContent.trim() && !feedbackMediaUrl)}
                        className="w-full sm:w-auto"
                      >
                        {submittingFeedback ? 'Sending' : 'Send response'}
                      </Button>
                      {import.meta.env.DEV && (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            setSelectedTag('Pricing & WTP');
                            setFeedbackRating(5);
                            setFeedbackContent('Sample response for testing. Customer success teams already use many tools, so a new one has to connect to HubSpot or Salesforce in a few clicks.');
                            setErrorMsg(null);
                          }}
                        >
                          Fill sample (testing only)
                        </Button>
                      )}
                    </div>
                  </form>
                ) : (
                  <div className="py-4 text-center">
                    <SectionTitle id="respond-title" icon={Sparkles}>Know {spark.domain}?</SectionTitle>
                    <p className="mx-auto mt-2 max-w-md text-base text-muted-foreground">
                      Join as an Explorer and tell this founder what you think.
                    </p>
                    <div className="mt-6 flex flex-wrap justify-center gap-3">
                      <Button asChild size="lg">
                        <Link to={loginHref}>Sign in to respond</Link>
                      </Button>
                      <Button asChild size="lg" variant="secondary">
                        <Link to="/onboarding/explorer">Join as an Explorer</Link>
                      </Button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Responses */}
            <section aria-labelledby="responses-title" className="rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-8">
              <SectionTitle id="responses-title" icon={MessageSquare}>Responses ({spark.interactionCount})</SectionTitle>

              {spark.interactions && spark.interactions.length > 0 ? (
                <ul className="mt-2 divide-y divide-border">
                  {spark.interactions.map((it) => {
                    const topic = it.content?.match(/^\[([^\]]{1,40})\]\s*/);
                    const text = topic ? it.content.slice(topic[0].length) : it.content;
                    return (
                      <li key={it.id} className="py-5">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                          <Avatar name={it.explorerUsername} />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">@{it.explorerUsername}</p>
                            <p className="text-[13px] text-muted-foreground">{timeAgo(it.created_at)}</p>
                          </div>
                          <PioneerGradeBadge grade={it.explorerGrade} size="sm" />
                          {isOwnerFounder && it.founder_rating && (
                            <span className="ml-auto">
                              <Tag tone="lime">Rated {it.founder_rating} of 5</Tag>
                            </span>
                          )}
                        </div>

                        {topic && (
                          <div className="mt-3">
                            <Tag>{topic[1]}</Tag>
                          </div>
                        )}
                        {text && <RichFeedbackText text={text} className="mt-3 break-words text-base leading-relaxed text-foreground" />}

                        {it.media_url && (
                          <a href={it.media_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block max-w-full overflow-hidden rounded-2xl bg-muted sm:max-w-md">
                            <img
                              src={it.media_url}
                              alt={it.media_type === 'gif' ? 'GIF attachment' : 'Picture attachment'}
                              className="block max-h-80 w-auto object-contain"
                              loading="lazy"
                            />
                          </a>
                        )}

                        {it.founder_response && (
                          <div className="mt-4 rounded-2xl bg-muted p-4">
                            <p className="text-[13px] font-semibold text-muted-foreground">Founder replied</p>
                            <RichFeedbackText text={it.founder_response} className="mt-1 break-words text-base text-foreground" />
                          </div>
                        )}

                        {isHuddlesEnabled() && (
                          <div className="mt-4 flex flex-wrap items-center gap-2">
                            <ExplorerProofChip
                              role={it.role}
                              assistsCount={it.assistsCount ?? 0}
                              huddlesCount={it.huddlesCount ?? 0}
                              freeHuddles={Boolean(it.freeHuddlesEnabled)}
                              fixedPriceOnly={Boolean(it.fixedPriceOnly)}
                              compact
                            />
                            {isOwner && it.explorerId && (
                              <>
                                <HelpedButton
                                  interactionId={it.id}
                                  canTap={isOwner && (it.interactionType || 'ORGANIC') === 'ORGANIC'}
                                  initialHelped={Boolean(it.helped)}
                                  initialAssistsCount={it.assistsCount ?? 0}
                                  onUpdated={(nextCount, nextHelped) => {
                                    setSpark((prev) =>
                                      prev
                                        ? {
                                          ...prev,
                                          interactions: prev.interactions?.map((row) =>
                                            row.id === it.id ? { ...row, assistsCount: nextCount, helped: nextHelped } : row
                                          ),
                                        }
                                        : prev
                                    );
                                  }}
                                />
                                <Button variant="secondary" onClick={() => setInviteTarget({ explorerId: it.explorerId!, interactionId: it.id })}>
                                  {HUDDLE_COPY.inviteToHuddle}
                                </Button>
                              </>
                            )}
                          </div>
                        )}

                        {isOwner && (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                            <div role="group" aria-label={`Rate the response from ${it.explorerUsername}`} className="flex items-center">
                              <span className="mr-1 text-sm font-semibold">{it.founder_rating ? 'Your rating' : 'Rate it'}</span>
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  onClick={() => handleFounderRate(it.id, star)}
                                  aria-label={`${star} of 5`}
                                  aria-pressed={it.founder_rating === star}
                                  className="flex h-11 w-10 items-center justify-center rounded-full"
                                >
                                  <Star className={cn('h-6 w-6', (it.founder_rating ?? 0) >= star ? 'fill-foreground text-foreground' : 'text-muted-foreground/60')} aria-hidden="true" />
                                </button>
                              ))}
                            </div>
                            {!it.founder_response && replyingToId !== it.id && (
                              <Button
                                variant="secondary"
                                onClick={() => {
                                  setReplyingToId(it.id);
                                  setReplyText('');
                                }}
                              >
                                Reply
                              </Button>
                            )}
                          </div>
                        )}

                        {isOwner && lowRatingTarget?.interactionId === it.id && (
                          <div className="mt-3 rounded-2xl bg-muted p-4">
                            <label htmlFor={`low-${it.id}`} className="mb-2 block text-sm font-semibold">
                              Why {lowRatingTarget.rating} of 5? Write at least 10 letters.
                            </label>
                            <Textarea id={`low-${it.id}`} rows={2} autoFocus value={lowRatingReason} onChange={(e) => setLowRatingReason(e.target.value)} className="bg-card" />
                            <div className="mt-3 flex justify-end gap-2">
                              <Button
                                type="button"
                                variant="ghost"
                                onClick={() => {
                                  setLowRatingTarget(null);
                                  setLowRatingReason('');
                                }}
                              >
                                Cancel
                              </Button>
                              <Button
                                type="button"
                                disabled={submittingLowRating || lowRatingReason.trim().length < 10}
                                onClick={() => handleFounderRate(it.id, lowRatingTarget.rating, lowRatingReason)}
                              >
                                Send rating
                              </Button>
                            </div>
                          </div>
                        )}

                        {isOwner && replyingToId === it.id && (
                          <div className="mt-3">
                            <Textarea aria-label={`Reply to ${it.explorerUsername}`} rows={2} autoFocus value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Write a reply" />
                            <div className="mt-3 flex justify-end gap-2">
                              <Button type="button" variant="ghost" onClick={() => setReplyingToId(null)}>
                                Cancel
                              </Button>
                              <Button type="button" disabled={submittingReply || !replyText.trim()} onClick={() => handleFounderReply(it.id)}>
                                {submittingReply ? 'Sending' : 'Send reply'}
                              </Button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="py-8 text-center text-base text-muted-foreground">
                  {isOwner ? 'No responses yet. Share your Spark to get the first one.' : 'No responses yet. Yours can be the first.'}
                </p>
              )}
            </section>

            <SparkDiscussionSection sparkId={spark.id} currentUserId={user?.id || null} comments={spark.comments || []} onChanged={loadSpark} />
          </div>
        </div>
      </main>

      {canRespond && !formInView && !feedbackSuccess && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom,0px))] z-30 px-4 md:bottom-4 md:left-[var(--rail-w)] md:px-6 lg:hidden">
          <Button size="lg" onClick={goToRespond} className="pointer-events-auto w-full shadow-lg">
            Respond
          </Button>
        </div>
      )}

      {isHuddlesEnabled() && inviteTarget && (
        <HuddleInviteModal
          open={Boolean(inviteTarget)}
          explorerId={inviteTarget.explorerId}
          sparkId={spark.id}
          sourceInteractionId={inviteTarget.interactionId}
          onClose={() => setInviteTarget(null)}
        />
      )}

      <FooterSection />
    </div>
  );
};

export default SparkPage;
