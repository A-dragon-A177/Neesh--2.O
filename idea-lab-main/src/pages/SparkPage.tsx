import React, { useEffect, useRef, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { PioneerGradeBadge, PioneerGrade } from '@/components/pioneer/PioneerGradeBadge';
import { useAuth } from '@/hooks/useAuth';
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
import {
  Sparkles,
  Rocket,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
  Send,
  Star,
  User,
  MessageSquarePlus,
  Plus,
  X,
  Bookmark,
  Image as ImageIcon,
  Link2,
  Loader2,
} from 'lucide-react';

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
      document.title = `${data.title || 'Spark'} | Neesh`;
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

  if (loading) {
    return (
      <div className="min-h-screen bg-white text-slate-950 flex flex-col">
        <Navbar />
        <main className="flex-1 pt-28 pb-20 px-4 max-w-4xl mx-auto w-full flex items-center justify-center">
          <div className="text-slate-600 text-sm animate-pulse flex items-center gap-2 font-medium">
            <div className="w-5 h-5 border-2 border-[#0E7C86] border-t-transparent rounded-full animate-spin" />
            Loading Spark details...
          </div>
        </main>
        <FooterSection />
      </div>
    );
  }

  if (!spark) {
    return (
      <div className="min-h-screen bg-white text-slate-950 flex flex-col">
        <Navbar />
        <main className="flex-1 pt-28 pb-20 px-4 max-w-4xl mx-auto w-full text-center">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-slate-950 mb-2">Spark Not Found</h1>
          <p className="text-slate-600 text-sm mb-6">The requested startup hypothesis does not exist or has been archived.</p>
          <Link to="/sparks" className="px-5 py-2.5 rounded-sm bg-[#85CED1] text-slate-950 font-bold text-sm">
            ← Back to Sparks Feed
          </Link>
        </main>
        <FooterSection />
      </div>
    );
  }

  const isExplorer = (user as any)?.role === 'EXPLORER' || (user as any)?.user_metadata?.role === 'EXPLORER';
  const isOwnerFounder = !!user && !isExplorer && user.id === spark.founder_id;
  const isAuthenticated = !!user;

  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col relative overflow-hidden selection:bg-[#85CED1]/40">
      <div
        className="fixed inset-0 opacity-[0.14] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />
      <div className="fixed top-1/4 right-1/4 w-[420px] h-[420px] bg-[#85CED1]/20 blur-[140px] pointer-events-none" />

      <Navbar />

      <main className="relative z-10 flex-1 pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto w-full">
        {/* Navigation Breadcrumb */}
        <div className="mb-6 flex items-center justify-between">
          <Link
            to="/sparks"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#0E7C86] transition-colors"
          >
            ← Back to Sparks Feed
          </Link>

          {isOwnerFounder && (
            <span className="text-xs font-bold px-3 py-1 rounded-sm bg-[#85CED1]/20 text-[#0E7C86] border border-[#85CED1]">
              You are the Founder of this Spark
            </span>
          )}
        </div>

        {errorMsg && (
          <div className="mb-6 p-4 rounded-sm bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Top Badges & Meta */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-3 py-1 rounded-sm text-xs font-bold bg-[#85CED1]/20 border border-[#85CED1] text-[#0E7C86]">
              {spark.domain}
            </span>
            <span className="px-2.5 py-1 rounded-sm text-xs font-extrabold uppercase tracking-wider bg-slate-100 border border-slate-300 text-slate-800">
              {spark.spark_type === 'problem' ? 'Problem' : spark.spark_type === 'discussion' ? 'Discussion' : 'Idea'}
            </span>

            {spark.isSpotlight ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-sm text-xs font-bold bg-amber-50 border border-amber-200 text-amber-700">
                <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" /> Spotlight Active
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-sm text-xs font-bold bg-emerald-50 border border-emerald-200 text-emerald-700">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live Spark
              </span>
            )}

            <span className="px-2.5 py-0.5 rounded-sm text-[10px] font-bold uppercase tracking-wider bg-slate-100 border border-slate-200 text-slate-700">
              {spark.state}
            </span>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {spark.founder_id && (
              <Link
                to={`/founder/${spark.founder_id}`}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0E7C86] hover:underline"
              >
                <User className="w-3.5 h-3.5" /> Founder Profile
              </Link>
            )}
            <button
              type="button"
              onClick={toggleSaveSpark}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border text-xs font-bold transition-colors ${savedBookmark
                ? 'bg-[#85CED1]/25 border-[#0E7C86] text-[#0E7C86]'
                : 'bg-white border-slate-200 text-slate-700 hover:border-[#85CED1]'
                }`}
            >
              <Bookmark className="w-3.5 h-3.5" /> {savedBookmark ? 'Saved' : 'Save'}
            </button>
            {!isOwnerFounder && (
              <ReportButton targetType="SPARK" targetId={spark.id} blockUserId={spark.founder_id} compact={false} />
            )}
            <span className="text-xs text-slate-600 font-semibold flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-[#0E7C86]" />
              {spark.interactionCount} Pioneer {spark.interactionCount === 1 ? 'Signal' : 'Signals'}
            </span>
          </div>
        </div>

        {/* Hero Concept Card */}
        <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 sm:p-8 shadow-[0_10px_30px_rgba(133,206,209,0.16)] mb-8">
          <div className="flex items-center gap-2 mb-2">
            <User className="w-4 h-4 text-[#0E7C86]" />
            <span className="text-xs font-bold text-[#0E7C86] uppercase tracking-wider">
              {isOwnerFounder ? 'Your Startup Concept' : `${spark.domain} Founder Pitch`}
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 mb-4">
            {spark.title}
          </h1>

          <div className="p-4 rounded-sm bg-slate-50 border border-[#85CED1]/50 mb-6">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#0E7C86] block mb-1">
              3-Sentence Hypothesis
            </span>
            <p className="text-slate-800 text-sm sm:text-base leading-relaxed italic font-medium">
              "{spark.one_sentence_pitch || spark.content}"
            </p>
          </div>

          <div className="space-y-4 pt-4 border-t border-slate-200">
            {spark.problem_solving && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Core Problem Being Solved
                </h3>
                <p className="text-sm text-slate-700 leading-relaxed">{spark.problem_solving}</p>
              </div>
            )}

            {spark.biggest_unknown && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Critical Question / Unknown for Pioneers
                </h3>
                <p className="text-sm text-[#0E7C86] font-semibold leading-relaxed bg-[#85CED1]/15 p-3 rounded-sm border border-[#85CED1]/60">
                  ❓ {spark.biggest_unknown}
                </p>
              </div>
            )}

            {spark.current_traction && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Current Stage & Traction
                </h3>
                <p className="text-sm text-slate-700">{spark.current_traction}</p>
              </div>
            )}
          </div>
        </div>

        {/* CASE A: FOUNDER ONLY — PROGRESS, SPOTLIGHT CONVERSION & OWNER ACTIONS */}
        {isOwnerFounder && (
          <div className="space-y-8 mb-8">
            <div className="bg-white border border-[#85CED1]/80 rounded-sm p-5 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#0E7C86]">
                  Spotlight Progress
                </span>
                <span className="text-sm font-extrabold text-slate-950">
                  {spark.ratedCount ?? 0} of {spark.ratedTarget ?? 5} Explorers rated
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#0E7C86] transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.round(((spark.ratedCount ?? 0) / (spark.ratedTarget ?? 5)) * 100))}%` }}
                />
              </div>
              <p className="text-xs text-slate-600">
                {(spark.ratedCount ?? 0) >= (spark.ratedTarget ?? 5)
                  ? 'All 5 rated Explorer reviews complete — your Spark qualifies for a Spotlight!'
                  : `Rate helpful Explorer reviews below to advance (${(spark.ratedTarget ?? 5) - (spark.ratedCount ?? 0)} more needed). Open discussion comments do not count toward Spotlight.`}
              </p>
            </div>
            {(spark.state === SPARK_STATES.SPOTLIGHT_ELIGIBLE || (spark.state === SPARK_STATES.SPOTLIGHT && !spark.projectId)) && (
              <div className="bg-gradient-to-br from-[#E6F7F8] via-white to-[#F0FBFC] border-2 border-[#0E7C86] rounded-sm p-6 shadow-[0_10px_30px_rgba(14,124,134,0.16)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#0E7C86]">
                    <Sparkles className="w-3.5 h-3.5" /> Spotlight Unlocked (5+ Explorer Reviews)
                  </span>
                  <h2 className="text-lg font-extrabold text-slate-950">
                    Your Spark is ready for Spotlight!
                  </h2>
                  <p className="text-xs text-slate-700 max-w-xl">
                    Create your linked Spotlight Workspace to customize your Spotlight page, add a 30-second pitch video for the reels, and collect leads &amp; access requests.
                  </p>
                </div>
                <button
                  type="button"
                  id="create-spotlight-btn"
                  disabled={creatingSpotlight}
                  onClick={handleCreateSpotlight}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-sm bg-[#0E7C86] hover:bg-[#0B666E] text-white font-extrabold text-sm transition-all shadow-md shrink-0 disabled:opacity-50"
                >
                  <Star className="w-4 h-4 fill-amber-300 text-amber-300" />
                  {creatingSpotlight ? 'Creating Spotlight...' : 'Create your Spotlight'}
                </button>
              </div>
            )}

            {spark.state === SPARK_STATES.SPOTLIGHT && spark.projectId && (
              <div className="bg-amber-50/70 border border-amber-300 rounded-sm p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-800">
                    <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" /> Spotlight Live
                  </span>
                  <h2 className="text-base font-extrabold text-slate-950 mt-0.5">
                    Spotlight Workspace Connected
                  </h2>
                  <p className="text-xs text-slate-700">
                    Upload your 30s pitch video, review Audience Inbox leads, or edit your Spotlight page.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Link
                    to={`/project/${spark.projectId}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-[#0E7C86] hover:bg-[#0B666E] text-white font-extrabold text-xs transition-colors"
                  >
                    Open Spotlight Workspace →
                  </Link>
                  <Link
                    to={
                      String(spark.projectStatus || '').toLowerCase() === 'published'
                        ? `/p/${spark.projectSlug ? `${spark.projectSlug}-` : ''}${spark.projectId}`
                        : `/project/${spark.projectId}/preview`
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-white border border-slate-300 hover:border-[#0E7C86] text-slate-900 font-bold text-xs transition-colors"
                  >
                    View Spotlight Page
                  </Link>
                </div>
              </div>
            )}

            <SparkInvitePanel sparkId={spark.id} />

            {/* Founder Customizable Review Focus Areas */}
            <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-950">Customize Pioneer Review Categories</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Define the focus areas Pioneers see when reviewing this Spark.
                  </p>
                </div>
                {tagsSavedMsg && (
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-sm">
                    ✓ Saved
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {editableTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-sm bg-slate-50 border border-[#85CED1] text-xs font-semibold text-slate-800"
                  >
                    {tag}
                    {editableTags.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setEditableTags((prev) => prev.filter((t) => t !== tag))}
                        className="text-slate-400 hover:text-red-500"
                        aria-label={`Remove ${tag}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  maxLength={32}
                  value={founderTagInput}
                  onChange={(e) => setFounderTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const next = founderTagInput.trim();
                      if (next && editableTags.length < 8 && !editableTags.some((t) => t.toLowerCase() === next.toLowerCase())) {
                        setEditableTags((prev) => [...prev, next]);
                        setFounderTagInput('');
                      }
                    }
                  }}
                  placeholder="Add category (e.g., Unit Economics, Distribution)..."
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-sm px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0E7C86]"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={editableTags.length >= 8}
                    onClick={() => {
                      const next = founderTagInput.trim();
                      if (next && editableTags.length < 8 && !editableTags.some((t) => t.toLowerCase() === next.toLowerCase())) {
                        setEditableTags((prev) => [...prev, next]);
                        setFounderTagInput('');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-sm border border-[#85CED1] bg-white hover:bg-[#85CED1]/15 text-xs font-bold text-[#0E7C86] disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                  <button
                    type="button"
                    disabled={savingTags}
                    onClick={handleSaveFounderTags}
                    className="px-4 py-2 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold disabled:opacity-50"
                  >
                    {savingTags ? 'Saving...' : 'Save Categories'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* CASE B: EXPLORER / REVIEWER INTERACTION PANEL */}
        {!isOwnerFounder && (
          <div className="space-y-8 mb-8">
            <div className="bg-white border border-[#85CED1]/70 rounded-sm p-6 sm:p-8 shadow-[0_10px_30px_rgba(133,206,209,0.14)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-6 border-b border-slate-200">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] flex items-center justify-center text-[#0E7C86]">
                    <MessageSquarePlus className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 font-semibold block">Pioneer Review Portal</span>
                    <div className="flex items-center gap-2">
                      <PioneerGradeBadge grade={explorerGrade} size="sm" />
                      <span className="text-xs font-bold text-slate-950">Interact with Founder</span>
                    </div>
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <span className="text-xs text-slate-500 block">Potential Pioneer Signal Value</span>
                  <span className="text-sm font-extrabold text-[#0E7C86]">
                    Earns Pioneer Points & Standing
                  </span>
                </div>
              </div>

              {feedbackSuccess ? (
                <div className="p-6 rounded-sm bg-emerald-50 border border-emerald-200 text-center">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-2" />
                  <h3 className="text-lg font-extrabold text-slate-950 mb-1">Feedback Delivered to Founder!</h3>
                  <p className="text-xs text-emerald-800 max-w-md mx-auto">
                    Your domain feedback has been delivered to the founder and added to the community validation feed below.
                  </p>
                  <button
                    type="button"
                    onClick={() => setFeedbackSuccess(false)}
                    className="mt-4 px-4 py-1.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-bold transition-all"
                  >
                    Submit Another Signal
                  </button>
                </div>
              ) : isAuthenticated ? (
                <form onSubmit={handleFeedbackSubmit} className="space-y-5">
                  <div>
                    <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                      <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        Select Review Focus Area
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTag('Pricing & WTP');
                          setFeedbackRating(5);
                          setFeedbackContent('In B2B SaaS, customer success teams are currently inundated with point-solution fatigue. If your automation does not integrate natively into HubSpot or Salesforce within 2 clicks, pilot conversion will stall below 15%. Focus on automated workflow triggers that plug into existing Slack channels first.');
                          setErrorMsg(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-sm bg-[#85CED1]/20 hover:bg-[#85CED1]/35 text-[#0E7C86] border border-[#85CED1] text-xs font-bold transition-all"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Fill Sample Pioneer Review
                      </button>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap mb-3">
                      {Array.from(
                        new Set([
                          ...(spark.feedback_tags?.length ? spark.feedback_tags : FEEDBACK_TAGS),
                          ...(customReviewerTag ? [customReviewerTag] : []),
                        ])
                      ).map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setSelectedTag(tag)}
                          className={`text-xs px-3 py-1.5 rounded-sm border font-semibold transition-all ${selectedTag === tag
                            ? 'bg-[#85CED1] text-slate-950 border-[#85CED1]'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-[#85CED1] hover:text-slate-950'
                            }`}
                        >
                          {tag}
                        </button>
                      ))}

                      <button
                        type="button"
                        onClick={() => setShowCustomTagInput((prev) => !prev)}
                        className="inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-sm border border-dashed border-[#85CED1] text-[#0E7C86] hover:bg-[#85CED1]/15 font-bold transition-all"
                      >
                        <Plus className="w-3.5 h-3.5" /> Custom Topic
                      </button>
                    </div>

                    {showCustomTagInput && (
                      <div className="flex gap-2 mb-4">
                        <input
                          type="text"
                          maxLength={32}
                          value={customReviewerTag}
                          onChange={(e) => setCustomReviewerTag(e.target.value)}
                          placeholder="Type custom focus topic..."
                          className="flex-1 bg-slate-50 border border-slate-200 rounded-sm px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-[#0E7C86]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const val = customReviewerTag.trim();
                            if (val) {
                              setSelectedTag(val);
                              setShowCustomTagInput(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold"
                        >
                          Use Topic
                        </button>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                      Initial Viability Rating
                    </label>
                    <div className="flex items-center gap-2">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setFeedbackRating(star)}
                          className="p-1 hover:scale-110 transition-transform"
                        >
                          <Star
                            className={`w-6 h-6 ${star <= feedbackRating
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-slate-200'
                              }`}
                          />
                        </button>
                      ))}
                      <span className="text-xs font-bold text-slate-600 ml-2">
                        {feedbackRating} of 5 Stars
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                      Your Domain Feedback / Question for Founder
                    </label>
                    <div className="rounded-sm border border-slate-200 bg-slate-50 focus-within:border-[#0E7C86] transition-colors overflow-hidden">
                      <textarea
                        rows={3}
                        value={feedbackContent}
                        onChange={(e) => setFeedbackContent(e.target.value)}
                        placeholder="Share your thoughts, drop a helpful link, or attach an image/GIF..."
                        className="w-full bg-transparent p-4 text-sm text-slate-950 placeholder-slate-400 focus:outline-none leading-relaxed resize-y"
                      />

                      {feedbackMediaUrl && (
                        <div className="px-4 pb-3">
                          <div className="relative inline-block rounded-lg overflow-hidden border border-slate-200 bg-white max-w-xs sm:max-w-sm">
                            <img
                              src={feedbackMediaUrl}
                              alt="Attached feedback media"
                              className="max-h-60 w-auto object-contain bg-slate-100 block"
                            />
                            {feedbackMediaType === 'gif' && (
                              <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-extrabold tracking-wider">
                                GIF
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={clearFeedbackMedia}
                              aria-label="Remove attachment"
                              className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center transition-colors"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      )}

                      {showMediaUrlInput && (
                        <div className="px-4 pb-3 flex items-center gap-2">
                          <input
                            type="url"
                            value={mediaUrlDraft}
                            onChange={(e) => setMediaUrlDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAttachMediaUrl();
                              }
                            }}
                            placeholder="Paste direct image or GIF URL (https://...)"
                            className="flex-1 bg-white border border-slate-200 rounded-sm px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0E7C86]"
                          />
                          <button
                            type="button"
                            onClick={handleAttachMediaUrl}
                            className="px-3 py-1.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold"
                          >
                            Attach
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowMediaUrlInput(false);
                              setMediaUrlDraft('');
                              setMediaError(null);
                            }}
                            className="p-1.5 text-slate-400 hover:text-slate-700"
                            aria-label="Cancel media URL"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      <div className="px-3 py-2 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            onChange={handleMediaFileSelect}
                            className="hidden"
                          />
                          <button
                            type="button"
                            disabled={uploadingMedia}
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm text-xs font-bold text-slate-700 hover:bg-[#85CED1]/20 hover:text-[#0E7C86] disabled:opacity-50 transition-colors"
                          >
                            {uploadingMedia ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <ImageIcon className="w-4 h-4" />
                            )}
                            {uploadingMedia ? 'Uploading...' : 'Photo / GIF'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowMediaUrlInput((prev) => !prev);
                              setMediaError(null);
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm text-xs font-bold text-slate-700 hover:bg-[#85CED1]/20 hover:text-[#0E7C86] transition-colors"
                          >
                            <Link2 className="w-4 h-4" />
                            GIF / Image URL
                          </button>
                        </div>
                        <span className="text-[11px] text-slate-500">
                          {feedbackContent.trim().length} chars · Links auto-open in a new tab
                        </span>
                      </div>
                    </div>

                    {mediaError && (
                      <p role="alert" className="mt-2 text-xs text-red-600 font-semibold">
                        {mediaError}
                      </p>
                    )}
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="submit"
                      disabled={submittingFeedback || uploadingMedia || (!feedbackContent.trim() && !feedbackMediaUrl)}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] disabled:opacity-50 text-slate-950 font-extrabold text-sm transition-all shadow-sm active:scale-95 cursor-pointer"
                    >
                      {submittingFeedback ? 'Delivering...' : 'Submit Signal to Founder'} <Send className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              ) : (
                <div className="text-center py-6">
                  <h3 className="text-base font-bold text-slate-950 mb-2">
                    Are you a domain expert in {spark.domain}?
                  </h3>
                  <p className="text-xs text-slate-600 max-w-md mx-auto mb-6 leading-relaxed">
                    Log in as an Explorer or Pioneer to interact directly with this founder, stress-test their assumptions, and build your public Pioneer score.
                  </p>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                    <Link
                      to="/login"
                      className="w-full sm:w-auto px-6 py-2.5 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold text-xs transition-all shadow-sm"
                    >
                      Log In to Interact
                    </Link>
                    <Link
                      to="/onboarding/explorer"
                      className="w-full sm:w-auto px-6 py-2.5 rounded-sm border border-[#85CED1] bg-white hover:bg-[#85CED1]/15 text-slate-900 font-bold text-xs transition-all"
                    >
                      Join as Pioneer
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* COMMUNITY OPEN DISCUSSION THREAD (separate from rated Explorer signals) */}
        <SparkDiscussionSection
          sparkId={spark.id}
          currentUserId={user?.id || null}
          comments={spark.comments || []}
          onChanged={loadSpark}
        />

        {/* COMMUNITY & PIONEER RESPONSES THREAD */}
        <div className="bg-white border border-slate-200 rounded-sm p-6 sm:p-8 shadow-sm">
          <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-200">
            <h2 className="text-lg font-extrabold text-slate-950 flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[#0E7C86]" />
              Pioneer Signals & Founder Responses ({spark.interactionCount})
            </h2>
            <span className="text-xs text-[#0E7C86] font-bold">
              Verified Feedback
            </span>
          </div>

          {spark.interactions && spark.interactions.length > 0 ? (
            <div className="space-y-4">
              {spark.interactions.map((it) => (
                <div
                  key={it.id}
                  className="p-5 rounded-sm border border-slate-200 bg-slate-50/70 hover:border-[#85CED1] transition-colors"
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2.5">
                      <PioneerGradeBadge grade={it.explorerGrade} size="sm" />
                      <span className="text-xs font-bold text-slate-950">@{it.explorerUsername}</span>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      {it.founder_rating && (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded-sm border border-amber-200">
                          ★ {it.founder_rating}/5
                        </span>
                      )}
                      <span className="text-slate-500 text-[11px]">
                        {new Date(it.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  {isHuddlesEnabled() && (
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <ExplorerProofChip
                        role={it.role}
                        assistsCount={it.assistsCount ?? 0}
                        huddlesCount={it.huddlesCount ?? 0}
                        freeHuddles={Boolean(it.freeHuddlesEnabled)}
                        fixedPriceOnly={Boolean(it.fixedPriceOnly)}
                        compact
                      />
                      {isOwnerFounder && it.explorerId && (
                        <div className="flex flex-wrap items-center gap-2">
                          <HelpedButton
                            interactionId={it.id}
                            canTap={
                              isOwnerFounder &&
                              (it.interactionType || 'ORGANIC') === 'ORGANIC'
                            }
                            initialHelped={Boolean(it.helped)}
                            initialAssistsCount={it.assistsCount ?? 0}
                            onUpdated={(nextCount, nextHelped) => {
                              setSpark((prev) =>
                                prev
                                  ? {
                                    ...prev,
                                    interactions: prev.interactions?.map((row) =>
                                      row.id === it.id
                                        ? { ...row, assistsCount: nextCount, helped: nextHelped }
                                        : row
                                    ),
                                  }
                                  : prev
                              );
                            }}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setInviteTarget({
                                explorerId: it.explorerId!,
                                interactionId: it.id,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-slate-950 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
                          >
                            {HUDDLE_COPY.inviteToHuddle}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {it.content && (
                    <RichFeedbackText
                      text={it.content}
                      className="text-sm text-slate-700 leading-relaxed"
                    />
                  )}

                  {it.media_url && (
                    <a
                      href={it.media_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="relative inline-block mt-3 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 hover:border-[#85CED1] transition-colors max-w-full sm:max-w-md"
                    >
                      <img
                        src={it.media_url}
                        alt={it.media_type === 'gif' ? 'GIF attachment' : 'Image attachment'}
                        className="max-h-80 w-auto object-contain block"
                        loading="lazy"
                      />
                      {it.media_type === 'gif' && (
                        <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-extrabold tracking-wider">
                          GIF
                        </span>
                      )}
                    </a>
                  )}

                  {it.founder_response && (
                    <div className="mt-3 p-3.5 rounded-r-sm bg-white border-l-4 border-[#85CED1] text-xs text-slate-800">
                      <span className="font-bold text-[#0E7C86] block mb-0.5">Founder Reply:</span>
                      <RichFeedbackText text={it.founder_response} className="text-xs text-slate-800" />
                    </div>
                  )}

                  {isOwnerFounder && (
                    <div className="mt-4 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-bold text-slate-500 mr-1">
                          Rate Helpfulness:
                        </span>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => handleFounderRate(it.id, star)}
                            className="hover:scale-110 transition-transform"
                            title={`Rate ${star} of 5`}
                          >
                            <Star
                              className={`w-4 h-4 ${(it.founder_rating ?? 0) >= star
                                ? 'text-amber-400 fill-amber-400'
                                : 'text-slate-300'
                                }`}
                            />
                          </button>
                        ))}
                      </div>

                      {!it.founder_response && replyingToId !== it.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingToId(it.id);
                            setReplyText('');
                          }}
                          className="text-xs font-bold text-[#0E7C86] hover:underline"
                        >
                          + Reply to Pioneer
                        </button>
                      )}
                    </div>
                  )}

                  {isOwnerFounder && lowRatingTarget?.interactionId === it.id && (
                    <div className="mt-3 p-3 rounded-sm bg-amber-50 border border-amber-200 space-y-2">
                      <p className="text-xs font-bold text-amber-900">
                        Why are you giving {lowRatingTarget.rating} star{lowRatingTarget.rating === 1 ? '' : 's'}? (min 10 characters)
                      </p>
                      <textarea
                        rows={2}
                        value={lowRatingReason}
                        onChange={(e) => setLowRatingReason(e.target.value)}
                        placeholder="Share what fell short (at least 10 characters)..."
                        className="w-full bg-white border border-amber-300 rounded-sm p-2 text-xs text-slate-900 focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setLowRatingTarget(null);
                            setLowRatingReason('');
                          }}
                          className="px-3 py-1.5 text-xs text-slate-600"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={submittingLowRating || lowRatingReason.trim().length < 10}
                          onClick={() => handleFounderRate(it.id, lowRatingTarget.rating, lowRatingReason)}
                          className="px-3 py-1.5 rounded-sm bg-[#85CED1] text-slate-950 font-bold text-xs disabled:opacity-50"
                        >
                          Submit {lowRatingTarget.rating}★ Rating
                        </button>
                      </div>
                    </div>
                  )}

                  {isOwnerFounder && replyingToId === it.id && (
                    <div className="mt-3 space-y-2">
                      <textarea
                        rows={2}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Write your reply to this Pioneer..."
                        className="w-full bg-white border border-slate-200 rounded-sm p-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#0E7C86]"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setReplyingToId(null)}
                          className="px-3 py-1 rounded-sm border border-slate-200 text-xs text-slate-600"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={submittingReply || !replyText.trim()}
                          onClick={() => handleFounderReply(it.id)}
                          className="px-3 py-1 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 text-xs font-extrabold disabled:opacity-50"
                        >
                          {submittingReply ? 'Sending...' : 'Send Reply'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-10 text-slate-500 text-sm">
              <MessageSquare className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              No community reviews yet. Be the first Pioneer to review this startup!
            </div>
          )}
        </div>
      </main>

      {isHuddlesEnabled() && inviteTarget && spark && (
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
