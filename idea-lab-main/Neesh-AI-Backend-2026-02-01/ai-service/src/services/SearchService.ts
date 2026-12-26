import crypto from 'crypto';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { supabase } from '../config/supabase';
import { SPARK_FEED_STATES } from '../constants/sparkStates';
import { PublicVisibilityService } from './PublicVisibilityService';
import { SafetyEnforcementService } from './SafetyEnforcementService';
import { SpotlightRagService } from './SpotlightRagService';
import { isEarlyAccessEnabled } from '../config/featureFlags';
import { AI_SEARCH_DAILY_LIMIT, AI_SEARCH_MODEL, buildGeminiGenerationConfig } from '../config/aiModels';
import { sanitizeRichTextInput } from '../utils/htmlSanitizer';

export interface SearchResultItem {
  id: string;
  entityType: 'SPOTLIGHT' | 'SPARK';
  title: string;
  domain: string;
  summary: string;
  whyMatched: string;
  url: string;
  score: number;
  kbOptIn?: boolean;
  linkedSparkId?: string | null;
}

export interface SearchCitation {
  index: number;
  title: string;
  url: string;
  entityType: 'SPOTLIGHT' | 'SPARK';
  excerpt: string;
}

export interface PublicSearchResponse {
  query: string;
  filters: {
    domain: string | null;
    type: 'all' | 'sparks' | 'spotlights';
  };
  results: SearchResultItem[];
  aiAnswer: string | null;
  citations: SearchCitation[];
  weakMatch: boolean;
  weakMatchMessage: string | null;
  postSparkCta: string | null;
  postSparkUrl: string | null;
  aiUnavailable: boolean;
  dailyLimitReached: boolean;
  cached: boolean;
}

const MEMORY_CACHE = new Map<string, { expiresAt: number; payload: PublicSearchResponse }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

// J9: Common/generic words alone must NOT produce a strong match (e.g. "software for dogs" vs billing tool)
const GENERIC_QUERY_WORDS = new Set([
  'software', 'app', 'apps', 'tool', 'tools', 'platform', 'startup', 'startups',
  'system', 'solution', 'service', 'product', 'company', 'business', 'idea',
  'online', 'web', 'mobile', 'india', 'indian', 'free', 'best', 'new', 'build',
  'building', 'need', 'want', 'help', 'using', 'make', 'making', 'find',
]);

function buildSnippet(text: string, keywords: string[]): string {
  const clean = sanitizeRichTextInput(text).replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (keywords.length === 0) return clean.slice(0, 140);
  const lower = clean.toLowerCase();
  for (const kw of keywords) {
    const idx = lower.indexOf(kw);
    if (idx >= 0) {
      const start = Math.max(0, idx - 35);
      const slice = clean.slice(start, start + 140);
      return (start > 0 ? '...' : '') + slice + (start + 140 < clean.length ? '...' : '');
    }
  }
  return clean.slice(0, 140);
}

async function isEarlyAccessGateActive(viewerUserId?: string | null): Promise<boolean> {
  if (!isEarlyAccessEnabled()) return false;
  const { count: scoutCount } = await supabase
    .from('explorer_profiles')
    .select('id', { count: 'exact', head: true })
    .in('pioneer_grade', ['SCOUT', 'SEED', 'RISING', 'PRO', 'MASTER', 'ELITE'])
    .eq('is_banned', false);
  if ((scoutCount || 0) < 20) return false;

  if (viewerUserId) {
    const { data: ep } = await supabase
      .from('explorer_profiles')
      .select('pioneer_grade')
      .eq('user_id', viewerUserId)
      .maybeSingle();
    const g = String(ep?.pioneer_grade || 'NEW').toUpperCase();
    if (['SCOUT', 'SEED', 'RISING', 'PRO', 'MASTER', 'ELITE'].includes(g)) {
      return false;
    }
  }
  return true;
}

/**
 * J10: Re-check live visibility on cached results so unpublished, banned, deleted, or hidden items vanish immediately.
 */
