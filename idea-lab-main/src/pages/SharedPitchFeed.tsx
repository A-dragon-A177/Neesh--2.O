import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Volume2, VolumeX, Share2, BookOpen, ArrowRight, X, Loader2, Play, Pause,
  Clapperboard, ChevronDown, ChevronUp, Sparkles, ArrowLeft, Flame
} from "lucide-react";
import { usePitches, type PitchFeedItem } from "@/hooks/usePitches";
import { NeeshLogo } from "@/components/NeeshLogo";
import BlogPreview from "./BlogPreview";
import { toast } from "sonner";
import apiClient from "@/lib/api";

/* ═══════════════════════════════════════════════════════════════
   Types
   ═══════════════════════════════════════════════════════════════ */

interface SharedProject {
  title: string;
  slug: string;
  oneLineSummary: string | null;
  introduction: string | null;
  description: string | null;
  elevatorPitchUrl: string | null;
  elevatorPitchThumbnail: string | null;
  elevatorPitchDuration: number | null;
  coverImageUrl?: string | null;
}

/** Unified card model for the feed (either the shared project or a pitch from the engine) */
interface FeedCard {
  projectId: string;
  title: string;
  hook: string;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  coverImageUrl: string | null;
  authorName: string;
  slug: string;
}

interface SharedPitchFeedProps {
  projectId: string;
}

/* ═══════════════════════════════════════════════════════════════
   Video Player Card — handles letterboxing, play/pause, mute
   ═══════════════════════════════════════════════════════════════ */

