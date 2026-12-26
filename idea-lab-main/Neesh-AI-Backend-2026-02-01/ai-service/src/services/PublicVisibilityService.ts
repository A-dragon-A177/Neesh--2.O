import { execFile } from 'child_process';
import { promisify } from 'util';
import net from 'net';
import { supabase } from '../config/supabase';

const execFileAsync = promisify(execFile);

const ALLOWED_VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.mov', '.m4v']);
const PLAYLIST_EXTENSIONS = ['.m3u8', '.mpd', '.pls', '.xspf'];
const MAX_PITCH_BYTES = 50 * 1024 * 1024; // 50 MB

function isPrivateOrMetadataHost(hostname: string, allowedOriginHost: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === allowedOriginHost.toLowerCase()) {
    return false;
  }
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIPv4(lower)) {
    const parts = lower.split('.').map(Number);
    if (
      parts[0] === 10 ||
      parts[0] === 127 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      parts[0] === 0
    ) {
      return true;
    }
  }
  if (net.isIPv6(lower)) {
    if (lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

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
    if (project?.id) {
      const { SafetyEnforcementService } = await import('./SafetyEnforcementService');
      const [hiddenSpotlight, hiddenReel] = await Promise.all([
        SafetyEnforcementService.isContentHidden('SPOTLIGHT', project.id),
        SafetyEnforcementService.isContentHidden('REEL', project.id),
      ]);
      if (hiddenSpotlight || hiddenReel) return false;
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
   * Part 1 Item 2: Validate that a pitch video URL belongs strictly to our configured
   * Supabase Storage inside this founder's own folder (`blog-media/<founderId>/...`),
   * has no traversal/redirects/private hosts/playlists, and uses a valid video extension.
   */
  public static validateFounderPitchVideoUrl(
    videoUrl: string,
    founderId: string
  ): { valid: true; normalizedUrl: string } | { valid: false; error: string } {
    const trimmed = String(videoUrl || '').trim();
    if (!trimmed) {
      return { valid: false, error: 'Pitch video URL is required' };
    }
    if (!founderId) {
      return { valid: false, error: 'Founder identity is required for pitch video validation' };
    }

    const supabaseUrlRaw = (process.env.SUPABASE_URL || '').trim();
    if (!supabaseUrlRaw) {
      return { valid: false, error: 'Storage configuration missing on server' };
    }

    let parsedUrl: URL;
    let allowedUrl: URL;
    try {
      parsedUrl = new URL(trimmed);
      allowedUrl = new URL(supabaseUrlRaw);
    } catch {
      return { valid: false, error: 'Invalid pitch video URL' };
    }

    if (parsedUrl.username || parsedUrl.password) {
      return { valid: false, error: 'Credentials are not allowed in pitch video URL' };
    }

    if (isPrivateOrMetadataHost(parsedUrl.hostname, allowedUrl.hostname)) {
      return { valid: false, error: 'Private or internal addresses are not allowed' };
    }

    if (parsedUrl.origin !== allowedUrl.origin) {
      return { valid: false, error: 'Pitch video must be hosted in Neesh Supabase storage' };
    }

    let decodedPath = '';
    try {
      decodedPath = decodeURIComponent(parsedUrl.pathname);
    } catch {
      return { valid: false, error: 'Malformed pitch video URL path' };
    }

    if (
      decodedPath.includes('..') ||
      decodedPath.includes('\\') ||
      parsedUrl.pathname.toLowerCase().includes('%2e')
    ) {
      return { valid: false, error: 'Invalid path traversal in pitch video URL' };
    }

    const expectedPrefix = `/storage/v1/object/public/blog-media/${founderId}/`;
    const altPitchPrefix = `/storage/v1/object/public/pitch-videos/${founderId}/`;
    if (!decodedPath.startsWith(expectedPrefix) && !decodedPath.startsWith(altPitchPrefix)) {
      return {
        valid: false,
        error: 'Pitch video must reside inside your own storage folder',
      };
    }

    const lowerFull = (decodedPath + parsedUrl.search).toLowerCase();
    if (PLAYLIST_EXTENSIONS.some((ext) => lowerFull.includes(ext))) {
      return { valid: false, error: 'Streaming playlists (.m3u8/.mpd) are not allowed' };
    }

    const ext = decodedPath.slice(decodedPath.lastIndexOf('.')).toLowerCase();
    if (!ALLOWED_VIDEO_EXTENSIONS.has(ext)) {
      return { valid: false, error: 'Unsupported pitch video format. Use MP4, WebM, or MOV.' };
    }

    return { valid: true, normalizedUrl: parsedUrl.toString() };
  }

  /**
   * H4 + Part 1 Item 2: Preflight HEAD without following redirects, check size & MIME,
   * then run ffprobe when reachable on HTTP(S).
   */
  public static async probeVideoDurationSeconds(
    videoUrl: string
  ): Promise<
    | { probed: true; rejected: false; durationSeconds: number }
    | { probed: false; rejected: true; reason: string }
    | { probed: false; rejected: false; reason: string }
  > {
    const trimmed = String(videoUrl || '').trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      return { probed: false, rejected: true, reason: 'Invalid pitch video protocol' };
    }

    try {
      const headRes = await fetch(trimmed, { method: 'HEAD', redirect: 'manual' });
      if (headRes.status >= 300 && headRes.status < 400) {
        return { probed: false, rejected: true, reason: 'Redirects are not allowed for pitch videos' };
      }
      if (headRes.ok) {
        const ct = String(headRes.headers.get('content-type') || '').toLowerCase();
        if (
          ct.includes('mpegurl') ||
          ct.includes('dash+xml') ||
          ct.includes('playlist') ||
          ct.startsWith('text/html') ||
          ct.startsWith('image/')
        ) {
          return { probed: false, rejected: true, reason: `Disallowed video content type: ${ct}` };
        }
        const cl = Number(headRes.headers.get('content-length') || '0');
        if (Number.isFinite(cl) && cl > MAX_PITCH_BYTES) {
          return { probed: false, rejected: true, reason: 'Pitch video exceeds 50 MB limit' };
        }
      }
    } catch {
      // Network unreachable in offline tests; ffprobe below will also skip cleanly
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
        return { probed: true, rejected: false, durationSeconds: parsed };
      }
      return { probed: false, rejected: false, reason: 'ffprobe returned empty duration' };
    } catch (err: any) {
      return { probed: false, rejected: false, reason: err?.message || 'ffprobe unavailable or URL unreachable' };
    }
  }
}
