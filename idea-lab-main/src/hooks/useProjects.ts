import { useState, useEffect, useRef } from "react";
import { useAuth } from "./useAuth";
import { toast } from "sonner";
import apiClient from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";

// Backend API response format (camelCase)
interface BackendProject {
  id: string;
  title: string;
  slug: string;
  oneLineSummary: string | null;
  introduction: string | null;
  description: string | null;
  status: string;
  industry: string | null;
  startupStage: string | null;
  validationAnswers: string | null;
  validationReport: string | null;
  onboardingCompleted: boolean | null;
  chatbotName: string | null;
  welcomeMessage: string | null;
  primaryColor: string | null;
  botAvatarUrl: string | null;
  elevatorPitchUrl: string | null;
  elevatorPitchThumbnail: string | null;
  elevatorPitchDuration: number | null;
  earlyAccessPrice: number | null;
  timerDeadline: string | null;
  stage3Deadline?: string | null;
  audienceViewCount?: number | null;
  createdAt: string;
  updatedAt: string;
}

// Frontend format (snake_case for compatibility with existing components)
export interface Project {
  id: string;
  owner_id: string;
  title: string;
  slug: string;
  one_line_summary: string | null;
  introduction: string | null;
  description: string | null;
  status: string;
  industry: string | null;
  startup_stage: string | null;
  validation_answers: string | null;
  validation_report: string | null;
  onboarding_completed: boolean;
  chatbot_name: string | null;
  welcome_message: string | null;
  primary_color: string | null;
  bot_avatar_url: string | null;
  elevator_pitch_url: string | null;
  elevator_pitch_thumbnail: string | null;
  elevator_pitch_duration: number | null;
  early_access_price: number | null;
  timer_deadline: string | null;
  stage3_deadline: string | null;
  audience_view_count?: number;
  deleted: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProjectTimerStatus {
  projectId: string;
  status: string;
  createdAt: string;
  timerDeadline: string;
  secondsRemaining: number;
  isExpired: boolean;
  isLocked: boolean;
  meetsRequirements: boolean;
  goldCount: number;
  goldTarget: number;
  silverCount: number;
  silverTarget: number;
  bronzeCount: number;
  bronzeTarget: number;
  stage3Deadline?: string | null;
  stage3SecondsRemaining?: number;
  isStage3Active?: boolean;
  isClosed?: boolean;
}

export interface CreateProjectInput {
  title: string;
  one_line_summary?: string;
  introduction?: string;
  description?: string;
  industry?: string;
  startup_stage?: string;
  validation_answers?: string;
  onboarding_completed?: boolean;
  chatbot_name?: string;
  welcome_message?: string;
  primary_color?: string;
  bot_avatar_url?: string | null;
}

export interface UpdateProjectInput {
  title?: string;
  one_line_summary?: string;
  introduction?: string;
  description?: string;
  status?: string;
  industry?: string;
  startup_stage?: string;
  validation_answers?: string;
  onboarding_completed?: boolean;
  chatbot_name?: string;
  welcome_message?: string;
  primary_color?: string;
  bot_avatar_url?: string | null;
  elevator_pitch_url?: string | null;
  elevator_pitch_thumbnail?: string | null;
  elevator_pitch_duration?: number | null;
  early_access_price?: number | null;
}

export const computeEffectiveProjectStatus = (
  rawStatus?: string | null,
  timerDeadline?: string | null,
  stage3Deadline?: string | null
): string => {
  const current = (rawStatus || "DRAFT").toUpperCase();
  const now = Date.now();

  // If already in Stage 3 Pilot MVP
  if (current === "STAGE3_ACTIVE") {
    if (stage3Deadline && new Date(stage3Deadline).getTime() <= now) {
      return "CLOSED";
    }
    return "STAGE3_ACTIVE";
  }

  // If already permanently closed/archived
  if (current === "CLOSED") {
    return "CLOSED";
  }

  // If explicitly locked
  if (current === "LOCKED") {
    return "LOCKED";
  }

  // If Stage 2 timer deadline has expired -> LOCKED!
  if (timerDeadline && new Date(timerDeadline).getTime() <= now) {
    return "LOCKED";
  }

  return current;
};

// Transform backend response to frontend format
const transformProject = (backendProject: BackendProject): Project => {
  const effectiveStatus = computeEffectiveProjectStatus(
    backendProject.status,
    backendProject.timerDeadline,
    backendProject.stage3Deadline
  );

  // If status in database is outdated compared to effective status, sync in background
  if (backendProject.id && effectiveStatus !== (backendProject.status || "DRAFT").toUpperCase()) {
    supabase
      .from("projects" as any)
      .update({ status: effectiveStatus, updated_at: new Date().toISOString() })
      .eq("id", backendProject.id)
      .then(({ error }: any) => {
        if (error) {
          if (!error.message?.includes('No suitable key') && !error.details?.includes('decode the JWT')) {
            console.warn(`[useProjects] Background status sync to ${effectiveStatus} failed for ${backendProject.id}:`, error);
          }
        } else {
          console.log(`[useProjects] Auto-synced status to ${effectiveStatus} for ${backendProject.id}`);
        }
      });
  }

  return {
    id: backendProject.id,
    owner_id: "", // Not returned by backend, but not needed in frontend
    title: backendProject.title,
    slug: backendProject.slug,
    one_line_summary: backendProject.oneLineSummary,
    introduction: backendProject.introduction,
    description: backendProject.description,
    status: effectiveStatus,
    industry: backendProject.industry,
    startup_stage: backendProject.startupStage,
    validation_answers: backendProject.validationAnswers,
    validation_report: backendProject.validationReport,
    onboarding_completed: backendProject.onboardingCompleted || false,
    chatbot_name: backendProject.chatbotName,
    welcome_message: backendProject.welcomeMessage,
    primary_color: backendProject.primaryColor,
    bot_avatar_url: backendProject.botAvatarUrl,
    elevator_pitch_url: backendProject.elevatorPitchUrl,
    elevator_pitch_thumbnail: backendProject.elevatorPitchThumbnail,
    elevator_pitch_duration: backendProject.elevatorPitchDuration,
    early_access_price: backendProject.earlyAccessPrice,
    timer_deadline: backendProject.timerDeadline || null,
    stage3_deadline: backendProject.stage3Deadline || null,
    audience_view_count: backendProject.audienceViewCount ?? 0,
    deleted: false,
    created_at: backendProject.createdAt,
    updated_at: backendProject.updatedAt,
  };
};

// Transform frontend input to backend format
const transformCreateInput = (input: CreateProjectInput) => ({
  title: input.title,
  oneLineSummary: input.one_line_summary || null,
  introduction: input.introduction || null,
  description: input.description || null,
  industry: input.industry || null,
  startupStage: input.startup_stage || null,
  validationAnswers: input.validation_answers || null,
  onboardingCompleted: input.onboarding_completed || null,
  chatbotName: input.chatbot_name || null,
  welcomeMessage: input.welcome_message || null,
  primaryColor: input.primary_color || null,
  botAvatarUrl: input.bot_avatar_url || null,
});

const transformUpdateInput = (input: UpdateProjectInput) => {
  // Build the payload object, only including fields that are explicitly provided.
  // This prevents sending undefined values that could accidentally overwrite valid data
  // in the backend (Java records deserialize missing JSON fields as null).
  const payload: Record<string, unknown> = {};

  if (input.title !== undefined) payload.title = input.title;
  if (input.one_line_summary !== undefined) payload.oneLineSummary = input.one_line_summary;
  if (input.introduction !== undefined) payload.introduction = input.introduction;
  if (input.description !== undefined) payload.description = input.description;
  if (input.status !== undefined) payload.status = input.status;
  if (input.industry !== undefined) payload.industry = input.industry;
  if (input.startup_stage !== undefined) payload.startupStage = input.startup_stage;
  if (input.validation_answers !== undefined) payload.validationAnswers = input.validation_answers;
  if (input.onboarding_completed !== undefined) payload.onboardingCompleted = input.onboarding_completed;
  if (input.chatbot_name !== undefined) payload.chatbotName = input.chatbot_name;
  if (input.welcome_message !== undefined) payload.welcomeMessage = input.welcome_message;
  if (input.primary_color !== undefined) payload.primaryColor = input.primary_color;
  if (input.bot_avatar_url !== undefined) payload.botAvatarUrl = input.bot_avatar_url;
  if (input.elevator_pitch_url !== undefined) payload.elevatorPitchUrl = input.elevator_pitch_url;
  if (input.elevator_pitch_thumbnail !== undefined) payload.elevatorPitchThumbnail = input.elevator_pitch_thumbnail;
  // Use !== undefined (not !!) so that duration=0 is correctly preserved
  if (input.elevator_pitch_duration !== undefined) payload.elevatorPitchDuration = input.elevator_pitch_duration;
  if (input.early_access_price !== undefined) payload.earlyAccessPrice = input.early_access_price;

  return payload;
};

export const useProjects = () => {
  const { user } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Guard against duplicate fetches during auth state transitions
  const lastFetchedUserIdRef = useRef<string | null>(null);
  const isFetchingRef = useRef(false);

  const fetchProjects = async (force = false) => {
    if (!user) {
      setProjects([]);
      setLoading(false);
      lastFetchedUserIdRef.current = null;
      return;
    }

    // Skip if we already fetched for this user (unless forced)
    if (!force && lastFetchedUserIdRef.current === user.id && projects.length >= 0 && !loading) {
      return;
    }

    // Prevent concurrent fetches
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    try {
      setLoading(true);
      setError(null);

      console.log("[useProjects] Fetching projects from backend...");
      let backendProjects: BackendProject[] = [];
      try {
        const rawRes = await apiClient.get<BackendProject[] | { content: BackendProject[] }>('/api/projects');
        backendProjects = Array.isArray(rawRes) ? rawRes : (rawRes?.content || []);
      } catch (backendErr) {
        console.warn("[useProjects] Backend fetch failed or blocked by CORS, falling back to direct Supabase query:", backendErr);
        const { data: supaProjects, error: supaErr } = await supabase
          .from("projects" as any)
          .select("*, audience_members(count), question_clusters(count)")
          .eq("owner_id", user.id)
          .eq("deleted", false)
          .order("created_at", { ascending: false });

        if (supaErr) {
          throw supaErr;
        }

        backendProjects = (supaProjects || []).map((p: any) => {
          const pitchViews = Number(p.pitch_view_count) || 0;
          const membersCount = Array.isArray(p.audience_members) && p.audience_members[0]?.count != null
            ? Number(p.audience_members[0].count)
            : 0;
          const questionsCount = Array.isArray(p.question_clusters) && p.question_clusters[0]?.count != null
            ? Number(p.question_clusters[0].count)
            : 0;
          const totalAudienceViews = Math.max(pitchViews, membersCount, questionsCount);

          return {
            id: p.id,
            title: p.title || "Untitled Project",
            slug: p.slug || p.id,
            oneLineSummary: p.one_line_summary,
            introduction: p.introduction,
            description: p.description,
            status: p.status || "DRAFT",
            industry: p.industry,
            startupStage: p.startup_stage,
            validationAnswers: p.validation_answers,
            validationReport: p.validation_report,
            onboardingCompleted: p.onboarding_completed,
            chatbotName: p.chatbot_name,
            welcomeMessage: p.welcome_message,
            primaryColor: p.primary_color,
            botAvatarUrl: p.bot_avatar_url,
            elevatorPitchUrl: p.elevator_pitch_url,
            elevatorPitchThumbnail: p.elevator_pitch_thumbnail,
            elevatorPitchDuration: p.elevator_pitch_duration,
            earlyAccessPrice: p.early_access_price,
            timerDeadline: p.timer_deadline,
            stage3Deadline: p.stage3_deadline,
            audienceViewCount: totalAudienceViews,
            createdAt: p.created_at,
            updatedAt: p.updated_at,
          };
        });
      }

      // Filter out any soft-deleted projects so they are never displayed or queried
      const activeProjects = backendProjects.filter((p: any) => p.deleted !== true);
      console.log("[useProjects] Received active projects:", activeProjects);

      const transformedProjects = activeProjects.map(transformProject);
      setProjects(transformedProjects);
      lastFetchedUserIdRef.current = user.id;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to fetch projects";
      setError(message);
      console.error("[useProjects] Error fetching projects:", err);
    } finally {
      setLoading(false);
      isFetchingRef.current = false;
    }
  };

  useEffect(() => {
    fetchProjects();
  }, [user?.id]);

  const createProject = async (input: CreateProjectInput): Promise<Project | null> => {
    if (!user) {
      toast.error("You must be logged in to create a project");
      return null;
    }

    try {
      console.log("[useProjects] Creating project:", input);
      const backendInput = transformCreateInput(input);

      const backendProject = await apiClient.post<BackendProject>('/api/projects', backendInput);
      console.log("[useProjects] Project created:", backendProject);

      const newProject = transformProject(backendProject);
      setProjects(prev => [newProject, ...prev]);
      toast.success("Project created successfully!");
      return newProject;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to create project";
      toast.error(message);
      console.error("[useProjects] Error creating project:", err);
      return null;
    }
  };

  const updateProject = async (id: string, input: UpdateProjectInput): Promise<Project | null> => {
    try {
      console.log("[useProjects] Updating project:", id, input);
      const backendInput = transformUpdateInput(input);

      const backendProject = await apiClient.put<BackendProject>(`/api/projects/${id}`, backendInput);
      console.log("[useProjects] Project updated:", backendProject);

      const updatedProject = transformProject(backendProject);
      setProjects(prev => prev.map(p => p.id === id ? updatedProject : p));
      return updatedProject;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to update project";
      toast.error(message);
      console.error("[useProjects] Error updating project:", err);
      return null;
    }
  };

  const deleteProject = async (id: string): Promise<boolean> => {
    if (!user) {
      toast.error("You must be logged in to delete a project");
      return false;
    }

    try {
      console.log("[useProjects] Deleting project:", id);
      await apiClient.delete(`/api/projects/${id}`);
      console.log("[useProjects] Project deleted");

      setProjects(prev => prev.filter(p => p.id !== id));
      toast.success("Project deleted successfully!");
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to delete project";
      toast.error(message);
      console.error("[useProjects] Error deleting project:", err);
      return false;
    }
  };

  const getProject = async (id: string): Promise<Project | null> => {
    try {
      console.log("[useProjects] Getting project:", id);
      const backendProject = await apiClient.get<BackendProject>(`/api/projects/${id}`);
      console.log("[useProjects] Got project:", backendProject);
      return transformProject(backendProject);
    } catch (err) {
      console.warn("[useProjects] Error fetching project from backend, trying Supabase:", err);
      try {
        const { data: supaP, error: supaErr } = await supabase
          .from("projects" as any)
          .select("*, audience_members(count), question_clusters(count)")
          .eq("id", id)
          .single();

        if (supaErr || !supaP) return null;

        const pitchViews = Number(supaP.pitch_view_count) || 0;
        const membersCount = Array.isArray(supaP.audience_members) && supaP.audience_members[0]?.count != null
          ? Number(supaP.audience_members[0].count)
          : 0;
        const questionsCount = Array.isArray(supaP.question_clusters) && supaP.question_clusters[0]?.count != null
          ? Number(supaP.question_clusters[0].count)
          : 0;
        const totalAudienceViews = Math.max(pitchViews, membersCount, questionsCount);

        return transformProject({
          id: supaP.id,
          title: supaP.title || "Untitled Project",
          slug: supaP.slug || supaP.id,
          oneLineSummary: supaP.one_line_summary,
          introduction: supaP.introduction,
          description: supaP.description,
          status: supaP.status || "DRAFT",
          industry: supaP.industry,
          startupStage: supaP.startup_stage,
          validationAnswers: supaP.validation_answers,
          validationReport: supaP.validation_report,
          onboardingCompleted: supaP.onboarding_completed,
          chatbotName: supaP.chatbot_name,
          welcomeMessage: supaP.welcome_message,
          primaryColor: supaP.primary_color,
          botAvatarUrl: supaP.bot_avatar_url,
          elevatorPitchUrl: supaP.elevator_pitch_url,
          elevatorPitchThumbnail: supaP.elevator_pitch_thumbnail,
          elevatorPitchDuration: supaP.elevator_pitch_duration,
          earlyAccessPrice: supaP.early_access_price,
          timerDeadline: supaP.timer_deadline,
          stage3Deadline: supaP.stage3_deadline,
          audienceViewCount: totalAudienceViews,
          createdAt: supaP.created_at,
          updatedAt: supaP.updated_at,
        });
      } catch (fallbackErr) {
        console.error("[useProjects] Supabase fallback failed for getProject:", fallbackErr);
        return null;
      }
    }
  };

  const getPublicProject = async (slug: string): Promise<Project | null> => {
    try {
      console.log("[useProjects] Getting public project by slug:", slug);
      // Public projects endpoint doesn't require auth
      const backendProject = await apiClient.get<BackendProject>(`/api/public/projects/${slug}`, { skipAuth: true });
      console.log("[useProjects] Got public project:", backendProject);
      return transformProject(backendProject);
    } catch (err) {
      console.warn("[useProjects] Error fetching public project, trying Supabase:", err);
      try {
        const query = supabase
          .from("projects" as any)
          .select("*, audience_members(count), question_clusters(count)");

        // Try slug first, otherwise try id match
        let { data: supaP } = await query.eq("slug", slug).maybeSingle();
        if (!supaP) {
          const res = await supabase
            .from("projects" as any)
            .select("*, audience_members(count), question_clusters(count)")
            .eq("id", slug)
            .maybeSingle();
          supaP = res.data;
        }

        if (!supaP) return null;

        const pitchViews = Number(supaP.pitch_view_count) || 0;
        const membersCount = Array.isArray(supaP.audience_members) && supaP.audience_members[0]?.count != null
          ? Number(supaP.audience_members[0].count)
          : 0;
        const questionsCount = Array.isArray(supaP.question_clusters) && supaP.question_clusters[0]?.count != null
          ? Number(supaP.question_clusters[0].count)
          : 0;
        const totalAudienceViews = Math.max(pitchViews, membersCount, questionsCount);

        return transformProject({
          id: supaP.id,
          title: supaP.title || "Untitled Project",
          slug: supaP.slug || supaP.id,
          oneLineSummary: supaP.one_line_summary,
          introduction: supaP.introduction,
          description: supaP.description,
          status: supaP.status || "DRAFT",
          industry: supaP.industry,
          startupStage: supaP.startup_stage,
          validationAnswers: supaP.validation_answers,
          validationReport: supaP.validation_report,
          onboardingCompleted: supaP.onboarding_completed,
          chatbotName: supaP.chatbot_name,
          welcomeMessage: supaP.welcome_message,
          primaryColor: supaP.primary_color,
          botAvatarUrl: supaP.bot_avatar_url,
          elevatorPitchUrl: supaP.elevator_pitch_url,
          elevatorPitchThumbnail: supaP.elevator_pitch_thumbnail,
          elevatorPitchDuration: supaP.elevator_pitch_duration,
          earlyAccessPrice: supaP.early_access_price,
          timerDeadline: supaP.timer_deadline,
          stage3Deadline: supaP.stage3_deadline,
          audienceViewCount: totalAudienceViews,
          createdAt: supaP.created_at,
          updatedAt: supaP.updated_at,
        });
      } catch (fallbackErr) {
        console.error("[useProjects] Supabase fallback failed for getPublicProject:", fallbackErr);
        return null;
      }
    }
  };

  const unlockProject = async (id: string, days?: number): Promise<Project | null> => {
    try {
      console.log("[useProjects] Unlocking project:", id, "with days:", days);
      const existing = projects.find(p => p.id === id);
      const isStage3Project =
        existing?.status?.toUpperCase() === "CLOSED" ||
        existing?.status?.toUpperCase() === "STAGE3_ACTIVE" ||
        Boolean(existing?.stage3_deadline);

      const unlockHours = days && days > 0 ? days * 24 : (isStage3Project ? 120 : 48);

      let backendProject: BackendProject | null = null;
      try {
        backendProject = await apiClient.post<BackendProject>(`/api/projects/${id}/unlock`, { days });
      } catch (backendErr) {
        console.warn("[useProjects] Backend unlock failed, updating directly via Supabase:", backendErr);

        const updatePayload = isStage3Project
          ? {
              status: "STAGE3_ACTIVE",
              stage3_deadline: new Date(Date.now() + unlockHours * 60 * 60 * 1000).toISOString(),
              updated_at: new Date().toISOString(),
            }
          : {
              status: "DRAFT",
              timer_deadline: new Date(Date.now() + unlockHours * 60 * 60 * 1000).toISOString(),
              updated_at: new Date().toISOString(),
            };

        const { data: supaProject, error: supaErr } = await supabase
          .from("projects" as any)
          .update(updatePayload)
          .eq("id", id)
          .select("*")
          .single();

        if (supaErr || !supaProject) {
          throw backendErr || supaErr;
        }

        backendProject = {
          id: supaProject.id,
          title: supaProject.title,
          slug: supaProject.slug,
          oneLineSummary: supaProject.one_line_summary,
          introduction: supaProject.introduction,
          description: supaProject.description,
          status: supaProject.status,
          industry: supaProject.industry,
          startupStage: supaProject.startup_stage,
          validationAnswers: supaProject.validation_answers,
          validationReport: supaProject.validation_report,
          onboardingCompleted: supaProject.onboarding_completed,
          chatbotName: supaProject.chatbot_name,
          welcomeMessage: supaProject.welcome_message,
          primaryColor: supaProject.primary_color,
          botAvatarUrl: supaProject.bot_avatar_url,
          elevatorPitchUrl: supaProject.elevator_pitch_url,
          elevatorPitchThumbnail: supaProject.elevator_pitch_thumbnail,
          elevatorPitchDuration: supaProject.elevator_pitch_duration,
          earlyAccessPrice: supaProject.early_access_price,
          timerDeadline: supaProject.timer_deadline,
          stage3Deadline: supaProject.stage3_deadline,
          audienceViewCount: supaProject.pitch_view_count,
          createdAt: supaProject.created_at,
          updatedAt: supaProject.updated_at,
        };
      }

      const updated = transformProject(backendProject!);
      setProjects(prev => prev.map(p => (p.id === id ? updated : p)));
      const durationLabel = days ? `${days} day${days > 1 ? "s" : ""}` : (isStage3Project ? "5 days" : "2 days");
      toast.dismiss();
      toast.success(
        isStage3Project
          ? `🎉 Stage 3 window unlocked for ${durationLabel}!`
          : `🎉 Project unlocked for ${durationLabel}!`
      );
      return updated;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to unlock project";
      toast.error(message);
      console.error("[useProjects] Error unlocking project:", err);
      return null;
    }
  };

  const lockProject = async (id: string): Promise<Project | null> => {
    try {
      console.log("[useProjects] Locking project:", id);
      const { data: supaProject, error: supaErr } = await supabase
        .from("projects" as any)
        .update({
          status: "LOCKED",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .select("*")
        .single();

      if (supaErr || !supaProject) {
        console.error("[useProjects] Error locking project in Supabase:", supaErr);
        return null;
      }

      const updated = transformProject(supaProject as any);
      setProjects(prev => prev.map(p => (p.id === id ? updated : p)));
      return updated;
    } catch (err) {
      console.error("[useProjects] Error locking project:", err);
      return null;
    }
  };

  const closeProject = async (id: string): Promise<Project | null> => {
    try {
      console.log("[useProjects] Closing project:", id);
      const { data: supaProject, error: supaErr } = await supabase
        .from("projects" as any)
        .update({
          status: "CLOSED",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .select("*")
        .single();

      if (supaErr || !supaProject) {
        console.error("[useProjects] Error closing project in Supabase:", supaErr);
        return null;
      }

      const updated = transformProject(supaProject as any);
      setProjects(prev => prev.map(p => (p.id === id ? updated : p)));
      return updated;
    } catch (err) {
      console.error("[useProjects] Error closing project:", err);
      return null;
    }
  };

  const getTimerStatus = async (id: string): Promise<ProjectTimerStatus | null> => {
    try {
      const res = await apiClient.get<ProjectTimerStatus>(`/api/projects/${id}/timer-status`);
      return res;
    } catch (err) {
      console.error("[useProjects] Error fetching timer status:", err);
      return null;
    }
  };

  return {
    projects,
    loading,
    error,
    fetchProjects,
    createProject,
    updateProject,
    deleteProject,
    getProject,
    getPublicProject,
    unlockProject,
    lockProject,
    closeProject,
    getTimerStatus,
  };
};