const VideoPlayer = ({
  videoUrl,
  thumbnailUrl,
  coverImageUrl,
  title,
  isActive,
}: {
  videoUrl: string | null;
  thumbnailUrl: string | null;
  coverImageUrl: string | null;
  title: string;
  isActive: boolean;
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [videoError, setVideoError] = useState(false);
  const [videoLoaded, setVideoLoaded] = useState(false);
  const [centerIconVisible, setCenterIconVisible] = useState(false);
  const hideIconTimerRef = useRef<NodeJS.Timeout | null>(null);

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

  // Auto-play when this card becomes active, pause when not
  useEffect(() => {
    if (!videoRef.current || !videoUrl) return;
    try {
      videoRef.current.playbackRate = 1.0;
      videoRef.current.defaultPlaybackRate = 1.0;
    } catch {}
    if (isActive) {
      const playPromise = videoRef.current.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => setPlaying(true))
          .catch(() => {
            // Autoplay blocked — try muted
            if (videoRef.current) {
              videoRef.current.muted = true;
              setMuted(true);
              videoRef.current.play().then(() => setPlaying(true)).catch(() => {});
            }
          });
      }
    } else {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
      setPlaying(false);
      setProgress(0);
    }
  }, [isActive, videoUrl]);

  const togglePlay = (e?: React.MouseEvent | React.TouchEvent) => {
    e?.stopPropagation();
    if (!videoRef.current) return;
    showCenterIconTemporarily();
    if (videoRef.current.paused) {
      // User gesture -> unmute so audio is heard clearly
      videoRef.current.muted = false;
      setMuted(false);
      videoRef.current.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      videoRef.current.pause();
      setPlaying(false);
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (videoRef.current) {
      const nextMuted = !muted;
      videoRef.current.muted = nextMuted;
      setMuted(nextMuted);
      if (!nextMuted && videoRef.current.paused) {
        videoRef.current.play().then(() => setPlaying(true)).catch(() => {});
      }
    }
  };

  const handleTimeUpdate = () => {
    if (!videoRef.current) return;
    const pct = (videoRef.current.currentTime / videoRef.current.duration) * 100;
    setProgress(isNaN(pct) ? 0 : pct);
  };

  // ── No video uploaded ──────────────────────────────────────────
  if (!videoUrl || videoError) {
    return (
      <div className="relative w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-50 to-blue-50/40">
        {/* Decorative blobs */}
        <div className="absolute top-0 left-0 w-72 h-72 bg-[#09daed]/10 rounded-full blur-3xl -translate-x-1/2 -translate-y-1/2 pointer-events-none" />
        <div className="absolute bottom-0 right-0 w-72 h-72 bg-[#6366f1]/10 rounded-full blur-3xl translate-x-1/2 translate-y-1/2 pointer-events-none" />

        <div className="relative z-10 flex flex-col items-center gap-5 px-8 text-center">
          <div className="w-24 h-24 rounded-3xl bg-white/80 backdrop-blur-xl flex items-center justify-center border border-white/60 shadow-lg shadow-[#6366f1]/10">
            <Clapperboard className="w-12 h-12 text-[#6366f1]/70" />
          </div>
          <div className="space-y-2">
            <p className="text-slate-700 font-bold text-lg">No Elevator Pitch Yet</p>
            <p className="text-slate-500 text-sm max-w-[240px] leading-relaxed">
              The founder hasn't uploaded a pitch video for this project.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ── Video player ───────────────────────────────────────────────
  return (
    <div className="relative w-full h-full bg-black flex items-center justify-center overflow-hidden group">
      {/* Loading shimmer */}
      {!videoLoaded && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-900/20">
          <div className="w-14 h-14 rounded-full border-4 border-white/20 border-t-[#09daed] animate-spin" />
        </div>
      )}

      {/* The actual video */}
      <video
        ref={videoRef}
        src={videoUrl}
        poster={thumbnailUrl || undefined}
        muted={muted}
        loop
        playsInline
        preload="metadata"
        onTimeUpdate={handleTimeUpdate}
        onCanPlay={() => setVideoLoaded(true)}
        onError={() => setVideoError(true)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="w-full h-full object-contain"
      />

      {/* Gradient overlay for controls */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

      {/* Centre play/pause button — tap anywhere on pitch to toggle, icon disappears after 2 seconds */}
      <button
        onClick={togglePlay}
        className="absolute inset-0 w-full h-full flex items-center justify-center z-20 cursor-pointer bg-transparent border-0 p-0 focus:outline-none"
        aria-label={playing ? "Pause video" : "Play video"}
      >
        <div
          className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/95 text-cyan-600 backdrop-blur-md flex items-center justify-center border-2 border-cyan-400/80 shadow-[0_0_25px_rgba(9,218,237,0.4)] transition-all duration-300 pointer-events-none ${
            centerIconVisible ? "opacity-100 scale-100" : "opacity-0 scale-90"
          }`}
        >
          {playing
            ? <Play className="w-8 h-8 text-cyan-600 fill-cyan-500 ml-1" />
            : <Pause className="w-8 h-8 text-cyan-600 fill-cyan-500" />
          }
        </div>
      </button>

      {/* Top-right controls */}
      <div className="absolute top-4 right-4 z-30 flex items-center gap-2">
        {/* Mute toggle */}
        <button
          onClick={toggleMute}
          className="w-10 h-10 rounded-full bg-white/90 hover:bg-white text-cyan-700 backdrop-blur-md flex items-center justify-center transition-colors shadow-md border border-cyan-200"
        >
          {muted ? <VolumeX className="w-5 h-5 text-cyan-700" /> : <Volume2 className="w-5 h-5 text-cyan-700" />}
        </button>
      </div>

      {/* Progress bar */}
      <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-cyan-950/20 z-30">
        <div
          className="h-full bg-gradient-to-r from-cyan-400 via-sky-500 to-blue-600 transition-all duration-200 shadow-[0_0_8px_rgba(9,218,237,0.7)]"
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
};


/* ═══════════════════════════════════════════════════════════════
   Spotlight Panel — side panel with blog + chatbot
   ═══════════════════════════════════════════════════════════════ */

const SpotlightPanel = ({
  projectId,
  isOpen,
  onClose,
}: {
  projectId: string;
  isOpen: boolean;
  onClose: () => void;
}) => {
  // Prevent body scroll when open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [isOpen]);

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-40 bg-black/40 spatial-spotlight-backdrop ${isOpen ? "open" : ""}`}
        onClick={onClose}
      />

      {/* Panel */}
      <div
        className={`fixed top-4 right-4 bottom-4 z-50 w-[calc(100%-2rem)] md:w-[75vw] lg:w-[60vw] xl:w-[50vw] bg-white/80 dark:bg-slate-950/80 backdrop-blur-3xl border border-white/80 dark:border-slate-800/60 rounded-[2.5rem] shadow-[0_24px_64px_rgba(99,102,241,0.2)] overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
          isOpen ? "translate-x-0 scale-100 opacity-100" : "translate-x-[110%] scale-95 opacity-0"
        }`}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center gap-3 px-8 py-5 border-b border-white/20 dark:border-slate-800/40 bg-white/40 dark:bg-slate-950/40 backdrop-blur-xl">
          <button
            onClick={onClose}
            className="p-2.5 rounded-full bg-slate-100/50 hover:bg-slate-100 dark:bg-slate-900/50 dark:hover:bg-slate-900 transition-all hover:scale-105"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="flex-1 pl-2">
            <span className="text-base font-bold text-slate-800 dark:text-slate-100 tracking-tight">Project Spotlight</span>
            <span className="text-xs text-slate-500 dark:text-slate-400 block mt-0.5">Full blog & interactive feedback</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-[#09daed] font-semibold bg-cyan-500/10 px-3 py-1.5 rounded-full border border-cyan-500/20">
            <Sparkles className="w-3.5 h-3.5 animate-pulse" />
            Neesh AI
          </div>
        </div>

        {/* Blog content */}
        <div className="overflow-y-auto h-[calc(100%-76px)] scrollbar-thin scrollbar-thumb-slate-200/80 dark:scrollbar-thumb-slate-800/80">
          <BlogPreview publicId={projectId} defaultView="blog" />
        </div>
      </div>
    </>
  );
};

const useIsMobile = () => {
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768);
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);
  return isMobile;
};

/* ═══════════════════════════════════════════════════════════════
   Pitch Card — Desktop (split) and Mobile (fullscreen)
   ═══════════════════════════════════════════════════════════════ */

const PitchCard = ({
  card,
  isActive,
  onSpotlightOpen,
}: {
  card: FeedCard;
  isActive: boolean;
  onSpotlightOpen: () => void;
}) => {
  const isMobile = useIsMobile();
  const [copied, setCopied] = useState(false);
  const [neeshCount, setNeeshCount] = useState<number>(0);
  const [showDetailsSheet, setShowDetailsSheet] = useState(false);
  const publicUrl = `${window.location.origin}/p/${card.slug ? `${card.slug}-` : ""}${card.projectId}`;

  useEffect(() => {
    let isMounted = true;
    apiClient.get<{ count: number }>(`/api/public/projects/${card.projectId}/interest-count`, { skipAuth: true })
      .then(res => {
        if (isMounted && res && typeof res.count === 'number') {
          setNeeshCount(res.count);
        }
      })
      .catch(() => {});
    return () => { isMounted = false; };
  }, [card.projectId]);

  useEffect(() => {
    if (isActive) {
      const viewKey = `viewed_pitch_${card.projectId}`;
      if (!sessionStorage.getItem(viewKey)) {
        sessionStorage.setItem(viewKey, "true");
        apiClient.post(`/api/public/projects/${card.projectId}/record-pitch-view`, {}, { skipAuth: true }).catch(() => {});
      }
    }
  }, [isActive, card.projectId]);

  const handleShare = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    await navigator.clipboard.writeText(publicUrl);
    setCopied(true);
    toast.success("Link copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="spatial-snap-card w-full h-[100dvh] flex items-center justify-center p-0 md:pt-20 md:pb-8 md:px-8 lg:px-12 xl:px-16">
      
      {/* ─── Mobile View (Full Screen Reels Layout) ─── */}
      <div className="w-full h-full relative block md:hidden bg-black overflow-hidden select-none">
        {/* 1. Top Header with Frosted White background & Blue/Cyan accents */}
        <div className="absolute top-0 left-0 right-0 z-30 flex items-center justify-between px-4 py-3 bg-white/90 backdrop-blur-md border-b border-cyan-200/80 shadow-sm">
          {/* Left: Back button (White/Cyan theme) */}
          <Link
            to="/space"
            className="w-9 h-9 rounded-full bg-cyan-50 hover:bg-cyan-100 text-cyan-700 border border-cyan-200 flex items-center justify-center transition-all shadow-sm shrink-0 active:scale-95"
            title="Back to Space"
          >
            <ArrowLeft className="w-4.5 h-4.5 text-cyan-700" />
          </Link>

          {/* Center: Title */}
          <h2 className="text-slate-900 font-extrabold text-base sm:text-lg truncate max-w-[200px] sm:max-w-xs text-center mx-auto px-2 tracking-tight">
            {card.title}
          </h2>

          <div className="w-9 h-9 opacity-0" />
        </div>

        {/* 2. Full-screen Elevator Pitch Video */}
        <div className="w-full h-full">
          <VideoPlayer
            videoUrl={card.videoUrl}
            thumbnailUrl={card.thumbnailUrl}
            coverImageUrl={card.coverImageUrl}
            title={card.title}
            isActive={isActive && isMobile && !showDetailsSheet}
          />
        </div>

        {/* 3. Action Buttons on Right with White & Cyan Glassmorphism */}
        <div className="absolute bottom-20 right-3 z-30 flex flex-col items-center gap-4">
          {/* Flame Emoji Button */}
          <button
            onClick={(e) => { e.stopPropagation(); onSpotlightOpen(); }}
            className="flex flex-col items-center gap-0.5 group cursor-pointer"
            title="Express Interest"
          >
            <div className="w-11 h-11 rounded-full bg-white/95 hover:bg-white backdrop-blur-md flex items-center justify-center border border-cyan-200 text-cyan-700 group-hover:border-cyan-400 group-hover:scale-110 active:scale-95 transition-all shadow-lg shadow-cyan-950/15">
              <span className="text-xl">🔥</span>
            </div>
            <span className="text-white text-[10px] font-black drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">{neeshCount}</span>
          </button>

          {/* Share Button */}
          <button
            onClick={handleShare}
            className="flex flex-col items-center gap-0.5 group cursor-pointer"
            title="Share pitch"
          >
            <div className="w-11 h-11 rounded-full bg-white/95 hover:bg-white backdrop-blur-md flex items-center justify-center border border-cyan-200 text-cyan-700 group-hover:border-cyan-400 group-hover:scale-110 active:scale-95 transition-all shadow-lg shadow-cyan-950/15">
              <Share2 className="w-5 h-5 text-cyan-600 group-hover:text-blue-600 transition-colors" />
            </div>
            <span className="text-white text-[10px] font-extrabold drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">{copied ? "Copied!" : "Share"}</span>
          </button>

          {/* Open Spotlight Button */}
          <button
            onClick={(e) => { e.stopPropagation(); onSpotlightOpen(); }}
            className="flex flex-col items-center gap-0.5 group cursor-pointer"
            title="Open Spotlight"
          >
            <div className="w-11 h-11 rounded-full bg-white/95 hover:bg-white backdrop-blur-md flex items-center justify-center border border-cyan-200 text-cyan-700 group-hover:border-cyan-400 group-hover:scale-110 active:scale-95 transition-all shadow-lg shadow-cyan-950/15">
              <BookOpen className="w-5 h-5 text-cyan-600 group-hover:text-blue-600 transition-colors" />
            </div>
            <span className="text-white text-[10px] font-extrabold drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">Spotlight</span>
          </button>
        </div>

        {/* 4. Frosted White & Blue Bottom Bar */}
        <div
          className="absolute bottom-0 left-0 right-0 z-30 flex items-center justify-between px-4 py-3 sm:py-3.5 bg-white/90 backdrop-blur-xl border-t border-cyan-200/80 shadow-[0_-4px_24px_rgba(9,218,237,0.15)] cursor-pointer select-none transition-all hover:bg-white/95"
          onClick={() => setShowDetailsSheet(true)}
        >
          {/* Founder Profile Avatar + Name */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-cyan-500 via-sky-500 to-blue-600 text-white font-black text-base flex items-center justify-center border-2 border-white shadow-md shadow-cyan-500/20 shrink-0 aspect-square overflow-hidden">
              {card.authorName?.[0]?.toUpperCase() || "N"}
            </div>
            <div className="text-left min-w-0">
              <p className="text-slate-900 font-extrabold text-sm sm:text-base leading-tight truncate max-w-[130px] sm:max-w-[170px]">{card.authorName}</p>
              <p className="text-cyan-600 text-xs font-bold mt-0.5">Founder</p>
            </div>
          </div>

          {/* Cyan Handle Line in Center */}
          <div className="flex flex-col items-center gap-1">
            <div className="w-12 h-1.5 rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 shadow-[0_0_12px_rgba(9,218,237,0.6)] animate-pulse" />
            <span className="text-[9px] text-cyan-700 font-extrabold tracking-wider uppercase flex items-center gap-0.5">
              <ChevronUp className="w-3 h-3 text-cyan-600 inline" /> Tap for details
            </span>
          </div>

          {/* Placeholder for symmetry */}
          <div className="w-20" />
        </div>

        {/* Expandable Project Details Drawer (White & Blue Theme) */}
        {showDetailsSheet && (
          <div className="fixed inset-0 z-50 flex items-end justify-center">
            <div
              className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm"
              onClick={() => setShowDetailsSheet(false)}
            />
            <div className="relative w-full max-w-lg mx-auto bg-white text-slate-900 border-t-2 border-cyan-400/60 rounded-t-3xl p-6 space-y-4 shadow-2xl shadow-cyan-950/20 z-10 max-h-[80vh] overflow-y-auto animate-in slide-in-from-bottom duration-300">
              <div className="w-12 h-1.5 rounded-full bg-slate-200 mx-auto -mt-2 mb-1" />
              <div className="flex items-center justify-between border-b border-cyan-100 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-cyan-500 via-sky-500 to-blue-600 text-white font-extrabold text-sm flex items-center justify-center shadow-md shadow-cyan-500/20">
                    {card.authorName?.[0]?.toUpperCase() || "N"}
                  </div>
                  <div>
                    <p className="text-slate-900 text-sm font-extrabold leading-none">{card.authorName}</p>
                    <p className="text-cyan-600 text-xs font-semibold mt-1">Founder</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowDetailsSheet(false)}
                  className="w-8 h-8 rounded-full bg-cyan-50 hover:bg-cyan-100 text-cyan-700 flex items-center justify-center transition-colors border border-cyan-200 active:scale-95"
                >
                  <X className="w-4 h-4 text-cyan-700" />
                </button>
              </div>

              <div className="space-y-2">
                <h2 className="text-xl font-black text-slate-900 tracking-tight">{card.title}</h2>
                {card.hook && (
                  <p className="text-sm text-slate-600 font-medium leading-relaxed bg-cyan-50/50 p-3.5 rounded-xl border border-cyan-100/60">
                    {card.hook}
                  </p>
                )}
              </div>

              <div className="pt-2">
                <button
                  onClick={() => {
                    setShowDetailsSheet(false);
                    onSpotlightOpen();
                  }}
                  className="w-full h-12 bg-gradient-to-r from-cyan-500 via-sky-500 to-blue-600 hover:from-cyan-600 hover:to-blue-700 text-white font-extrabold rounded-2xl text-base shadow-lg shadow-cyan-500/25 flex items-center justify-center gap-2 transition-all"
                >
                  <BookOpen className="w-5 h-5 text-white" />
                  <span>Open Spotlight</span>
                  <ArrowRight className="w-4 h-4 text-white" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ─── Desktop View (Split Liquid Glass Tab) ─── */}
      <div className="w-full h-full max-w-7xl mx-auto rounded-[2rem] md:rounded-[3rem] overflow-hidden bg-white/60 backdrop-blur-2xl border border-white shadow-[0_8px_32px_rgba(99,102,241,0.12)] hidden md:flex flex-col md:flex-row relative">
        
        {/* Left: Video */}
        <div className="relative w-full md:w-3/5 lg:w-2/3 h-[50%] md:h-full bg-slate-50/50 border-b md:border-b-0 md:border-r border-white/40">
          <VideoPlayer
            videoUrl={card.videoUrl}
            thumbnailUrl={card.thumbnailUrl}
            coverImageUrl={card.coverImageUrl}
            title={card.title}
            isActive={isActive && !isMobile}
          />
        </div>

        {/* Right: Project Info */}
        <div className="flex flex-col justify-center px-8 md:px-10 xl:px-16 py-8 md:py-12 w-full md:w-2/5 lg:w-1/3 h-[50%] md:h-full bg-white/40 overflow-y-auto">
          {/* Author chip */}
          <div className="flex items-center gap-3 mb-6 md:mb-8">
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#09daed] to-[#6366f1] flex items-center justify-center text-white text-base font-bold shadow-lg shadow-[#09daed]/20">
              {card.authorName?.[0]?.toUpperCase() || "N"}
            </div>
            <div>
              <p className="text-base font-semibold text-slate-800 leading-none">{card.authorName}</p>
              <p className="text-sm text-slate-500 mt-1">Founder</p>
            </div>
          </div>

          {/* Title */}
          <h1 className="text-2xl md:text-3xl xl:text-4xl font-bold text-slate-900 leading-[1.15] tracking-tight mb-4">
            {card.title}
          </h1>

          {/* Hook / Description */}
          <p className="text-sm md:text-base text-slate-600 leading-relaxed mb-8 line-clamp-4 md:line-clamp-6">
            {card.hook}
          </p>

          {/* Actions */}
          <div className="flex flex-col gap-4 mt-auto md:mt-0">
            {/* Centered 3D Fire icon with Neeshed count */}
            <div className="flex flex-col items-center justify-center mb-2">
              <button
                onClick={onSpotlightOpen}
                className="flex flex-col items-center group cursor-pointer"
                title="Click to view spotlight & express interest"
              >
                <span
                  className="text-4xl group-hover:scale-110 transition-transform"
                  style={{
                    filter: 'drop-shadow(0 0 12px rgba(245,158,11,0.7)) drop-shadow(0 4px 6px rgba(0,0,0,0.15))',
                    animation: 'pulse 2s ease-in-out infinite',
                  }}
                >
                  🔥
                </span>
                <span className="text-slate-900 dark:text-white text-sm font-black mt-0.5">
                  {neeshCount}
                </span>
              </button>
            </div>

            {/* View Spotlight CTA */}
            <button
              onClick={onSpotlightOpen}
              className="group flex items-center justify-center gap-2 bg-gradient-to-r from-[#09daed] to-[#6366f1] text-white font-semibold text-base hover:opacity-90 transition-opacity rounded-2xl px-6 py-4 w-full shadow-lg shadow-[#6366f1]/25"
            >
              <BookOpen className="w-5 h-5" />
              View Spotlight
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </button>

            {/* Share */}
            <button
              onClick={handleShare}
              className="flex items-center justify-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors bg-white/50 backdrop-blur-sm border border-white/60 rounded-2xl px-6 py-3.5 shadow-sm"
            >
              <Share2 className="w-4 h-4" />
              {copied ? "Link copied!" : "Share this pitch"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════
   Main SharedPitchFeed Page
   ═══════════════════════════════════════════════════════════════ */

const SharedPitchFeed = ({ projectId }: SharedPitchFeedProps) => {
  const { pitches, loading: pitchesLoading, isWakingServer, error: pitchesError, hasMore, loadMore, refresh } = usePitches();

  const [sharedProject, setSharedProject] = useState<SharedProject | null>(null);
  const [sharedBlogCover, setSharedBlogCover] = useState<string | null>(null);
  const [projectLoading, setProjectLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [spotlightProjectId, setSpotlightProjectId] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout>>();

  const hasFetchedRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Fetch the shared project (runs once on mount)
  useEffect(() => {
    if (hasFetchedRef.current) return;
    hasFetchedRef.current = true;

    const fetchProject = async () => {
      try {
        setProjectLoading(true);
        setErrorMsg(null);
        const project = await apiClient.get<SharedProject>(
          `/api/public/projects/id/${projectId}`,
          { skipAuth: true }
        );
        setSharedProject(project);

        // Fetch dedicated cover image if set on blog
        try {
          const blog = await apiClient.get<any>(
            `/api/public/projects/${projectId}/blog`,
            { skipAuth: true }
          );
          if (blog?.coverImageUrl || blog?.cover_image_url) {
            setSharedBlogCover(blog.coverImageUrl || blog.cover_image_url);
          }
        } catch { /* no blog, OK */ }
      } catch (err: any) {
        console.error("[SharedPitchFeed] Error fetching project:", err);
        setErrorMsg(err.message || "Failed to load project details. Please try checking your database connection.");
      } finally {
        setProjectLoading(false);
      }
    };

    fetchProject();
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // Build unified feed: shared project first, then cross-promotional pitches (deduplicated)
  const feedCards: FeedCard[] = useMemo(() => {
    const cards: FeedCard[] = [];

    // 1. The shared project (always first) - only use dedicated elevatorPitchUrl and coverImageUrl
    if (sharedProject) {
      cards.push({
        projectId,
        title: sharedProject.title,
        hook: sharedProject.oneLineSummary || sharedProject.introduction || sharedProject.description || "",
        videoUrl: sharedProject.elevatorPitchUrl || null,
        thumbnailUrl: sharedProject.elevatorPitchThumbnail,
        coverImageUrl: sharedBlogCover || null,
        authorName: "Creator",
        slug: sharedProject.slug,
      });
    }

    // 2. Cross-promotional pitches (skip duplicate)
    pitches.forEach((pitch: PitchFeedItem) => {
      if (pitch.projectId === projectId) return; // skip duplicate
      cards.push({
        projectId: pitch.projectId,
        title: pitch.title,
        hook: pitch.oneLineSummary || "",
        videoUrl: pitch.elevatorPitchUrl,
        thumbnailUrl: pitch.elevatorPitchThumbnail,
        coverImageUrl: pitch.coverImageUrl,
        authorName: pitch.authorName,
        slug: pitch.slug,
      });
    });

    return cards;
  }, [sharedProject, sharedBlogCover, pitches, projectId]);

  // Auto-load more when nearing end (only when we have some cards already)
  useEffect(() => {
    if (feedCards.length > 0 && activeIndex >= feedCards.length - 3 && hasMore && !pitchesLoading) {
      loadMore();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, feedCards.length, hasMore, pitchesLoading]);

  // Snap scroll — detect active card from scroll position
  const handleScroll = useCallback(() => {
    if (!containerRef.current) return;
    clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => {
      const scrollTop = containerRef.current!.scrollTop;
      const cardHeight = containerRef.current!.clientHeight;
      const newIndex = Math.round(scrollTop / cardHeight);
      setActiveIndex(Math.max(0, Math.min(newIndex, feedCards.length - 1)));
    }, 80);
  }, [feedCards.length]);

  // Keyboard nav
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (spotlightProjectId) {
        if (e.key === "Escape") setSpotlightProjectId(null);
        return;
      }
      if (e.key === "ArrowDown") scrollToCard(activeIndex + 1);
      if (e.key === "ArrowUp") scrollToCard(activeIndex - 1);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [activeIndex, spotlightProjectId, feedCards.length]);

  const scrollToCard = (index: number) => {
    const clamped = Math.max(0, Math.min(index, feedCards.length - 1));
    if (!containerRef.current) return;
    containerRef.current.scrollTo({
      top: clamped * containerRef.current.clientHeight,
      behavior: "smooth",
    });
  };

  // Loading state (Spatial UI Light Mode - Blue and White)
  if (projectLoading) {
    return (
      <div className="fixed inset-0 spatial-bg flex items-center justify-center spatial-ui">
        <div className="text-center space-y-6 max-w-sm px-6">
          <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-[#09daed] to-[#6366f1] flex items-center justify-center mx-auto shadow-xl shadow-[#09daed]/20 animate-pulse">
            <Clapperboard className="w-10 h-10 text-white" />
          </div>
          <div className="space-y-2">
            <Loader2 className="w-7 h-7 text-[#6366f1] animate-spin mx-auto" />
            <p className="text-foreground/75 text-sm font-semibold tracking-wide">
              {isWakingServer ? "Waking up server, retrying..." : "Loading pitches..."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Error boundary state
  if (errorMsg || (pitchesError && feedCards.length === 0)) {
    return (
      <div className="fixed inset-0 spatial-bg flex items-center justify-center spatial-ui px-6">
        <div className="text-center space-y-6 max-w-md w-full p-8 rounded-3xl bg-white/70 backdrop-blur-xl border border-white/40 shadow-xl">
          <div className="w-16 h-16 rounded-2xl bg-red-500/10 flex items-center justify-center mx-auto text-red-500">
            <X className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h3 className="text-foreground text-xl font-bold">Unable to Load Pitch Feed</h3>
            <p className="text-muted-foreground text-sm leading-relaxed">{errorMsg || pitchesError}</p>
          </div>
          <button
            onClick={() => {
              setErrorMsg(null);
              setProjectLoading(true);
              hasFetchedRef.current = false;
              refresh();
            }}
            className="w-full bg-gradient-to-r from-[#09daed] to-[#6366f1] text-white px-5 py-3.5 rounded-2xl font-semibold hover:opacity-90 transition-opacity text-sm shadow-lg shadow-[#6366f1]/25"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-slate-50 text-slate-900 spatial-ui select-none overflow-hidden">


      {/* Card counter (desktop) */}
      {feedCards.length > 1 && !spotlightProjectId && (
        <div className="fixed top-4 right-5 z-30 hidden md:flex items-center gap-2 bg-white/70 backdrop-blur-xl border border-white/60 text-slate-600 text-xs px-4 py-2 rounded-full shadow-sm">
          <Clapperboard className="w-4 h-4 text-[#6366f1]" />
          <span className="font-medium">{activeIndex + 1} / {feedCards.length}{hasMore ? "+" : ""}</span>
        </div>
      )}

      {/* Snap scroll feed */}
      <div
        ref={containerRef}
        className="spatial-snap-container"
        onScroll={handleScroll}
      >
        {feedCards.map((card, index) => (
          <PitchCard
            key={card.projectId}
            card={card}
            isActive={index === activeIndex && !spotlightProjectId}
            onSpotlightOpen={() => setSpotlightProjectId(card.projectId)}
          />
        ))}

        {/* End-of-feed card */}
        {feedCards.length > 0 && !hasMore && (
          <div className="spatial-snap-card flex items-center justify-center spatial-bg">
            <div className="text-center space-y-6 px-8 max-w-sm">
              <div className="w-16 h-16 mx-auto rounded-3xl bg-[#6366f1]/10 flex items-center justify-center border border-[#6366f1]/15">
                <Sparkles className="w-8 h-8 text-[#6366f1]" />
              </div>
              <div className="space-y-2">
                <h3 className="text-slate-900 text-xl font-bold">You&apos;re all caught up!</h3>
                <p className="text-slate-600 text-sm leading-relaxed">
                  No more pitches to show. Check back soon for new startup ideas.
                </p>
              </div>
              <Link
                to="/"
                className="inline-flex items-center gap-2 bg-gradient-to-r from-[#09daed] to-[#6366f1] text-white px-6 py-3.5 rounded-2xl font-semibold hover:opacity-90 transition-opacity text-sm shadow-md"
              >
                <Clapperboard className="w-4 h-4" />
                Explore Neesh AI
              </Link>
            </div>
          </div>
        )}

        {/* Loading more indicator */}
        {pitchesLoading && feedCards.length > 0 && (
          <div className="h-24 flex items-center justify-center spatial-bg">
            <Loader2 className="w-6 h-6 text-[#6366f1] animate-spin" />
          </div>
        )}
      </div>

      {/* Scroll hint (first card only, desktop only to avoid mobile footer collision) */}
      {activeIndex === 0 && feedCards.length > 1 && !spotlightProjectId && (
        <div className="hidden md:flex fixed bottom-8 left-1/2 -translate-x-1/2 z-30 flex-col items-center gap-1 pointer-events-none">
          <span className="text-[10px] uppercase tracking-[0.2em] font-bold text-cyan-600">More pitches</span>
          <ChevronDown className="w-5 h-5 text-cyan-500 animate-bounce" />
        </div>
      )}

      {/* Spotlight Panel */}
      <SpotlightPanel
        projectId={spotlightProjectId || projectId}
        isOpen={!!spotlightProjectId}
        onClose={() => setSpotlightProjectId(null)}
      />
    </div>
  );
};

export default SharedPitchFeed;
