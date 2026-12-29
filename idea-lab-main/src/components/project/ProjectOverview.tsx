import { isStoreApp } from "@/lib/platform";
import { shareLink } from "@/lib/share";
import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { BarChart3, ChevronDown, Layers, Trash2, Users } from "lucide-react";
import { Avatar, CardSkeletons, SectionTitle, Stat } from "@/components/feed/FeedParts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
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
  const [directoryFailed, setDirectoryFailed] = useState(false);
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
      setDirectoryFailed(false);
    } catch {
      setDirectoryFailed(true);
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
        nextVal ? `Saved ${entry.name} to your Shortlist` : `Removed ${entry.name} from your Shortlist`
      );
      await loadDirectory();
      setSelectedEntry((prev) =>
        prev && prev.id === entry.id ? { ...prev, shortlisted: nextVal } : prev
      );
    } catch (err: any) {
      toast.error(err?.message || "Could not update your Shortlist.");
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
    shareLink(url, projectData.title);
  };

  const handleViewBlog = () => {
    const url = generateShareableUrl(projectId, projectData.title);
    if (isStoreApp()) navigate(new URL(url).pathname);
    else window.open(url, "_blank");
  };

  const handleTestChatbot = () => {
    navigate(`/project/${projectId}?tab=chatbot`);
  };

  const live = spotlightAnalytics;
  const visitors = live?.spotlightOpens ?? live?.pitchViews ?? 0;
  const numbers: Array<[string, number]> = [
    ["Views", live?.pitchViews ?? 0],
    ["Interested", live?.interestClicks ?? 0],
    ["Access requests", live?.accessRequestsCount ?? 0],
    ["Followers", live?.followsCount ?? 0],
    ["Chatbot questions", live?.chatbotInteractions ?? 0],
    ["Feedback", live?.feedbackSubmissions ?? 0],
  ];
  const steps: Array<[string, number]> = [
    ["Opened your Spotlight", visitors],
    ["Asked the chatbot", live?.chatbotInteractions ?? totalQuestions],
    ["Sent feedback", live?.feedbackSubmissions ?? totalFeedback],
  ];
  const people: Array<{ title: string; list: AudienceExplorerEntry[]; empty: string }> = [
    { title: "Viewers", list: directory.viewers, empty: "No views yet. Share your Spotlight or Pitch." },
    { title: "Interacted", list: directory.interacted, empty: "Nobody has asked, replied or shown interest yet." },
  ];

  const renderPerson = (entry: AudienceExplorerEntry) => (
    <li key={entry.id}>
      <button
        type="button"
        onClick={() => setSelectedEntry(entry)}
        className="flex min-h-14 w-full items-center gap-3 rounded-2xl p-2 text-left transition-colors hover:bg-muted"
      >
        <Avatar name={entry.name} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold">{entry.name}</span>
          <span className="block truncate text-[13px] text-muted-foreground">
            {[entry.interestTagLabel, entry.domainName || entry.occupation].filter(Boolean).join(", ") || "Explorer"}
          </span>
        </span>
        {entry.grade && <PioneerGradeBadge grade={entry.grade as PioneerGrade} size="sm" />}
      </button>
    </li>
  );

  if (audienceLoading) return <CardSkeletons label="Loading your overview" className="mx-auto max-w-6xl" />;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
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

      <section className="rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-6">
        <SectionTitle icon={BarChart3}>
          Your Spotlight <span className="text-link">so far</span>
        </SectionTitle>
        <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {numbers.map(([label, value]) => (
            <Stat key={label} value={value} label={label} />
          ))}
        </dl>

        <h3 className="mt-6 text-base font-bold">From visit to feedback</h3>
        <ul className="mt-3 space-y-4">
          {steps.map(([label, count], i) => {
            const share = visitors > 0 ? Math.min(100, Math.round((count / visitors) * 100)) : 0;
            return (
              <li key={label}>
                <p className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-semibold">{label}</span>
                  <span className="text-muted-foreground">
                    <span className="font-bold text-foreground">{count}</span>
                    {i > 0 && visitors > 0 && ` (${share}%)`}
                  </span>
                </p>
                <div aria-hidden="true" className="mt-2 h-2.5 overflow-hidden rounded-full border border-border bg-muted">
                  <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${share}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {people.map(({ title, list, empty }) => (
          <section key={title} className="rounded-3xl border border-border bg-card shadow-sm p-5 sm:p-6">
            <div className="flex min-h-11 items-center justify-between gap-3">
              <SectionTitle icon={Users}>
                {title} <span className="text-link">{list.length}</span>
              </SectionTitle>
              {onOpenAudienceTab && list.length > 0 && (
                <button type="button" onClick={onOpenAudienceTab} className="min-h-11 rounded-full px-3 text-sm font-semibold text-link hover:bg-tint">
                  See all<span className="sr-only"> {title.toLowerCase()}</span>
                </button>
              )}
            </div>
            {directoryLoading ? (
              <p role="status" className="py-6 text-base text-muted-foreground">
                Loading
              </p>
            ) : directoryFailed && list.length === 0 ? (
              <p role="alert" className="mt-1 text-base text-muted-foreground">
                Could not load this.{" "}
                <button type="button" onClick={loadDirectory} className="min-h-11 font-semibold text-link hover:underline">
                  Try again
                </button>
              </p>
            ) : list.length === 0 ? (
              <p className="mt-1 text-base text-muted-foreground">{empty}</p>
            ) : (
              <ul className="-mx-2 mt-2">{list.slice(0, 6).map(renderPerson)}</ul>
            )}
          </section>
        ))}
      </div>

      <section className="rounded-3xl border border-border bg-card shadow-sm">
        <h2>
          <button
            type="button"
            aria-expanded={stage3Open}
            onClick={() => setStage3Open((prev) => !prev)}
            className="flex min-h-16 w-full items-center justify-between gap-3 rounded-3xl px-5 text-left text-xl font-bold tracking-tight sm:px-6"
          >
            <span className="flex items-center gap-2.5">
              <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-lg border border-link/25 bg-tint text-icon">
                <Layers className="h-[18px] w-[18px]" />
              </span>
              Stage 3
              <span className="text-base font-bold text-link">
                {directory.shortlisted.length}
              </span>
            </span>
            <ChevronDown className={cn("h-5 w-5 text-icon transition-transform", stage3Open && "rotate-180")} aria-hidden="true" />
          </button>
        </h2>
        {stage3Open && (
          <div className="border-t border-border px-5 pb-5 pt-4 sm:px-6 sm:pb-6">
            {directoryLoading ? (
              <p role="status" className="py-4 text-sm text-muted-foreground">
                Loading shortlist...
              </p>
            ) : directory.shortlisted.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">
                No one has been moved to the Shortlist yet. Save Explorers in the Audience tab to list them here.
              </p>
            ) : (
              <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {directory.shortlisted.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex min-h-14 cursor-default select-none items-center gap-3 rounded-2xl border border-border bg-muted/25 p-3"
                  >
                    <Avatar name={entry.name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-foreground">
                        {entry.name}
                      </p>
                      <p className="truncate text-[13px] text-muted-foreground">
                        {[
                          entry.username ? `@${entry.username}` : null,
                          entry.interestTagLabel,
                          entry.domainName || entry.occupation,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Explorer"}
                      </p>
                    </div>
                    {entry.grade && (
                      <PioneerGradeBadge grade={entry.grade as PioneerGrade} size="sm" />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {onDeleteProject && (
        <section className="flex flex-col gap-4 rounded-3xl border border-border bg-card shadow-sm p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <SectionTitle icon={Trash2}>Delete this project</SectionTitle>
            <p className="mt-1 text-sm text-muted-foreground">This removes everything in it. You cannot undo it.</p>
          </div>
          <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
            <AlertDialogTrigger asChild>
              <Button variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground">
                Delete project
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {projectData.title}?</AlertDialogTitle>
                <AlertDialogDescription>
                  The page, the chatbot, linked projects and all feedback will be removed for good. You cannot undo this.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep it</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    setShowDeleteDialog(false);
                    onDeleteProject();
                  }}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  disabled={isDeleting}
                >
                  {isDeleting ? "Deleting" : "Delete project"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </section>
      )}
    </div>
  );
};

export default ProjectOverview;
