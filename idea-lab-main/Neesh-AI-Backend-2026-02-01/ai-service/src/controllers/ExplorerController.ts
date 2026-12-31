/**
 * NEESH V19 EXPLORER CONTROLLER
 * Reference: NEESH_V19_MASTER_PRD.md (Sections L, N, O, P, T)
 */

import { Request, Response } from 'express';
import '../middleware/supabaseAuth';
import '../middleware/adminTokenAuth';
import { supabase } from '../config/supabase';
import { DomainGatingService } from '../services/DomainGatingService';
import { ExplorerService, LinkedInRole } from '../services/ExplorerService';
import { computeExplorerRankScore, sortExplorersByRank } from '../services/ExplorerRanking';
import { PioneerGradeService } from '../services/PioneerGradeService';
import { GradeApprovalError, Stage3GradeEvaluationService } from '../services/Stage3GradeEvaluationService';
import { DailyQuestionService } from '../services/DailyQuestionService';
import { StreakService } from '../services/StreakService';
import { CHARGABLE_GRADES, canCharge } from '../constants/gradeRules';
import { findCanonicalDomain } from './DomainController';
import { AbuseCaseService } from '../services/AbuseCaseService';
import { HuddleError } from '../services/HuddleService';

async function resolveDomainRowBySlug(domainSlug: string) {
  const normalized = (domainSlug || '').trim().toLowerCase();
  const canonical = findCanonicalDomain(normalized);
  const candidateSlugs = Array.from(
    new Set([normalized, ...(canonical ? [canonical.slug, ...(canonical.aliases || [])] : [])])
  );

  const { data: domain } = await supabase
    .from('domains')
    .select('*')
    .in('slug', candidateSlugs)
    .limit(1)
    .maybeSingle();

  if (domain) return domain;

  if (canonical) {
    try {
      const { data: inserted } = await supabase
        .from('domains')
        .insert({
          id: canonical.id,
          name: canonical.name,
          slug: canonical.slug,
          active_sprint_founder_count: canonical.active_sprint_founder_count,
          explorer_signup_open: canonical.explorer_signup_open,
        })
        .select('*')
        .maybeSingle();
      return inserted || canonical;
    } catch {
      return canonical;
    }
  }
  return null;
}

/**
 * Strictly validates and normalizes ONLY real LinkedIn personal profile URLs:
 *   - https://www.linkedin.com/in/username
 *   - https://in.linkedin.com/in/username?utm_source=...
 *   - linkedin.com/in/username
 * Rejects bare words, non-LinkedIn domains, and non-profile paths (/company/, /jobs/, /feed, etc.).
 */
export function extractAndNormalizeLinkedIn(input: string): { valid: boolean; normalizedUrl?: string; username?: string; error?: string } {
  const raw = (input || '').trim();
  if (!raw) {
    return { valid: false, error: 'Please enter your LinkedIn profile URL (e.g. https://www.linkedin.com/in/yourname).' };
  }

  // Reject whitespace or malformed schemes
  if (/\s/.test(raw)) {
    return { valid: false, error: 'LinkedIn profile URL must not contain spaces.' };
  }

  const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { valid: false, error: 'Please enter a valid LinkedIn profile URL (e.g. https://www.linkedin.com/in/yourname).' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'LinkedIn profile URL must use http:// or https://.' };
  }

  const host = parsed.hostname.toLowerCase();
  const isLinkedInHost = host === 'linkedin.com' || /^[a-z0-9-]+\.linkedin\.com$/.test(host);
  if (!isLinkedInHost) {
    return { valid: false, error: 'Only LinkedIn profile links are allowed (e.g. https://www.linkedin.com/in/yourname).' };
  }

  const pathMatch = parsed.pathname.match(/^\/in\/([a-zA-Z0-9][a-zA-Z0-9\-_%]{1,98}[a-zA-Z0-9]|[a-zA-Z0-9]{3,100})\/?$/);
  if (!pathMatch || !pathMatch[1]) {
    return { valid: false, error: 'Enter a personal LinkedIn profile link containing /in/yourname (not a company page or random text).' };
  }

  const handle = pathMatch[1].toLowerCase();
  return {
    valid: true,
    username: handle,
    normalizedUrl: `https://www.linkedin.com/in/${handle}`,
  };
}

export class ExplorerController {
  /**
   * GET /api/explorer/onboarding
   * Checks domain commitment status before allowing LinkedIn prompt.
   * Query: ?domain=<slug>
   */
  public static async checkOnboarding(req: Request, res: Response): Promise<void> {
    try {
      const domainSlug = (req.query.domain as string) || (req.query.slug as string);
      if (!domainSlug) {
        res.status(400).json({ error: 'domain query parameter is required' });
        return;
      }

      const domain = await resolveDomainRowBySlug(domainSlug);

      if (!domain) {
        res.status(404).json({ error: `Domain '${domainSlug}' not found` });
        return;
      }

      const status = await DomainGatingService.evaluateDomainStatus(domain.id);
      res.status(200).json(status);
    } catch (err: any) {
      console.error('[ExplorerController] checkOnboarding error:', err);
      res.status(500).json({ error: err.message || 'Internal server error' });
    }
  }

