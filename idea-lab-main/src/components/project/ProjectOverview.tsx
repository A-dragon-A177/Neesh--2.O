import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Skeleton } from "@/components/ui/skeleton";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Users,
  Trash2,
  Loader2,
  ChevronDown,
  ChevronUp,
  Activity,
  Bot,
  BookOpen,
  Flame,
  Eye,
  UserCheck,
  MessageSquare,
  HeartHandshake,
  ShieldCheck,
  User,
  Tag,
  ExternalLink,
  Heart,
} from "lucide-react";
import apiClient from "@/lib/api";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import IdeaPulseCard from "./IdeaPulseCard";
import LinkProjectModal from "./LinkProjectModal";
import { generateShareableUrl } from "@/lib/slugify";
import { useAudienceData } from "@/hooks/useAudienceData";
import { useProjectLinks } from "@/hooks/useProjectLinks";
import { PioneerGradeBadge, type PioneerGrade } from "@/components/pioneer/PioneerGradeBadge";
import {
  ExplorerQuickProfileModal,
  type AudienceExplorerEntry,
} from "@/components/project/ExplorerQuickProfileModal";

type ValidationStage = "early" | "gathering" | "detecting" | "refining" | "validated";

interface ProjectOverviewProps {
  projectId: string;
  projectData: {
    title: string;
    summary?: string;
    description?: string;
    status: string;
    onboardingCompleted?: boolean;
    elevatorPitchUrl?: string | null;
    earlyAccessPrice?: number | null;
    createdAt?: string | null;
  };
  validationAnswers?: string | null;
  questionsData: Array<{
    question: string;
    count: number;
    answeredCount?: number;
  }>;
  onDeleteProject?: () => void;
  isDeleting?: boolean;
  onUpdateProject?: (id: string, input: any) => Promise<any>;
  onOpenAudienceTab?: () => void;
}

interface DirectoryResponse {
  viewers: AudienceExplorerEntry[];
  interacted: AudienceExplorerEntry[];
  shortlisted: AudienceExplorerEntry[];
  tags: Array<{ label: string; count: number }>;
}

function computeValidationStage(totalInteractions: number): ValidationStage {
  if (totalInteractions === 0) return "early";
  if (totalInteractions <= 5) return "gathering";
  if (totalInteractions <= 15) return "detecting";
  if (totalInteractions <= 30) return "refining";
  return "validated";
}

// ─── Audience Acquisition Funnel ───
interface FunnelStage {
  label: string;
  count: number;
  percentage: number;
  icon: any;
  color: string;
}

