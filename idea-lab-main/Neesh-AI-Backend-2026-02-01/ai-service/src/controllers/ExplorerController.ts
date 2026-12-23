/**
 * NEESH V19 EXPLORER CONTROLLER
 * Reference: NEESH_V19_MASTER_PRD.md (Sections L, N, O, P, T)
 */

import { Request, Response } from 'express';
import { supabase } from '../config/supabase';
import { DomainGatingService } from '../services/DomainGatingService';
import { ExplorerService, LinkedInRole } from '../services/ExplorerService';
import { PioneerGradeService } from '../services/PioneerGradeService';
import { CHARGABLE_GRADES, canCharge } from '../constants/gradeRules';
import { findCanonicalDomain } from './DomainController';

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
 * Normalizes any LinkedIn input (full URL, international domain, URL with tracking params, or handle).
 */
export function extractAndNormalizeLinkedIn(input: string): { valid: boolean; normalizedUrl?: string; username?: string; error?: string } {
  let raw = (input || '').trim();
  if (!raw) {
    return { valid: false, error: 'Please enter your LinkedIn profile link or username' };
  }

  // Remove leading @ or trailing slash
  if (raw.startsWith('@')) raw = raw.slice(1).trim();

  // Strip query strings (?utm_...) and hashes (#...)
  const cleaned = raw.split(/[?#]/)[0].replace(/\/+$/, '');

  // Check if it matches linkedin.com/in/... (handles in.linkedin.com, uk.linkedin.com, www.linkedin.com, etc.)
  const urlRegex = /(?:https?:\/\/)?(?:[a-zA-Z0-9_\-]+\.)?linkedin\.com\/in\/([a-zA-Z0-9_\-\.\%]+)/i;
  const match = cleaned.match(urlRegex);

  if (match && match[1]) {
    const handle = match[1].replace(/[^a-zA-Z0-9_\-\.\%]/g, '').toLowerCase();
    if (handle.length >= 2) {
      return {
        valid: true,
        username: handle,
        normalizedUrl: `https://www.linkedin.com/in/${handle}`,
      };
    }
  }

  // Check if it is a bare username or in/username (e.g. "abhishek-kumar" or "in/abhishek-kumar")
  const handleRegex = /^(?:in\/)?([a-zA-Z0-9_\-\.\%]{2,100})$/i;
  const handleMatch = cleaned.match(handleRegex);
  if (handleMatch && handleMatch[1]) {
    const handle = handleMatch[1].replace(/[^a-zA-Z0-9_\-\.\%]/g, '').toLowerCase();
    if (handle.length >= 2) {
      return {
        valid: true,
        username: handle,
        normalizedUrl: `https://www.linkedin.com/in/${handle}`,
      };
    }
  }

  return {
    valid: false,
    error: 'Invalid LinkedIn URL format. Please enter your LinkedIn profile link (e.g. linkedin.com/in/username) or username ID',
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

      const {
        domainId,
        domainSlug,
        username,
        displayName,
        linkedinUrl,
        linkedinProfileUrl,
      } = req.body || {};

      let resolvedDomainId = domainId;
      if (!resolvedDomainId && domainSlug) {
        const domain = await resolveDomainRowBySlug(domainSlug);
        if (domain) resolvedDomainId = domain.id;
      }

      const cleanUsername = (username || `pioneer_${Date.now().toString().slice(-6)}`).toLowerCase().trim();
      const cleanDisplayName = displayName || cleanUsername;
      const rawIncomingLinkedin = typeof (linkedinUrl ?? linkedinProfileUrl) === 'string'
        ? String(linkedinUrl ?? linkedinProfileUrl).trim()
        : '';

      // Preserve existing grade and verification state if Explorer already exists (unless LinkedIn URL or role changes)
      const { data: existing, error: lookupErr } = await supabase
        .from('explorer_profiles')
        .select('id, pioneer_grade, linkedin_verified, linkedin_verified_at, linkedin_profile_url, fee_min_paise, fee_max_paise, is_founding_explorer, role_title, role_company, role_status, role_verified_at')
        .eq('user_id', userId)
        .maybeSingle();

      if (lookupErr) {
        res.status(500).json({ error: lookupErr.message || 'Failed to look up Explorer profile' });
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
      const roleChanged =
        (incomingRoleTitle !== undefined && nextRoleTitle !== (existing?.role_title ?? null)) ||
        (incomingRoleCompany !== undefined && nextRoleCompany !== (existing?.role_company ?? null));
      const nextRoleStatus = roleChanged ? 'SELF_REPORTED' : (existing?.role_status ?? 'NONE');
      const nextRoleVerifiedAt = roleChanged ? null : (existing?.role_verified_at ?? null);

      const upsertPayload = existing
        ? {
            user_id: userId,
            domain_id: resolvedDomainId,
            display_name: cleanDisplayName,
            linkedin_profile_url: cleanLinkedin,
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
        if (
          profileErr?.code === '23505' &&
          (String(profileErr?.message || '').includes('linkedin') ||
            String(profileErr?.details || '').includes('linkedin'))
        ) {
          res.status(409).json({
            error: 'This LinkedIn profile is already registered with another Explorer account.',
          });
          return;
        }
        console.error('[ExplorerController] Failed to upsert explorer profile in DB:', profileErr);
        res.status(500).json({ error: profileErr?.message || 'Failed to enroll Explorer profile' });
        return;
      }

      // Check Founding Explorer status (never alters pioneer_grade from NEW)
      const foundingResult = await ExplorerService.checkAndEnrollFoundingExplorer(profile.id);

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
        .select('id, enrollment_order, commission_free_until')
        .eq('explorer_id', profile.id)
        .maybeSingle();

      if (founding) {
        res.status(200).json({
          isFoundingExplorer: true,
          position: founding.enrollment_order,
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
          id, username, display_name, pioneer_grade, pioneer_points,
          verified_interaction_count, avg_founder_rating, bio,
          linkedin_verified, linkedin_domain_tenure_years,
          fee_min_paise, fee_max_paise,
          is_founding_explorer,
          domains (name, slug)
        `)
        .eq('username', cleanUsername)
        .maybeSingle();

      if (error || !profile) {
        res.status(404).json({ error: 'Profile not found' });
        return;
      }

      // Suspended, deleted, or unverified accounts are hidden (prevents enumeration)
      if (
        profile.pioneer_grade === 'SUSPENDED' ||
        profile.pioneer_grade === 'DELETED' ||
        !profile.linkedin_verified
      ) {
        res.status(404).json({ error: 'Profile not found' });
        return;
      }

      res.status(200).json({
        id: profile.id,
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
        .in('pioneer_grade', [...CHARGABLE_GRADES])
        .order('verified_interaction_count', { ascending: false });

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

      const { data: profiles, error } = await query.range(offset, offset + limit - 1);

      if (error) {
        res.status(500).json({ error: 'Failed to fetch marketplace profiles' });
        return;
      }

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

      const formatted = (profiles || [])
        .filter((p: any) => canCharge(p.pioneer_grade))
        .map((p: any) => ({
        id: p.id,
        username: p.username,
        display_name: p.display_name,
        pioneer_grade: p.pioneer_grade,
        pioneer_points: p.pioneer_points || 0,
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

      res.status(200).json({ profiles: formatted, total: formatted.length, offset, limit });
    } catch (err: any) {
      console.error('[ExplorerController] getMarketplace error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  // ── Admin Grade Review Endpoints (P5.5) ─────────────────────────────

  /**
   * GET /api/admin/grade-reviews
   * Returns all Explorer profiles that qualify for the next Pioneer grade.
   * Uses PioneerGradeService.evaluateAdvancement to compute eligibility.
   * Paginated: ?limit=50&offset=0
   */
  public static async listGradeReviewCandidates(req: Request, res: Response): Promise<void> {
    try {
      const limit = Math.min(parseInt((req.query.limit as string) || '50', 10), 200);
      const offset = parseInt((req.query.offset as string) || '0', 10);

      // Fetch profiles that could plausibly qualify — pre-filter in DB to avoid scanning all rows
      const { data: profiles, error } = await supabase
        .from('explorer_profiles')
        .select('id, username, display_name, pioneer_grade, pioneer_points, verified_interaction_count, avg_founder_rating, linkedin_verified, linkedin_verified_at, linkedin_tenure_months, domain_id, domains(name)')
        .or(
          'and(pioneer_grade.eq.NEW,verified_interaction_count.gte.5,avg_founder_rating.gte.3.8),' +
          'and(pioneer_grade.eq.SCOUT,verified_interaction_count.gte.16,avg_founder_rating.gte.4.1),' +
          'and(pioneer_grade.eq.SEED,verified_interaction_count.gte.36,avg_founder_rating.gte.4.15),' +
          'and(pioneer_grade.eq.RISING,verified_interaction_count.gte.65,avg_founder_rating.gte.4.25)'
        )
        .order('avg_founder_rating', { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) {
        res.status(500).json({ error: 'Failed to fetch grade review candidates' });
        return;
      }

      const candidates: any[] = [];
      const now = new Date();

      for (const p of (profiles || [])) {
        const result = PioneerGradeService.evaluateAdvancement({
          currentGrade: p.pioneer_grade,
          war: Math.floor((parseFloat(p.avg_founder_rating) || 0) * 100) / 100,
          n: p.verified_interaction_count || 0,
          linkedinVerified: p.linkedin_verified || false,
          linkedinVerifiedAt: p.linkedin_verified_at || null,
          linkedinTenureMonths: p.linkedin_tenure_months || 0,
          nowDate: now,
        });

        if (result.qualifies) {
          candidates.push({
            id: p.id,
            username: p.username,
            display_name: p.display_name || p.username,
            current_grade: result.currentGrade,
            next_grade: result.targetGrade,
            verified_interaction_count: p.verified_interaction_count || 0,
            avg_founder_rating: parseFloat(p.avg_founder_rating) || 0,
            pioneer_points: p.pioneer_points || 0,
            domain_name: (p.domains as any)?.name || 'Unknown',
            qualifies: result.qualifies,
            requires_admin: result.requiresAdmin,
            war: result.war,
            spike_flagged: result.spikeFlagged,
          });
        }
      }

      res.status(200).json(candidates);
    } catch (err: any) {
      console.error('[ExplorerController] listGradeReviewCandidates error:', err);
      res.status(500).json({ error: err.message || 'Internal server error' });
    }
  }

  /**
   * POST /api/admin/grade-approve/:id
   * Admin approves a grade advancement for the given Explorer.
   * Re-verifies eligibility server-side before updating.
   */
  public static async approveGradeAdvancement(_req: Request, res: Response): Promise<void> {
    res.status(409).json({ error: 'Grade rules v3 not ready' });
  }

  /**
   * POST /api/admin/grade-reject/:id
   * Admin rejects a grade advancement. Logs the reason but does not modify the profile.
   * Body: { reason?: string }
   */
  public static async rejectGradeAdvancement(req: Request, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { reason } = req.body || {};
      if (!id) {
        res.status(400).json({ error: 'Explorer ID is required' });
        return;
      }

      const { data: profile } = await supabase
        .from('explorer_profiles')
        .select('id, username, pioneer_grade')
        .eq('id', id)
        .maybeSingle();

      if (!profile) {
        res.status(404).json({ error: 'Explorer profile not found' });
        return;
      }

      console.log(`[GradeReview] Admin rejected ${profile.username} (grade: ${profile.pioneer_grade}). Reason: ${reason || 'None provided'}`);
      res.status(200).json({ success: true, explorerId: id, username: profile.username });
    } catch (err: any) {
      console.error('[ExplorerController] rejectGradeAdvancement error:', err);
      res.status(500).json({ error: err.message || 'Internal server error' });
    }
  }
}


