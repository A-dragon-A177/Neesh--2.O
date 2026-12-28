import { useEffect, useRef, useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Volume2,
  VolumeX,
  Share2,
  BookOpen,
  ChevronUp,
  ChevronDown,
  ArrowRight,
  X,
  Loader2,
  Play,
  Pause,
  Clapperboard,
  ArrowLeft,
  Flame,
  Sparkles,
  MessageSquare,
  KeyRound,
  Check,
  Heart,
  Bookmark,
} from "lucide-react";
import { usePitches, type PitchFeedItem } from "@/hooks/usePitches";
import { useAuth } from "@/hooks/useAuth";
import { ReportButton } from "@/components/safety/ReportButton";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import BlogPreview from "./BlogPreview";
import { toast } from "sonner";
import apiClient from "@/lib/api";

interface PitchCardProps {
  pitch: PitchFeedItem;
  isActive: boolean;
  onBlogOpen: () => void;
}

// ─── Single Pitch Reel Card ───────────────────────────────────────────────────

const PitchCard = ({ pitch, isActive, onBlogOpen }: PitchCardProps) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [copied, setCopied] = useState(false);
  const [neeshCount, setNeeshCount] = useState<number>(pitch.interestCount ?? 0);
  const [likedLocal, setLikedLocal] = useState(false);
  const [submittingInterest, setSubmittingInterest] = useState(false);
  const [accessStatus, setAccessStatus] = useState<"NONE" | "REQUESTED" | "ACCEPTED" | "DECLINED">("NONE");
  const [requestingAccess, setRequestingAccess] = useState(false);
  const [showDetailsSheet, setShowDetailsSheet] = useState(false);
  const [followingLocal, setFollowingLocal] = useState(false);
  const [savedLocal, setSavedLocal] = useState(false);
  const [centerIconVisible, setCenterIconVisible] = useState(false);
  const hideIconTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showCenterIconTemporarily = () => {
    setCenterIconVisible(true);
    if (hideIconTimerRef.current) {
      clearTimeout(hideIconTimerRef.current);
    }
    hideIconTimerRef.current = setTimeout(() => {
      setCenterIconVisible(false);
    }, 2000);
  };

  useEffect(() => {
    return () => {
      if (hideIconTimerRef.current) {
        clearTimeout(hideIconTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    setNeeshCount(pitch.interestCount ?? 0);
    if (pitch.isSparkSpotlight) return;
    apiClient
      .get<{ count: number }>(`/api/public/projects/${pitch.projectId}/interest-count`, { skipAuth: true })
      .then((res) => {
        if (isMounted && res && typeof res.count === "number") {
          setNeeshCount(res.count);
        }
      })
      .catch(() => {});

    if (user) {
      apiClient
        .get<any>(`/api/public/projects/${pitch.projectId}/check-interest`)
        .then((res) => {
          if (!isMounted || !res) return;
          if (res.alreadySubmitted || res.interested) setLikedLocal(true);
          if (res.accessStatus) setAccessStatus(res.accessStatus);
        })
        .catch(() => {});
      apiClient
        .get<{ followedProjectIds?: string[]; savedSpotlights?: string[]; savedSparks?: string[] }>("/api/me/connections")
        .then((conn) => {
          if (!isMounted || !conn) return;
          setFollowingLocal(Boolean(conn.followedProjectIds?.includes(pitch.projectId)));
          setSavedLocal(
            Boolean(
              conn.savedSpotlights?.includes(pitch.projectId) ||
              conn.savedSparks?.includes(pitch.projectId)
            )
          );
        })
        .catch(() => {});
    }
    return () => {
      isMounted = false;
    };
  }, [pitch.projectId, pitch.isSparkSpotlight, pitch.interestCount, user]);

  const publicUrl = pitch.isSparkSpotlight
    ? `${window.location.origin}/spark/${pitch.projectId}`
    : pitch.slug
    ? `${window.location.origin}/p/${pitch.slug}-${pitch.projectId}`
    : `${window.location.origin}/p/${pitch.projectId}`;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !pitch.elevatorPitchUrl) return;
    try {
      video.playbackRate = 1.0;
      video.defaultPlaybackRate = 1.0;
    } catch {}

    if (isActive && !showDetailsSheet) {
      const p = video.play();
      if (p !== undefined) {
        p.then(() => setPlaying(true)).catch(() => {
          video.muted = true;
          setMuted(true);
          video.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
        });
      }
      if (!pitch.isSparkSpotlight) {
        const viewKey = `viewed_pitch_${pitch.projectId}`;
        if (!sessionStorage.getItem(viewKey)) {
          sessionStorage.setItem(viewKey, "true");
          apiClient.post(`/api/public/projects/${pitch.projectId}/record-pitch-view`, {}, { skipAuth: true }).catch(() => {});
        }
      }
    } else {
      video.pause();
      setPlaying(false);
    }

    return () => {
      video.pause();
      setPlaying(false);
    };
  }, [isActive, showDetailsSheet, pitch.projectId, pitch.elevatorPitchUrl, pitch.isSparkSpotlight]);

  const handleTimeUpdate = () => {
    if (!videoRef.current) return;
    const pct = (videoRef.current.currentTime / videoRef.current.duration) * 100;
    setProgress(isNaN(pct) ? 0 : pct);
  };

  const togglePlay = (e?: React.MouseEvent | React.TouchEvent) => {
    e?.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    showCenterIconTemporarily();

    if (video.paused) {
      video.muted = false;
      setMuted(false);
      const p = video.play();
      if (p !== undefined) {
        p.then(() => setPlaying(true)).catch(() => setPlaying(false));
      }
    } else {
      video.pause();
      setPlaying(false);
    }
  };

  const toggleMute = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (videoRef.current) {
      const nextMuted = !muted;
      videoRef.current.muted = nextMuted;
      setMuted(nextMuted);
      if (!nextMuted && videoRef.current.paused) {
        videoRef.current.play().catch(() => {});
      }
    }
  };

  const handleShare = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    await navigator.clipboard.writeText(publicUrl);
    setCopied(true);
    toast.success("Spotlight pitch link copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleInterest = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (pitch.isSparkSpotlight) {
      toast.info("Open this Spark to share Explorer feedback.");
      navigate(`/spark/${pitch.projectId}`);
      return;
    }
    if (!user) {
      toast.info("Please sign in to show interest in startups.");
      sessionStorage.setItem("post_login_redirect", window.location.pathname + window.location.search);
      navigate("/login");
      return;
    }
    if (likedLocal) {
      onBlogOpen();
      return;
    }
    if (submittingInterest) return;
    setSubmittingInterest(true);
    try {
      const res = await apiClient.post<{ count: number; alreadySubmitted?: boolean }>(
        `/api/projects/${pitch.projectId}/interest`,
        {
          tagId: "reel_interest",
          tagLabel: "Reel Interest",
          tagPriority: 2,
        }
      );
      setLikedLocal(true);
      if (typeof res?.count === "number") {
        setNeeshCount(res.count);
      } else {
        setNeeshCount((c) => c + 1);
      }
      toast.success(res?.alreadySubmitted ? "Interest already recorded!" : "Interest saved!");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save interest. Please try again.");
    } finally {
      setSubmittingInterest(false);
    }
  };

  const handleToggleFollow = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) {
      navigate("/login");
      return;
    }
    if (pitch.isSparkSpotlight) return;
    try {
      if (followingLocal) {
        await apiClient.delete(`/api/projects/${pitch.projectId}/follow`);
        setFollowingLocal(false);
      } else {
        await apiClient.post(`/api/projects/${pitch.projectId}/follow`, {});
        setFollowingLocal(true);
      }
    } catch {}
  };

  const handleToggleSave = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) {
      navigate("/login");
      return;
    }
    const targetType = pitch.isSparkSpotlight && pitch.sparkId === pitch.projectId ? "SPARK" : "SPOTLIGHT";
    try {
      if (savedLocal) {
        await apiClient.delete(`/api/bookmarks/${targetType}/${pitch.projectId}`);
        setSavedLocal(false);
      } else {
        await apiClient.post("/api/bookmarks", { targetType, targetId: pitch.projectId });
        setSavedLocal(true);
      }
    } catch {}
  };

  const handleRequestAccess = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (pitch.isSparkSpotlight) {
      navigate(`/spark/${pitch.projectId}`);
      return;
    }
    if (!user) {
      toast.info("Please sign in to ask for access.");
      sessionStorage.setItem("post_login_redirect", window.location.pathname + window.location.search);
      navigate("/login");
      return;
    }
    if (requestingAccess || accessStatus === "REQUESTED" || accessStatus === "ACCEPTED") {
      return;
    }
    setRequestingAccess(true);
    try {
      const res = await apiClient.post<{ accessStatus: "REQUESTED" | "ACCEPTED" }>(
        `/api/projects/${pitch.projectId}/request-access`,
        {}
      );
      const next = res?.accessStatus || "REQUESTED";
      setAccessStatus(next);
      toast.success(next === "ACCEPTED" ? "You already have access!" : "Access request sent to founder!");
    } catch (err: any) {
      toast.error(err?.message || "Failed to request access.");
    } finally {
      setRequestingAccess(false);
    }
  };

  return (
    <div className="relative w-full h-full flex items-center justify-center bg-white overflow-hidden select-none">
      {/* 1. Top Header with Frosted White & Aqua Splash accents */}
      <div className="absolute top-0 left-0 right-0 z-30 flex items-center justify-between px-4 py-3 bg-white/95 backdrop-blur-md border-b border-[#85CED1]/60 shadow-sm">
        <Link
          to="/spotlight"
          className="w-9 h-9 rounded-sm bg-[#85CED1]/20 hover:bg-[#85CED1]/35 text-[#0E7C86] border border-[#85CED1] flex items-center justify-center transition-all shrink-0 active:scale-95"
          title="Back to Spotlights"
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>

        <div className="text-center mx-auto px-2 min-w-0">
          <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#0E7C86]">
            {pitch.domain || "Spotlight Reel"}
          </div>
          <h2 className="text-slate-950 font-extrabold text-sm sm:text-base truncate max-w-[210px] sm:max-w-xs tracking-tight">
            {pitch.title}
          </h2>
        </div>

        {pitch.elevatorPitchUrl ? (
          <button
            id={`pitch-mute-${pitch.projectId}`}
            onClick={toggleMute}
            className="w-9 h-9 rounded-sm bg-[#85CED1]/20 hover:bg-[#85CED1]/35 text-[#0E7C86] border border-[#85CED1] flex items-center justify-center transition-all shrink-0 active:scale-95"
            title={muted ? "Unmute" : "Mute"}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        ) : (
          <div className="px-2.5 py-1 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] text-[10px] font-extrabold text-[#0E7C86] shrink-0">
            {pitch.elevatorPitchDuration ? `${pitch.elevatorPitchDuration}s` : "PITCH"}
          </div>
        )}
      </div>

      {/* 2. Reel Content: Full-screen Video OR Interactive Elevator Pitch Reel */}
      {pitch.elevatorPitchUrl ? (
        <div className="w-full h-full bg-slate-950 flex items-center justify-center pt-[60px] pb-[68px]">
          <video
            ref={videoRef}
            src={pitch.elevatorPitchUrl}
            poster={pitch.elevatorPitchThumbnail || undefined}
            muted={muted}
            autoPlay={isActive}
            preload="auto"
            loop
            playsInline
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onTimeUpdate={handleTimeUpdate}
            onClick={togglePlay}
            className="w-full h-full object-contain cursor-pointer"
          />
          {muted && isActive && (
            <button
              type="button"
              onClick={toggleMute}
              className="absolute bottom-20 left-4 z-30 inline-flex items-center gap-1.5 rounded-full bg-black/70 text-white px-3 py-1.5 text-xs font-semibold border border-white/20"
            >
              <VolumeX className="w-3.5 h-3.5" /> Tap for sound
            </button>
          )}
        </div>
      ) : (
        <div className="w-full h-full relative flex flex-col justify-center bg-gradient-to-b from-white via-[#F4FAFB] to-[#E8F6F7] px-6 pt-20 pb-24">
          <div
            className="absolute inset-0 opacity-[0.18] pointer-events-none"
            style={{
              backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
              backgroundSize: "48px 48px",
            }}
          />
          <div className="relative z-10 space-y-5 max-w-sm mx-auto pr-12">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-sm bg-[#85CED1]/25 border border-[#85CED1] text-[#0E7C86] text-[11px] font-extrabold uppercase tracking-widest">
              <Clapperboard className="w-3.5 h-3.5" />
              Elevator Pitch Spotlight
            </div>

            <h3 className="text-2xl sm:text-3xl font-black text-slate-950 leading-tight tracking-tight">
              {pitch.title}
            </h3>

            {pitch.oneLineSummary && (
              <div className="p-4 rounded-sm bg-white border-l-4 border-[#85CED1] shadow-sm border-y border-r border-slate-200">
                <p className="text-sm sm:text-base text-slate-800 font-semibold leading-relaxed italic">
                  "{pitch.oneLineSummary}"
                </p>
              </div>
            )}

            {pitch.traction && (
              <div className="p-3 rounded-sm bg-white/90 border border-[#85CED1]/60 text-xs">
                <span className="font-extrabold uppercase tracking-wider text-[#0E7C86] block mb-0.5">
                  Current Traction
                </span>
                <span className="text-slate-700 font-medium">{pitch.traction}</span>
              </div>
            )}

            {pitch.biggestUnknown && (
              <div className="p-3 rounded-sm bg-[#85CED1]/15 border border-[#85CED1] text-xs">
                <span className="font-extrabold uppercase tracking-wider text-[#0E7C86] block mb-0.5">
                  Founder Question for Pioneers
                </span>
                <span className="text-slate-800 font-medium">{pitch.biggestUnknown}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <Button
                onClick={onBlogOpen}
                className="flex-1 bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold rounded-sm py-3 text-xs shadow-sm transition-all"
              >
                <BookOpen className="w-4 h-4 mr-1.5" />
                Open Spotlight
              </Button>
              {pitch.isSparkSpotlight && (
                <Button
                  variant="outline"
                  onClick={() => navigate(`/spark/${pitch.projectId}`)}
                  className="border-[#85CED1] bg-white hover:bg-[#85CED1]/15 text-slate-900 font-bold rounded-sm py-3 text-xs"
                >
                  <MessageSquare className="w-4 h-4 mr-1.5 text-[#0E7C86]" />
                  Review Pitch
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Progress bar below header */}
      {pitch.elevatorPitchUrl && (
        <div className="absolute top-[61px] left-0 right-0 h-1 bg-slate-200 z-30">
          <div
            className="h-full bg-[#85CED1] transition-all duration-200"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      {/* Play/Pause center overlay button for video reels */}
      {isActive && pitch.elevatorPitchUrl && (
        <button
          onClick={togglePlay}
          className="absolute inset-0 w-full h-full flex items-center justify-center z-20 cursor-pointer bg-transparent border-0 p-0 focus:outline-none"
          aria-label={playing ? "Pause video" : "Play video"}
        >
          <div
            className={`w-16 h-16 rounded-full bg-white/95 text-[#0E7C86] backdrop-blur-md flex items-center justify-center border-2 border-[#85CED1] shadow-[0_0_25px_rgba(133,206,209,0.5)] transition-all duration-300 pointer-events-none ${
              centerIconVisible ? "opacity-100 scale-100" : "opacity-0 scale-90"
            }`}
          >
            {playing ? (
              <Play className="w-8 h-8 text-[#0E7C86] fill-[#85CED1] ml-1" />
            ) : (
              <Pause className="w-8 h-8 text-[#0E7C86] fill-[#85CED1]" />
            )}
          </div>
        </button>
      )}

      {/* 3. Right-Side Action Buttons */}
      <div className="absolute bottom-24 right-3 z-30 flex flex-col items-center gap-4">
        <button
          id={`pitch-interest-${pitch.projectId}`}
          onClick={handleInterest}
          disabled={submittingInterest}
          className="flex flex-col items-center gap-0.5 group cursor-pointer disabled:opacity-60"
          title={user ? "Express Interest" : "Sign in to express interest"}
        >
          <div
            className={`w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center border transition-all shadow-md group-hover:scale-110 active:scale-95 ${
              likedLocal
                ? "bg-[#85CED1] border-[#0E7C86] text-slate-950"
                : "bg-white/95 hover:bg-white border-[#85CED1] text-[#0E7C86]"
            }`}
          >
            {submittingInterest ? <Loader2 className="w-5 h-5 animate-spin" /> : <Flame className="w-5 h-5" />}
          </div>
          <span
            className={`text-[10px] font-extrabold ${
              pitch.elevatorPitchUrl ? "text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]" : "text-slate-700"
            }`}
          >
            {neeshCount}
          </span>
        </button>

        {!pitch.isSparkSpotlight && (
          <button
            id={`pitch-access-${pitch.projectId}`}
            onClick={handleRequestAccess}
            disabled={requestingAccess || accessStatus === "REQUESTED" || accessStatus === "ACCEPTED"}
            className="flex flex-col items-center gap-0.5 group cursor-pointer disabled:opacity-80"
            title="Ask Founder for Access"
          >
            <div
              className={`w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center border transition-all shadow-md group-hover:scale-110 active:scale-95 ${
                accessStatus === "ACCEPTED"
                  ? "bg-emerald-500 border-emerald-700 text-white"
                  : accessStatus === "REQUESTED"
                  ? "bg-[#85CED1] border-[#0E7C86] text-slate-950"
                  : "bg-white/95 hover:bg-white border-[#85CED1] text-[#0E7C86]"
              }`}
            >
              {requestingAccess ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : accessStatus === "ACCEPTED" ? (
                <Check className="w-5 h-5" />
              ) : (
                <KeyRound className="w-5 h-5" />
              )}
            </div>
            <span
              className={`text-[10px] font-extrabold ${
                pitch.elevatorPitchUrl ? "text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]" : "text-slate-700"
              }`}
            >
              {accessStatus === "ACCEPTED"
                ? "Approved"
                : accessStatus === "REQUESTED"
                ? "Requested"
                : accessStatus === "DECLINED"
                ? "Declined"
                : "Access"}
            </span>
          </button>
        )}

        {!pitch.isSparkSpotlight && (
          <button
            onClick={handleToggleFollow}
            className="flex flex-col items-center gap-0.5 group cursor-pointer"
            title={followingLocal ? "Following" : "Follow startup"}
          >
            <div
              className={`w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center border transition-all shadow-md group-hover:scale-110 active:scale-95 ${
                followingLocal
                  ? "bg-[#85CED1] border-[#0E7C86] text-slate-950"
                  : "bg-white/95 hover:bg-white border-[#85CED1] text-[#0E7C86]"
              }`}
            >
              <Heart className={`w-5 h-5 ${followingLocal ? "fill-slate-950" : ""}`} />
            </div>
            <span
              className={`text-[10px] font-extrabold ${
                pitch.elevatorPitchUrl ? "text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]" : "text-slate-700"
              }`}
            >
              {followingLocal ? "Following" : "Follow"}
            </span>
          </button>
        )}

        <button
          onClick={handleToggleSave}
          className="flex flex-col items-center gap-0.5 group cursor-pointer"
          title={savedLocal ? "Saved" : "Save"}
        >
          <div
            className={`w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center border transition-all shadow-md group-hover:scale-110 active:scale-95 ${
              savedLocal
                ? "bg-[#85CED1] border-[#0E7C86] text-slate-950"
                : "bg-white/95 hover:bg-white border-[#85CED1] text-[#0E7C86]"
            }`}
          >
            <Bookmark className={`w-5 h-5 ${savedLocal ? "fill-slate-950" : ""}`} />
          </div>
          <span
            className={`text-[10px] font-extrabold ${
              pitch.elevatorPitchUrl ? "text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]" : "text-slate-700"
            }`}
          >
            {savedLocal ? "Saved" : "Save"}
          </span>
        </button>

        <div className="flex flex-col items-center gap-0.5">
          <div className="w-9 h-9 rounded-full bg-white/95 backdrop-blur-md flex items-center justify-center border border-slate-200 shadow-md">
            <ReportButton targetType="REEL" targetId={pitch.projectId} />
          </div>
        </div>

        <button
          id={`pitch-share-${pitch.projectId}`}
          onClick={handleShare}
          className="flex flex-col items-center gap-0.5 group cursor-pointer"
          title="Share pitch"
        >
          <div className="w-11 h-11 rounded-full bg-white/95 hover:bg-white backdrop-blur-md flex items-center justify-center border border-[#85CED1] text-[#0E7C86] group-hover:scale-110 active:scale-95 transition-all shadow-md">
            <Share2 className="w-5 h-5" />
          </div>
          <span
            className={`text-[10px] font-extrabold ${
              pitch.elevatorPitchUrl ? "text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]" : "text-slate-700"
            }`}
          >
            {copied ? "Copied!" : "Share"}
          </span>
        </button>

        <button
          id={`pitch-blog-${pitch.projectId}`}
          onClick={(e) => {
            e.stopPropagation();
            onBlogOpen();
          }}
          className="flex flex-col items-center gap-0.5 group cursor-pointer"
          title="Open Spotlight"
        >
          <div className="w-11 h-11 rounded-full bg-white/95 hover:bg-white backdrop-blur-md flex items-center justify-center border border-[#85CED1] text-[#0E7C86] group-hover:scale-110 active:scale-95 transition-all shadow-md">
            <BookOpen className="w-5 h-5" />
          </div>
          <span
            className={`text-[10px] font-extrabold ${
              pitch.elevatorPitchUrl ? "text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]" : "text-slate-700"
            }`}
          >
            Spotlight
          </span>
        </button>
      </div>

      {/* 4. Frosted White & Aqua Splash Bottom Bar */}
      <div
        className="absolute bottom-0 left-0 right-0 z-30 flex items-center justify-between px-4 py-3 bg-white/95 backdrop-blur-xl border-t border-[#85CED1]/70 shadow-[0_-4px_20px_rgba(133,206,209,0.18)] cursor-pointer select-none transition-all hover:bg-white"
        onClick={() => setShowDetailsSheet(true)}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-[#85CED1] text-slate-950 font-black text-base flex items-center justify-center border-2 border-white shadow-sm shrink-0 overflow-hidden">
            {pitch.authorProfileImageUrl ? (
              <img
                src={pitch.authorProfileImageUrl}
                alt={pitch.authorName}
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = "none";
                }}
              />
            ) : (
              <span>{pitch.authorName?.[0]?.toUpperCase() || "?"}</span>
            )}
          </div>
          <div className="text-left min-w-0">
            {pitch.authorId ? (
              <Link
                to={`/founder/${pitch.authorId}`}
                onClick={(e) => e.stopPropagation()}
                className="text-slate-950 hover:text-[#0E7C86] hover:underline font-extrabold text-sm leading-tight truncate max-w-[140px] sm:max-w-[180px] block"
              >
                {pitch.authorName}
              </Link>
            ) : (
              <p className="text-slate-950 font-extrabold text-sm leading-tight truncate max-w-[140px] sm:max-w-[180px]">
                {pitch.authorName}
              </p>
            )}
            <p className="text-[#0E7C86] text-xs font-bold mt-0.5">Founder</p>
          </div>
        </div>

        <div className="flex flex-col items-center gap-1">
          <div className="w-12 h-1.5 rounded-full bg-[#85CED1]" />
          <span className="text-[9px] text-[#0E7C86] font-extrabold tracking-wider uppercase flex items-center gap-0.5">
            <ChevronUp className="w-3 h-3 inline" /> Tap for details
          </span>
        </div>

        <div className="w-14" />
      </div>

      {/* Expandable Details Drawer (White & Aqua Splash Theme) */}
      {showDetailsSheet && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div
            className="absolute inset-0 bg-slate-950/40 backdrop-blur-sm"
            onClick={() => setShowDetailsSheet(false)}
          />

          <div className="relative w-full max-w-lg mx-auto bg-white text-slate-950 border-t-2 border-[#85CED1] rounded-t-sm p-6 space-y-4 shadow-2xl z-10 max-h-[80vh] overflow-y-auto animate-in slide-in-from-bottom duration-300">
            <div className="w-12 h-1.5 rounded-full bg-[#85CED1]/60 mx-auto -mt-2 mb-1" />
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#85CED1] text-slate-950 font-extrabold text-sm flex items-center justify-center shadow-sm">
                  {pitch.authorName?.[0]?.toUpperCase() || "?"}
                </div>
                <div>
                  <p className="text-slate-950 text-sm font-extrabold leading-none">{pitch.authorName}</p>
                  <p className="text-[#0E7C86] text-xs font-semibold mt-1">Founder · {pitch.domain || "Startup"}</p>
                </div>
              </div>
              <button
                onClick={() => setShowDetailsSheet(false)}
                className="w-8 h-8 rounded-sm bg-[#85CED1]/20 hover:bg-[#85CED1]/40 text-[#0E7C86] flex items-center justify-center transition-colors border border-[#85CED1]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <h2 className="text-xl font-black text-slate-950 tracking-tight">{pitch.title}</h2>
              {pitch.oneLineSummary && (
                <p className="text-sm text-slate-700 font-medium leading-relaxed bg-[#85CED1]/15 p-3.5 rounded-sm border border-[#85CED1]/60">
                  {pitch.oneLineSummary}
                </p>
              )}
            </div>

            <div className="pt-2">
              <Button
                onClick={() => {
                  setShowDetailsSheet(false);
                  onBlogOpen();
                }}
                className="w-full h-12 bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold rounded-sm text-base shadow-sm flex items-center justify-center gap-2 transition-all"
              >
                <BookOpen className="w-5 h-5" />
                <span>Open Spotlight</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ─── Spotlight Slide Panel ───────────────────────────────────────────────────

const BlogPanel = ({
  pitch,
  onClose,
}: {
  pitch: PitchFeedItem;
  onClose: () => void;
}) => {
  const navigate = useNavigate();

  if (pitch.isSparkSpotlight) {
    return (
      <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/35">
        <div className="hidden sm:block flex-1 cursor-pointer" onClick={onClose} title="Back to pitch" />
        <div className="w-full sm:max-w-2xl bg-white h-full overflow-y-auto overflow-x-hidden sm:rounded-l-sm border-l border-[#85CED1] shadow-2xl flex flex-col">
          <div className="sticky top-0 bg-white/95 backdrop-blur z-10 flex items-center gap-3 px-4 py-3 border-b border-[#85CED1]/50">
            <button onClick={onClose} className="p-2 rounded-sm bg-[#85CED1]/20 hover:bg-[#85CED1]/40 text-[#0E7C86] transition-colors">
              <ArrowRight className="w-4 h-4 rotate-180" />
            </button>
            <span className="text-sm font-bold text-slate-700">Back to Pitch Reel</span>
            <div className="ml-auto flex items-center gap-1.5 text-xs text-[#0E7C86] font-extrabold">
              <Clapperboard className="w-3.5 h-3.5" />
              Spotlight Summary
            </div>
          </div>

          <div className="p-6 space-y-5">
            <span className="inline-block px-3 py-1 rounded-sm bg-[#85CED1]/20 border border-[#85CED1] text-[#0E7C86] text-xs font-extrabold uppercase tracking-wider">
              {pitch.domain || "Spotlight"}
            </span>
            <h2 className="text-2xl font-extrabold text-slate-950">{pitch.title}</h2>
            <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 p-4 rounded-sm border border-slate-200">
              {pitch.oneLineSummary}
            </p>
            {pitch.traction && (
              <div className="p-4 rounded-sm bg-white border border-[#85CED1]/60">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#0E7C86] mb-1">Traction</div>
                <p className="text-sm text-slate-700">{pitch.traction}</p>
              </div>
            )}
            {pitch.biggestUnknown && (
              <div className="p-4 rounded-sm bg-[#85CED1]/15 border border-[#85CED1]">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#0E7C86] mb-1">
                  Critical Question for Pioneers
                </div>
                <p className="text-sm text-slate-800 font-medium">{pitch.biggestUnknown}</p>
              </div>
            )}

            <div className="pt-2 flex flex-col gap-3">
              <Button
                onClick={() => navigate(`/spark/${pitch.projectId}`)}
                className="w-full bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 font-extrabold rounded-sm py-3"
              >
                Open Full Spotlight & Review Thread <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/35">
      <div
        className="hidden sm:block flex-1 cursor-pointer"
        onClick={onClose}
        title="Back to pitch"
      />
      <div className="w-full sm:max-w-2xl bg-white h-full overflow-y-auto overflow-x-hidden sm:rounded-l-sm border-l border-[#85CED1] shadow-2xl">
        <div className="sticky top-0 bg-white/95 backdrop-blur z-10 flex items-center gap-3 px-4 py-3 border-b border-[#85CED1]/50">
          <button
            onClick={onClose}
            className="p-2 rounded-sm bg-[#85CED1]/20 hover:bg-[#85CED1]/40 text-[#0E7C86] transition-colors"
          >
            <ArrowRight className="w-4 h-4 rotate-180" />
          </button>
          <span className="text-sm font-bold text-slate-700">Back to Pitch Reel</span>
          <div className="ml-auto flex items-center gap-1.5 text-xs text-[#0E7C86] font-extrabold">
            <Clapperboard className="w-3.5 h-3.5" />
            Neesh Spotlight
          </div>
        </div>
        <BlogPreview publicId={pitch.projectId} defaultView="blog" />
      </div>
    </div>
  );
};

// ─── Main Spotlight Reels Page ───────────────────────────────────────────────

const PitchFeed = () => {
  const { pitches, loading, isWakingServer, error, hasMore, loadMore, refresh } = usePitches();

  const [currentIndex, setCurrentIndex] = useState(0);
  const [activeSpotlightPitch, setActiveSpotlightPitch] = useState<PitchFeedItem | null>(null);
  const [touchStartY, setTouchStartY] = useState<number | null>(null);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const lastWheelAtRef = useRef<number>(0);

  useEffect(() => {
    document.title = "Spotlight Elevator Pitches — Scrollable Reels | Neesh";
    refresh();
  }, []);

  useEffect(() => {
    if (currentIndex >= pitches.length - 3 && hasMore && !loading) {
      loadMore();
    }
  }, [currentIndex, pitches.length, hasMore, loading]);

  const goNext = useCallback(() => {
    setCurrentIndex((i) => Math.min(i + 1, pitches.length - 1));
    setActiveSpotlightPitch(null);
  }, [pitches.length]);

  const goPrev = useCallback(() => {
    setCurrentIndex((i) => Math.max(i - 1, 0));
    setActiveSpotlightPitch(null);
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "ArrowRight") goNext();
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") goPrev();
      if (e.key === "Escape") setActiveSpotlightPitch(null);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [goNext, goPrev]);

  // Touch swipe
  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartY(e.touches[0].clientY);
    setTouchStartX(e.touches[0].clientX);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartY === null || touchStartX === null) return;
    const dy = touchStartY - e.changedTouches[0].clientY;
    const dx = touchStartX - e.changedTouches[0].clientX;

    if (Math.abs(dx) > Math.abs(dy)) {
      if (dx > 50 && pitches[currentIndex]) {
        setActiveSpotlightPitch(pitches[currentIndex]);
      } else if (dx < -50) {
        setActiveSpotlightPitch(null);
      }
    } else {
      if (dy > 50) goNext();
      if (dy < -50) goPrev();
    }
    setTouchStartY(null);
    setTouchStartX(null);
  };

  // Debounced wheel scroll so 1 scroll gesture advances 1 pitch smoothly
  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      if (activeSpotlightPitch) return;
      const now = Date.now();
      if (now - lastWheelAtRef.current < 420) return;

      if (e.deltaY > 30) {
        lastWheelAtRef.current = now;
        goNext();
      } else if (e.deltaY < -30) {
        lastWheelAtRef.current = now;
        goPrev();
      }
    },
    [goNext, goPrev, activeSpotlightPitch]
  );

  if (loading && pitches.length === 0) {
    return (
      <div className="fixed inset-0 bg-white flex items-center justify-center">
        <div
          className="fixed inset-0 opacity-[0.14] pointer-events-none"
          style={{
            backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
            backgroundSize: "60px 60px",
          }}
        />
        <div className="relative z-10 text-center space-y-4">
          <div className="w-16 h-16 rounded-sm bg-[#85CED1]/25 border border-[#85CED1] flex items-center justify-center mx-auto shadow-sm">
            <Clapperboard className="w-8 h-8 text-[#0E7C86]" />
          </div>
          <Loader2 className="w-8 h-8 text-[#0E7C86] animate-spin mx-auto" />
          <p className="text-slate-600 text-sm font-semibold">
            {isWakingServer ? "Waking up server, retrying..." : "Loading elevator pitch reels..."}
          </p>
        </div>
      </div>
    );
  }

  if (!loading && error && pitches.length === 0) {
    return (
      <div className="fixed inset-0 bg-white flex items-center justify-center">
        <div
          className="fixed inset-0 opacity-[0.14] pointer-events-none"
          style={{
            backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
            backgroundSize: "60px 60px",
          }}
        />
        <div className="relative z-10 text-center space-y-4 max-w-sm px-6">
          <div className="w-16 h-16 rounded-sm bg-amber-100 border border-amber-300 flex items-center justify-center mx-auto">
            <Clapperboard className="w-8 h-8 text-amber-700" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-950">Server Still Waking Up</h2>
          <p className="text-slate-600 text-sm font-medium">{error}</p>
          <Button
            onClick={() => refresh()}
            className="inline-flex items-center gap-2 bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 px-6 py-3 rounded-sm font-extrabold transition-colors"
          >
            Try again
          </Button>
        </div>
      </div>
    );
  }

  if (!loading && pitches.length === 0) {
    return (
      <div className="fixed inset-0 bg-white flex items-center justify-center">
        <div
          className="fixed inset-0 opacity-[0.14] pointer-events-none"
          style={{
            backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
            backgroundSize: "60px 60px",
          }}
        />
        <div className="relative z-10 text-center space-y-4 max-w-sm px-6">
          <div className="w-16 h-16 rounded-sm bg-[#85CED1]/25 border border-[#85CED1] flex items-center justify-center mx-auto">
            <Clapperboard className="w-8 h-8 text-[#0E7C86]" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-950">No Elevator Pitches Yet</h2>
          <p className="text-slate-600 text-sm font-medium">
            No elevator pitches are live in Pitch Reels yet. Browse Spotlights or post a Spark to launch yours!
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/spotlight"
              className="inline-flex items-center gap-2 border border-[#85CED1] bg-white hover:bg-[#85CED1]/15 text-slate-900 px-5 py-3 rounded-sm font-bold text-xs transition-colors"
            >
              Browse Spotlights
            </Link>
            <Link
              to="/onboarding/founder"
              className="inline-flex items-center gap-2 bg-[#85CED1] hover:bg-[#6EC0C4] text-slate-950 px-5 py-3 rounded-sm font-extrabold text-xs transition-colors"
            >
              <Sparkles className="w-4 h-4" /> Post Your Spark
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const currentPitch = pitches[currentIndex];
  const nextPitch = pitches[currentIndex + 1];

  return (
    <div
      className="fixed inset-0 bg-slate-50 overflow-hidden select-none flex items-center justify-center"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onWheel={handleWheel}
    >
      {/* Preload next video reel early */}
      {nextPitch?.elevatorPitchUrl && (
        <video
          key={`preload-${nextPitch.projectId}`}
          src={nextPitch.elevatorPitchUrl}
          preload="auto"
          muted
          playsInline
          className="hidden"
          aria-hidden="true"
        />
      )}
      {/* Background Aqua Splash Grid */}
      <div
        className="absolute inset-0 opacity-[0.16] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#85CED1 1px, transparent 1px), linear-gradient(90deg, #85CED1 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />
      <div className="absolute top-1/3 left-1/4 w-[480px] h-[480px] bg-[#85CED1]/25 blur-[140px] pointer-events-none" />

      {/* Centered 9:16 Reels Viewport */}
      <div className="relative z-10 w-full h-full sm:max-w-[440px] sm:h-[calc(100vh-2.5rem)] sm:rounded-sm sm:border sm:border-[#85CED1] sm:shadow-[0_18px_50px_rgba(133,206,209,0.3)] overflow-hidden bg-white">
        {currentPitch && (
          <PitchCard
            key={currentPitch.projectId}
            pitch={currentPitch}
            isActive={!activeSpotlightPitch}
            onBlogOpen={() => setActiveSpotlightPitch(currentPitch)}
          />
        )}
      </div>

      {/* Responsive full-width / desktop wide slide-over Spotlight panel */}
      {activeSpotlightPitch && (
        <BlogPanel
          pitch={activeSpotlightPitch}
          onClose={() => setActiveSpotlightPitch(null)}
        />
      )}

      {/* Desktop Right-Side Reel Scroll Controls & Counter */}
      {!activeSpotlightPitch && (
        <div className="hidden sm:flex flex-col items-center gap-3 ml-6 z-20">
          <div className="bg-white border border-[#85CED1] text-[#0E7C86] text-xs font-extrabold px-3 py-1.5 rounded-sm shadow-sm">
            {currentIndex + 1} / {pitches.length}{hasMore ? "+" : ""}
          </div>

          <button
            id="pitch-prev"
            onClick={goPrev}
            disabled={currentIndex === 0}
            className="w-11 h-11 rounded-sm bg-white border border-[#85CED1] hover:bg-[#85CED1]/20 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center text-[#0E7C86] shadow-sm transition-all"
            title="Previous Pitch (↑)"
          >
            <ChevronUp className="w-6 h-6" />
          </button>

          <button
            id="pitch-next"
            onClick={goNext}
            disabled={currentIndex >= pitches.length - 1}
            className="w-11 h-11 rounded-sm bg-[#85CED1] hover:bg-[#6EC0C4] disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center text-slate-950 shadow-sm transition-all"
            title="Next Pitch (↓)"
          >
            <ChevronDown className="w-6 h-6" />
          </button>

          <span className="text-[11px] text-slate-500 font-semibold text-center max-w-[90px] leading-tight mt-1">
            Scroll or use ↑ ↓ keys
          </span>
        </div>
      )}

      {/* Loading indicator for next batch */}
      {loading && pitches.length > 0 && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30">
          <Loader2 className="w-6 h-6 text-[#0E7C86] animate-spin" />
        </div>
      )}
    </div>
  );
};

export default PitchFeed;