async function filterCurrentlyVisibleResults(
  results: SearchResultItem[],
  viewerUserId?: string | null
): Promise<SearchResultItem[]> {
  if (!results || results.length === 0) return [];
  const spotlightIds = results.filter((r) => r.entityType === 'SPOTLIGHT').map((r) => r.id);
  const sparkIds = results.filter((r) => r.entityType === 'SPARK').map((r) => r.id);

  const [bannedIds, hiddenSpotlights, hiddenReels, hiddenSparks, blockedUserIds, earlyGateActive] = await Promise.all([
    PublicVisibilityService.getBannedUserIds(),
    SafetyEnforcementService.getHiddenTargetIds('SPOTLIGHT'),
    SafetyEnforcementService.getHiddenTargetIds('REEL'),
    SafetyEnforcementService.getHiddenTargetIds('SPARK'),
    SafetyEnforcementService.getBlockedUserIdsFor(viewerUserId),
    isEarlyAccessGateActive(viewerUserId),
  ]);

  const visibleProjectSet = new Set<string>();
  if (spotlightIds.length > 0) {
    const { data: projRows } = await supabase
      .from('projects')
      .select('id, owner_id, status, deleted')
      .in('id', spotlightIds);
    for (const p of projRows || []) {
      if (
        PublicVisibilityService.isProjectStatusPublished(p) &&
        !bannedIds.has(String(p.owner_id || '')) &&
        !hiddenSpotlights.has(String(p.id)) &&
        !hiddenReels.has(String(p.id)) &&
        !blockedUserIds.has(String(p.owner_id || ''))
      ) {
        visibleProjectSet.add(String(p.id));
      }
    }
  }

  const visibleSparkSet = new Set<string>();
  const cutoffMs = Date.now() - 12 * 60 * 60 * 1000;
  if (sparkIds.length > 0) {
    const { data: sparkRows } = await supabase
      .from('sparks')
      .select('id, founder_id, state, created_at')
      .in('id', sparkIds);
    for (const s of sparkRows || []) {
      const stateOk = SPARK_FEED_STATES.includes(String(s.state || '') as any);
      const ownerOk = !bannedIds.has(String(s.founder_id || '')) && !blockedUserIds.has(String(s.founder_id || ''));
      const hiddenOk = !hiddenSparks.has(String(s.id));
      const earlyOk =
        !earlyGateActive ||
        (viewerUserId && s.founder_id === viewerUserId) ||
        new Date(s.created_at || 0).getTime() <= cutoffMs;
      if (stateOk && ownerOk && hiddenOk && earlyOk) {
        visibleSparkSet.add(String(s.id));
      }
    }
  }

  return results.filter((r) =>
    r.entityType === 'SPOTLIGHT' ? visibleProjectSet.has(r.id) : visibleSparkSet.has(r.id)
  );
}

export class SearchService {
  private rag = new SpotlightRagService();

  public async clearCache(): Promise<void> {
    MEMORY_CACHE.clear();
    try {
      await supabase.from('search_query_cache').delete().neq('cache_key', '');
    } catch {}
  }