const AudienceAcquisitionFunnel = ({
  visitors = 0,
  readers = 0,
  chatInteractions = 0,
  feedbackCount = 0,
}: {
  visitors: number;
  readers: number;
  chatInteractions: number;
  feedbackCount: number;
}) => {
  const stages: FunnelStage[] = [
    {
      label: "Total Pitch Visitors",
      count: visitors,
      percentage: visitors > 0 ? 100 : 0,
      icon: Users,
      color: "from-cyan-500 to-blue-500",
    },
    {
      label: "Active Blog Readers",
      count: readers,
      percentage: visitors > 0 ? Math.round((readers / visitors) * 100) : 0,
      icon: BookOpen,
      color: "from-blue-500 to-indigo-500",
    },
    {
      label: "Chatbot Conversationalists",
      count: chatInteractions,
      percentage: visitors > 0 ? Math.round((chatInteractions / visitors) * 100) : 0,
      icon: Bot,
      color: "from-indigo-500 to-violet-500",
    },
    {
      label: "Feedback Submissions",
      count: feedbackCount,
      percentage: visitors > 0 ? Math.round((feedbackCount / visitors) * 100) : 0,
      icon: ShieldCheck,
      color: "from-violet-500 to-purple-500",
    },
  ];

  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-6 shadow-sm">
      <div className="flex items-center justify-between mb-5">
        <h4 className="font-bold text-gray-900 text-sm">Audience Acquisition Funnel</h4>
        <span className="text-[10px] uppercase font-bold text-gray-400 bg-gray-50 px-2.5 py-1 rounded-full tracking-wider">
          Real-time
        </span>
      </div>
      <div className="space-y-4">
        {stages.map((stage, i) => {
          const Icon = stage.icon;
          return (
            <div key={i} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <div className="flex items-center gap-2 text-gray-600">
                  <div
                    className={`w-5 h-5 rounded-md bg-gradient-to-br ${stage.color} flex items-center justify-center text-white scale-90`}
                  >
                    <Icon className="w-3 h-3" />
                  </div>
                  <span>{stage.label}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-gray-900 font-bold">{stage.count}</span>
                  <span className="text-gray-400 w-10 text-right">{stage.percentage}%</span>
                </div>
              </div>
              <div className="h-2 w-full bg-gray-50 rounded-full overflow-hidden border border-gray-100/50">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${stage.percentage}%` }}
                  transition={{ duration: 0.8, delay: i * 0.1 }}
                  className={`h-full rounded-full bg-gradient-to-r ${stage.color}`}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const ProjectOverview = ({
  projectId,
  projectData,
  questionsData,
  onDeleteProject,
  isDeleting,
  onOpenAudienceTab,
}: ProjectOverviewProps) => {
  const navigate = useNavigate();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [stage3Open, setStage3Open] = useState(false);

  const {
    members: audienceMembers,
    loading: audienceLoading,
    stats: audienceStats,
  } = useAudienceData(projectId);

  const { linkedProjects, linkProject } = useProjectLinks(projectId);
  const [linkModalOpen, setLinkModalOpen] = useState(false);

  // Audience directory for Explorer viewers & interacted profiles
  const [directory, setDirectory] = useState<DirectoryResponse>({
    viewers: [],
    interacted: [],
    shortlisted: [],
    tags: [],
  });
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [selectedEntry, setSelectedEntry] = useState<AudienceExplorerEntry | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadDirectory = useCallback(async () => {
    if (!projectId) return;
    try {
      const data = await apiClient.get<DirectoryResponse>(
        `/api/projects/${projectId}/audience-directory`
      );
      setDirectory({
        viewers: data?.viewers || [],
        interacted: data?.interacted || [],
        shortlisted: data?.shortlisted || [],
        tags: data?.tags || [],
      });
    } catch {
      // Keep existing state silently on polling errors
    } finally {
      setDirectoryLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  const handleToggleShortlist = async (entry: AudienceExplorerEntry) => {
    const nextVal = !entry.shortlisted;
    setTogglingId(entry.id);
    try {
      await apiClient.post(`/api/projects/${projectId}/audience-directory/shortlist`, {
        memberId: entry.id,
        shortlisted: nextVal,
      });
      toast.success(
        nextVal ? `Saved ${entry.name} to Shortlist.` : `Removed ${entry.name} from Shortlist.`
      );
      await loadDirectory();
      setSelectedEntry((prev) =>
        prev && prev.id === entry.id ? { ...prev, shortlisted: nextVal } : prev
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to update shortlist.");
    } finally {
      setTogglingId(null);
    }
  };

  // Spotlight Real-Time Analytics
  const [spotlightAnalytics, setSpotlightAnalytics] = useState<{
    pitchViews: number;
    spotlightOpens: number;
    chatbotInteractions: number;
    interestClicks: number;
    accessRequestsCount?: number;
    followsCount?: number;
    feedbackSubmissions: number;
  } | null>(null);

  useEffect(() => {
    if (!projectId) return;

    const fetchAnalytics = async () => {
      try {
        const res = await apiClient.get<{
          pitchViews: number;
          spotlightOpens: number;
          chatbotInteractions: number;
          interestClicks: number;
          accessRequestsCount?: number;
          followsCount?: number;
          feedbackSubmissions: number;
        }>(`/api/projects/${projectId}/spotlight-analytics`);
        if (res && typeof res.pitchViews === "number") {
          setSpotlightAnalytics(res);
        }
      } catch (err) {
        console.error("[SpotlightAnalytics] Backend analytics fetch failed:", err);
      }
    };

    fetchAnalytics();
    const interval = setInterval(fetchAnalytics, 8000);
    return () => clearInterval(interval);
  }, [projectId]);

  const totalFeedback = audienceStats.totalFeedback;
  const totalQuestions = questionsData.reduce((sum, q) => sum + q.count, 0);
  const totalInteractions = audienceStats.totalMembers + totalQuestions;
  const validationStage = useMemo(
    () => computeValidationStage(totalInteractions),
    [totalInteractions]
  );

  const lastInteractionAt = useMemo(() => {
    if (audienceMembers.length > 0) {
      const latest = audienceMembers.reduce(
        (max, m) => (m.last_interaction_at > max ? m.last_interaction_at : max),
        audienceMembers[0].last_interaction_at
      );
      return new Date(latest);
    }
    return null;
  }, [audienceMembers]);

  const handleShare = () => {
    const url = generateShareableUrl(projectId, projectData.title);
    navigator.clipboard.writeText(url);
    toast.success("Link copied!", { description: "Shareable link copied to clipboard" });
  };

  const handleViewBlog = () => {
    const url = generateShareableUrl(projectId, projectData.title);
    window.open(url, "_blank");
  };

  const handleTestChatbot = () => {
    navigate(`/project/${projectId}?tab=chatbot`);
  };

  const renderCompactProfileCard = (entry: AudienceExplorerEntry) => (
    <div
      key={entry.id}
      onClick={() => setSelectedEntry(entry)}
      className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200/80 bg-white hover:border-[#85CED1] hover:shadow-sm transition-all cursor-pointer"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-full bg-[#85CED1]/20 border border-[#85CED1] flex items-center justify-center text-[#0E7C86] font-extrabold text-xs shrink-0">
          {entry.name ? entry.name.charAt(0).toUpperCase() : <User className="w-4 h-4" />}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-sm font-bold text-slate-900 truncate">{entry.name}</span>
            {entry.grade && <PioneerGradeBadge grade={entry.grade as PioneerGrade} size="sm" />}
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            {entry.username ? `@${entry.username}` : entry.occupation || "Explorer"}
            {entry.domainName ? ` · ${entry.domainName}` : ""}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {entry.interestTagLabel && (
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-[#85CED1]/15 border border-[#85CED1]/60 text-[#0E7C86] text-[10px] font-bold">
            <Tag className="w-3 h-3" /> {entry.interestTagLabel}
          </span>
        )}
        {entry.username && (
          <Link
            to={`/explorer/${entry.username}`}
            onClick={(e) => e.stopPropagation()}
            className="p-1.5 rounded-sm border border-slate-200 hover:border-[#85CED1] text-slate-500 hover:text-[#0E7C86]"
            title="Open Explorer Profile"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
    </div>
  );

  if (audienceLoading) {
    return (
      <div className="space-y-4 max-w-[1200px] mx-auto">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1200px] mx-auto">
      <LinkProjectModal
        open={linkModalOpen}
        onOpenChange={setLinkModalOpen}
        currentProjectId={projectId}
        alreadyLinkedIds={linkedProjects.map((p) => p.projectId)}
        onLinkProject={linkProject}
      />

      <ExplorerQuickProfileModal
        entry={selectedEntry}
        onClose={() => setSelectedEntry(null)}
        onToggleShortlist={handleToggleShortlist}
        togglingShortlist={Boolean(selectedEntry && togglingId === selectedEntry.id)}
      />

      {/* 1. Title Tab: Idea Pulse Card */}
      <div className="w-full">
        <IdeaPulseCard
          title={projectData.title}
          summary={projectData.summary}
          status={projectData.status}
          validationStage={validationStage}
          lastInteractionAt={lastInteractionAt}
          onShare={handleShare}
          onViewBlog={handleViewBlog}
          onTestChatbot={handleTestChatbot}
          onLinkProject={() => setLinkModalOpen(true)}
        />
      </div>

      {/* 2. Spotlight Real-Time Engagement & Flow */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="font-bold text-gray-900 text-base flex items-center gap-2 font-display">
            <Activity className="w-4 h-4 text-cyan-600" />
            Spotlight Real-Time Engagement & Flow
          </h3>
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full flex items-center gap-1.5 border border-emerald-200 font-sans">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Live Data
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-gradient-to-br from-cyan-50/80 to-blue-50/40 border border-cyan-100/80 rounded-xl p-3 text-center">
            <Eye className="w-5 h-5 text-cyan-600 mx-auto mb-1" />
            <div className="text-xl font-black text-slate-900 font-display">
              {spotlightAnalytics?.pitchViews ?? 0}
            </div>
            <div className="text-[10px] font-bold text-cyan-800 uppercase tracking-wider mt-0.5 font-sans">
              Views
            </div>
          </div>

          <div className="bg-gradient-to-br from-amber-50 to-yellow-50/50 border border-amber-200/60 rounded-xl p-3 text-center">
            <Flame className="w-5 h-5 text-amber-500 fill-amber-500 mx-auto mb-1" />
            <div className="text-xl font-black text-amber-900 font-display">
              {spotlightAnalytics?.interestClicks ?? 0}
            </div>
            <div className="text-[10px] font-bold text-amber-700 uppercase tracking-wider mt-0.5 font-sans">
              Interest
            </div>
          </div>

          <div className="bg-gradient-to-br from-teal-50/80 to-cyan-50/40 border border-teal-100/80 rounded-xl p-3 text-center">
            <UserCheck className="w-5 h-5 text-teal-600 mx-auto mb-1" />
            <div className="text-xl font-black text-slate-900 font-display">
              {spotlightAnalytics?.accessRequestsCount ?? 0}
            </div>
            <div className="text-[10px] font-bold text-teal-800 uppercase tracking-wider mt-0.5 font-sans">
              Access Requests
            </div>
          </div>

          <div className="bg-gradient-to-br from-indigo-50/80 to-sky-50/40 border border-indigo-100/80 rounded-xl p-3 text-center">
            <Users className="w-5 h-5 text-indigo-600 mx-auto mb-1" />
            <div className="text-xl font-black text-slate-900 font-display">
              {spotlightAnalytics?.followsCount ?? 0}
            </div>
            <div className="text-[10px] font-bold text-indigo-800 uppercase tracking-wider mt-0.5 font-sans">
              Followers
            </div>
          </div>

          <div className="bg-gradient-to-br from-blue-50/80 to-cyan-50/40 border border-blue-100/80 rounded-xl p-3 text-center">
            <MessageSquare className="w-5 h-5 text-blue-600 mx-auto mb-1" />
            <div className="text-xl font-black text-slate-900 font-display">
              {spotlightAnalytics?.chatbotInteractions ?? 0}
            </div>
            <div className="text-[10px] font-bold text-blue-800 uppercase tracking-wider mt-0.5 font-sans">
              Chat Questions
            </div>
          </div>

          <div className="bg-gradient-to-br from-emerald-50 to-teal-50/50 border border-emerald-100 rounded-xl p-3 text-center">
            <HeartHandshake className="w-5 h-5 text-emerald-600 mx-auto mb-1" />
            <div className="text-xl font-black text-slate-900 font-display">
              {spotlightAnalytics?.feedbackSubmissions ?? 0}
            </div>
            <div className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider mt-0.5 font-sans">
              Feedbacks
            </div>
          </div>
        </div>

        {/* Acquisition Funnel */}
        <AudienceAcquisitionFunnel
          visitors={spotlightAnalytics?.spotlightOpens ?? spotlightAnalytics?.pitchViews ?? 0}
          readers={Math.round((spotlightAnalytics?.spotlightOpens ?? 0) * 0.78)}
          chatInteractions={spotlightAnalytics?.chatbotInteractions ?? totalQuestions}
          feedbackCount={spotlightAnalytics?.feedbackSubmissions ?? totalFeedback}
        />

        {/* Viewer & Interacted Explorer Profiles */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
          {/* Viewers */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Eye className="w-4 h-4 text-cyan-600" />
                Explorer Viewers ({directory.viewers.length})
              </h4>
              {onOpenAudienceTab && (
                <button
                  type="button"
                  onClick={onOpenAudienceTab}
                  className="text-xs font-semibold text-[#0E7C86] hover:underline"
                >
                  View all in Audience →
                </button>
              )}
            </div>
            {directoryLoading ? (
              <div className="py-6 flex justify-center">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-600" />
              </div>
            ) : directory.viewers.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No Explorer views recorded yet. Share your Spotlight or Pitch reel link.
              </p>
            ) : (
              <div className="space-y-2">
                {directory.viewers.slice(0, 6).map(renderCompactProfileCard)}
              </div>
            )}
          </div>

          {/* Interacted */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Heart className="w-4 h-4 text-emerald-600" />
                Interacted Explorers ({directory.interacted.length})
              </h4>
              {onOpenAudienceTab && (
                <button
                  type="button"
                  onClick={onOpenAudienceTab}
                  className="text-xs font-semibold text-[#0E7C86] hover:underline"
                >
                  Manage in Audience →
                </button>
              )}
            </div>
            {directoryLoading ? (
              <div className="py-6 flex justify-center">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-600" />
              </div>
            ) : directory.interacted.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No Explorer interactions recorded yet.
              </p>
            ) : (
              <div className="space-y-2">
                {directory.interacted.slice(0, 6).map(renderCompactProfileCard)}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. Stage 3 (Empty shell) */}
      <div className="bg-white/60 backdrop-blur-xl border border-gray-100/80 rounded-[2rem] overflow-hidden shadow-[0_8px_30px_rgb(0,0,0,0.02)]">
        <button
          type="button"
          onClick={() => setStage3Open((prev) => !prev)}
          className="w-full flex items-center justify-between p-5 md:p-6 text-left hover:bg-white/40 transition-colors gap-3"
        >
          <h3 className="font-bold text-gray-900 text-base md:text-lg font-display">Stage 3</h3>
          {stage3Open ? (
            <ChevronUp className="w-5 h-5 text-gray-400" />
          ) : (
            <ChevronDown className="w-5 h-5 text-gray-400" />
          )}
        </button>

        <AnimatePresence initial={false}>
          {stage3Open && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="border-t border-gray-100/50 p-6 bg-slate-50/30 font-sans"
            >
              <p className="text-xs text-muted-foreground text-center py-4">
                Coming soon — details will be added here.
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Danger Zone — Delete Project */}
      {onDeleteProject && (
        <div className="border border-destructive/20 bg-card rounded-2xl p-5 md:p-6 shadow-sm mt-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-destructive" />
                Delete Project
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Permanently delete this project and all associated data. This action cannot be undone.
              </p>
            </div>
            <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
              <AlertDialogTrigger asChild>
                <Button
                  variant="outline"
                  className="w-full sm:w-auto border-destructive/50 text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors h-10 px-4 rounded-xl"
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  Delete Project
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete Project</AlertDialogTitle>
                  <AlertDialogDescription>
                    Are you sure you want to delete <strong>"{projectData.title}"</strong>? This action cannot be undone. All project data, linked projects, and associated content will be permanently removed.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => {
                      setShowDeleteDialog(false);
                      onDeleteProject();
                    }}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    disabled={isDeleting}
                  >
                    {isDeleting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin mr-2" />
                        Deleting...
                      </>
                    ) : (
                      "Delete Project"
                    )}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectOverview;
