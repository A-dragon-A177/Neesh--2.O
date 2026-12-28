import { useState, useEffect, useCallback, useRef } from "react";
import { Link, useParams, useNavigate, useSearchParams } from "react-router-dom";
import { getSpotlightTitle } from "@/lib/spotlightTitles";
import { mergeSectionsWithValidationAnswers } from "@/lib/spotlightSections";
import defaultChatbotAvatar from "@/assets/chatbot-avatar.png";
import { Button } from "@/components/ui/button";
import {
  ChevronLeft,
  Eye,
  Sparkles,
  ExternalLink,
  Loader2,
  Bot,
  Clapperboard,
  Compass,
  Share2,
  Lock,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import apiClient from "@/lib/api";

import AudienceHub from "@/components/project/AudienceHub";
import type { ChatbotCreditsStatus } from "@/components/project/ChatbotCreditsGate";
import ElevatorPitchTab from "@/components/project/ElevatorPitchTab";
import { useNotifications } from "@/hooks/useNotifications";
import ProjectOverview from "@/components/project/ProjectOverview";
import CreateProjectWizard from "@/components/project/CreateProjectWizard";
import { useCoverImage } from "@/hooks/useCoverImage";
import { useProjects, type Project as ProjectType } from "@/hooks/useProjects";
import { useBlogs } from "@/hooks/useBlogs";
import KnowledgeTab from "@/components/project/KnowledgeTab";
import ShareProgressModal from "@/components/project/ShareProgressModal";
import ProjectSidebar from "@/components/project/ProjectSidebar";
import ProjectMobileNav from "@/components/project/ProjectMobileNav";
import SpotlightEditorTab from "@/components/project/SpotlightEditorTab";
import { useAudienceData } from "@/hooks/useAudienceData";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { uploadFileToStorage, migrateBase64ToStorage, isBase64 } from "@/lib/storage";
import GuidedProductTour from "@/components/project/GuidedProductTour";

const Project = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const { profile } = useProfile();
  const { getProject, updateProject, deleteProject, publishProject, unpublishProject } = useProjects();
  const { getBlog, upsertBlog } = useBlogs();
  const [chatbotCredits, setChatbotCredits] = useState<ChatbotCreditsStatus | null>(null);
  const [chatbotCreditsLoading, setChatbotCreditsLoading] = useState(false);

  const [project, setProject] = useState<ProjectType | null>(null);
  const [projectLoading, setProjectLoading] = useState(true);
  const [isTogglingPublish, setIsTogglingPublish] = useState(false);

  const isPublished = String(project?.status || "").toLowerCase() === "published";

  const handleTogglePublish = async () => {
    if (!project || !id || isTogglingPublish) return;
    setIsTogglingPublish(true);
    try {
      const updated = isPublished ? await unpublishProject(id) : await publishProject(id);
      if (updated) {
        setProject(updated);
        toast.success(
          isPublished ? "Spotlight moved to Draft (hidden from public)." : "Spotlight published! Now live in public reels & pages."
        );
      }
    } finally {
      setIsTogglingPublish(false);
    }
  };

  const [activeTab, setActiveTab] = useState<"overview" | "blog" | "knowledge" | "elevator-pitch" | "chatbot" | "audience">(() => {
    const tab = searchParams.get('tab');
    if (tab === 'inbox' || tab === 'audience') return 'audience';
    if (tab && ['overview', 'blog', 'knowledge', 'elevator-pitch', 'chatbot', 'audience'].includes(tab)) {
      return tab as any;
    }
    return 'overview';
  });

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'inbox') {
      setActiveTab('audience');
      return;
    }
    if (tab && ['overview', 'blog', 'knowledge', 'elevator-pitch', 'chatbot', 'audience'].includes(tab)) {
      setActiveTab(tab as any);
    }
  }, [searchParams]);

  const handleTabChange = (tab: "overview" | "blog" | "knowledge" | "elevator-pitch" | "chatbot" | "audience") => {
    setActiveTab(tab);
    const newParams = new URLSearchParams(searchParams);
    if (tab === "overview") {
      newParams.delete("tab");
    } else {
      newParams.set("tab", tab);
    }
    navigate({ search: newParams.toString() ? `?${newParams.toString()}` : "" }, { replace: true });
  };

  useEffect(() => {
    if (!id || activeTab !== 'chatbot') return;
    setChatbotCreditsLoading(true);
    apiClient
      .get<ChatbotCreditsStatus>(`/api/projects/${id}/chatbot-credits`)
      .then((res) => setChatbotCredits(res))
      .catch(() => setChatbotCredits(null))
      .finally(() => setChatbotCreditsLoading(false));
  }, [id, activeTab]);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const { coverImage, uploading, uploadCoverImage, removeCoverImage } = useCoverImage(id);
  const { badgeCount, fetchBadgeCount, clusters, fetchClusters } = useNotifications(id);
  const { members: audienceMembers } = useAudienceData(id);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isMoreSheetOpen, setIsMoreSheetOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);

  // Pre-formatted Share Progress text & OG image URL
  const origin = typeof window !== 'undefined' && window.location.origin ? window.location.origin : 'https://neesh-2-o.vercel.app';
  const publicSlug = (project as any)?.slug || (project?.title ? project.title.toLowerCase().replace(/[^\w\s-]/g, '').replace(/[\s_-]+/g, '-') : 'idea');
  const publicUrl = `${origin}/p/${publicSlug}-${project?.id || id}`;
  const healthScore = (project as any)?.score || 88;
  const detectedGap = (project as any)?.keyGap || "Pricing model & technical specifications clarity";
  const ogImageUrl = `${origin}/api/og-share?title=${encodeURIComponent(project?.title || "Startup Idea")}&score=${healthScore}&gap=${encodeURIComponent(detectedGap)}&industry=${encodeURIComponent(project?.industry || "SaaS")}`;

  const sharePostText = `Validating my startup concept "${project?.title || "Startup Idea"}" on @NeeshAI! 🚀\n\n📊 Current Idea Health Score: ${healthScore}/100\n💡 Key Customer Gap Detected: ${detectedGap}\n\nCheck out the pitch reel & ask our AI chatbot questions here:\n${publicUrl}\n\n#buildinpublic #startups #NeeshAI`;
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);

  // Auto-start guided product tour for newly created projects when landing on overview
  useEffect(() => {
    if (id && !searchParams.get('tab')) {
      const tourKey = `guided_tour_seen_${id}`;
      const isNew = searchParams.get('new') === 'true' || searchParams.get('tour') === 'true';
      if (isNew || !localStorage.getItem(tourKey)) {
        setIsTourOpen(true);
      }
    }
  }, [id, searchParams]);

  const handleCloseTour = () => {
    setIsTourOpen(false);
    if (id) {
      localStorage.setItem(`guided_tour_seen_${id}`, "true");
    }
  };

  // Auto-open wizard if shareable resume link or Spark conversion redirected here
  useEffect(() => {
    if (searchParams.get('resume') === 'true' || searchParams.get('fromSpark') === 'true') {
      setIsWizardOpen(true);
    }
  }, [searchParams]);

  const [sections, setSections] = useState<Array<{
    id: string;
    title: string;
    content: string;
    type: string;
    sectionTitle?: string;
    imageUrl?: string;
    videoUrl?: string;
    feedbackTitle?: string;
    feedbackDescription?: string;
    feedbackFields?: Array<{
      id: string;
      type: string;
      label: string;
      placeholder?: string;
      required: boolean;
      options?: string[];
      scaleMin?: number;
      scaleMax?: number;
      scaleMinLabel?: string;
      scaleMaxLabel?: string;
    }>;
  }>>([
    { id: "1", title: "Introduction", content: "", type: "text" },
  ]);

  const [interestTags, setInterestTags] = useState<Array<{ id: string; label: string; priority: number; color?: string }>>([
    { id: "1", label: "Pilot Users", priority: 1, color: "#FFD700" },
    { id: "2", label: "Investment", priority: 2, color: "#C0C0C0" },
    { id: "3", label: "Crowdfunding", priority: 3, color: "#CD7F32" },
    { id: "4", label: "Join Team", priority: 4, color: "#94A3B8" },
  ]);
  const [isSavingTags, setIsSavingTags] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const blogHydratedRef = useRef(false);

  // Load project from database
  useEffect(() => {
    const loadProject = async () => {
      if (!id) return;
      setProjectLoading(true);
      const data = await getProject(id);
      if (data) {
        setProject(data);
      } else {
        toast.error("Project not found");
        navigate("/dashboard");
      }
      setProjectLoading(false);
    };
    loadProject();
  }, [id]);

  // Load blog data
  useEffect(() => {
    const loadBlog = async () => {
      if (!id || !project) return;
      const blog = await getBlog(id);
      const rawTags = blog?.interest_tags || (blog as any)?.interestTags;
      if (rawTags && Array.isArray(rawTags) && rawTags.length > 0) {
        const normalized = rawTags.map((t: any, i: number) => ({
          id: t?.id ? String(t.id) : String(i + 1),
          label: typeof t === "string" ? t : (t?.label || t?.name || `Tag ${i + 1}`),
          priority: typeof t?.priority === "number" ? t.priority : i + 1,
          color: t?.color,
        }));
        setInterestTags(normalized);
      }

      const loadedSections = mergeSectionsWithValidationAnswers({
        existingCustomFields: blog?.custom_fields || null,
        validationAnswers: project?.validation_answers || null,
        introduction: blog?.introduction || project?.introduction || project?.one_line_summary || "",
        content: blog?.content || project?.description || "",
        industry: project?.industry || null,
      });

      setSections(loadedSections);
      blogHydratedRef.current = true;
    };
    loadBlog();
  }, [id, project?.id, project?.validation_answers, project?.industry]);

  // Debounced autosave for Spotlight editor changes (Item 18)
  useEffect(() => {
    if (!id || !blogHydratedRef.current || activeTab !== "blog") return;
    const timer = setTimeout(async () => {
      try {
        setAutosaveStatus("saving");
        const introSection = sections.find((s) => s.id === "1");
        const contentSection = sections.find((s) => s.id === "2");
        const customSections = sections.filter((s) => s.id !== "1" && s.id !== "2");
        const customFields = customSections.map((s, index) => {
          if (s.type === "feedback") {
            return {
              id: s.id,
              type: "feedback",
              title: s.feedbackTitle || s.title,
              description: s.feedbackDescription || s.content,
              fields: s.feedbackFields || [],
              order: index,
            };
          }
          if (s.type === "image") {
            const val = s.imageUrl || s.content || "";
            if (isBase64(val)) return { id: s.id, type: "image", value: "", order: index };
            return { id: s.id, type: "image", value: val, order: index };
          }
          if (s.type === "video") {
            const val = s.videoUrl || s.content || "";
            if (isBase64(val)) return { id: s.id, type: "video", value: "", order: index };
            return { id: s.id, type: "video", value: val, order: index };
          }
          return {
            id: s.id,
            type: s.type,
            value: s.content,
            order: index,
            sectionTitle: s.sectionTitle || s.title,
          };
        });
        await upsertBlog(id, {
          heading: project?.title,
          cover_image_url: coverImage && !isBase64(coverImage) ? coverImage : undefined,
          introduction: introSection?.content || "",
          content: contentSection?.content || "",
          custom_fields: customFields,
          interest_tags: interestTags,
        });
        setAutosaveStatus("saved");
      } catch {
        setAutosaveStatus("idle");
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [id, activeTab, sections, project?.title, coverImage, interestTags]);

  const handleSaveTags = async (updatedTags: Array<{ id: string; label: string; priority: number; color?: string }>) => {
    setInterestTags(updatedTags);
    if (!id) return;
    setIsSavingTags(true);
    try {
      const introSection = sections.find(s => s.id === "1");
      const contentSection = sections.find(s => s.id === "2");
      const customSections = sections.filter(s => s.id !== "1" && s.id !== "2");

      const customFields = customSections.map((s, index) => {
        if (s.type === "feedback") {
          return {
            id: s.id,
            type: "feedback",
            title: s.feedbackTitle || s.title,
            description: s.feedbackDescription || s.content,
            fields: s.feedbackFields || [],
            order: index,
          };
        }
        if (s.type === "image") {
          return {
            id: s.id,
            type: "image",
            value: s.imageUrl || s.content || "",
            order: index,
          };
        }
        if (s.type === "video") {
          return {
            id: s.id,
            type: "video",
            value: s.videoUrl || s.content || "",
            order: index,
          };
        }
        return {
          id: s.id,
          type: s.type,
          value: s.content,
          order: index,
          sectionTitle: s.sectionTitle || s.title,
        };
      });

      const blogData = {
        heading: project?.title,
        cover_image_url: coverImage || undefined,
        introduction: introSection?.content || "",
        content: contentSection?.content || "",
        custom_fields: customFields,
        interest_tags: updatedTags,
      };

      await upsertBlog(id, blogData);
    } catch (err) {
      console.error("Failed to auto-save interest tags:", err);
      toast.error("Failed to auto-save interest tags");
    } finally {
      setIsSavingTags(false);
    }
  };

  const handleSaveBlog = async () => {
    if (!id) return;
    setIsSaving(true);
    try {
      const introSection = sections.find(s => s.id === "1");
      const contentSection = sections.find(s => s.id === "2");
      const customSections = sections.filter(s => s.id !== "1" && s.id !== "2");

      const customFields = await Promise.all(
        customSections.map(async (s, index) => {
          if (s.type === "feedback") {
            return {
              id: s.id,
              type: "feedback",
              title: s.feedbackTitle || s.title,
              description: s.feedbackDescription || s.content,
              fields: s.feedbackFields || [],
              order: index,
            };
          }
          if (s.type === "image") {
            const imgValue = s.imageUrl || s.content || "";
            const finalUrl = isBase64(imgValue)
              ? await migrateBase64ToStorage(id, imgValue, "image")
              : imgValue;
            return {
              id: s.id,
              type: "image",
              value: finalUrl,
              order: index,
            };
          }
          if (s.type === "video") {
            const vidValue = s.videoUrl || s.content || "";
            const finalUrl = isBase64(vidValue)
              ? await migrateBase64ToStorage(id, vidValue, "video")
              : vidValue;
            return {
              id: s.id,
              type: "video",
              value: finalUrl,
              order: index,
            };
          }
          return {
            id: s.id,
            type: s.type,
            value: s.content,
            order: index,
            sectionTitle: s.sectionTitle || s.title,
          };
        })
      );

      const finalCoverUrl = isBase64(coverImage || "")
        ? await migrateBase64ToStorage(id, coverImage, "cover")
        : (coverImage || undefined);

      const blogData = {
        heading: project?.title,
        cover_image_url: finalCoverUrl,
        introduction: introSection?.content || "",
        content: contentSection?.content || "",
        custom_fields: customFields,
        interest_tags: interestTags,
      };

      await upsertBlog(id, blogData);

      if (project) {
        await updateProject(id, { title: project.title });
      }
      toast.success("Blog saved successfully");
    } catch (err) {
      toast.error("Failed to save blog");
    } finally {
      setIsSaving(false);
    }
  };







  const handleDeleteProject = async () => {
    if (!id) return;
    setIsDeleting(true);
    try {
      const success = await deleteProject(id);
      if (success) {
        navigate("/dashboard");
      }
    } catch (err) {
      toast.error("Failed to delete project");
    } finally {
      setIsDeleting(false);
    }
  };

  // Show loading state while project is being fetched
  if (projectLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Loading project...</p>
        </div>
      </div>
    );
  }

  // Show error if project not found
  if (!project) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <p className="text-destructive mb-4">Project not found</p>
          <Link to="/dashboard">
            <Button>Back to Dashboard</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex">
      <ProjectSidebar
        sidebarCollapsed={sidebarCollapsed}
        setSidebarCollapsed={setSidebarCollapsed}
        activeTab={activeTab}
        setActiveTab={handleTabChange}
        projectTitle={project.title}
        badgeCount={badgeCount}
      />

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Header - visible only on mobile */}
        <header className="md:hidden h-14 bg-card border-b border-border/50 flex items-center justify-between px-4 shadow-sm sticky top-0 z-30">
          <div className="flex items-center gap-2 min-w-0">
            <Link to="/dashboard" className="flex items-center justify-center w-9 h-9 rounded-lg bg-muted hover:bg-muted/80 transition-colors flex-shrink-0">
              <ChevronLeft className="w-5 h-5" />
            </Link>
            <span className="text-sm font-semibold truncate max-w-[120px]">{project.title}</span>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${isPublished
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-amber-50 text-amber-800 border-amber-200"
                }`}
            >
              {isPublished ? "Published" : "Draft"}
            </span>
            <Button
              size="sm"
              variant={isPublished ? "outline" : "default"}
              disabled={isTogglingPublish}
              onClick={handleTogglePublish}
              className="h-8 px-2.5 text-xs font-bold"
            >
              {isTogglingPublish ? "..." : isPublished ? "Unpublish" : "Publish"}
            </Button>
            <button
              onClick={() => setIsShareModalOpen(true)}
              className="p-1.5 rounded-lg bg-[#09daed]/10 text-[#09daed] hover:bg-[#09daed]/20 flex items-center justify-center transition-colors font-medium text-xs gap-1"
              title="Share Progress"
            >
              <Share2 className="w-4 h-4" />
            </button>
            <button
              onClick={() => setIsTourOpen(true)}
              className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100 flex items-center justify-center transition-colors"
              title="Start Guided Tour"
            >
              <Compass className="w-4 h-4" />
            </button>
            {activeTab === "blog" && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1 h-8 px-2 text-xs"
                  onClick={async () => {
                    await handleSaveBlog();
                    navigate(`/project/${id}/preview`);
                  }}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline">Preview</span>
                </Button>
                <Button
                  size="sm"
                  className="h-8 px-3 text-xs"
                  onClick={handleSaveBlog}
                  disabled={isSaving}
                >
                  {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Save"}
                </Button>
              </>
            )}
          </div>
        </header>

        {/* Desktop Top Header - hidden on mobile */}
        <header className="hidden md:flex h-16 bg-card border-b border-border/50 items-center justify-between px-6 shadow-sm">
          <div className="flex items-center gap-3">
            <span
              id="spotlight-publish-status"
              className={`px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider border ${isPublished
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-amber-50 text-amber-800 border-amber-200"
                }`}
            >
              {isPublished ? "Published" : "Draft"}
            </span>
            <Button
              id="publish-spotlight-btn"
              size="sm"
              variant={isPublished ? "outline" : "default"}
              disabled={isTogglingPublish}
              onClick={handleTogglePublish}
              className={`rounded-xl font-bold ${isPublished
                ? "border-slate-300 text-slate-800 hover:bg-slate-100"
                : "bg-[#0E7C86] hover:bg-[#0B666E] text-white"
                }`}
            >
              {isTogglingPublish ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
              ) : null}
              {isPublished ? "Unpublish" : "Publish Spotlight"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsShareModalOpen(true)}
              className="rounded-xl gap-1.5 border-[#09daed]/50 text-[#09daed] hover:bg-[#09daed]/10 font-semibold"
            >
              <Share2 className="w-4 h-4 text-[#09daed]" />
              Share Progress
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsTourOpen(true)}
              className="rounded-xl gap-1.5 border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-semibold"
            >
              <Compass className="w-4 h-4 text-indigo-600" />
              Guided Tour
            </Button>
            {activeTab === "blog" && (
              <>
                <Link to={`/project/${id}/preview`}>
                  <Button variant="outline" size="sm" className="rounded-xl gap-2">
                    <ExternalLink className="w-4 h-4" />
                    View Blog
                  </Button>
                </Link>
                <Link to={`/project/${id}/feedback`}>
                  <Button variant="outline" size="sm" className="rounded-xl">
                    <Sparkles className="w-4 h-4" />
                    Feedback
                  </Button>
                </Link>
              </>
            )}
          </div>

          <div className="flex items-center gap-3">
            {activeTab === "blog" && (
              <>
                {autosaveStatus !== "idle" && (
                  <span className="text-xs text-muted-foreground font-medium">
                    {autosaveStatus === "saving" ? "Autosaving..." : "Autosaved"}
                  </span>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={async () => {
                    await handleSaveBlog();
                    navigate(`/project/${id}/preview`);
                  }}
                >
                  <Eye className="w-4 h-4" />
                  Preview
                </Button>
                <Button
                  size="sm"
                  onClick={handleSaveBlog}
                  disabled={isSaving}
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  {isSaving ? "Saving..." : "Save"}
                </Button>
              </>
            )}
            <div className="w-10 h-10 rounded-full bg-muted overflow-hidden ring-2 ring-border/50">
              {profile?.profileImageUrl ? (
                <img
                  src={profile.profileImageUrl}
                  alt="User"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <span className="text-sm font-semibold text-muted-foreground">
                    {user?.email?.charAt(0).toUpperCase() || "U"}
                  </span>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Content Area */}
        <main className="flex-1 overflow-auto p-4 md:p-8 bg-background has-bottom-nav md:pb-8">

          {activeTab === "overview" && project && (
            <>
              <ProjectOverview
                projectId={id || "1"}
                projectData={{
                  title: project.title,
                  summary: project.one_line_summary || "",
                  description: project.description || "",
                  status: project.status,
                  onboardingCompleted: project.onboarding_completed,
                  elevatorPitchUrl: project.elevator_pitch_url || null,
                  earlyAccessPrice: project.early_access_price,
                  createdAt: project.created_at,
                }}
                validationAnswers={project.validation_answers || null}
                questionsData={clusters.slice(0, 5).map((q) => ({
                  question: q.canonicalQuestion,
                  count: q.totalAskCount,
                  answeredCount: q.status === "answered" ? q.totalAskCount : 0,
                }))}
                onDeleteProject={handleDeleteProject}
                isDeleting={isDeleting}
                onUpdateProject={async (pid, input) => {
                  const updated = await updateProject(pid, input);
                  if (updated) setProject(updated);
                  return updated;
                }}
                onOpenAudienceTab={() => handleTabChange("audience")}
              />
              {isWizardOpen && (
                <CreateProjectWizard
                  project={project}
                  fromSpark={searchParams.get('fromSpark') === 'true'}
                  onClose={() => setIsWizardOpen(false)}
                  createProject={async () => null}
                  updateProject={updateProject}
                  upsertBlog={upsertBlog}
                  onProjectCreated={(updatedProject, opts) => {
                    setProject(updatedProject);
                    setIsWizardOpen(false);
                    if (opts?.openEditor) {
                      handleTabChange("blog");
                    }
                  }}
                  canCreateProject={true}
                />
              )}
            </>
          )}

          {activeTab === "blog" && (
            <SpotlightEditorTab
              projectTitle={project?.title || ""}
              onTitleChange={(newTitle) =>
                setProject((prev) => (prev ? { ...prev, title: newTitle } : null))
              }
              coverImage={coverImage}
              uploadingCover={uploading}
              onCoverImageUpload={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadCoverImage(file);
              }}
              onRemoveCoverImage={removeCoverImage}
              sections={sections}
              setSections={setSections}
              onSectionImageUpload={async (sectionId, file) => {
                if (!id) return;
                const tempUrl = URL.createObjectURL(file);
                setSections((prev) =>
                  prev.map((s) =>
                    s.id === sectionId
                      ? { ...s, imageUrl: tempUrl, content: file.name }
                      : s
                  )
                );
                try {
                  const { compressImage } = await import("@/lib/imageUtils");
                  const compressed = await compressImage(file);
                  const storageUrl = await uploadFileToStorage(id, compressed, "image");
                  URL.revokeObjectURL(tempUrl);
                  setSections((prev) =>
                    prev.map((s) =>
                      s.id === sectionId
                        ? { ...s, imageUrl: storageUrl, content: storageUrl }
                        : s
                    )
                  );
                  toast.success("Image uploaded successfully");
                } catch (err) {
                  toast.error("Failed to upload image. Save to retry.");
                }
              }}
              onSectionVideoUpload={async (sectionId, file) => {
                if (!id) return;
                const tempUrl = URL.createObjectURL(file);
                setSections((prev) =>
                  prev.map((s) =>
                    s.id === sectionId
                      ? { ...s, videoUrl: tempUrl, content: file.name }
                      : s
                  )
                );
                try {
                  const storageUrl = await uploadFileToStorage(id, file, "video");
                  URL.revokeObjectURL(tempUrl);
                  setSections((prev) =>
                    prev.map((s) =>
                      s.id === sectionId
                        ? { ...s, videoUrl: storageUrl, content: storageUrl }
                        : s
                    )
                  );
                  toast.success("Video uploaded successfully");
                } catch (err) {
                  toast.error("Failed to upload video. Save to retry.");
                }
              }}
              interestTags={interestTags}
              setInterestTags={setInterestTags}
              onSaveTags={handleSaveTags}
              isSavingTags={isSavingTags}
            />
          )}

          {activeTab === "audience" && project && (
            <div className="max-w-6xl mx-auto">
              <AudienceHub projectId={id!} />
            </div>
          )}

          {activeTab === "elevator-pitch" && project && (
            <div className="h-full overflow-y-auto p-6">
              <ElevatorPitchTab
                project={project}
                projectId={id!}
                onUpdate={async (pid, input) => {
                  const updated = await updateProject(pid, input);
                  if (updated) setProject(updated);
                  return updated;
                }}
              />
            </div>
          )}

          {activeTab === "knowledge" && (
            <div className="max-w-5xl mx-auto">
              <KnowledgeTab
                projectId={id || "1"}
                kbSearchableInSearch={Boolean(project?.kb_searchable_in_search)}
                onToggleKbSearchable={async (enabled) => {
                  if (!id) return;
                  const updated = await updateProject(id, { kb_searchable_in_search: enabled });
                  if (updated) setProject(updated);
                }}
              />
            </div>
          )}

          {activeTab === "chatbot" && (
            <div className="max-w-4xl mx-auto">
              {chatbotCreditsLoading ? (
                <div className="bg-card rounded-2xl border border-border/30 p-10 shadow-card flex items-center justify-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="w-5 h-5 animate-spin text-[#0E7C86]" />
                  Checking Chatbot Credits...
                </div>
              ) : !chatbotCredits?.unlocked ? (
                <div className="bg-gradient-to-br from-white via-[#F6FBFC] to-[#85CED1]/15 rounded-2xl border-2 border-[#0E7C86] p-8 shadow-card text-center space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-[#85CED1]/25 border border-[#85CED1] flex items-center justify-center mx-auto text-[#0E7C86]">
                    <Lock className="w-8 h-8" />
                  </div>
                  <div>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-sm bg-amber-100 text-amber-800 text-[10px] font-extrabold uppercase tracking-wider mb-2">
                      Subscription Locked
                    </span>
                    <h2 className="font-display font-bold text-2xl text-slate-950">
                      RAG Chatbot Requires Credits
                    </h2>
                    <p className="text-sm text-slate-600 mt-2 max-w-md mx-auto leading-relaxed">
                      Because your AI chatbot runs real RAG embeddings and LLM inference, you need <strong>Chatbot Credits</strong> to unlock it. <strong>1 credit = 1 Explorer Q&amp;A</strong>.
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-2 px-4 py-2 rounded-sm bg-white border border-slate-200 text-xs font-bold text-slate-700">
                    Credits Remaining: <span className="text-slate-950 font-black">0</span>
                  </div>
                  <div>
                    <Button
                      size="lg"
                      onClick={() => handleTabChange("knowledge")}
                      className="rounded-xl gap-2 bg-[#0E7C86] hover:bg-[#0B666E] text-white font-bold"
                    >
                      <Zap className="w-4 h-4" />
                      Unlock Chatbot (Go to Train Your Bot)
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="bg-card rounded-2xl border border-border/30 p-8 shadow-card text-center space-y-5">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                    <Zap className="w-3.5 h-3.5" />
                    {chatbotCredits.creditsRemaining.toLocaleString()} Credits Remaining (~{chatbotCredits.questionsRemaining.toLocaleString()} Q&amp;As)
                  </div>
                  <div className="w-32 h-32 flex items-center justify-center mx-auto">
                    <img src={defaultChatbotAvatar} alt="Chatbot" className="w-full h-full object-contain drop-shadow-md" />
                  </div>
                  <h2 className="font-display font-semibold text-2xl">Test Your Chatbot</h2>
                  <p className="text-muted-foreground max-w-md mx-auto">
                    Open your live Spotlight page to test responses powered by your uploaded knowledge base.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <Link to={`/p/${publicSlug}-${project?.id || id}`}>
                      <Button size="lg" className="rounded-xl gap-2">
                        <ExternalLink className="w-5 h-5" />
                        Open Spotlight Chatbot
                      </Button>
                    </Link>
                    <Button
                      variant="outline"
                      size="lg"
                      onClick={() => handleTabChange("knowledge")}
                      className="rounded-xl"
                    >
                      Manage Credits &amp; KB
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>


      <ProjectMobileNav
        activeTab={activeTab}
        setActiveTab={handleTabChange}
        badgeCount={badgeCount}
        isMoreSheetOpen={isMoreSheetOpen}
        setIsMoreSheetOpen={setIsMoreSheetOpen}
      />

      <ShareProgressModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        projectTitle={project?.title || "Startup Idea"}
        sharePostText={sharePostText}
        ogImageUrl={ogImageUrl}
        coverImageUrl={coverImage}
        publicUrl={publicUrl}
      />

      <GuidedProductTour
        isOpen={isTourOpen}
        onClose={handleCloseTour}
        currentTab={activeTab}
        onSelectTab={(tab) => handleTabChange(tab as any)}
      />
    </div>
  );
};

export default Project;