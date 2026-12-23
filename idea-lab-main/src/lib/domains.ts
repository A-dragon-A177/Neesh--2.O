/**
 * Canonical Domain Registry for Neesh AI
 *
 * Splits the 19 platform domains into:
 * - Basic Domains (14): shown upfront across onboarding, feeds, and filters
 * - Advanced Domains (5): deep-tech & specialized categories revealed in an "Advanced Domains" section
 */

export type DomainTier = 'basic' | 'advanced';

export interface DomainCatalogItem {
  id: string;
  name: string;
  slug: string;
  tier: DomainTier;
  aliases?: string[];
  isOpen: boolean;
  activeFounderCount: number;
  subtitle?: string;
}

export const BASIC_DOMAINS: DomainCatalogItem[] = [
  { id: '11111111-1111-1111-1111-111111111111', name: 'SaaS', slug: 'saas', tier: 'basic', aliases: ['b2b-saas', 'b2b saas'], isOpen: true, activeFounderCount: 8 },
  { id: '22222222-2222-2222-2222-222222222222', name: 'FinTech', slug: 'fintech', tier: 'basic', aliases: ['fintech'], isOpen: true, activeFounderCount: 6 },
  { id: '33333333-3333-3333-3333-333333333333', name: 'HealthTech', slug: 'healthtech', tier: 'basic', aliases: ['health-tech'], isOpen: true, activeFounderCount: 5 },
  { id: '55555555-5555-5555-5555-555555555555', name: 'EdTech', slug: 'edtech', tier: 'basic', isOpen: true, activeFounderCount: 5 },
  { id: '66666666-6666-6666-6666-666666666666', name: 'E-Commerce', slug: 'e-commerce', tier: 'basic', aliases: ['ecommerce', 'e-commerce'], isOpen: true, activeFounderCount: 7 },
  { id: '77777777-7777-7777-7777-777777777777', name: 'AI/ML', slug: 'ai-ml', tier: 'basic', aliases: ['ai / ml', 'ai'], isOpen: true, activeFounderCount: 9 },
  { id: '88888888-8888-8888-8888-888888888888', name: 'CleanTech', slug: 'cleantech', tier: 'basic', isOpen: true, activeFounderCount: 5 },
  { id: '99999999-9999-9999-9999-999999999999', name: 'FoodTech', slug: 'foodtech', tier: 'basic', isOpen: true, activeFounderCount: 5 },
  { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', name: 'Logistics', slug: 'logistics', tier: 'basic', isOpen: true, activeFounderCount: 5 },
  { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', name: 'Social Media', slug: 'social-media', tier: 'basic', isOpen: true, activeFounderCount: 6 },
  { id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', name: 'Gaming', slug: 'gaming', tier: 'basic', isOpen: true, activeFounderCount: 5 },
  { id: 'dddddddd-dddd-dddd-dddd-dddddddddddd', name: 'Real Estate', slug: 'real-estate', tier: 'basic', isOpen: true, activeFounderCount: 5 },
  { id: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', name: 'Travel', slug: 'travel', tier: 'basic', isOpen: true, activeFounderCount: 5 },
  { id: 'ffffffff-ffff-ffff-ffff-ffffffffffff', name: 'Media & Entertainment', slug: 'media-entertainment', tier: 'basic', isOpen: true, activeFounderCount: 5 },
];

export const ADVANCED_DOMAINS: DomainCatalogItem[] = [
  { id: '10101010-1010-1010-1010-101010101010', name: 'AI & Agentic', slug: 'ai-agentic', tier: 'advanced', isOpen: true, activeFounderCount: 7, subtitle: 'Autonomous agents, multi-agent systems & orchestration' },
  { id: '20202020-2020-2020-2020-202020202020', name: 'FinTech & DeFi', slug: 'fintech-defi', tier: 'advanced', isOpen: true, activeFounderCount: 6, subtitle: 'On-chain finance, protocols, treasury & institutional rails' },
  { id: '30303030-3030-3030-3030-303030303030', name: 'BioTech & Health', slug: 'biotech-health', tier: 'advanced', isOpen: true, activeFounderCount: 5, subtitle: 'Genomics, therapeutics, diagnostics & clinical bio' },
  { id: '40404040-4040-4040-4040-404040404040', name: 'Quantum & Hardware', slug: 'quantum-hardware', tier: 'advanced', isOpen: true, activeFounderCount: 5, subtitle: 'Quantum computing, robotics, chips & deep hardware' },
  { id: '44444444-4444-4444-4444-444444444444', name: 'SaaS & Dev Tools', slug: 'saas-dev-tools', tier: 'advanced', aliases: ['ai-developer-tools', 'ai-devtools', 'ai & developer tools', 'ai / devtools'], isOpen: true, activeFounderCount: 11, subtitle: 'SDKs, infra, CI/CD, APIs & developer platforms' },
];

export const ALL_DOMAINS: DomainCatalogItem[] = [...BASIC_DOMAINS, ...ADVANCED_DOMAINS];

/**
 * Merges live `/api/domains` records with the canonical 19-domain catalog so that
 * Basic & Advanced domains are always structured consistently while preserving live counts/open flags.
 */
export function mergeWithBackendDomains(apiDomains: any[] = []): DomainCatalogItem[] {
  const bySlugOrId = new Map<string, any>();
  for (const row of apiDomains) {
    if (row?.id) bySlugOrId.set(row.id, row);
    if (row?.slug) bySlugOrId.set(String(row.slug).toLowerCase(), row);
  }

  return ALL_DOMAINS.map((canon) => {
    const match =
      bySlugOrId.get(canon.slug) ||
      bySlugOrId.get(canon.id) ||
      canon.aliases?.map((a) => bySlugOrId.get(a)).find(Boolean);

    if (!match) return canon;

    const count =
      match.active_sprint_founder_count ??
      match.activeFounderCount ??
      canon.activeFounderCount;

    return {
      ...canon,
      id: match.id || canon.id,
      activeFounderCount: count,
      isOpen:
        match.explorer_signup_open ??
        match.is_open ??
        match.isOpen ??
        (count >= 5 || canon.isOpen),
    };
  });
}

/**
 * Matches a Spark / Pioneer / Project domain string or slug against a filter slug,
 * supporting legacy aliases (e.g. `b2b-saas` matches `saas`).
 */
export function matchesDomainSlug(
  itemSlugOrName: string | null | undefined,
  filterSlug: string
): boolean {
  if (!filterSlug) return true;
  const normalizedTarget = (itemSlugOrName || '').trim().toLowerCase();
  const normalizedFilter = filterSlug.trim().toLowerCase();
  if (!normalizedTarget) return false;
  if (normalizedTarget === normalizedFilter) return true;

  const canon = ALL_DOMAINS.find(
    (d) =>
      d.slug === normalizedFilter ||
      d.aliases?.some((a) => a.toLowerCase() === normalizedFilter)
  );
  if (!canon) return false;

  const candidates = new Set([
    canon.slug,
    canon.name.toLowerCase(),
    ...(canon.aliases || []).map((a) => a.toLowerCase()),
  ]);
  return candidates.has(normalizedTarget);
}

/**
 * Resolves consistent badge classes for any domain slug.
 */
export function getDomainBadgeClass(slug: string): string {
  const s = (slug || '').toLowerCase();
  if (s === 'fintech' || s === 'fintech-defi') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (s === 'healthtech' || s === 'health-tech' || s === 'biotech-health') {
    return 'bg-teal-50 text-teal-700 border-teal-200';
  }
  if (s === 'edtech') {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  if (s === 'ai-ml' || s === 'ai-agentic' || s === 'quantum-hardware') {
    return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  }
  if (s === 'saas-dev-tools' || s === 'ai-developer-tools' || s === 'ai-devtools') {
    return 'bg-sky-50 text-sky-700 border-sky-200';
  }
  return 'bg-[#85CED1]/20 text-[#0E7C86] border-[#85CED1]';
}
