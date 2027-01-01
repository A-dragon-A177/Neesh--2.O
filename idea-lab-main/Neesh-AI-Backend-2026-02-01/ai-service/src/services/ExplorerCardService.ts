import { supabase } from '../config/supabase';
import { isHuddlesEnabled, isLocalStoreEnabled } from '../config/featureFlags';
import { ExplorerCardCache } from './ExplorerCardCache';
import { HuddleError } from './HuddleService';
import { LocalHuddleStore, isSchemaCacheMissingError } from './LocalHuddleStore';

export interface ExplorerCardRole {
  title: string | null;
  company: string | null;
  status: 'VERIFIED' | 'SELF_REPORTED' | 'NONE';
}

export interface ExplorerCardPrice {
  durationMinutes: number;
  usualPricePaise: number;
  floorPaise: number;
}

export interface ExplorerCardShowcaseItem {
  found: string;
  nextSteps: string;
  resource: string | null;
  attribution: string;
  month: string;
}

export interface ExplorerCardDomainCount {
  domainId: string;
  domainName: string;
  count: number;
}

export interface ExplorerHuddleCardResponse {
  displayName: string;
  role: ExplorerCardRole;
  assists: number;
  huddles: number;
  domainHuddles: ExplorerCardDomainCount | null;
  latestReview: { rating: number; text: string | null } | null;
  fromPricePaise: number | null;
  prices: ExplorerCardPrice[];
  freeHuddles: boolean;
  fixedPriceOnly: boolean;
  paidHuddles: boolean;
  showcase: ExplorerCardShowcaseItem[];
}

export interface CachedExplorerBundle {
  displayName: string;
  role: ExplorerCardRole;
  assists: number;
  huddles: number;
  defaultDomainId: string | null;
  defaultDomainName: string | null;
  domainCounts: Map<string, { domainName: string; count: number }>;
  latestReview: { rating: number; text: string | null } | null;
  fromPricePaise: number | null;
  prices: ExplorerCardPrice[];
  freeHuddles: boolean;
  fixedPriceOnly: boolean;
  paidHuddles: boolean;
  showcase: ExplorerCardShowcaseItem[];
}

export interface ExplorerCardStoreAdapter {
  fetchExplorerBaseBundle(explorerId: string): Promise<CachedExplorerBundle | null>;
  fetchSparkDomain(sparkId: string): Promise<{ domainId: string; domainName: string } | null>;
}

function formatYearMonth(isoTimestamp?: string | null): string {
  const date = isoTimestamp ? new Date(isoTimestamp) : new Date();
  if (isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 7);
}