  public async search(params: {
    query: string;
    domain?: string | null;
    type?: string | null;
    viewerUserId?: string | null;
    simulateAiDown?: boolean;
  }): Promise<PublicSearchResponse> {
    const query = sanitizeRichTextInput(params.query || '').trim().slice(0, 300);
    const domainFilter = params.domain ? String(params.domain).trim() : null;
    const rawType = String(params.type || 'all').trim().toLowerCase();
    const typeFilter: 'all' | 'sparks' | 'spotlights' =
      rawType === 'sparks' ? 'sparks' : rawType === 'spotlights' ? 'spotlights' : 'all';

    if (!query) {
      return {
        query: '',
        filters: { domain: domainFilter, type: typeFilter },
        results: [],
        aiAnswer: null,
        citations: [],
        weakMatch: false,
        weakMatchMessage: null,
        postSparkCta: null,
        postSparkUrl: null,
        aiUnavailable: false,
        dailyLimitReached: false,
        cached: false,
      };
    }

    const cacheKey = crypto
      .createHash('sha256')
      .update(`${query.toLowerCase()}||${(domainFilter || '').toLowerCase()}||${typeFilter}||${params.simulateAiDown ? 'noai' : 'ai'}`)
      .digest('hex');

    const memHit = MEMORY_CACHE.get(cacheKey);
    if (memHit && memHit.expiresAt > Date.now()) {
      const visible = await filterCurrentlyVisibleResults(memHit.payload.results, params.viewerUserId);
      const weak = visible.length === 0;
      return {
        ...memHit.payload,
        results: visible,
        citations: memHit.payload.citations.filter((c) => visible.some((v) => v.url === c.url)),
        weakMatch: weak,
        weakMatchMessage: weak ? 'No strong startup matches found for that search yet.' : null,
        postSparkCta: weak ? 'Post this as a Spark' : null,
        postSparkUrl: weak ? `/onboarding/founder?q=${encodeURIComponent(query)}` : null,
        cached: true,
      };
    }

    const { data: dbCacheHit } = await supabase
      .from('search_query_cache')
      .select('response_json, expires_at')
      .eq('cache_key', cacheKey)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();

    if (dbCacheHit?.response_json) {
      const parsed = dbCacheHit.response_json as PublicSearchResponse;
      const visible = await filterCurrentlyVisibleResults(parsed.results, params.viewerUserId);
      const weak = visible.length === 0;
      MEMORY_CACHE.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload: parsed });
      return {
        ...parsed,
        results: visible,
        citations: (parsed.citations || []).filter((c) => visible.some((v) => v.url === c.url)),
        weakMatch: weak,
        weakMatchMessage: weak ? 'No strong startup matches found for that search yet.' : null,
        postSparkCta: weak ? 'Post this as a Spark' : null,
        postSparkUrl: weak ? `/onboarding/founder?q=${encodeURIComponent(query)}` : null,
        cached: true,
      };
    }

    const rawKeywords = SpotlightRagService.extractKeywords(query);
    const specificKeywords = rawKeywords.filter((kw) => !GENERIC_QUERY_WORDS.has(kw));
    const searchKeywords = specificKeywords.length > 0 ? specificKeywords : rawKeywords;
    const orPattern = searchKeywords.slice(0, 5);

    const [bannedIds, hiddenSpotlights, hiddenReels, hiddenSparks, blockedUserIds, earlyGateActive] = await Promise.all([
      PublicVisibilityService.getBannedUserIds(),
      SafetyEnforcementService.getHiddenTargetIds('SPOTLIGHT'),
      SafetyEnforcementService.getHiddenTargetIds('REEL'),
      SafetyEnforcementService.getHiddenTargetIds('SPARK'),
      SafetyEnforcementService.getBlockedUserIdsFor(params.viewerUserId),
      isEarlyAccessGateActive(params.viewerUserId),
    ]);

    const candidates: Array<{
      item: SearchResultItem;
      specificHits: number;
      keywordHits: number;
      semanticScore: number;
    }> = [];

    // J7 & J8: Use Postgres vector search RPC when a real embedding model is active (matching model name only)
    const activeModel = SpotlightRagService.getActiveEmbeddingModelName();
    const semanticMap = new Map<string, number>();
    if (activeModel && !params.simulateAiDown) {
      try {
        const [queryVec] = await this.rag.embedTexts([query]);
        const { data: vecRows } = await supabase.rpc('match_public_search_embeddings', {
          query_embedding: queryVec,
          query_model: activeModel,
          match_threshold: 0.35,
          match_count: 25,
        });
        for (const vr of vecRows || []) {
          const key = `${vr.entity_type}:${vr.entity_id}`;
          semanticMap.set(key, Math.max(semanticMap.get(key) || 0, Number(vr.similarity || 0)));
        }
      } catch (err: any) {
        console.warn('[SearchService] vector search unavailable, using keyword backup:', err?.message);
      }
    }

    // Load Spotlight->Spark links for J11 deduplication
    const { data: spotlightLinks } = await supabase.from('spotlights').select('project_id, spark_id');
    const projectToSparkMap = new Map<string, string>();
    for (const lnk of spotlightLinks || []) {
      if (lnk.project_id && lnk.spark_id) {
        projectToSparkMap.set(String(lnk.project_id), String(lnk.spark_id));
      }
    }

    // 1. Published Spotlights — load semantic-matched IDs + keyword-matched IDs + opted-in KB matches (K5, K7)
    if (typeFilter === 'all' || typeFilter === 'spotlights') {
      const semanticSpotlightIds = Array.from(semanticMap.keys())
        .filter((k) => k.startsWith('SPOTLIGHT:'))
        .map((k) => k.slice('SPOTLIGHT:'.length));

      // K7: Search opted-in Knowledge Base documents in keyword mode too
      const kbMatchProjectIds = new Set<string>();
      const kbSnippetMap = new Map<string, string>();
      if (orPattern.length > 0) {
        const docClauses = orPattern.map((kw) => `content.ilike.%${kw}%`).join(',');
        const { data: matchedDocs } = await supabase
          .from('documents')
          .select('project_id, content, projects!inner(id, status, deleted, kb_searchable_in_search)')
          .eq('is_active', true)
          .eq('projects.deleted', false)
          .eq('projects.status', 'published')
          .eq('projects.kb_searchable_in_search', true)
          .or(docClauses)
          .limit(30);
        for (const md of matchedDocs || []) {
          if (md.project_id) {
            kbMatchProjectIds.add(String(md.project_id));
            if (!kbSnippetMap.has(String(md.project_id))) {
              kbSnippetMap.set(String(md.project_id), buildSnippet(String(md.content || ''), searchKeywords));
            }
          }
        }
      }

      const explicitIds = Array.from(new Set([...semanticSpotlightIds, ...Array.from(kbMatchProjectIds)]));
      const projectRowsMap = new Map<string, any>();

      if (explicitIds.length > 0) {
        const { data: matchedByIds } = await supabase
          .from('projects')
          .select('id, owner_id, title, slug, one_line_summary, introduction, description, industry, status, deleted, kb_searchable_in_search')
          .in('id', explicitIds)
          .eq('deleted', false)
          .eq('status', 'published');
        for (const p of matchedByIds || []) projectRowsMap.set(String(p.id), p);
      }

      if (orPattern.length > 0) {
        let kwProjQuery = supabase
          .from('projects')
          .select('id, owner_id, title, slug, one_line_summary, introduction, description, industry, status, deleted, kb_searchable_in_search')
          .eq('deleted', false)
          .eq('status', 'published')
          .limit(40);
        if (domainFilter) {
          kwProjQuery = kwProjQuery.ilike('industry', `%${domainFilter}%`);
        }
        const clauses = orPattern
          .flatMap((kw) => [
            `title.ilike.%${kw}%`,
            `one_line_summary.ilike.%${kw}%`,
            `introduction.ilike.%${kw}%`,
            `description.ilike.%${kw}%`,
          ])
          .join(',');
        kwProjQuery = kwProjQuery.or(clauses);
        const { data: kwProjects } = await kwProjQuery;
        for (const p of kwProjects || []) projectRowsMap.set(String(p.id), p);
      }

      for (const p of projectRowsMap.values()) {
        if (
          !PublicVisibilityService.isProjectStatusPublished(p) ||
          bannedIds.has(String(p.owner_id || '')) ||
          hiddenSpotlights.has(String(p.id)) ||
          hiddenReels.has(String(p.id)) ||
          blockedUserIds.has(String(p.owner_id || ''))
        ) {
          continue;
        }
        if (domainFilter && !String(p.industry || '').toLowerCase().includes(domainFilter.toLowerCase())) {
          continue;
        }
        const kbHit = kbMatchProjectIds.has(String(p.id));
        const corpus = `${p.title || ''} ${p.one_line_summary || ''} ${p.introduction || ''} ${p.description || ''} ${p.industry || ''}`;
        const lower = corpus.toLowerCase();
        const kwHits = rawKeywords.filter((kw) => lower.includes(kw)).length + (kbHit ? 1 : 0);
        const specHits = specificKeywords.filter((kw) => lower.includes(kw)).length + (kbHit ? 1 : 0);
        const semScore = semanticMap.get(`SPOTLIGHT:${p.id}`) || 0;
        const kwRatio = rawKeywords.length > 0 ? Math.min(1, kwHits / rawKeywords.length) : 0;
        const score = Math.max(semScore, kwRatio * 0.8 + (specHits > 0 ? 0.2 : 0));

        const slugPath = p.slug ? `/p/${p.slug}-${p.id}` : `/p/${p.id}`;
        const excerpt = kbSnippetMap.get(String(p.id)) || buildSnippet(p.one_line_summary || p.introduction || p.title || '', searchKeywords);

        candidates.push({
          specificHits: specHits,
          keywordHits: kwHits,
          semanticScore: semScore,
          item: {
            id: p.id,
            entityType: 'SPOTLIGHT',
            title: sanitizeRichTextInput(p.title),
            domain: p.industry || 'Spotlight',
            summary: sanitizeRichTextInput(p.one_line_summary || p.introduction || excerpt).slice(0, 220),
            whyMatched: kbHit ? `Matched in Knowledge Base: "${excerpt}"` : `Matched in Spotlight: "${excerpt}"`,
            url: slugPath,
            score: Math.round(score * 1000) / 1000,
            kbOptIn: Boolean(p.kb_searchable_in_search),
            linkedSparkId: projectToSparkMap.get(String(p.id)) || null,
          },
        });
      }
    }

    // 2. Open Sparks — load semantic-matched IDs + keyword-matched Sparks (K5)
    if (typeFilter === 'all' || typeFilter === 'sparks') {
      const semanticSparkIds = Array.from(semanticMap.keys())
        .filter((k) => k.startsWith('SPARK:'))
        .map((k) => k.slice('SPARK:'.length));
      const sparkRowsMap = new Map<string, any>();

      if (semanticSparkIds.length > 0) {
        const { data: semSparks } = await supabase
          .from('sparks')
          .select('id, founder_id, startup_name, one_sentence_pitch, problem_solving, current_traction, biggest_unknown, state, created_at, domains(name, slug)')
          .in('id', semanticSparkIds)
          .in('state', [...SPARK_FEED_STATES]);
        for (const s of semSparks || []) sparkRowsMap.set(String(s.id), s);
      }

      if (orPattern.length > 0) {
        const clauses = orPattern
          .flatMap((kw) => [
            `startup_name.ilike.%${kw}%`,
            `one_sentence_pitch.ilike.%${kw}%`,
            `problem_solving.ilike.%${kw}%`,
          ])
          .join(',');
        const { data: kwSparks } = await supabase
          .from('sparks')
          .select('id, founder_id, startup_name, one_sentence_pitch, problem_solving, current_traction, biggest_unknown, state, created_at, domains(name, slug)')
          .in('state', [...SPARK_FEED_STATES])
          .or(clauses)
          .limit(40);
        for (const s of kwSparks || []) sparkRowsMap.set(String(s.id), s);
      }

      const cutoffMs = Date.now() - 12 * 60 * 60 * 1000;
      for (const s of sparkRowsMap.values()) {
        if (
          bannedIds.has(String(s.founder_id || '')) ||
          hiddenSparks.has(String(s.id)) ||
          blockedUserIds.has(String(s.founder_id || ''))
        ) continue;
        if (
          earlyGateActive &&
          (!params.viewerUserId || s.founder_id !== params.viewerUserId) &&
          new Date(s.created_at || 0).getTime() > cutoffMs
        ) {
          continue;
        }
        const domName = String((s.domains as any)?.name || 'Startup');
        const domSlug = String((s.domains as any)?.slug || '');
        if (
          domainFilter &&
          !domName.toLowerCase().includes(domainFilter.toLowerCase()) &&
          !domSlug.toLowerCase().includes(domainFilter.toLowerCase())
        ) {
          continue;
        }

        const corpus = `${s.startup_name || ''} ${s.one_sentence_pitch || ''} ${s.problem_solving || ''} ${domName}`;
        const lower = corpus.toLowerCase();
        const kwHits = rawKeywords.filter((kw) => lower.includes(kw)).length;
        const specHits = specificKeywords.filter((kw) => lower.includes(kw)).length;
        const semScore = semanticMap.get(`SPARK:${s.id}`) || 0;
        const kwRatio = rawKeywords.length > 0 ? kwHits / rawKeywords.length : 0;
        const score = Math.max(semScore, kwRatio * 0.8 + (specHits > 0 ? 0.2 : 0));
        const excerpt = buildSnippet(`${s.one_sentence_pitch || ''} ${s.problem_solving || ''}`, searchKeywords);

        candidates.push({
          specificHits: specHits,
          keywordHits: kwHits,
          semanticScore: semScore,
          item: {
            id: s.id,
            entityType: 'SPARK',
            title: sanitizeRichTextInput(s.startup_name || 'Startup Spark'),
            domain: domName,
            summary: sanitizeRichTextInput(s.one_sentence_pitch || s.problem_solving || '').slice(0, 220),
            whyMatched: `Matched in open Spark: "${excerpt}"`,
            url: `/spark/${s.id}`,
            score: Math.round(score * 1000) / 1000,
          },
        });
      }
    }

    candidates.sort((a, b) => {
      if (a.item.entityType !== b.item.entityType && Math.abs(a.item.score - b.item.score) < 0.05) {
        return a.item.entityType === 'SPOTLIGHT' ? -1 : 1;
      }
      return b.item.score - a.item.score;
    });

    // J9: Require at least one specific (non-generic) keyword match OR a strong vector similarity (>= 0.55)
    const strong = candidates.filter((c) =>
      specificKeywords.length > 0
        ? c.specificHits >= 1 || c.semanticScore >= 0.55
        : c.keywordHits >= 1 || c.semanticScore >= 0.55
    );

    // J11: Deduplicate so only one result per startup shows when both its Spark and Spotlight match
    const seenSparkIds = new Set<string>();
    const seenTitles = new Set<string>();
    const deduped: SearchResultItem[] = [];
    for (const c of strong) {
      const it = c.item;
      const normTitle = it.title.trim().toLowerCase();
      if (it.entityType === 'SPOTLIGHT') {
        if (it.linkedSparkId) seenSparkIds.add(it.linkedSparkId);
        if (seenTitles.has(normTitle)) continue;
        seenTitles.add(normTitle);
        deduped.push(it);
      } else {
        if (seenSparkIds.has(it.id) || seenTitles.has(normTitle)) continue;
        seenSparkIds.add(it.id);
        seenTitles.add(normTitle);
        deduped.push(it);
      }
    }

    const weakMatch = deduped.length === 0;
    const results = deduped.slice(0, 12);

    // 3. Cited AI Answer with atomic daily counter (J12)
    let aiAnswer: string | null = null;
    let aiUnavailable = Boolean(params.simulateAiDown || process.env.FORCE_SEARCH_AI_DOWN === 'true');
    let dailyLimitReached = false;
    const citations: SearchCitation[] = results.slice(0, 5).map((r, idx) => ({
      index: idx + 1,
      title: r.title,
      url: r.url,
      entityType: r.entityType,
      excerpt: r.summary,
    }));

    if (!weakMatch && results.length > 0 && !aiUnavailable) {
      const today = new Date().toISOString().slice(0, 10);
      const geminiKey = process.env.GEMINI_API_KEY;
      const contextStr = citations
        .map((c) => `[${c.index}] ${c.title} (${c.entityType}, ${c.url}): ${c.excerpt}`)
        .join('\n');

      if (geminiKey && process.env.DISABLE_EXTERNAL_AI !== 'true') {
        const prompt = `Summarize which startups match the search "${query}".
Rules:
- Use ONLY the listed sources below.
- Put a markdown link [${citations[0]?.title || 'Startup'}](url) or citation [n] after EVERY claim.
- Keep it under 4 sentences.
Sources:
${contextStr}`;
        const estTokens = Math.ceil((prompt.length + 400) / 4);
        const { data: allowed } = await supabase.rpc('try_increment_search_ai_usage', {
          p_usage_date: today,
          p_daily_limit: AI_SEARCH_DAILY_LIMIT,
          p_tokens: estTokens,
        });

        if (!allowed) {
          dailyLimitReached = true;
        } else {
          try {
            const genAI = new GoogleGenerativeAI(geminiKey);
            const model = genAI.getGenerativeModel({ model: AI_SEARCH_MODEL });
            const resp = await model.generateContent({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: buildGeminiGenerationConfig({
                maxOutputTokens: 320,
                temperature: 0.1,
                model: AI_SEARCH_MODEL,
              }),
            });
            aiAnswer = sanitizeRichTextInput(resp.response.text() || '');
          } catch (err: any) {
            console.warn('[SearchService] AI summary failed, serving results without AI answer:', err?.message);
            aiUnavailable = true;
            aiAnswer = null;
          }
        }
      } else {
        aiAnswer = citations
          .slice(0, 3)
          .map((c) => `${c.excerpt} — [${c.title}](${c.url}) [${c.index}]`)
          .join(' ');
      }
    }

    const payload: PublicSearchResponse = {
      query,
      filters: { domain: domainFilter, type: typeFilter },
      results,
      aiAnswer,
      citations,
      weakMatch,
      weakMatchMessage: weakMatch ? 'No strong startup matches found for that search yet.' : null,
      postSparkCta: weakMatch ? 'Post this as a Spark' : null,
      postSparkUrl: weakMatch ? `/onboarding/founder?q=${encodeURIComponent(query)}` : null,
      aiUnavailable,
      dailyLimitReached,
      cached: false,
    };

    MEMORY_CACHE.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
    try {
      await supabase.from('search_query_cache').upsert({
        cache_key: cacheKey,
        response_json: payload,
        expires_at: new Date(Date.now() + CACHE_TTL_MS).toISOString(),
      });
    } catch {}

    return payload;
  }
}

export const searchService = new SearchService();