  /**
   * POST /api/explorer/signup
   * Initiates Explorer registration.
   */
  public static async signup(req: Request, res: Response): Promise<void> {
    try {
      const { email, domainSlug, displayName } = req.body || {};
      if (!email || !domainSlug) {
        res.status(400).json({ error: 'email and domainSlug are required' });
        return;
      }

      const domain = await resolveDomainRowBySlug(domainSlug);

      if (!domain) {
        res.status(404).json({ error: `Domain '${domainSlug}' not found` });
        return;
      }

      const status = await DomainGatingService.evaluateDomainStatus(domain.id);
      if (!status.isOpen) {
        res.status(403).json({
          error: 'DomainClosed',
          message: `${domain.name} is currently closed. ${status.activeFounderCount} of 5 needed paying founders active.`,
          activeFounderCount: status.activeFounderCount,
          neededFounders: 5,
          waitlistPrompt: true,
        });
        return;
      }

      // Domain is open -> proceed to LinkedIn verification
      res.status(200).json({
        success: true,
        message: 'Domain is open. Proceed to LinkedIn verification.',
        domainId: domain.id,
        nextStep: 'LINKEDIN_VERIFY',
      });
    } catch (err: any) {
      console.error('[ExplorerController] signup error:', err);
      res.status(500).json({ error: err.message || 'Internal server error' });
    }
  }

  /**
   * POST /api/explorer/linkedin-verify
   * Receives LinkedIn roles, parses tenure, creates explorer_profiles row,
   * performs cumulative Founding Explorer check (<65), and evaluates Senior Fast-Track.
   */
  public static async verifyLinkedIn(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      await AbuseCaseService.assertNotBanned(userId);

      const {
        domainSlug,
        username,
        displayName,
        linkedinProfileUrl,
        bio,
      } = req.body || {};

      if (!domainSlug || !username) {
        res.status(400).json({ error: 'domainSlug and username are required' });
        return;
      }

      const domain = await resolveDomainRowBySlug(domainSlug);

      if (!domain) {
        res.status(404).json({ error: `Domain '${domainSlug}' not found` });
        return;
      }

      // Check existing Explorer row so re-enrolling preserves grade/verified unless LinkedIn URL or role changed
      const { data: existing, error: existingErr } = await supabase
        .from('explorer_profiles')
        .select('id, pioneer_grade, linkedin_verified, linkedin_verified_at, linkedin_profile_url, fee_min_paise, fee_max_paise, role_title, role_company, role_status, role_verified_at')
        .eq('user_id', userId)
        .maybeSingle();

      if (existingErr) {
        res.status(500).json({ error: existingErr.message || 'Failed to look up profile' });
        return;
      }

      const rawIncomingUrl = typeof linkedinProfileUrl === 'string' ? linkedinProfileUrl.trim() : '';
      let nextLinkedinUrl: string | null = existing?.linkedin_profile_url || null;
      let nextLinkedinVerified = Boolean(existing?.linkedin_verified);
      let nextLinkedinVerifiedAt: string | null = existing?.linkedin_verified_at || null;

      if (rawIncomingUrl) {
        const parsedIncoming = extractAndNormalizeLinkedIn(rawIncomingUrl);
        if (!parsedIncoming.valid || !parsedIncoming.normalizedUrl) {
          res.status(400).json({ error: parsedIncoming.error || 'Invalid LinkedIn profile URL' });
          return;
        }
        const savedNorm = existing?.linkedin_profile_url
          ? extractAndNormalizeLinkedIn(existing.linkedin_profile_url).normalizedUrl || existing.linkedin_profile_url.trim().toLowerCase()
          : null;
        const incomingNorm = parsedIncoming.normalizedUrl;

        const { data: conflictRow } = await supabase
          .from('explorer_profiles')
          .select('id, user_id')
          .eq('linkedin_profile_url', incomingNorm)
          .maybeSingle();
        if (conflictRow && conflictRow.user_id !== userId) {
          res.status(409).json({
            error: 'This LinkedIn profile is already registered with another Explorer account.',
          });
          return;
        }

        nextLinkedinUrl = incomingNorm;
        if (savedNorm !== incomingNorm) {
          nextLinkedinVerified = false;
          nextLinkedinVerifiedAt = null;
        }
      }

      const incomingRoleTitle = typeof (req.body?.roleTitle ?? req.body?.role_title) === 'string'
        ? String(req.body?.roleTitle ?? req.body?.role_title).trim()
        : undefined;
      const incomingRoleCompany = typeof (req.body?.roleCompany ?? req.body?.role_company) === 'string'
        ? String(req.body?.roleCompany ?? req.body?.role_company).trim()
        : undefined;
      const nextRoleTitle = incomingRoleTitle !== undefined ? (incomingRoleTitle || null) : (existing?.role_title ?? null);
      const nextRoleCompany = incomingRoleCompany !== undefined ? (incomingRoleCompany || null) : (existing?.role_company ?? null);
      const roleChanged =
        (incomingRoleTitle !== undefined && nextRoleTitle !== (existing?.role_title ?? null)) ||
        (incomingRoleCompany !== undefined && nextRoleCompany !== (existing?.role_company ?? null));
      const nextRoleStatus = roleChanged ? 'SELF_REPORTED' : (existing?.role_status ?? 'NONE');
      const nextRoleVerifiedAt = roleChanged ? null : (existing?.role_verified_at ?? null);

      const profileData: any = existing
        ? {
            user_id: userId,
            username: username.trim().toLowerCase(),
            display_name: displayName || username,
            domain_id: domain.id,
            pioneer_grade: existing.pioneer_grade || 'NEW',
            linkedin_verified: nextLinkedinVerified,
            linkedin_verified_at: nextLinkedinVerifiedAt,
            linkedin_profile_url: nextLinkedinUrl,
            role_title: nextRoleTitle,
            role_company: nextRoleCompany,
            role_status: nextRoleStatus,
            role_verified_at: nextRoleVerifiedAt,
            bio: bio || null,
            fee_min_paise: existing.fee_min_paise ?? '0',
            fee_max_paise: existing.fee_max_paise ?? '0',
            senior_fast_track: false,
          }
        : {
            user_id: userId,
            username: username.trim().toLowerCase(),
            display_name: displayName || username,
            domain_id: domain.id,
            pioneer_grade: 'NEW',
            linkedin_verified: false,
            linkedin_verified_at: null,
            linkedin_domain_tenure_years: 0,
            linkedin_tenure_months: 0,
            linkedin_profile_url: nextLinkedinUrl,
            bio: bio || null,
            fee_min_paise: '0',
            fee_max_paise: '0',
            senior_fast_track: false,
          };

      const { data: profile, error: profileError } = await supabase
        .from('explorer_profiles')
        .upsert(profileData, { onConflict: 'user_id' })
        .select()
        .single();

      if (profileError || !profile) {
        if (
          profileError?.code === '23505' &&
          (String(profileError?.message || '').includes('linkedin') ||
            String(profileError?.details || '').includes('linkedin'))
        ) {
          res.status(409).json({
            error: 'This LinkedIn profile is already registered with another Explorer account.',
          });
          return;
        }
        console.error('[ExplorerController] Failed to save explorer profile:', profileError);
        res.status(500).json({ error: `Failed to save profile: ${profileError?.message}` });
        return;
      }

      if (nextLinkedinUrl || req.body?.phone) {
        await AbuseCaseService.flagIdentityMatchesForCandidate({
          userId,
          linkedinUrl: nextLinkedinUrl,
          phone: typeof req.body?.phone === 'string' ? req.body.phone : null,
        }).catch(() => {});
      }

      // Founding Explorer enrollment grants the badge & 0% commission without bumping grade from NEW
      const foundingResult = await ExplorerService.checkAndEnrollFoundingExplorer(profile.id);

      res.status(200).json({
        profileId: profile.id,
        username: profile.username,
        grade: profile.pioneer_grade || 'NEW',
        linkedinVerified: Boolean(profile.linkedin_verified),
        isFoundingExplorer: foundingResult.enrolled,
        foundingEnrollmentNumber: foundingResult.enrollmentNumber || null,
        commissionFreeUntil: foundingResult.commissionFreeUntil || null,
      });
    } catch (err: any) {
      if (err instanceof HuddleError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      console.error('[ExplorerController] verifyLinkedIn error:', err);
      res.status(500).json({ error: err.message || 'Internal server error' });
    }
  }

