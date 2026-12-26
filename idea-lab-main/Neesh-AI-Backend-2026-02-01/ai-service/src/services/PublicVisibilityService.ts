import { execFile } from 'child_process';
import { promisify } from 'util';
import { supabase } from '../config/supabase';

const execFileAsync = promisify(execFile);

export class PublicVisibilityService {
  /**
   * Returns user IDs currently banned via Step 3 abuse_cases OR explorer_profiles.is_banned.
   */
  public static async getBannedUserIds(): Promise<Set<string>> {
    const [casesRes, profilesRes] = await Promise.all([
      supabase
        .from('abuse_cases')
        .select('user_id')
        .eq('step', 3)
        .in('status', ['APPLIED', 'APPEALED', 'UPHELD']),
      supabase
        .from('explorer_profiles')
        .select('user_id')
        .eq('is_banned', true),
    ]);

    const banned = new Set<string>();
    for (const row of casesRes.data || []) {
      if (row.user_id) banned.add(String(row.user_id));
    }
    for (const row of profilesRes.data || []) {
      if (row.user_id) banned.add(String(row.user_id));
    }
    return banned;
  }

  public static async isUserBanned(userId?: string | null): Promise<boolean> {
    if (!userId) return false;
    const [caseRes, profRes] = await Promise.all([
      supabase
        .from('abuse_cases')
        .select('id')
        .eq('user_id', userId)
        .eq('step', 3)
        .in('status', ['APPLIED', 'APPEALED', 'UPHELD'])
        .limit(1)
        .maybeSingle(),
      supabase
        .from('explorer_profiles')
        .select('is_banned')
        .eq('user_id', userId)
        .maybeSingle(),
    ]);
    return Boolean(caseRes.data) || Boolean(profRes.data?.is_banned);
  }

  public static isProjectStatusPublished(project: { status?: string | null; deleted?: boolean | null } | null | undefined): boolean {
    if (!project || project.deleted) return false;
    return String(project.status || '').toLowerCase() === 'published';
  }

  /**
   * Public visibility rule (H1 + H9): non-deleted, status === 'published', and owner not banned.
   */
  public static async isProjectPubliclyVisible(
    project: { id?: string; status?: string | null; deleted?: boolean | null; owner_id?: string | null } | null | undefined
  ): Promise<boolean> {
    if (!this.isProjectStatusPublished(project)) return false;
    if (project?.owner_id && (await this.isUserBanned(project.owner_id))) {
      return false;
    }
    return true;
  }

  /**
   * Load a project by ID and verify it is publicly visible (published, not deleted, owner not banned).
   */
  public static async getPublicProjectIfVisible(projectId: string): Promise<any | null> {
    const { data: project, error } = await supabase
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .maybeSingle();

    if (error || !project) return null;
    if (!(await this.isProjectPubliclyVisible(project))) return null;
    return project;
  }

  /**
   * H4: Best-effort server-side video duration probe using ffprobe when URL is reachable over HTTP(S).
   * Returns:
   *  - { probed: true, durationSeconds } if ffprobe succeeded
   *  - { probed: false, reason } if ffprobe unavailable or URL unreachable
   */
  public static async probeVideoDurationSeconds(
    videoUrl: string
  ): Promise<{ probed: true; durationSeconds: number } | { probed: false; reason: string }> {
    const trimmed = String(videoUrl || '').trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      return { probed: false, reason: 'Non-HTTP video URL skipped by ffprobe' };
    }

    try {
      const { stdout } = await execFileAsync(
        'ffprobe',
        [
          '-v',
          'error',
          '-show_entries',
          'format=duration',
          '-of',
          'default=noprint_wrappers=1:nokey=1',
          trimmed,
        ],
        { timeout: 8000 }
      );
      const parsed = Number.parseFloat(String(stdout || '').trim());
      if (Number.isFinite(parsed) && parsed > 0) {
        return { probed: true, durationSeconds: parsed };
      }
      return { probed: false, reason: 'ffprobe returned empty duration' };
    } catch (err: any) {
      return { probed: false, reason: err?.message || 'ffprobe unavailable or URL unreachable' };
    }
  }
}
