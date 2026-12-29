import { shareLink } from "@/lib/share";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Flame,
  Heart,
  KeyRound,
  Loader2,
  Pause,
  Play,
  Share2,
  Volume2,
  VolumeX,
  type LucideIcon,
} from "lucide-react";
import { Avatar, Eyebrow, Notice, Tag } from "@/components/feed/FeedParts";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { usePitches, type PitchFeedItem } from "@/hooks/usePitches";
import { useAuth } from "@/hooks/useAuth";
import { ReportButton } from "@/components/safety/ReportButton";
import { Button } from "@/components/ui/button";
import BlogPreview from "./BlogPreview";
import { toast } from "sonner";
import { useSeo } from "@/components/SeoHead";
import apiClient from "@/lib/api";
import { shareOrigin } from "@/lib/platform";

interface PitchCardProps {
  pitch: PitchFeedItem;
  isActive: boolean;
  onBlogOpen: () => void;
  /** Opened from a shared link, so there is no app menu around it. */
  bare?: boolean;
}

// ─── Single Pitch Reel Card ───────────────────────────────────────────────────

const PitchCard = ({ pitch, isActive, onBlogOpen, bare }: PitchCardProps) => {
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
    ? `${shareOrigin()}/spark/${pitch.projectId}`
    : pitch.slug
    ? `${shareOrigin()}/p/${pitch.slug}-${pitch.projectId}`
    : `${shareOrigin()}/p/${pitch.projectId}`;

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
    if (!(await shareLink(publicUrl, pitch.title))) return;
    setCopied(true);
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
      toast.error(err?.message || "We could not save it. Please try again.");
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
      toast.error(err?.message || "We could not ask for access. Please try again.");
    } finally {
      setRequestingAccess(false);
    }
  };

  const interestLabel = pitch.isSparkSpotlight ? "Respond" : likedLocal ? "Interested" : "I'm interested";
  const accessLabel =
    accessStatus === "ACCEPTED"
      ? "You have access"
      : accessStatus === "REQUESTED"
        ? "Access requested"
        : accessStatus === "DECLINED"
          ? "Access not given"
          : requestingAccess
            ? "Asking"
            : "Ask for access";
  const accessDone = accessStatus !== "NONE";
  const hasVideo = Boolean(pitch.elevatorPitchUrl);
  const goBack = () => (window.history.length > 1 ? navigate(-1) : navigate("/sparks"));

  // Round white buttons with blue icons and a name under each, in a column over the video.
  const railButton = "group flex w-16 flex-col items-center gap-1 text-xs font-bold text-white focus-visible:outline-none disabled:cursor-default";
  const railIcon = (Icon: LucideIcon, on?: boolean) => (
    <span
      className={cn(
        "flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-icon shadow-md transition-transform duration-150 group-hover:scale-105 group-active:scale-95 group-focus-visible:ring-2 group-focus-visible:ring-brand group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-foreground motion-reduce:transform-none",
        on && "border-brand bg-brand text-brand-foreground",
      )}
    >
      <Icon className={cn("h-5 w-5", on && "fill-current")} aria-hidden="true" />
    </span>
  );
  const squareButton =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-link/25 bg-tint text-icon transition-colors hover:border-link/50";

  // The same facts and actions sit beside the video on a desktop and in a sheet on a phone.
  const facts = (
    <>
      {pitch.oneLineSummary && <p className="break-words text-base leading-relaxed text-muted-foreground">{pitch.oneLineSummary}</p>}
      {(pitch.traction || pitch.biggestUnknown) && (
        <dl className="space-y-4">
          {pitch.traction && (
            <div>
              <dt className="text-xs font-bold uppercase tracking-wider text-link">Where it is now</dt>
              <dd className="mt-1 text-base">{pitch.traction}</dd>
            </div>
          )}
          {pitch.biggestUnknown && (
            <div>
              <dt className="text-xs font-bold uppercase tracking-wider text-link">What the founder wants to know</dt>
              <dd className="mt-1 text-base">{pitch.biggestUnknown}</dd>
            </div>
          )}
        </dl>
      )}
    </>
  );
  const askButton = !pitch.isSparkSpotlight && (
    <Button size="lg" variant="outline" onClick={handleRequestAccess} disabled={requestingAccess || accessDone} className={cn("w-full px-4", accessDone && "disabled:opacity-100")}>
      <KeyRound aria-hidden="true" /> {accessLabel}
    </Button>
  );
  const followButton = !pitch.isSparkSpotlight && (
    <Button size="lg" variant="outline" aria-pressed={followingLocal} onClick={handleToggleFollow} className={cn("w-full px-4", followingLocal && "border-link/40 bg-tint")}>
      <Heart className={cn(followingLocal && "fill-current")} aria-hidden="true" /> {followingLocal ? "Following" : "Follow"}
    </Button>
  );
  const founder = (tone: string) => (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={pitch.authorName} src={pitch.authorProfileImageUrl} />
      <div className="min-w-0">
        {pitch.authorId ? (
          <Link to={`/founder/${pitch.authorId}`} className="-my-2 block truncate py-2 text-sm font-semibold hover:underline">
            {pitch.authorName}
          </Link>
        ) : (
          <p className="truncate text-sm font-semibold">{pitch.authorName}</p>
        )}
        <p className={cn("truncate text-[13px]", tone)}>Founder</p>
      </div>
    </div>
  );

  return (
    <div className="flex h-full w-full items-center justify-center gap-6 lg:pl-6 lg:pr-20">
      {/* Stage: the whole screen on a phone, a tall card on a desktop */}
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-card pb-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom,0px))] md:pb-0 lg:aspect-[9/16] lg:h-[calc(100dvh-48px)] lg:w-auto lg:min-w-0 lg:rounded-3xl lg:border lg:border-border lg:shadow-md">
        <header className="flex shrink-0 items-center gap-3 px-4 pb-2.5 pt-[calc(10px+env(safe-area-inset-top,0px))]">
          {bare ? (
            <Link to="/pitch" aria-label="Open Neesh" className={squareButton}>
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
          ) : (
            <button type="button" onClick={goBack} aria-label="Back" className={squareButton}>
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          <div className="min-w-0 flex-1 text-center">
            <Eyebrow className="max-w-full">
              <span className="truncate">{pitch.domain || "Startup"}</span>
            </Eyebrow>
            <h1 className="truncate text-base font-extrabold leading-tight">{pitch.title}</h1>
          </div>
          {hasVideo ? (
            <button
              id={`pitch-mute-${pitch.projectId}`}
              type="button"
              onClick={toggleMute}
              aria-label={muted ? "Turn sound on" : "Mute"}
              className={squareButton}
            >
              {muted ? <VolumeX className="h-5 w-5" aria-hidden="true" /> : <Volume2 className="h-5 w-5" aria-hidden="true" />}
            </button>
          ) : (
            <span className="w-11 shrink-0" />
          )}
        </header>

        <div className="relative min-h-0 flex-1 overflow-hidden bg-foreground text-white">
          {hasVideo ? (
            <>
              <video
                ref={videoRef}
                src={pitch.elevatorPitchUrl!}
                poster={pitch.elevatorPitchThumbnail || pitch.coverImageUrl || undefined}
                muted={muted}
                autoPlay={isActive}
                preload="auto"
                loop
                playsInline
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onTimeUpdate={handleTimeUpdate}
                className="absolute inset-0 h-full w-full object-contain"
              />
              <button
                type="button"
                onClick={togglePlay}
                aria-label={playing ? "Pause video" : "Play video"}
                className="absolute inset-0 z-10 flex items-center justify-center focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-brand"
              >
                <span
                  className={cn(
                    "flex h-16 w-16 items-center justify-center rounded-full bg-card text-icon transition-opacity duration-200",
                    centerIconVisible || !playing ? "opacity-100" : "opacity-0",
                  )}
                >
                  {playing ? <Pause className="h-7 w-7 fill-current" aria-hidden="true" /> : <Play className="ml-1 h-7 w-7 fill-current" aria-hidden="true" />}
                </span>
              </button>
              <div className="absolute inset-x-0 bottom-0 z-20 h-1 bg-white/25">
                <div className="h-full bg-brand" style={{ width: `${progress}%` }} />
              </div>
              {muted && (
                <button
                  type="button"
                  onClick={toggleMute}
                  className="absolute bottom-4 left-4 z-20 flex h-11 items-center gap-2 rounded-full border border-white/25 bg-foreground px-4 text-sm font-bold text-background"
                >
                  <VolumeX className="h-4 w-4" aria-hidden="true" /> Tap for sound
                </button>
              )}
            </>
          ) : (
            <>
              {pitch.coverImageUrl && <img src={pitch.coverImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />}
              <div className="absolute inset-0 flex flex-col justify-center gap-2 py-6 pl-5 pr-24 lg:pr-8">
                <p className="break-words text-2xl font-extrabold leading-tight tracking-tight">{pitch.title}</p>
                {pitch.oneLineSummary && <p className="line-clamp-4 break-words text-base text-white/90">{pitch.oneLineSummary}</p>}
              </div>
            </>
          )}

          {/* Phone and tablet: actions over the video */}
          <div className="absolute bottom-3 right-2 z-20 flex flex-col items-center gap-2.5 lg:hidden [@media(max-height:660px)]:gap-1.5">
            <button
              id={`pitch-interest-${pitch.projectId}`}
              type="button"
              onClick={handleInterest}
              disabled={submittingInterest}
              aria-pressed={pitch.isSparkSpotlight ? undefined : likedLocal}
              aria-label={pitch.isSparkSpotlight ? "Respond" : `${interestLabel}, ${neeshCount} so far`}
              className={railButton}
            >
              {railIcon(Flame, likedLocal)}
              {pitch.isSparkSpotlight ? "Respond" : neeshCount}
            </button>
            {!pitch.isSparkSpotlight && (
              <>
                <button type="button" onClick={handleRequestAccess} disabled={requestingAccess || accessDone} aria-label={accessLabel} className={railButton}>
                  {railIcon(KeyRound, accessStatus === "ACCEPTED")}
                  {accessStatus === "REQUESTED" ? "Asked" : accessStatus === "DECLINED" ? "Declined" : "Access"}
                </button>
                <button type="button" onClick={handleToggleFollow} aria-pressed={followingLocal} aria-label={followingLocal ? "Following" : "Follow"} className={railButton}>
                  {railIcon(Heart, followingLocal)}
                  {followingLocal ? "Following" : "Follow"}
                </button>
              </>
            )}
            <button type="button" onClick={handleToggleSave} aria-pressed={savedLocal} aria-label={savedLocal ? "Remove saved pitch" : "Save pitch"} className={railButton}>
              {railIcon(Bookmark, savedLocal)}
              {savedLocal ? "Saved" : "Save"}
            </button>
            <button id={`pitch-share-${pitch.projectId}`} type="button" onClick={handleShare} aria-label={copied ? "Link copied" : "Share pitch"} className={railButton}>
              {railIcon(Share2)}
              {copied ? "Copied" : "Share"}
            </button>
            <button type="button" onClick={onBlogOpen} aria-label="Open Spotlight" className={railButton}>
              {railIcon(BookOpen)}
              Spotlight
            </button>
          </div>
        </div>

        {/* Author bar */}
        <div className="flex h-16 shrink-0 items-center justify-between gap-3 border-t border-border bg-card px-4 lg:hidden">
          {founder("text-link")}
          <button
            type="button"
            onClick={() => setShowDetailsSheet(true)}
            aria-label="More about this pitch"
            className="flex h-14 shrink-0 flex-col items-center justify-center gap-1.5 px-2 text-xs font-extrabold uppercase tracking-wider text-link"
          >
            <span aria-hidden="true" className="h-1.5 w-12 rounded-full bg-brand" />
            <span className="flex items-center gap-1">
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> Tap for details
            </span>
          </button>
        </div>
      </div>

      {/* Desktop: details beside the video */}
      <section
        aria-label="About this pitch"
        className="hidden max-h-[calc(100dvh-48px)] w-[300px] shrink-0 space-y-5 overflow-y-auto rounded-3xl border border-border bg-card p-6 shadow-sm lg:block xl:w-[360px]"
      >
        <div>
          <Eyebrow icon={Flame} boxed>
            {pitch.domain || "Startup"}
          </Eyebrow>
          <h2 className="mt-3 break-words text-2xl font-extrabold leading-tight tracking-tight">{pitch.title}</h2>
        </div>
        {founder("text-link")}
        {facts}
        {!pitch.isSparkSpotlight && neeshCount > 0 && (
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Flame className="h-4 w-4 text-icon" aria-hidden="true" />
            {neeshCount} {neeshCount === 1 ? "person is" : "people are"} interested
          </p>
        )}
        <div className="space-y-3">
          <Button size="lg" onClick={handleInterest} disabled={submittingInterest} className="w-full">
            <Flame aria-hidden="true" /> {interestLabel}
          </Button>
          <Button size="lg" variant="dark" onClick={onBlogOpen} className="w-full">
            Open Spotlight <ArrowRight aria-hidden="true" />
          </Button>
          <div className="grid gap-3 xl:grid-cols-2">
            {askButton}
            {followButton}
            <Button size="lg" variant="outline" aria-pressed={savedLocal} onClick={handleToggleSave} className={cn("px-4", savedLocal && "border-link/40 bg-tint")}>
              <Bookmark className={cn(savedLocal && "fill-current")} aria-hidden="true" /> {savedLocal ? "Saved" : "Save"}
            </Button>
            <Button size="lg" variant="outline" onClick={handleShare} className="px-4">
              <Share2 aria-hidden="true" /> {copied ? "Copied" : "Share"}
            </Button>
          </div>
        </div>
        <ReportButton targetType="REEL" targetId={pitch.projectId} compact={false} />
      </section>

      <Sheet open={showDetailsSheet} onOpenChange={setShowDetailsSheet}>
        <SheetContent
          side="bottom"
          className="flex max-h-[85dvh] flex-col gap-5 overflow-y-auto pb-[calc(24px+env(safe-area-inset-bottom,0px))]"
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          <SheetTitle className="pr-14 text-2xl font-bold tracking-tight">{pitch.title}</SheetTitle>
          <SheetDescription className="sr-only">About this startup, and ways to follow it</SheetDescription>
          {facts}
          {!pitch.isSparkSpotlight && neeshCount > 0 && (
            <p className="text-sm font-semibold">
              {neeshCount} {neeshCount === 1 ? "person is" : "people are"} interested
            </p>
          )}
          <div className="space-y-2">
            {askButton}
            {followButton}
          </div>
          <ReportButton targetType="REEL" targetId={pitch.projectId} compact={false} />
        </SheetContent>
      </Sheet>
    </div>
  );
};

// The startup's Spotlight, opened over the pitch.
const BlogPanel = ({ pitch, onClose }: { pitch: PitchFeedItem; onClose: () => void }) => (
  <Sheet open onOpenChange={(open) => !open && onClose()}>
    <SheetContent side="right" className="w-full overflow-y-auto overflow-x-hidden border-0 bg-background p-0 sm:max-w-2xl [&>button:last-child]:hidden">
      <SheetTitle className="sr-only">{pitch.title}</SheetTitle>
      <SheetDescription className="sr-only">Spotlight page</SheetDescription>
      {pitch.isSparkSpotlight ? (
        <div className="p-4 sm:p-6">
          <Button variant="secondary" onClick={onClose}>
            <ChevronLeft aria-hidden="true" /> Back
          </Button>
          <div className="mt-4 space-y-5 rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-8">
            <Tag>{pitch.domain || "Startup"}</Tag>
            <h2 className="text-2xl font-extrabold tracking-tight">{pitch.title}</h2>
            {pitch.oneLineSummary && <p className="text-base leading-relaxed">{pitch.oneLineSummary}</p>}
            {pitch.traction && <p className="text-base text-muted-foreground">{pitch.traction}</p>}
            {pitch.biggestUnknown && <p className="text-base text-muted-foreground">{pitch.biggestUnknown}</p>}
            <Button asChild size="lg" className="w-full">
              <Link to={`/spark/${pitch.projectId}`}>Open the Spark</Link>
            </Button>
          </div>
        </div>
      ) : (
        <BlogPreview publicId={pitch.projectId} defaultView="blog" onBack={onClose} />
      )}
    </SheetContent>
  </Sheet>
);

const STAGE = "fixed inset-0 overflow-hidden select-none";
const BESIDE_MENU = "md:left-[var(--rail-w)] lg:left-[var(--sidebar-w)]";

// ─── Main Spotlight Reels Page ───────────────────────────────────────────────

const PitchFeed = ({ shared }: { shared?: PitchFeedItem }) => {
  const { pitches: feed, loading, isWakingServer, error, hasMore, loadMore, refresh } = usePitches();

  const pitches = useMemo(
    () => (shared ? [shared, ...feed.filter((p) => p.projectId !== shared.projectId)] : feed),
    [shared, feed]
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [started, setStarted] = useState(false);
  const [activeSpotlightPitch, setActiveSpotlightPitch] = useState<PitchFeedItem | null>(null);
  const [touchStartY, setTouchStartY] = useState<number | null>(null);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const lastWheelAtRef = useRef<number>(0);

  useSeo({
    title: shared ? `${shared.title} | Neesh AI` : "Short Startup Pitch Videos | Neesh AI",
    description: "Watch short pitch videos from startup founders, ask questions and follow the startups you like.",
    path: "/pitches",
  });

  useEffect(() => {
    refresh();
    setStarted(true);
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
      // Arrow keys belong to the open panel or the field being typed in.
      if (activeSpotlightPitch || (e.target as HTMLElement)?.closest?.("[role=dialog],input,textarea")) return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") goNext();
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") goPrev();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [goNext, goPrev, activeSpotlightPitch]);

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

  if (pitches.length === 0) {
    const waiting = loading || !started;
    return (
      <div className={cn(STAGE, BESIDE_MENU, "flex items-center justify-center bg-background px-4 pb-[var(--bottom-nav-h)] md:pb-0")}>
        <h1 className="sr-only">Pitches</h1>
        {waiting ? (
          <div role="status" className="text-center">
            <Loader2 className="mx-auto h-8 w-8 animate-spin" aria-hidden="true" />
            <p className="mt-4 text-base text-muted-foreground">{isWakingServer ? "Still trying, one moment" : "Loading pitches"}</p>
          </div>
        ) : error ? (
          <Notice role="alert" title="Could not load pitches" text={error}>
            <Button onClick={() => refresh()}>Try again</Button>
          </Notice>
        ) : (
          <Notice title="No pitches yet" text="Pitches appear here when a founder adds a short video to a Spotlight.">
            <Button asChild variant="secondary">
              <Link to="/spotlight">See Spotlights</Link>
            </Button>
            <Button asChild>
              <Link to="/onboarding/founder">Post a Spark</Link>
            </Button>
          </Notice>
        )}
      </div>
    );
  }

  const currentPitch = pitches[currentIndex];
  const nextPitch = pitches[currentIndex + 1];
  const step = "flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-card text-icon shadow-sm transition-colors hover:border-link/40 hover:bg-tint disabled:opacity-40";

  return (
    <>
      <div
        className={cn(STAGE, shared ? "[--bottom-nav-h:16px]" : BESIDE_MENU, "bg-background lg:page-grid")} onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} onWheel={handleWheel}>
        {nextPitch?.elevatorPitchUrl && (
          <video key={`preload-${nextPitch.projectId}`} src={nextPitch.elevatorPitchUrl} preload="auto" muted playsInline className="hidden" aria-hidden="true" />
        )}

        {currentPitch && (
          <PitchCard
            key={currentPitch.projectId}
            pitch={currentPitch}
            isActive={!activeSpotlightPitch}
            bare={Boolean(shared)}
            onBlogOpen={() => setActiveSpotlightPitch(currentPitch)}
          />
        )}

        {/* Swiping needs a finger, so wider screens get buttons too. */}
        {pitches.length > 1 && (
          <div className="absolute right-4 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-2 lg:flex">
            <button id="pitch-prev" type="button" onClick={goPrev} disabled={currentIndex === 0} aria-label="Previous pitch" className={step}>
              <ChevronUp className="h-6 w-6" aria-hidden="true" />
            </button>
            <button id="pitch-next" type="button" onClick={goNext} disabled={currentIndex >= pitches.length - 1} aria-label="Next pitch" className={step}>
              <ChevronDown className="h-6 w-6" aria-hidden="true" />
            </button>
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          Pitch {currentIndex + 1}: {currentPitch?.title}
        </p>
      </div>

      {activeSpotlightPitch && <BlogPanel pitch={activeSpotlightPitch} onClose={() => setActiveSpotlightPitch(null)} />}
    </>
  );
};

export default PitchFeed;