  /**
   * POST /api/explorer/senior-fast-track/choice
   * Legacy V19/V20 bypass removed in v3 FINAL (Stage 1).
   */
  public static async chooseFastTrack(req: Request, res: Response): Promise<void> {
    const userId = (req as any).user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    res.status(410).json({
      error: 'Gone',
      message: 'Self-service Senior Fast-Track bypass is disabled. All Explorers start at NEW.',
    });
  }

  /**
   * POST /api/explorer/verify-linkedin
   * Validates LinkedIn URL format and checks for duplicate claims across users.
   * Does NOT grant linkedin_verified or fast-track grades from URL or self-reported years.
   */
  public static async verifyLinkedInUrl(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const { linkedinUrl, url } = req.body || {};
      const targetInput = (linkedinUrl || url || '').trim();

      const normalized = extractAndNormalizeLinkedIn(targetInput);
      if (!normalized.valid || !normalized.normalizedUrl) {
        res.status(400).json({
          valid: false,
          error: normalized.error || 'Invalid LinkedIn URL format. Must be https://linkedin.com/in/[username]',
        });
        return;
      }

      const canonicalUrl = normalized.normalizedUrl;

      // Check for existing profile with this LinkedIn URL (prevent duplicate claims across DIFFERENT users)
      const { data: existingProfile, error: checkErr } = await supabase
        .from('explorer_profiles')
        .select('id, user_id')
        .eq('linkedin_profile_url', canonicalUrl)
        .maybeSingle();

      if (checkErr) {
        res.status(500).json({ valid: false, error: checkErr.message || 'Database error verifying LinkedIn URL' });
        return;
      }

      if (existingProfile && existingProfile.user_id !== userId) {
        res.status(409).json({
          valid: false,
          error: 'This LinkedIn profile is already registered with another Explorer account.',
        });
        return;
      }

      res.status(200).json({
        valid: true,
        normalizedUrl: canonicalUrl,
        username: normalized.username,
        linkedinVerified: false,
        message: 'LinkedIn URL saved for verification review. All Explorers begin at New Explorer (NEW).',
      });
    } catch (err: any) {
      console.error('[ExplorerController] verifyLinkedInUrl error:', err);
      res.status(500).json({ valid: false, error: err?.message || 'Internal server error' });
    }
  }

  /**
   * GET /api/explorer/check-username?username=...
   * Instagram-style real-time username availability check (case-insensitive).
   * Returns 3 verified-available suggestions when taken.
   */
  public static async checkUsername(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id || null;
      const raw = typeof req.query.username === 'string' ? req.query.username : '';
      const clean = raw.trim().toLowerCase();

      if (!/^[a-z0-9_-]{2,64}$/.test(clean)) {
        res.status(200).json({
          valid: false,
          available: false,
          username: clean,
          reason: 'Use 2 to 64 lowercase letters, numbers, _ or -.',
          suggestions: [],
        });
        return;
      }

      const conflict = await ExplorerController.findUsernameConflict(clean, userId);
      if (!conflict) {
        res.status(200).json({
          valid: true,
          available: true,
          username: clean,
          suggestions: [],
        });
        return;
      }

      const suggestions = await ExplorerController.suggestAvailableUsernames(clean, userId);
      res.status(200).json({
        valid: true,
        available: false,
        username: clean,
        reason: `@${clean} is already taken.`,
        suggestions,
      });
    } catch (err: any) {
      console.error('[ExplorerController] checkUsername error:', err);
      res.status(500).json({ error: err?.message || 'Failed to check username availability' });
    }
  }

  private static escapeLike(value: string): string {
    return value.replace(/[\\%_]/g, '\\$&');
  }

  private static async findUsernameConflict(
    cleanUsername: string,
    excludeUserId?: string | null
  ): Promise<{ id: string; user_id: string } | null> {
    const escaped = ExplorerController.escapeLike(cleanUsername);
    const { data, error } = await supabase
      .from('explorer_profiles')
      .select('id, user_id, username')
      .ilike('username', escaped)
      .limit(5);

    if (error) {
      throw new Error(error.message || 'Database error checking username');
    }

    const match = (data || []).find(
      (row: any) =>
        String(row.username || '').toLowerCase() === cleanUsername &&
        (!excludeUserId || row.user_id !== excludeUserId)
    );
    return match ? { id: match.id, user_id: match.user_id } : null;
  }

  private static async suggestAvailableUsernames(
    baseUsername: string,
    excludeUserId?: string | null
  ): Promise<string[]> {
    const root = baseUsername.replace(/[_-]+$/, '').slice(0, 50) || 'explorer';
    const yearSuffix = String(new Date().getFullYear()).slice(-2);
    const candidates = Array.from(
      new Set([
        `${root}_1`,
        `${root}_2`,
        `${root}_${yearSuffix}`,
        `${root}_hq`,
        `${root}_in`,
        `${root}_pro`,
        `${root}_${Math.floor(10 + Math.random() * 89)}`,
      ])
    ).filter((c) => c !== baseUsername && /^[a-z0-9_-]{2,64}$/.test(c));

    const { data: existingRows } = await supabase
      .from('explorer_profiles')
      .select('username, user_id')
      .in('username', candidates);

    const taken = new Set(
      (existingRows || [])
        .filter((r: any) => !excludeUserId || r.user_id !== excludeUserId)
        .map((r: any) => String(r.username || '').toLowerCase())
    );

    return candidates.filter((c) => !taken.has(c)).slice(0, 3);
  }

  /**
   * POST /api/explorer/enroll
   * Enrolls an Explorer strictly under req.user.id starting at NEW (or preserves existing grade on re-enroll).
   */
  public static async enrollExplorer(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      await AbuseCaseService.assertNotBanned(userId);

      const {
        domainId,
        domainSlug,
        username,
        displayName,
        linkedinUrl,
        linkedinProfileUrl,
        bio,
      } = req.body || {};

      let resolvedDomainId = domainId;
      if (!resolvedDomainId && domainSlug) {
        const domain = await resolveDomainRowBySlug(domainSlug);
        if (domain) resolvedDomainId = domain.id;
      }

      if (!resolvedDomainId) {
        res.status(400).json({ error: 'Please select a valid domain.' });
        return;
      }

      // Preserve existing grade and verification state if Explorer already exists (unless LinkedIn URL or role changes)
      const { data: existing, error: lookupErr } = await supabase
        .from('explorer_profiles')
        .select('id, pioneer_grade, linkedin_verified, linkedin_verified_at, linkedin_profile_url, fee_min_paise, fee_max_paise, is_founding_explorer, commission_free_until, role_title, role_company, role_status, role_verified_at, bio, username')
        .eq('user_id', userId)
        .maybeSingle();

      if (lookupErr) {
        res.status(500).json({ error: lookupErr.message || 'Failed to look up Explorer profile' });
        return;
      }

      const cleanDisplayName = typeof displayName === 'string' ? displayName.trim() : '';
      if (!cleanDisplayName || cleanDisplayName.length < 2) {
        res.status(400).json({ error: 'Display name is required (at least 2 characters).' });
        return;
      }

      const rawUsername = typeof username === 'string' ? username.trim().toLowerCase() : '';
      const cleanUsername = rawUsername || (existing?.username || '').toLowerCase();
      if (!/^[a-z0-9_-]{2,64}$/.test(cleanUsername)) {
        res.status(400).json({ error: 'Username is required (2 to 64 characters: lowercase letters, numbers, _ or -).' });
        return;
      }

      const usernameConflict = await ExplorerController.findUsernameConflict(cleanUsername, userId);
      if (usernameConflict) {
        const suggestions = await ExplorerController.suggestAvailableUsernames(cleanUsername, userId);
        res.status(409).json({
          error: `Username @${cleanUsername} is already taken. Choose another one.`,
          code: 'USERNAME_TAKEN',
          suggestions,
        });
        return;
      }

      const rawIncomingLinkedin = typeof (linkedinUrl ?? linkedinProfileUrl) === 'string'
        ? String(linkedinUrl ?? linkedinProfileUrl).trim()
        : '';
      if (!rawIncomingLinkedin && !existing?.linkedin_profile_url) {
        res.status(400).json({ error: 'LinkedIn profile link is required.' });
        return;
      }

      let cleanLinkedin: string | null = existing?.linkedin_profile_url || null;
      let nextLinkedinVerified = Boolean(existing?.linkedin_verified);
      let nextLinkedinVerifiedAt: string | null = existing?.linkedin_verified_at || null;

      if (rawIncomingLinkedin) {
        const parsedIncoming = extractAndNormalizeLinkedIn(rawIncomingLinkedin);
        if (!parsedIncoming.valid || !parsedIncoming.normalizedUrl) {
          res.status(400).json({ error: parsedIncoming.error || 'Invalid LinkedIn URL format' });
          return;
        }
        const savedNorm = existing?.linkedin_profile_url
          ? extractAndNormalizeLinkedIn(existing.linkedin_profile_url).normalizedUrl || existing.linkedin_profile_url.trim().toLowerCase()
          : null;

        const { data: conflictRow } = await supabase
          .from('explorer_profiles')
          .select('id, user_id')
          .eq('linkedin_profile_url', parsedIncoming.normalizedUrl)
          .maybeSingle();
        if (conflictRow && conflictRow.user_id !== userId) {
          res.status(409).json({
            error: 'This LinkedIn profile is already registered with another Explorer account.',
          });
          return;
        }

        cleanLinkedin = parsedIncoming.normalizedUrl;
        if (savedNorm !== parsedIncoming.normalizedUrl) {
          nextLinkedinVerified = false;
          nextLinkedinVerifiedAt = null;
        }
      }

      const incomingRoleTitle = typeof (req.body?.roleTitle ?? req.body?.role_title) === 'string'
        ? String(req.body?.roleTitle ?? req.body?.role_title).trim()
        : undefined;
      const incomingRoleCompany = typeof (req.body?.roleCompany ?? req.body?.role_company) === 'string'
        ? String(req.body?.roleCompany ?? req.body?.role_company).trim()
        : undefined;
      const nextRoleTitle = incomingRoleTitle !== undefined ? (incomingRoleTitle || null) : (existing?.role_title ?? null);
      const nextRoleCompany = incomingRoleCompany !== undefined ? (incomingRoleCompany || null) : (existing?.role_company ?? null);

      if (!nextRoleTitle || nextRoleTitle.length < 2) {
        res.status(400).json({ error: 'Current role title is required.' });
        return;
      }
      if (!nextRoleCompany || nextRoleCompany.length < 2) {
        res.status(400).json({ error: 'Current company is required.' });
        return;
      }

      const incomingBio = typeof bio === 'string' ? bio.trim() : undefined;
      const nextBio = incomingBio !== undefined ? incomingBio : String(existing?.bio || '').trim();
      if (nextBio.length < 50) {
        res.status(400).json({ error: 'Detailed bio is required (at least 50 characters).' });
        return;
      }
      if (nextBio.length > 1000) {
        res.status(400).json({ error: 'Bio must be 1000 characters or fewer.' });
        return;
      }

      const roleChanged =
        !existing ||
        (incomingRoleTitle !== undefined && nextRoleTitle !== (existing?.role_title ?? null)) ||
        (incomingRoleCompany !== undefined && nextRoleCompany !== (existing?.role_company ?? null));
      const nextRoleStatus = roleChanged ? 'SELF_REPORTED' : (existing?.role_status ?? 'SELF_REPORTED');
      const nextRoleVerifiedAt = roleChanged ? null : (existing?.role_verified_at ?? null);

      const upsertPayload = existing
        ? {
            user_id: userId,
            domain_id: resolvedDomainId,
            display_name: cleanDisplayName,
            username: cleanUsername,
            linkedin_profile_url: cleanLinkedin,
            bio: nextBio,
            pioneer_grade: existing.pioneer_grade || 'NEW',
            linkedin_verified: nextLinkedinVerified,
            linkedin_verified_at: nextLinkedinVerifiedAt,
            role_title: nextRoleTitle,
            role_company: nextRoleCompany,
            role_status: nextRoleStatus,
            role_verified_at: nextRoleVerifiedAt,
            fee_min_paise: existing.fee_min_paise ?? '0',
            fee_max_paise: existing.fee_max_paise ?? '0',
            senior_fast_track: false,
          }
        : {
            user_id: userId,
            domain_id: resolvedDomainId,
            username: cleanUsername,
            display_name: cleanDisplayName,
            linkedin_profile_url: cleanLinkedin,
            bio: nextBio,
            role_title: nextRoleTitle,
            role_company: nextRoleCompany,
            role_status: 'SELF_REPORTED',
            role_verified_at: null,
            linkedin_verified: false,
            linkedin_verified_at: null,
            linkedin_domain_tenure_years: 0,
            linkedin_tenure_months: 0,
            pioneer_grade: 'NEW',
            fee_min_paise: '0',
            fee_max_paise: '0',
            senior_fast_track: false,
          };

      const { data: profile, error: profileErr } = await supabase
        .from('explorer_profiles')
        .upsert(upsertPayload, { onConflict: 'user_id' })
        .select('id, user_id, username, pioneer_grade, display_name, linkedin_verified')
        .single();

      if (profileErr || !profile) {
        const errText = `${profileErr?.message || ''} ${profileErr?.details || ''}`.toLowerCase();
        if (profileErr?.code === '23505' && errText.includes('username')) {
          const suggestions = await ExplorerController.suggestAvailableUsernames(cleanUsername, userId);
          res.status(409).json({
            error: `Username @${cleanUsername} is already taken. Choose another one.`,
            code: 'USERNAME_TAKEN',
            suggestions,
          });
          return;
        }
        if (profileErr?.code === '23505' && errText.includes('linkedin')) {
          res.status(409).json({
            error: 'This LinkedIn profile is already registered with another Explorer account.',
          });
          return;
        }
        console.error('[ExplorerController] Failed to upsert explorer profile in DB:', profileErr);
        res.status(500).json({ error: profileErr?.message || 'Failed to enroll Explorer profile' });
        return;
      }

      if (cleanLinkedin || req.body?.phone) {
        await AbuseCaseService.flagIdentityMatchesForCandidate({
          userId,
          linkedinUrl: cleanLinkedin,
          phone: typeof req.body?.phone === 'string' ? req.body.phone : null,
        }).catch(() => {});
      }

      // Check Founding Explorer status (never alters pioneer_grade from NEW)
      // Someone who already has the badge keeps their saved end date.
      const foundingResult: Awaited<ReturnType<typeof ExplorerService.checkAndEnrollFoundingExplorer>> =
        existing?.is_founding_explorer
          ? { enrolled: true, commissionFreeUntil: existing.commission_free_until || undefined }
          : await ExplorerService.checkAndEnrollFoundingExplorer(profile.id);

      res.status(201).json({
        profileId: profile.id,
        username: profile.username,
        pioneerGrade: profile.pioneer_grade || 'NEW',
        linkedinVerified: Boolean(profile.linkedin_verified),
        isFoundingExplorer: foundingResult.enrolled || Boolean(existing?.is_founding_explorer),
        foundingPosition: foundingResult.enrollmentNumber || null,
        commissionFreeUntil: foundingResult.commissionFreeUntil || null,
      });
    } catch (err: any) {
      if (err instanceof HuddleError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      console.error('[ExplorerController] enrollExplorer error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * GET /api/explorer/founding-status
   * Returns Founding Explorer status for authenticated explorer.
   */
  public static async getFoundingStatus(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const { data: profile } = await supabase
        .from('explorer_profiles')
        .select('id')
        .eq('user_id', userId)
        .maybeSingle();

      if (!profile) {
        res.status(200).json({
          isFoundingExplorer: false,
          position: null,
          commissionFreeUntil: null,
        });
        return;
      }

      const { data: founding } = await supabase
        .from('founding_explorer_registrations')
        .select('id, enrollment_number, commission_free_until')
        .eq('explorer_id', profile.id)
        .maybeSingle();

      if (founding) {
        res.status(200).json({
          isFoundingExplorer: true,
          position: founding.enrollment_number,
          commissionFreeUntil: founding.commission_free_until,
        });
        return;
      }

      res.status(200).json({
        isFoundingExplorer: false,
        position: null,
        commissionFreeUntil: null,
      });
    } catch (err: any) {
      console.error('[ExplorerController] getFoundingStatus error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * GET /api/explorer/profile/:username
   * Public Pioneer profile — no auth required.
   * Returns grade, WAR score, fee range, domain, interaction count.
   * 404 for suspended, deleted, or unverified accounts.
   */
  public static async getPublicProfile(req: Request, res: Response): Promise<void> {
    try {
      const { username } = req.params;
      if (!username) {
        res.status(400).json({ error: 'username is required' });
        return;
      }

      const cleanUsername = username.trim().toLowerCase().replace(/^@/, '');

      const { data: profile, error } = await supabase
        .from('explorer_profiles')
        .select(`
          id, user_id, username, display_name, pioneer_grade, pioneer_points,
          verified_interaction_count, avg_founder_rating, bio,
          linkedin_verified, linkedin_domain_tenure_years,
          fee_min_paise, fee_max_paise,
          is_founding_explorer, is_banned,
          domains (name, slug)
        `)
        .eq('username', cleanUsername)
        .maybeSingle();

      if (error || !profile) {
        res.status(404).json({ error: 'Profile not found' });
        return;
      }

      // Suspended, deleted, or banned accounts are hidden (prevents enumeration)
      if (
        profile.is_banned ||
        profile.pioneer_grade === 'SUSPENDED' ||
        profile.pioneer_grade === 'DELETED'
      ) {
        res.status(404).json({ error: 'Profile not found' });
        return;
      }

      // K1 & K2b: Hide upheld-hidden profiles and blocked users' profiles
      const { SafetyEnforcementService } = await import('../services/SafetyEnforcementService');
      const [hiddenByProfileId, hiddenByUserId] = await Promise.all([
        SafetyEnforcementService.isContentHidden('PROFILE', profile.id),
        profile.user_id ? SafetyEnforcementService.isContentHidden('PROFILE', profile.user_id) : Promise.resolve(false),
      ]);
      if (hiddenByProfileId || hiddenByUserId) {
        res.status(404).json({ error: 'Profile not found' });
        return;
      }

      let viewerUserId: string | null = (req as any).user?.id || null;
      const authHdr = String(req.headers.authorization || '');
      if (!viewerUserId && authHdr.startsWith('Bearer ')) {
        try {
          const { data: vr } = await supabase.auth.getUser(authHdr.slice(7).trim());
          viewerUserId = vr?.user?.id || null;
        } catch {}
      }
      if (viewerUserId && profile.user_id && viewerUserId !== profile.user_id) {
        const blocked = await SafetyEnforcementService.isBlockedBetween(viewerUserId, profile.user_id);
        if (blocked) {
          res.status(404).json({ error: 'Profile not found' });
          return;
        }
      }

      res.status(200).json({
        id: profile.id,
        user_id: profile.user_id,
        username: profile.username,
        display_name: profile.display_name,
        pioneer_grade: profile.pioneer_grade,
        pioneer_points: profile.pioneer_points || 0,
        interaction_count: profile.verified_interaction_count || 0,
        avg_rating: profile.avg_founder_rating ?? null,
        bio: profile.bio || null,
        linkedin_domain_tenure_years: profile.linkedin_domain_tenure_years || 0,
        fee_min_paise: profile.fee_min_paise || 0,
        fee_max_paise: profile.fee_max_paise || 0,
        is_founding_explorer: profile.is_founding_explorer || false,
        linkedin_verified: Boolean(profile.linkedin_verified),
        domain: profile.domains
          ? { name: (profile.domains as any).name, slug: (profile.domains as any).slug }
          : null,
      });
    } catch (err: any) {
      console.error('[ExplorerController] getPublicProfile error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * GET /api/public/explorer-profiles
   * Paginated list of all active, verified Pioneer profiles for sitemap generation.
   * Query: ?limit=<n>&offset=<n>
   */
  public static async listPublicProfiles(req: Request, res: Response): Promise<void> {
    try {
      const limit = Math.min(Number(req.query.limit) || 200, 500);
      const offset = Number(req.query.offset) || 0;

      const { data: profiles, error } = await supabase
        .from('explorer_profiles')
        .select('username, updated_at')
        .eq('linkedin_verified', true)
        .not('pioneer_grade', 'in', '("SUSPENDED","DELETED")')
        .order('updated_at', { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) {
        res.status(500).json({ error: 'Failed to fetch profiles' });
        return;
      }

      res.status(200).json(profiles || []);
    } catch (err: any) {
      console.error('[ExplorerController] listPublicProfiles error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * GET /api/explorer/preview-feed
   * Public preview feed of 3 anonymized Sparks.
   * Query: ?domain=<slug>
   */
  public static async getPreviewFeed(req: Request, res: Response): Promise<void> {
    try {
      const domainSlug = (req.query.domain as string) || 'b2b-saas';
      const sparks = await ExplorerService.getPreviewFeed(domainSlug.trim().toLowerCase());
      res.status(200).json({ sparks });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Internal server error' });
    }
  }

  /**
   * GET /api/explorer/marketplace
   * Public marketplace listing of active, verified Pioneer profiles.
   * Query: ?domain=<slug>&grade=<grade>&limit=<n>&offset=<n>
   */
  public static async getMarketplace(req: Request, res: Response): Promise<void> {
    try {
      const domainSlug = (req.query.domain as string) || '';
      const VALID_GRADES = new Set(['SEED', 'RISING', 'PRO', 'MASTER', 'ELITE']);
      const rawGrade = ((req.query.grade as string) || '').toUpperCase();
      const grade = VALID_GRADES.has(rawGrade) ? rawGrade : '';
      const limit = Math.min(Number(req.query.limit) || 20, 100);
      const huddlesFlag = process.env.HUDDLES_ENABLED === 'true';
      const freeOnly = huddlesFlag && req.query.freeOnly === 'true';
      const offset = Number(req.query.offset) || 0;

      let query = supabase
        .from('explorer_profiles')
        .select(
          huddlesFlag
            ? `
          id, username, display_name, pioneer_grade, pioneer_points,
          verified_interaction_count, avg_founder_rating, bio,
          linkedin_domain_tenure_years, fee_min_paise, fee_max_paise,
          is_founding_explorer,
          role_title, role_company, role_status, assists_count, huddles_count,
          paid_huddles_enabled, free_huddles_enabled, fixed_price_only,
          domains (name, slug)
        `
            : `
          id, username, display_name, pioneer_grade, pioneer_points,
          verified_interaction_count, avg_founder_rating, bio,
          linkedin_domain_tenure_years, fee_min_paise, fee_max_paise,
          is_founding_explorer,
          domains (name, slug)
        `
        )
        .eq('linkedin_verified', true)
        .in('pioneer_grade', [...CHARGABLE_GRADES]);

      if (freeOnly) {
        query = query.eq('free_huddles_enabled', true) as typeof query;
      }

      if (domainSlug) {
        const domain = await resolveDomainRowBySlug(domainSlug);
        if (domain) {
          query = query.eq('domain_id', domain.id) as typeof query;
        }
      }

      if (grade) {
        query = query.eq('pioneer_grade', grade) as typeof query;
      }

      const { data: rawProfiles, error } = await query;

      if (error) {
        res.status(500).json({ error: 'Failed to fetch marketplace profiles' });
        return;
      }

      const chargeableProfiles: any[] = ((rawProfiles || []) as any[]).filter((p: any) => canCharge(p.pioneer_grade));
      const rankedProfiles = sortExplorersByRank(chargeableProfiles);
      const profiles = rankedProfiles.slice(offset, offset + limit);

      const minFloorByExplorer = new Map<string, number>();
      if (huddlesFlag && profiles && profiles.length > 0) {
        const explorerIds = profiles.map((p: any) => p.id);
        const { data: priceRows } = await supabase
          .from('explorer_huddle_prices')
          .select('explorer_id, floor_paise')
          .in('explorer_id', explorerIds);
        for (const row of priceRows || []) {
          const eid = (row as any).explorer_id;
          const floor = Number((row as any).floor_paise);
          const prev = minFloorByExplorer.get(eid);
          if (prev === undefined || floor < prev) {
            minFloorByExplorer.set(eid, floor);
          }
        }
      }

      const formatted = profiles.map((p: any) => ({
        id: p.id,
        username: p.username,
        display_name: p.display_name,
        pioneer_grade: p.pioneer_grade,
        pioneer_points: p.pioneer_points || 0,
        rank_score: computeExplorerRankScore(p),
        interaction_count: p.verified_interaction_count || 0,
        avg_rating: p.avg_founder_rating ?? null,
        bio: p.bio || null,
        tenure_years: p.linkedin_domain_tenure_years || 0,
        fee_min_paise: p.fee_min_paise || 0,
        fee_max_paise: p.fee_max_paise || 0,
        is_founding_explorer: p.is_founding_explorer || false,
        domain: p.domains ? { name: p.domains.name, slug: p.domains.slug } : null,
        ...(huddlesFlag
          ? {
              role_title: p.role_title || null,
              role_company: p.role_company || null,
              role_status: p.role_status || 'NONE',
              assists_count: Number(p.assists_count || 0),
              huddles_count: Number(p.huddles_count || 0),
              paid_huddles_enabled: Boolean(p.paid_huddles_enabled),
              free_huddles_enabled: Boolean(p.free_huddles_enabled),
              fixed_price_only: Boolean(p.fixed_price_only),
              from_price_paise: minFloorByExplorer.get(p.id) ?? null,
            }
          : {}),
      }));

      res.status(200).json({ profiles: formatted, total: rankedProfiles.length, offset, limit });
    } catch (err: any) {
      console.error('[ExplorerController] getMarketplace error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  // ── Admin Grade Review Endpoints (P5.5) ─────────────────────────────

  /**
   * GET /api/admin/grade-reviews
   * Returns pending Stage 3 promotion & demotion queue entries with numbers and 5 sample Signatures.
   */
  public static async listGradeReviewCandidates(_req: Request, res: Response): Promise<void> {
    try {
      const queue = await Stage3GradeEvaluationService.listPendingQueue();
      const now = new Date();
      const mapped = queue.map((q: any) => {
        const joinedAt = q.explorer_profiles?.created_at ? new Date(q.explorer_profiles.created_at) : null;
        const computedDays = joinedAt ? Math.max(0, Math.floor((now.getTime() - joinedAt.getTime()) / 86400000)) : 0;
        return {
          id: q.id,
          explorer_id: q.explorer_id,
          username: q.explorer_profiles?.username || 'explorer',
          display_name: q.explorer_profiles?.display_name || q.explorer_profiles?.username || 'Explorer',
          review_type: q.review_type,
          current_grade: q.current_grade,
          next_grade: q.target_grade,
          target_grade: q.target_grade,
          verified_interaction_count: q.metrics_snapshot?.countedSignatures ?? 0,
          counted_signatures: q.metrics_snapshot?.countedSignatures ?? 0,
          counted_huddles: q.metrics_snapshot?.countedHuddles ?? 0,
          avg_founder_rating: q.metrics_snapshot?.rating ?? 0,
          days_since_joined: q.metrics_snapshot?.daysSinceJoined ?? computedDays,
          streak: q.metrics_snapshot?.maxStreakInLast30Days ?? q.metrics_snapshot?.currentStreak ?? 0,
          domain_name: q.explorer_profiles?.domains?.name || 'General',
          metrics_snapshot: q.metrics_snapshot || {},
          sample_signatures: Array.isArray(q.sample_signatures) ? q.sample_signatures : [],
          created_at: q.created_at,
        };
      });
      res.status(200).json(mapped);
    } catch (err: any) {
      console.error('[ExplorerController] listGradeReviewCandidates error:', err);
      res.status(500).json({ error: err.message || 'Internal server error' });
    }
  }

  /**
   * POST /api/admin/grade-approve/:id
   * Admin approves a queued grade promotion, senior lane promotion, or day-14 demotion.
   */
  public static async approveGradeAdvancement(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      if (!id) {
        res.status(400).json({ error: 'Queue or Explorer ID is required' });
        return;
      }
      const adminId = req.user?.id || req.adminUser?.adminId || 'admin';
      const { reason } = req.body || {};
      const result = await Stage3GradeEvaluationService.decideQueueItem(id, 'APPROVE', adminId, reason);
      res.status(200).json(result);
    } catch (err: any) {
      if (err instanceof GradeApprovalError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const msg = err?.message || 'Failed approving grade review';
      const status = msg.includes('not found') ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  }

  /**
   * POST /api/admin/grade-reject/:id
   * Admin rejects a queued grade review item.
   */
  public static async rejectGradeAdvancement(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { reason } = req.body || {};
      if (!id) {
        res.status(400).json({ error: 'Queue ID is required' });
        return;
      }
      const adminId = req.user?.id || req.adminUser?.adminId || 'admin';
      const result = await Stage3GradeEvaluationService.decideQueueItem(id, 'REJECT', adminId, reason);
      res.status(200).json(result);
    } catch (err: any) {
      if (err instanceof GradeApprovalError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const msg = err?.message || 'Internal server error';
      res.status(msg.includes('not found') ? 404 : 500).json({ error: msg });
    }
  }

  public static async getDailyQuestion(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
      const { data: ep } = await supabase.from('explorer_profiles').select('id').eq('user_id', userId).maybeSingle();
      if (!ep) { res.status(404).json({ error: 'Explorer profile not found' }); return; }
      const result = await DailyQuestionService.getTodayQuestion(ep.id);
      res.status(200).json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed loading daily question' });
    }
  }

  public static async answerDailyQuestion(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
      const { data: ep } = await supabase.from('explorer_profiles').select('id').eq('user_id', userId).maybeSingle();
      if (!ep) { res.status(404).json({ error: 'Explorer profile not found' }); return; }
      const { questionId, answer } = req.body || {};
      const saved = await DailyQuestionService.submitAnswer(ep.id, questionId, answer);
      res.status(201).json({ answer: saved });
    } catch (err: any) {
      const msg = err.message || 'Failed saving daily question answer';
      const status = msg.includes('already answered') ? 409 : msg.includes('20 characters') ? 400 : 400;
      res.status(status).json({ error: msg });
    }
  }

  public static async getStreakSummary(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
      const { data: ep } = await supabase.from('explorer_profiles').select('id').eq('user_id', userId).maybeSingle();
      if (!ep) { res.status(404).json({ error: 'Explorer profile not found' }); return; }
      const summary = await StreakService.getExplorerStreakSummary(ep.id);
      res.status(200).json(summary);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed loading streak' });
    }
  }

  public static async createHolidayPause(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
      const { data: ep } = await supabase.from('explorer_profiles').select('id').eq('user_id', userId).maybeSingle();
      if (!ep) { res.status(404).json({ error: 'Explorer profile not found' }); return; }
      const { startDay, endDay } = req.body || {};
      const pause = await StreakService.createHolidayPause(ep.id, startDay, endDay);
      res.status(201).json({ pause });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Invalid holiday pause request' });
    }
  }

  public static async reportRatingThreat(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) { res.status(401).json({ error: 'Unauthorized' }); return; }
      const { data: ep } = await supabase.from('explorer_profiles').select('id').eq('user_id', userId).maybeSingle();
      if (!ep) { res.status(404).json({ error: 'Explorer profile not found' }); return; }
      const sourceType = String(req.params.sourceType || '').toUpperCase();
      if (sourceType !== 'INTERACTION' && sourceType !== 'HUDDLE') {
        res.status(400).json({ error: 'sourceType must be INTERACTION or HUDDLE' });
        return;
      }
      const report = await Stage3GradeEvaluationService.reportThreat({
        explorerId: ep.id,
        sourceType,
        sourceId: req.params.sourceId,
        reason: req.body?.reason || '',
      });
      res.status(201).json({ report });
    } catch (err: any) {
      const msg = err.message || 'Failed reporting threat';
      res.status(msg.includes('already exists') ? 409 : 400).json({ error: msg });
    }
  }
}