const defaultSupabaseStore: ExplorerCardStoreAdapter = {
  async fetchExplorerBaseBundle(explorerId: string): Promise<CachedExplorerBundle | null> {
    const { data: profile, error: profErr } = await supabase
      .from('explorer_profiles')
      .select(
        'id, display_name, domain_id, domains(name), role_title, role_company, role_status, assists_count, huddles_count, free_huddles_enabled, fixed_price_only, paid_huddles_enabled'
      )
      .eq('id', explorerId)
      .maybeSingle();

    if (profErr) {
      if (isLocalStoreEnabled() && isSchemaCacheMissingError(profErr)) {
        return LocalHuddleStore.getExplorerCardBundle(explorerId);
      }
      throw new HuddleError(500, 'DB_ERROR', profErr.message);
    }
    if (!profile) {
      return isLocalStoreEnabled() ? LocalHuddleStore.getExplorerCardBundle(explorerId) : null;
    }

    const [
      { data: pricesRows },
      { data: domainHuddleRows },
      { data: latestRevRow },
      { data: showcaseRows },
    ] = await Promise.all([
      supabase
        .from('explorer_huddle_prices')
        .select('duration_minutes, usual_price_paise, floor_paise')
        .eq('explorer_id', explorerId)
        .order('duration_minutes', { ascending: true }),
      supabase
        .from('explorer_domain_huddles')
        .select('domain_id, huddles, domains(name)')
        .eq('explorer_id', explorerId),
      supabase
        .from('direct_requests')
        .select('review_rating, review_text, completed_at')
        .eq('kind', 'HUDDLE')
        .eq('explorer_id', explorerId)
        .eq('state', 'COMPLETED')
        .not('review_rating', 'is', null)
        .order('completed_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('public_showcase_notes')
        .select('huddle_id, domain_id, note_found, note_next_steps, note_resource, note_submitted_at, attribution, pinned')
        .eq('explorer_id', explorerId)
        .order('pinned', { ascending: false })
        .order('note_submitted_at', { ascending: false })
        .limit(3),
    ]);

    const prices: ExplorerCardPrice[] = (pricesRows || []).map((r: any) => ({
      durationMinutes: Number(r.duration_minutes),
      usualPricePaise: Number(r.usual_price_paise),
      floorPaise: Number(r.floor_paise),
    }));

    const domainCounts = new Map<string, { domainName: string; count: number }>();
    for (const row of domainHuddleRows || []) {
      if (row.domain_id) {
        domainCounts.set(row.domain_id, {
          domainName: (row.domains as any)?.name || 'Startup',
          count: Number(row.huddles || 0),
        });
      }
    }

    const showcase: ExplorerCardShowcaseItem[] = [];
    for (const note of showcaseRows || []) {
      let domainName = 'Startup';
      if (note.domain_id) {
        const { data: domRow } = await supabase
          .from('domains')
          .select('name')
          .eq('id', note.domain_id)
          .maybeSingle();
        if (domRow?.name) domainName = domRow.name;
      }

      let attributionLabel = `Founder · ${domainName}`;
      if (note.attribution === 'NAMED') {
        const { data: huddleSpark } = await supabase
          .from('direct_requests')
          .select('founder_id, sparks(startup_name)')
          .eq('id', note.huddle_id)
          .maybeSingle();

        let founderName = 'Founder';
        if (huddleSpark?.founder_id) {
          try {
            const { data: authData } = await supabase.auth.admin.getUserById(huddleSpark.founder_id);
            const meta = authData?.user?.user_metadata || {};
            if (meta.full_name || meta.name) founderName = meta.full_name || meta.name;
          } catch {}
        }

        const sp = (huddleSpark?.sparks as any) || null;
        const startupName = sp?.startup_name || '';
        attributionLabel = startupName ? `${founderName} · ${startupName}` : founderName;
      }

      showcase.push({
        found: note.note_found || '',
        nextSteps: note.note_next_steps || '',
        resource: note.note_resource || null,
        attribution: attributionLabel,
        month: formatYearMonth(note.note_submitted_at),
      });
    }

    const roleStatus = (profile.role_status || 'NONE') as ExplorerCardRole['status'];
    const role: ExplorerCardRole =
      roleStatus === 'NONE'
        ? { title: null, company: null, status: 'NONE' }
        : {
            title: profile.role_title || null,
            company: profile.role_company || null,
            status: roleStatus,
          };

    const paidEnabled = Boolean(profile.paid_huddles_enabled);
    const fromPricePaise =
      paidEnabled && prices.length > 0
        ? Math.min(...prices.map((p) => p.floorPaise))
        : null;

    return {
      displayName: profile.display_name || 'Verified Explorer',
      role,
      assists: Number(profile.assists_count || 0),
      huddles: Number(profile.huddles_count || 0),
      defaultDomainId: profile.domain_id || null,
      defaultDomainName: (profile.domains as any)?.name || null,
      domainCounts,
      latestReview: latestRevRow
        ? { rating: Number(latestRevRow.review_rating), text: latestRevRow.review_text || null }
        : null,
      fromPricePaise,
      prices,
      freeHuddles: Boolean(profile.free_huddles_enabled),
      fixedPriceOnly: Boolean(profile.fixed_price_only),
      paidHuddles: paidEnabled,
      showcase,
    };
  },

  async fetchSparkDomain(sparkId: string) {
    const { data, error } = await supabase
      .from('sparks')
      .select('domain_id, domains(name)')
      .eq('id', sparkId)
      .maybeSingle();
    if (error || !data || !data.domain_id) {
      return isLocalStoreEnabled() ? LocalHuddleStore.getSparkDomain(sparkId) : null;
    }
    return {
      domainId: data.domain_id,
      domainName: (data.domains as any)?.name || 'Startup',
    };
  },
};

export class ExplorerCardService {
  private static store: ExplorerCardStoreAdapter = defaultSupabaseStore;

  public static setStoreAdapter(adapter: ExplorerCardStoreAdapter): void {
    this.store = adapter;
  }

  public static resetStoreAdapter(): void {
    this.store = defaultSupabaseStore;
  }

  /**
   * GET /api/explorers/:id/huddle-card?sparkId=
   * Cached for 60 seconds keyed by Explorer ID; invalidated by T10 on consent/review/pin changes.
   */
  public static async getHuddleCard(
    explorerId: string,
    sparkId?: string,
    nowMs: number = Date.now()
  ): Promise<ExplorerHuddleCardResponse> {
    if (!isHuddlesEnabled()) {
      throw new HuddleError(404, 'NOT_FOUND', 'Huddles feature is disabled');
    }

    if (!explorerId) {
      throw new HuddleError(400, 'INVALID_INPUT', 'explorerId is required');
    }

    let bundle = ExplorerCardCache.get<CachedExplorerBundle>(explorerId, nowMs);
    if (!bundle) {
      bundle = await this.store.fetchExplorerBaseBundle(explorerId);
      if (!bundle) {
        throw new HuddleError(404, 'EXPLORER_NOT_FOUND', 'Explorer not found');
      }
      ExplorerCardCache.set(explorerId, bundle, nowMs);
    }

    let domainHuddles: ExplorerCardDomainCount | null = null;
    if (sparkId) {
      const sparkDomain = await this.store.fetchSparkDomain(sparkId);
      if (sparkDomain) {
        const entry = bundle.domainCounts.get(sparkDomain.domainId);
        domainHuddles = {
          domainId: sparkDomain.domainId,
          domainName: entry?.domainName || sparkDomain.domainName,
          count: entry?.count ?? 0,
        };
      }
    }

    if (!domainHuddles && bundle.defaultDomainId) {
      const entry = bundle.domainCounts.get(bundle.defaultDomainId);
      domainHuddles = {
        domainId: bundle.defaultDomainId,
        domainName: entry?.domainName || bundle.defaultDomainName || 'Startup',
        count: entry?.count ?? 0,
      };
    }

    return {
      displayName: bundle.displayName,
      role: bundle.role,
      assists: bundle.assists,
      huddles: bundle.huddles,
      domainHuddles,
      latestReview: bundle.latestReview,
      fromPricePaise: bundle.fromPricePaise,
      prices: bundle.prices,
      freeHuddles: bundle.freeHuddles,
      fixedPriceOnly: bundle.fixedPriceOnly,
      paidHuddles: bundle.paidHuddles,
      showcase: bundle.showcase,
    };
  }
}
