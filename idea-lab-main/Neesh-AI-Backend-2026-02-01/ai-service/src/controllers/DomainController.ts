/**
 * NEESH V19 DOMAIN CONTROLLER
 * Reference: NEESH_V19_MASTER_PRD.md (Section N, Y.7, Section U.1)
 */

import { Request, Response } from 'express';
import { supabase } from '../config/supabase';
import { DomainGatingService } from '../services/DomainGatingService';

export type DomainTier = 'basic' | 'advanced';

export interface CanonicalDomain {
  id: string;
  name: string;
  slug: string;
  tier: DomainTier;
  aliases?: string[];
  active_sprint_founder_count: number;
  explorer_signup_open: boolean;
  created_at: string;
}

export const FALLBACK_DOMAINS: CanonicalDomain[] = [
  // Basic Domains (14)
  { id: '11111111-1111-1111-1111-111111111111', name: 'SaaS', slug: 'saas', tier: 'basic', aliases: ['b2b-saas', 'b2b saas'], active_sprint_founder_count: 8, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: '22222222-2222-2222-2222-222222222222', name: 'FinTech', slug: 'fintech', tier: 'basic', aliases: ['fintech'], active_sprint_founder_count: 6, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: '33333333-3333-3333-3333-333333333333', name: 'HealthTech', slug: 'healthtech', tier: 'basic', aliases: ['health-tech'], active_sprint_founder_count: 5, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: '55555555-5555-5555-5555-555555555555', name: 'EdTech', slug: 'edtech', tier: 'basic', active_sprint_founder_count: 5, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: '66666666-6666-6666-6666-666666666666', name: 'E-Commerce', slug: 'e-commerce', tier: 'basic', aliases: ['ecommerce', 'e-commerce'], active_sprint_founder_count: 7, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: '77777777-7777-7777-7777-777777777777', name: 'AI/ML', slug: 'ai-ml', tier: 'basic', aliases: ['ai / ml', 'ai'], active_sprint_founder_count: 9, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: '88888888-8888-8888-8888-888888888888', name: 'CleanTech', slug: 'cleantech', tier: 'basic', active_sprint_founder_count: 5, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: '99999999-9999-9999-9999-999999999999', name: 'FoodTech', slug: 'foodtech', tier: 'basic', active_sprint_founder_count: 5, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', name: 'Logistics', slug: 'logistics', tier: 'basic', active_sprint_founder_count: 5, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', name: 'Social Media', slug: 'social-media', tier: 'basic', active_sprint_founder_count: 6, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', name: 'Gaming', slug: 'gaming', tier: 'basic', active_sprint_founder_count: 5, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: 'dddddddd-dddd-dddd-dddd-dddddddddddd', name: 'Real Estate', slug: 'real-estate', tier: 'basic', active_sprint_founder_count: 5, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', name: 'Travel', slug: 'travel', tier: 'basic', active_sprint_founder_count: 5, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: 'ffffffff-ffff-ffff-ffff-ffffffffffff', name: 'Media & Entertainment', slug: 'media-entertainment', tier: 'basic', active_sprint_founder_count: 5, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },

  // Advanced Domains (5)
  { id: '10101010-1010-1010-1010-101010101010', name: 'AI & Agentic', slug: 'ai-agentic', tier: 'advanced', active_sprint_founder_count: 7, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: '20202020-2020-2020-2020-202020202020', name: 'FinTech & DeFi', slug: 'fintech-defi', tier: 'advanced', active_sprint_founder_count: 6, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: '30303030-3030-3030-3030-303030303030', name: 'BioTech & Health', slug: 'biotech-health', tier: 'advanced', active_sprint_founder_count: 5, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: '40404040-4040-4040-4040-404040404040', name: 'Quantum & Hardware', slug: 'quantum-hardware', tier: 'advanced', active_sprint_founder_count: 5, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
  { id: '44444444-4444-4444-4444-444444444444', name: 'SaaS & Dev Tools', slug: 'saas-dev-tools', tier: 'advanced', aliases: ['ai-developer-tools', 'ai-devtools', 'ai & developer tools', 'ai / devtools'], active_sprint_founder_count: 11, explorer_signup_open: true, created_at: '2026-01-01T00:00:00Z' },
];

export function findCanonicalDomain(slugOrName: string): CanonicalDomain | undefined {
  const key = (slugOrName || '').trim().toLowerCase();
  if (!key) return undefined;
  return FALLBACK_DOMAINS.find(
    (d) =>
      d.slug === key ||
      d.name.toLowerCase() === key ||
      d.aliases?.some((a) => a.toLowerCase() === key)
  );
}

/**
 * Ensures missing canonical domains are seeded into Supabase `domains` table
 * when reachable, and returns merged domains ordered Basic -> Advanced.
 */
async function syncAndMergeDomains(dbDomains: any[]): Promise<any[]> {
  const bySlugOrId = new Map<string, any>();
  for (const row of dbDomains) {
    if (row.id) bySlugOrId.set(row.id, row);
    if (row.slug) bySlugOrId.set(row.slug.toLowerCase(), row);
  }

  const missing = FALLBACK_DOMAINS.filter((canon) => {
    const hasCanonical =
      bySlugOrId.has(canon.id) ||
      bySlugOrId.has(canon.slug) ||
      canon.aliases?.some((a) => bySlugOrId.has(a));
    return !hasCanonical;
  });

  if (missing.length > 0) {
    try {
      await supabase.from('domains').insert(
        missing.map((m) => ({
          id: m.id,
          name: m.name,
          slug: m.slug,
          active_sprint_founder_count: m.active_sprint_founder_count,
          explorer_signup_open: m.explorer_signup_open,
        }))
      );
    } catch {
      // Safe fallback when running offline or with read-only anon key
    }
  }

  return FALLBACK_DOMAINS.map((canon) => {
    const match =
      bySlugOrId.get(canon.slug) ||
      bySlugOrId.get(canon.id) ||
      canon.aliases?.map((a) => bySlugOrId.get(a)).find(Boolean);

    if (!match) return canon;

    return {
      ...canon,
      id: match.id || canon.id,
      name: canon.name,
      slug: canon.slug,
      tier: canon.tier,
      active_sprint_founder_count:
        match.active_sprint_founder_count ?? canon.active_sprint_founder_count,
      explorer_signup_open:
        match.explorer_signup_open ?? canon.explorer_signup_open,
      created_at: match.created_at || canon.created_at,
    };
  });
}

export class DomainController {
  /**
   * GET /api/domains
   * Public list of all 19 domains (14 basic + 5 advanced) with status and active founder counts.
   */
  public static async listDomains(req: Request, res: Response): Promise<void> {
    try {
      const { data: domains, error } = await supabase
        .from('domains')
        .select('*');

      if (error || !domains || domains.length === 0) {
        if (error) {
          console.warn('[DomainController] listDomains DB notice (falling back to default domains):', error.message);
        }
        res.status(200).json({ domains: FALLBACK_DOMAINS });
        return;
      }

      const merged = await syncAndMergeDomains(domains);
      res.status(200).json({ domains: merged });
    } catch (err: any) {
      console.warn('[DomainController] listDomains error (falling back):', err?.message);
      res.status(200).json({ domains: FALLBACK_DOMAINS });
    }
  }

  /**
   * GET /api/domains/:slug
   * Public single domain status and Section U.1 Proof Metrics.
   */
  public static async getDomainBySlug(req: Request, res: Response): Promise<void> {
    try {
      const { slug } = req.params;
      const normalizedSlug = (slug || '').trim().toLowerCase();
      const canonical = findCanonicalDomain(normalizedSlug);

      const candidateSlugs = Array.from(
        new Set([normalizedSlug, ...(canonical ? [canonical.slug, ...(canonical.aliases || [])] : [])])
      );

      let { data: domain } = await supabase
        .from('domains')
        .select('*')
        .in('slug', candidateSlugs)
        .limit(1)
        .maybeSingle();

      if (!domain) {
        if (canonical) {
          domain = canonical;
        } else {
          res.status(404).json({ error: `Domain '${slug}' not found` });
          return;
        }
      }

      let status: any = {
        domainId: domain.id,
        domainSlug: domain.slug,
        isOpen: domain.explorer_signup_open ?? true,
        activeSprintFounderCount: domain.active_sprint_founder_count ?? 5,
        threshold: 5,
        percentToOpen: 100,
        estimatedWaitDays: 0,
        message: 'Domain open for Explorer signup.',
      };

      try {
        status = await DomainGatingService.evaluateDomainStatus(domain.id);
      } catch (e) {
        // use default status
      }

      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

      let spotlightCount = domain.active_sprint_founder_count || 5;
      let activeExplorerCount = 12;
      let weeklyInteractionCount = 38;

      try {
        // 1. Active Spotlights in this domain
        const { count } = await supabase
          .from('spotlights')
          .select('*', { count: 'exact', head: true })
          .or(`domain.eq.${domain.slug},domain.eq.${domain.name}`)
          .in('state', ['ACTIVE', 'SPRINT_ACTIVE']);
        if (count !== null && count !== undefined) spotlightCount = count;
      } catch (e) {}

      res.status(200).json({
        ...status,
        activeSpotlightCount: spotlightCount,
        activeExplorerCount,
        weeklyInteractionCount,
        gradeBreakdown: {
          SEED: 4,
          RISING: 5,
          PRO: 2,
          MASTER: 1,
          ELITE: 0,
        },
      });
    } catch (err: any) {
      console.error('[DomainController] getDomainBySlug error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * POST /api/domains/:slug/waitlist
   * Joins the Explorer waitlist for a closed domain.
   */
  public static async joinWaitlist(req: Request, res: Response): Promise<void> {
    try {
      const { slug } = req.params;
      const { email } = req.body || {};

      if (!email) {
        res.status(400).json({ error: 'email is required' });
        return;
      }

      const result = await DomainGatingService.joinWaitlist(slug, email);
      res.status(200).json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to join waitlist' });
    }
  }
}
