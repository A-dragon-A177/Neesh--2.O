import { shareLink } from "@/lib/share";
import { useEffect, useState, type MouseEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Check, Clapperboard, Eye, FolderOpen, HelpCircle, Layers, Link2, Loader2, Megaphone, MoreHorizontal, PartyPopper, Plus, Trash2, Undo2 } from "lucide-react";
import { CardSkeletons, Notice, PageHero, Tag } from "@/components/feed/FeedParts";
import { SearchBox } from "@/components/feed/DomainChips";
import CreateProjectWizard from "@/components/project/CreateProjectWizard";
import { BYPASS_AUTH_FOR_PREVIEW } from "@/components/ProtectedRoute";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSubscription } from "@/contexts/SubscriptionContext";
import { useAuth } from "@/hooks/useAuth";
import { useBlogs } from "@/hooks/useBlogs";
import { usePaymentVerification } from "@/hooks/usePayments";
import { useProjects, type Project } from "@/hooks/useProjects";
import { usePromotions } from "@/hooks/usePromotions";
import apiClient from "@/lib/api";
import { generateShareableUrl } from "@/lib/slugify";
import { toast } from "sonner";

const GUIDE = [
  ["Spotlight page", "Your public page. Add text, pictures and buttons, then publish it."],
  ["Pitch video", "A short video that people find while they scroll."],
  ["Documents", "Files your chatbot reads before it answers."],
  ["Chatbot", "Answers visitors for you. Try it before you publish."],
  ["Audience", "Who came, who is interested, and what they asked."],
  ["Overview", "A summary made from what people really did."],
];

// Helper function to get cover image URL from localStorage
const getProjectCoverImage = (projectId: string): string | null => {
  // Check the key used by useCoverImage hook (this is the primary storage)
  const coverImageData = localStorage.getItem(`cover-image-${projectId}`);
  if (coverImageData) {
    return coverImageData === "__none__" ? null : coverImageData;
  }
  // Fallback: check URL-based storage
  const savedUrl = localStorage.getItem(`cover-image-url-${projectId}`);
  if (savedUrl) {
    return savedUrl;
  }
  // Fallback: check old blog localStorage format
  const savedData = localStorage.getItem(`blog-${projectId}`);
  if (savedData) {
    try {
      const parsed = JSON.parse(savedData);
      return parsed.coverImage || null;
    } catch {
      return null;
    }
  }
  return null;
};

// Check if we have already checked/cached the project's cover image status
const hasCheckedCoverImage = (projectId: string): boolean => {
  return localStorage.getItem(`cover-image-${projectId}`) !== null ||
         localStorage.getItem(`cover-image-url-${projectId}`) !== null;
};

