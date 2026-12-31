import { useState, useEffect, useCallback, useRef } from "react";
import { Link, useParams, useNavigate, useSearchParams } from "react-router-dom";
import { getSpotlightTitle } from "@/lib/spotlightTitles";
import { mergeSectionsWithValidationAnswers } from "@/lib/spotlightSections";
import defaultChatbotAvatar from "@/assets/chatbot-avatar.png";
import { Button } from "@/components/ui/button";
import { ChevronLeft, Loader2, MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CardSkeletons, Notice, Stat, Tag } from "@/components/feed/FeedParts";
import { isAnswered } from "@/components/project/questionStatus";
import { toast } from "sonner";
import apiClient from "@/lib/api";

import AudienceHub from "@/components/project/AudienceHub";
import { PublicSpotlightRedirect } from "@/components/project/PublicSpotlightRedirect";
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
import { isStoreApp, shareOrigin } from '@/lib/platform';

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
      let botStatus: ChatbotCreditsStatus | null = null;
      if (!isPublished) {
        botStatus = await apiClient
          .get<ChatbotCreditsStatus>(`/api/projects/${id}/chatbot-credits`)
          .catch(() => null);
      }
      const updated = isPublished ? await unpublishProject(id) : await publishProject(id);
      if (updated) {
        setProject(updated);
        if (isPublished) {
          toast.success("Your Spotlight is hidden. Only you can see it.");
        } else if (botStatus?.chatbotEnabled) {
          toast.success("Your Spotlight is live, and its chatbot is on.");
        } else {
          toast.success(
            isStoreApp()
              ? "Your Spotlight is live. The chatbot is not on yet."
              : "Your Spotlight is live. The chatbot stays hidden until you buy credits and upload a document."
          );
        }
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

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => window.innerWidth < 1280);
  const [isSaving, setIsSaving] = useState(false);
  const { coverImage, uploading, uploadCoverImage, removeCoverImage } = useCoverImage(id);
  const { badgeCount, fetchBadgeCount, clusters, fetchClusters } = useNotifications(id);
  const { members: audienceMembers } = useAudienceData(id);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isMoreSheetOpen, setIsMoreSheetOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);

  // Pre-formatted Share Progress text & OG image URL
  const publicSlug = (project as any)?.slug || (project?.title ? project.title.toLowerCase().replace(/[^\w\s-]/g, '').replace(/[\s_-]+/g, '-') : 'idea');
  const publicUrl = `${shareOrigin()}/p/${publicSlug}-${project?.id || id}`;
  const sharePostText = `I am building "${project?.title || "my startup idea"}". Have a look, ask the chatbot anything and tell me what you think.\n\n${publicUrl}\n\n#buildinpublic`;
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
      // Not theirs, or gone: the page below opens the public Spotlight, or says so.
      if (data) setProject(data);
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
      toast.error("We could not save it. Please try again.");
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
      toast.success("Spotlight saved.");
    } catch (err) {
      toast.error("We could not save it. Please try again.");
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
      toast.error("We could not delete it. Please try again.");
    } finally {
      setIsDeleting(false);
    }
  };

  // Show loading state while project is being fetched
  if (projectLoading) return <CardSkeletons label="Loading project" className="mx-auto max-w-3xl p-4 md:p-8" />;

  // Show error if project not found
  if (!project) {
    return (
      <PublicSpotlightRedirect
        projectId={id}
        fallback={
          <div className="mx-auto max-w-xl p-4 md:p-8">
            <Notice title="We could not find this project" text="It may have been deleted, or it belongs to another account.">
              <Button asChild>
                <Link to="/dashboard">Go to your projects</Link>
              </Button>
            </Notice>
          </div>
        }
      />
    );
  }

  const inEditor = activeTab === "blog";
  const openPreview = async () => {
    await handleSaveBlog();
    navigate(`/project/${id}/preview`);
  };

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
        <header className="sticky top-0 z-30 flex min-h-16 items-center gap-2 bg-background/95 px-3 py-2 backdrop-blur md:px-8">
          <Link
            to="/dashboard"
            aria-label="Back to your projects"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-secondary md:-ml-3"
          >
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-bold leading-snug">{project.title}</p>
            <p id="spotlight-publish-status" className="text-[13px] leading-snug text-muted-foreground">
              {isPublished ? "Live" : "Draft, only you can see it"}
              {inEditor && autosaveStatus !== "idle" && (autosaveStatus === "saving" ? ". Saving" : ". Saved")}
            </p>
          </div>

          {inEditor && (
            <>
              <Button variant="secondary" className="hidden lg:inline-flex" onClick={openPreview}>
                Preview
              </Button>
              <Button variant={isPublished ? "default" : "secondary"} onClick={handleSaveBlog} disabled={isSaving}>
                {isSaving && <Loader2 className="animate-spin" aria-hidden="true" />}
                Save
              </Button>
            </>
          )}
          {!isPublished ? (
            <Button
              id="publish-spotlight-btn"
              disabled={isTogglingPublish}
              onClick={handleTogglePublish}
              className={inEditor ? "hidden sm:inline-flex" : undefined}
            >
              {isTogglingPublish && <Loader2 className="animate-spin" aria-hidden="true" />}
              Publish
            </Button>
          ) : (
            !inEditor && <Button onClick={() => setIsShareModalOpen(true)}>Share</Button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="More actions"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-secondary"
              >
                <MoreHorizontal className="h-6 w-6" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 rounded-2xl p-2 [&>*]:min-h-11 [&>*]:cursor-pointer [&>*]:rounded-xl [&>*]:px-3 [&>*]:text-base">
              {inEditor && <DropdownMenuItem onSelect={() => void openPreview()}>Preview</DropdownMenuItem>}
              {inEditor && <DropdownMenuItem onSelect={() => navigate(`/project/${id}/feedback`)}>Feedback</DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => setIsShareModalOpen(true)}>Share</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setIsTourOpen(true)}>Show me around</DropdownMenuItem>
              <DropdownMenuItem disabled={isTogglingPublish} onSelect={() => void handleTogglePublish()}>
                {isPublished ? "Unpublish" : "Publish"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        {/* Content Area */}
        <main className="has-bottom-nav flex-1 bg-background p-4 md:p-8 md:pt-4">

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
                  answeredCount: isAnswered(q.status) ? q.totalAskCount : 0,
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
                  toast.success("Picture added.");
                } catch (err) {
                  toast.error("The picture did not upload. Save to try again.");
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
                  toast.success("Video added.");
                } catch (err) {
                  toast.error("The video did not upload. Save to try again.");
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
            <div>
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
            <div className="mx-auto max-w-2xl">
              {chatbotCreditsLoading ? (
                <CardSkeletons count={1} label="Loading your chatbot" />
              ) : !chatbotCredits?.unlocked ? (
                <div className="hero-card rounded-3xl border border-border p-6 text-center sm:p-10">
                  <img src={defaultChatbotAvatar} alt="" className="mx-auto h-28 w-28 object-contain" />
                  <h1 className="mt-4 text-2xl font-extrabold tracking-tight">Your chatbot needs credits</h1>
                  <p className="mx-auto mt-2 max-w-md text-base text-muted-foreground">
                    Visitors won&apos;t see the Ask the Chatbot option until you buy credits and upload a Knowledge Base document.
                  </p>
                  <Button className="mt-6 w-full sm:w-auto" onClick={() => handleTabChange("knowledge")}>
                    Get credits
                  </Button>
                </div>
              ) : !chatbotCredits?.hasKnowledgeBase ? (
                <div className="hero-card rounded-3xl border border-border p-6 text-center sm:p-10">
                  <img src={defaultChatbotAvatar} alt="" className="mx-auto h-28 w-28 object-contain" />
                  <h1 className="mt-4 text-2xl font-extrabold tracking-tight">Upload your Knowledge Base to turn it on</h1>
                  <p className="mx-auto mt-2 max-w-md text-base text-muted-foreground">
                    You have <strong>{chatbotCredits.questionsRemaining.toLocaleString()}</strong> credits ready, but the Chatbot stays hidden on your Spotlight until you upload at least one Knowledge Base document.
                  </p>
                  <Button className="mt-6 w-full sm:w-auto" onClick={() => handleTabChange("knowledge")}>
                    Upload documents
                  </Button>
                </div>
              ) : (
                <div className="hero-card rounded-3xl border border-border p-6 text-center sm:p-10">
                  <img src={defaultChatbotAvatar} alt="" className="mx-auto h-28 w-28 object-contain" />
                  <h1 className="mt-4 text-2xl font-extrabold tracking-tight">Test your chatbot</h1>
                  <p className="mx-auto mt-2 max-w-md text-base text-muted-foreground">
                    Active and visible to everyone on your Spotlight ({chatbotCredits.documentCount || 1} Knowledge Base {(chatbotCredits.documentCount || 1) === 1 ? 'document' : 'documents'}).
                  </p>
                  <dl className="mx-auto mt-5 max-w-xs">
                    <Stat value={chatbotCredits.questionsRemaining.toLocaleString()} label="Questions it can still answer" className="items-center" />
                  </dl>
                  <div className="mt-6 grid gap-2 sm:flex sm:justify-center">
                    <Button asChild>
                      <Link to={`/p/${publicSlug}-${project?.id || id}`}>Open your Spotlight</Link>
                    </Button>
                    <Button variant="secondary" onClick={() => handleTabChange("knowledge")}>
                      Manage credits &amp; KB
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