const Dashboard = () => {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("recent");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const { user, loading: authLoading } = useAuth();
  const { projects, loading: projectsLoading, createProject, updateProject, unpublishProject } = useProjects();
  const [unpublishingId, setUnpublishingId] = useState<string | null>(null);
  const { canCreateProject, upgradeToPro, refetch: refetchSubscription } = useSubscription();
  const { promotions, submitPromotion, removePromotion } = usePromotions();
  usePaymentVerification();
  const { upsertBlog } = useBlogs();
  const [helpOpen, setHelpOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [betaUpgradeSuccess, setBetaUpgradeSuccess] = useState(false);
  const [isUpgrading, setIsUpgrading] = useState(false);
  const [promoteProjectId, setPromoteProjectId] = useState<string | null>(null);
  const [isPromoting, setIsPromoting] = useState(false);
  const [takeDown, setTakeDown] = useState<Project | null>(null);
  const navigate = useNavigate();

  // Cover images fetched from backend (for projects without localStorage images)
  const [coverImages, setCoverImages] = useState<Record<string, string>>({});

  // Fetch cover images from backend for projects that haven't been checked yet
  useEffect(() => {
    if (!projects?.length) return;

    const fetchMissingCoverImages = async () => {
      const missingProjects = projects.filter(p => !hasCheckedCoverImage(p.id) && !(p as any).deleted);
      
      if (missingProjects.length === 0) return;

      try {
        const results = await Promise.all(
          missingProjects.map(async (project) => {
            try {
              const blogData = await apiClient.get<{ coverImageUrl?: string }>(
                `/api/projects/${project.id}/blog`
              );
              return { id: project.id, url: blogData?.coverImageUrl || null };
            } catch {
              return { id: project.id, url: null };
            }
          })
        );

        const updates: Record<string, string> = {};
        results.forEach(result => {
          localStorage.setItem(`cover-image-${result.id}`, result.url || "__none__");
          if (result.url) {
            updates[result.id] = result.url;
          }
        });

        if (Object.keys(updates).length > 0) {
          setCoverImages(prev => ({ ...prev, ...updates }));
        }
      } catch (error) {
        console.error("[Dashboard] Error fetching cover images:", error);
      }
    };

    fetchMissingCoverImages();
  }, [projects]);

  const handleCopyLink = async (e: MouseEvent, projectId: string, projectTitle: string) => {
    e.preventDefault();
    e.stopPropagation();
    const url = generateShareableUrl(projectId, projectTitle);
    if (!(await shareLink(url, projectTitle))) return;
    setCopiedId(projectId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  useEffect(() => {
    if (!BYPASS_AUTH_FOR_PREVIEW && !authLoading && !user) {
      navigate("/login");
    }
  }, [user, authLoading, navigate]);

  const handleProjectCreated = (project: any, options?: { openEditor?: boolean }) => {
    setIsCreateOpen(false);
    refetchSubscription();
    navigate(options?.openEditor ? `/project/${project.id}?tab=blog` : `/project/${project.id}`);
  };

  const handleUpgrade = async () => {
    setIsUpgrading(true);
    const success = await upgradeToPro();
    setIsUpgrading(false);
    if (success) {
      setUpgradeOpen(false);
      setBetaUpgradeSuccess(true);
    } else {
      toast.error("We could not turn on Pro. Please try again.");
    }
  };

  const newStartup = () => (canCreateProject ? setIsCreateOpen(true) : setUpgradeOpen(true));
  const promoting = projects.find((p) => p.id === promoteProjectId);
  const promoOf = (projectId: string) => promotions.find((p) => p.projectId === projectId && p.status?.toUpperCase() === "ACTIVE");
  const isLive = (p: Project) => String(p.status || "").toLowerCase() === "published";
  // Promotions whose startup is no longer in the list still need a way to be removed.
  const strayPromotions = promotions.filter((p) => p.status?.toUpperCase() === "ACTIVE" && !projects.some((x) => x.id === p.projectId));

  const handlePromote = async () => {
    if (!promoteProjectId) return;
    setIsPromoting(true);
    try {
      await submitPromotion(promoteProjectId);
      toast.success("Done. It now shows under other Spotlights.");
      setPromoteProjectId(null);
    } catch (err: any) {
      toast.error(err?.message || "We could not promote it. Please try again.");
    } finally {
      setIsPromoting(false);
    }
  };

  const handleStopPromotion = async (promotionId: string) => {
    try {
      const ok = await removePromotion(promotionId);
      if (ok) toast.success("Promotion stopped.");
      else toast.error("We could not stop it. Please try again.");
    } catch (err: any) {
      toast.error(err?.message || "We could not stop it. Please try again.");
    }
  };

  const handleTakeDown = async () => {
    if (!takeDown) return;
    setUnpublishingId(takeDown.id);
    try {
      const updated = await unpublishProject(takeDown.id);
      const promo = promoOf(takeDown.id);
      if (promo) await removePromotion(promo.id).catch(() => null);
      if (updated) {
        toast.success(`"${takeDown.title}" is a draft again.`);
        setTakeDown(null);
      } else {
        toast.error("We could not take it down. Please try again.");
      }
    } catch (err: any) {
      toast.error(err?.message || "We could not take it down. Please try again.");
    } finally {
      setUnpublishingId(null);
    }
  };

  const filteredProjects = projects
    .filter((p) => p.title.toLowerCase().includes(searchQuery.toLowerCase()))
    .sort((a, b) => {
      switch (sortBy) {
        case "name":
          return a.title.localeCompare(b.title);
        case "rating": {
          const statusOrder: Record<string, number> = { published: 0, active: 1, draft: 2 };
          return (statusOrder[a.status.toLowerCase()] ?? 3) - (statusOrder[b.status.toLowerCase()] ?? 3);
        }
        case "recent":
        default:
          return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      }
    });

  const loading = authLoading || projectsLoading;

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <main className="mx-auto w-full max-w-6xl px-4 pb-20 pt-6 sm:px-6 lg:px-8">
          <CardSkeletons label="Loading your startups" />
        </main>
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <main className="mx-auto w-full max-w-6xl px-4 pb-20 pt-6 sm:px-6 lg:px-8">
        <PageHero icon={Layers} label="Founder tools" title="Your" accent="Spotlights" text="Build a Spotlight page, add a pitch, and see who is interested.">
          <Button size="lg" onClick={newStartup}>
            <Plus aria-hidden="true" /> Create Spotlight
          </Button>
          <Button size="lg" variant="outline" onClick={() => setHelpOpen(true)}>
            <HelpCircle className="text-icon" aria-hidden="true" /> How it works
          </Button>
        </PageHero>

        {projects.length > 0 && (
          <div className="mb-6 flex flex-col gap-3 sm:flex-row">
            <SearchBox label="Search your Spotlights" placeholder="Search your Spotlights" value={searchQuery} onChange={setSearchQuery} className="flex-1" />
            <Select value={sortBy} onValueChange={setSortBy}>
              <SelectTrigger aria-label="Sort by" className="h-12 rounded-xl text-base sm:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="recent">Newest first</SelectItem>
                <SelectItem value="rating">Live first</SelectItem>
                <SelectItem value="name">Name, A to Z</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {filteredProjects.length > 0 ? (
          <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {filteredProjects.map((project) => {
              const cover = getProjectCoverImage(project.id) || coverImages[project.id] || project.elevator_pitch_thumbnail || null;
              const live = isLive(project);
              const promo = promoOf(project.id);
              return (
                <li key={project.id} className="flex flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-sm transition-colors hover:border-link/40">
                  <Link
                    to={`/project/${project.id}`}
                    tabIndex={-1}
                    aria-hidden="true"
                    className="hero-card flex h-56 items-center justify-center overflow-hidden border-b border-border bg-muted/25 p-2"
                  >
                    {cover ? (
                      <img
                        src={cover}
                        alt=""
                        className="max-h-full max-w-full rounded-xl object-contain"
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <span className="flex h-full items-center justify-center text-link/40">
                        <FolderOpen className="h-12 w-12" />
                      </span>
                    )}
                  </Link>
                  <div className="flex flex-col gap-2.5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Tag tone={live ? "lime" : "grey"}>{live ? "Live" : "Draft"}</Tag>
                        {project.elevator_pitch_url && (
                          <Tag tone="blue" icon={Clapperboard}>
                            Pitch
                          </Tag>
                        )}
                        {promo && (
                          <Tag tone="blue" icon={Megaphone}>
                            Promoted
                          </Tag>
                        )}
                      </div>
                      <span className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                        <Eye className="h-3.5 w-3.5 text-icon" aria-hidden="true" />
                        <strong className="text-link">{project.audience_view_count ?? 0}</strong>
                        <span className="mx-0.5 text-border">·</span>
                        {new Date(project.updated_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                      </span>
                    </div>
                    <div>
                      <h2 className="truncate text-base font-extrabold leading-snug tracking-tight">
                        <Link to={`/project/${project.id}`} className="hover:text-link hover:underline">
                          {project.title}
                        </Link>
                      </h2>
                      <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{project.one_line_summary || "No short description yet."}</p>
                    </div>
                    <div className="flex gap-2 pt-1">
                      <Button asChild className="flex-1 border border-brand bg-brand-soft font-bold text-brand-foreground shadow-none hover:bg-brand">
                        <Link to={`/project/${project.id}`} aria-label={`Open ${project.title}`}>
                          Open <ArrowRight aria-hidden="true" />
                        </Link>
                      </Button>
                      <Button variant="outline" size="icon" className="shrink-0" aria-label={`Copy the link to ${project.title}`} onClick={(e) => handleCopyLink(e, project.id, project.title)}>
                        {copiedId === project.id ? <Check className="text-icon" aria-hidden="true" /> : <Link2 className="text-icon" aria-hidden="true" />}
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="outline" size="icon" className="shrink-0" aria-label={`More for ${project.title}`}>
                            <MoreHorizontal aria-hidden="true" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-60">
                          {promo ? (
                            <DropdownMenuItem className="min-h-11" onSelect={() => handleStopPromotion(promo.id)}>
                              <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" /> Stop promoting
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem className="min-h-11" onSelect={() => setPromoteProjectId(project.id)}>
                              <Megaphone className="mr-2 h-4 w-4 text-icon" aria-hidden="true" /> Promote for free
                            </DropdownMenuItem>
                          )}
                          {live && (
                            <DropdownMenuItem className="min-h-11 text-destructive" onSelect={() => setTakeDown(project)}>
                              <Undo2 className="mr-2 h-4 w-4" aria-hidden="true" /> Take down
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : searchQuery ? (
          <Notice title="Nothing found" text={`No startup is called "${searchQuery}".`}>
            <Button variant="outline" onClick={() => setSearchQuery("")}>
              Clear search
            </Button>
          </Notice>
        ) : (
          <Notice title="Add your first startup" text="Give it a name and one line about it. You can change everything later.">
            <Button onClick={newStartup}>
              <Plus aria-hidden="true" /> New startup
            </Button>
          </Notice>
        )}

        {strayPromotions.length > 0 && (
          <section aria-labelledby="promoted-title" className="mt-10">
            <h2 id="promoted-title" className="mb-3 text-xl font-extrabold tracking-tight">
              Other promotions
            </h2>
            <ul className="divide-y divide-border rounded-3xl border border-border bg-card px-5 shadow-sm">
              {strayPromotions.map((promo) => (
                <li key={promo.id} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0 break-words font-semibold">{promo.blogTitle && promo.blogTitle !== "Untitled" ? promo.blogTitle : "Startup"}</span>
                  <Button variant="outline" onClick={() => handleStopPromotion(promo.id)}>
                    Stop
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {isCreateOpen && (
        <CreateProjectWizard
          onClose={() => setIsCreateOpen(false)}
          createProject={createProject}
          updateProject={updateProject}
          upsertBlog={upsertBlog}
          onProjectCreated={handleProjectCreated}
          canCreateProject={canCreateProject}
        />
      )}

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>How it works</DialogTitle>
            <DialogDescription>Each startup has these parts.</DialogDescription>
          </DialogHeader>
          <ol className="space-y-4">
            {GUIDE.map(([title, text], i) => (
              <li key={title} className="flex gap-3">
                <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-extrabold text-brand-foreground">
                  {i + 1}
                </span>
                <span>
                  <span className="block font-bold">{title}</span>
                  <span className="block text-[15px] leading-relaxed text-muted-foreground">{text}</span>
                </span>
              </li>
            ))}
          </ol>
        </DialogContent>
      </Dialog>

      <Dialog open={upgradeOpen} onOpenChange={setUpgradeOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Turn on Pro</DialogTitle>
            <DialogDescription>Pro is free while Neesh is in beta. No card needed.</DialogDescription>
          </DialogHeader>
          <ul className="space-y-3 text-[15px]">
            {["As many startups as you like", "Your own logo and text on your page", "Your Spotlight shown under others"].map((t) => (
              <li key={t} className="flex items-center gap-3">
                <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground">
                  <Check className="h-4 w-4" />
                </span>
                {t}
              </li>
            ))}
          </ul>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setUpgradeOpen(false)}>
              Not now
            </Button>
            <Button onClick={handleUpgrade} disabled={isUpgrading}>
              {isUpgrading && <Loader2 className="animate-spin" aria-hidden="true" />} Turn on Pro
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={betaUpgradeSuccess} onOpenChange={setBetaUpgradeSuccess}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <PartyPopper className="mb-2 h-8 w-8 text-icon" aria-hidden="true" />
            <DialogTitle>Pro is on</DialogTitle>
            <DialogDescription>You can add as many startups as you like.</DialogDescription>
          </DialogHeader>
          <Button
            onClick={() => {
              setBetaUpgradeSuccess(false);
              setIsCreateOpen(true);
            }}
          >
            <Plus aria-hidden="true" /> New startup
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(promoteProjectId)} onOpenChange={(open) => !open && setPromoteProjectId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Promote {promoting?.title}?</DialogTitle>
            <DialogDescription>It is free. People see it under other Spotlights.</DialogDescription>
          </DialogHeader>
          {promoting && !promoting.elevator_pitch_url && (
            <p className="rounded-xl border border-link/25 bg-tint p-4 text-[15px]">
              It has no pitch video yet, so people will see your cover picture.{" "}
              <Link to={`/project/${promoting.id}?tab=elevator-pitch`} className="font-semibold text-link underline underline-offset-4">
                Add a pitch first
              </Link>
            </p>
          )}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setPromoteProjectId(null)}>
              Cancel
            </Button>
            <Button onClick={handlePromote} disabled={isPromoting}>
              {isPromoting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Megaphone aria-hidden="true" />} Promote
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(takeDown)} onOpenChange={(open) => !open && setTakeDown(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Take down {takeDown?.title}?</DialogTitle>
            <DialogDescription>People will not see the Spotlight or the pitch any more. It becomes a draft, and you can publish it again.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setTakeDown(null)}>
              Keep it live
            </Button>
            <Button variant="destructive" onClick={handleTakeDown} disabled={Boolean(unpublishingId)}>
              {unpublishingId && <Loader2 className="animate-spin" aria-hidden="true" />} Take down
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Dashboard;
