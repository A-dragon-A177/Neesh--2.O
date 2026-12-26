import crypto from 'crypto';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { supabase } from '../config/supabase';
import { SPARK_FEED_STATES } from '../constants/sparkStates';
import { PublicVisibilityService } from './PublicVisibilityService';
import { SpotlightRagService } from './SpotlightRagService';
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

function cosineSim(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < len; i++) dot += a[i] * b[i];
  return dot;
}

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
      return { ...memHit.payload, cached: true };
    }

    const { data: dbCacheHit } = await supabase
      .from('search_query_cache')
      .select('response_json, expires_at')
      .eq('cache_key', cacheKey)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();

    if (dbCacheHit?.response_json) {
      const parsed = dbCacheHit.response_json as PublicSearchResponse;
      MEMORY_CACHE.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload: parsed });
      return { ...parsed, cached: true };
    }

    const keywords = SpotlightRagService.extractKeywords(query);
    const queryVec = this.rag.deterministicEmbedding(query);
    const bannedIds = await PublicVisibilityService.getBannedUserIds();

    const candidates: Array<{
      item: SearchResultItem;
      searchableCorpus: string;
      keywordHits: number;
    }> = [];

    // 1. Published Spotlights (NEVER drafts, NEVER banned, NEVER leads/chats/private notes)
    if (typeFilter === 'all' || typeFilter === 'spotlights') {
      const { data: projects } = await supabase
        .from('projects')
        .select('id, owner_id, title, slug, one_line_summary, introduction, description, industry, status, deleted, kb_searchable_in_search')
        .eq('deleted', false);

      const publicProjects = (projects || []).filter(
        (p: any) =>
          PublicVisibilityService.isProjectStatusPublished(p) &&
          !bannedIds.has(String(p.owner_id || '')) &&
          (!domainFilter ||
            String(p.industry || '').toLowerCase().includes(domainFilter.toLowerCase()))
      );

      if (publicProjects.length > 0) {
        const pubIds = publicProjects.map((p: any) => p.id);
        const kbOptInIds = publicProjects.filter((p: any) => Boolean(p.kb_searchable_in_search)).map((p: any) => p.id);

        const [{ data: blogs }, kbDocsRes] = await Promise.all([
          supabase.from('blogs').select('project_id, heading, introduction, content, custom_fields').in('project_id', pubIds),
          kbOptInIds.length > 0
            ? supabase
                .from('documents')
                .select('project_id, original_filename, content')
                .in('project_id', kbOptInIds)
                .eq('is_active', true)
            : Promise.resolve({ data: [] as any[] }),
        ]);

        const blogMap = new Map<string, any>((blogs || []).map((b: any) => [b.project_id, b]));
        const kbMap = new Map<string, Array<{ name: string; content: string }>>();
        for (const d of (kbDocsRes as any).data || []) {
          const list = kbMap.get(d.project_id) || [];
          list.push({ name: d.original_filename || 'Document', content: String(d.content || '') });
          kbMap.set(d.project_id, list);
        }

        for (const p of publicProjects) {
          const blog = blogMap.get(p.id);
          let customText = '';
          if (blog?.custom_fields) {
            try {
              const fields = typeof blog.custom_fields === 'string' ? JSON.parse(blog.custom_fields) : blog.custom_fields;
              if (Array.isArray(fields)) {
                customText = fields
                  .filter((f: any) => f?.type !== 'image' && f?.type !== 'video' && f?.type !== 'feedback')
                  .map((f: any) => `${f.sectionTitle || f.title || ''} ${f.value || f.content || ''}`)
                  .join(' ');
              }
            } catch {}
          }

          const pageSections = [
            { label: 'Spotlight title & summary', text: `${p.title || ''} ${p.one_line_summary || ''} ${p.introduction || ''} ${p.description || ''}` },
            { label: 'Spotlight page content', text: `${blog?.heading || ''} ${blog?.introduction || ''} ${blog?.content || ''} ${customText}` },
          ];

          const kbDocs = kbMap.get(p.id) || [];
          if (p.kb_searchable_in_search && kbDocs.length > 0) {
            for (const kd of kbDocs) {
              pageSections.push({ label: `KB doc (${kd.name})`, text: kd.content });
            }
          }

          const fullCorpus = pageSections.map((s) => s.text).join('\n');
          const corpusLower = fullCorpus.toLowerCase();
          const matchedKeywords = keywords.filter((kw) => corpusLower.includes(kw));

          let bestSection = pageSections[0];
          let bestSecHits = -1;
          for (const sec of pageSections) {
            const l = sec.text.toLowerCase();
            const hits = keywords.filter((kw) => l.includes(kw)).length;
            if (hits > bestSecHits) {
              bestSecHits = hits;
              bestSection = sec;
            }
          }

          const semanticScore = cosineSim(queryVec, this.rag.deterministicEmbedding(fullCorpus));
          const keywordScore = keywords.length > 0 ? matchedKeywords.length / keywords.length : 0;
          const totalScore = keywordScore * 0.72 + Math.max(0, semanticScore) * 0.28;

          const slugPath = p.slug ? `/p/${p.slug}-${p.id}` : `/p/${p.id}`;
          const excerpt = buildSnippet(bestSection.text || p.one_line_summary || p.title, keywords);

          candidates.push({
            keywordHits: matchedKeywords.length,
            searchableCorpus: fullCorpus,
            item: {
              id: p.id,
              entityType: 'SPOTLIGHT',
              title: sanitizeRichTextInput(p.title),
              domain: p.industry || 'Spotlight',
              summary: sanitizeRichTextInput(p.one_line_summary || p.introduction || excerpt).slice(0, 220),
              whyMatched: `Matched in ${bestSection.label}: "${excerpt}"`,
              url: slugPath,
              score: Math.round(totalScore * 1000) / 1000,
              kbOptIn: Boolean(p.kb_searchable_in_search),
            },
          });
        }
      }
    }

    // 2. Open Sparks (NEVER banned)
    if (typeFilter === 'all' || typeFilter === 'sparks') {
      const { data: sparks } = await supabase
        .from('sparks')
        .select('id, founder_id, startup_name, one_sentence_pitch, problem_solving, current_traction, biggest_unknown, state, domains(name, slug)')
        .in('state', [...SPARK_FEED_STATES]);

      for (const s of sparks || []) {
        if (bannedIds.has(String(s.founder_id || ''))) continue;
        const domName = String((s.domains as any)?.name || 'Startup');
        const domSlug = String((s.domains as any)?.slug || '');
        if (
          domainFilter &&
          !domName.toLowerCase().includes(domainFilter.toLowerCase()) &&
          !domSlug.toLowerCase().includes(domainFilter.toLowerCase())
        ) {
          continue;
        }

        const sparkCorpus = `${s.startup_name || ''} ${s.one_sentence_pitch || ''} ${s.problem_solving || ''} ${s.current_traction || ''} ${domName}`;
        const lower = sparkCorpus.toLowerCase();
        const matchedKeywords = keywords.filter((kw) => lower.includes(kw));
        const semanticScore = cosineSim(queryVec, this.rag.deterministicEmbedding(sparkCorpus));
        const keywordScore = keywords.length > 0 ? matchedKeywords.length / keywords.length : 0;
        const totalScore = keywordScore * 0.72 + Math.max(0, semanticScore) * 0.28;
        const excerpt = buildSnippet(`${s.one_sentence_pitch || ''} ${s.problem_solving || ''}`, keywords);

        candidates.push({
          keywordHits: matchedKeywords.length,
          searchableCorpus: sparkCorpus,
          item: {
            id: s.id,
            entityType: 'SPARK',
            title: sanitizeRichTextInput(s.startup_name || 'Startup Spark'),
            domain: domName,
            summary: sanitizeRichTextInput(s.one_sentence_pitch || s.problem_solving || '').slice(0, 220),
            whyMatched: `Matched in open Spark pitch & problem: "${excerpt}"`,
            url: `/spark/${s.id}`,
            score: Math.round(totalScore * 1000) / 1000,
          },
        });
      }
    }

    candidates.sort((a, b) => b.item.score - a.item.score);

    const strong = candidates.filter((c) => c.keywordHits >= 1 || c.item.score >= 0.45);
    const weakMatch = strong.length === 0;
    const results = (weakMatch ? strong : strong.slice(0, 12)).map((c) => c.item);

    // 3. Cited AI Answer with daily cost cap & AI-down resilience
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
      const { data: usageRow } = await supabase
        .from('search_ai_daily_usage')
        .select('call_count, estimated_tokens')
        .eq('usage_date', today)
        .maybeSingle();

      const usedToday = Number(usageRow?.call_count || 0);
      if (usedToday >= AI_SEARCH_DAILY_LIMIT) {
        dailyLimitReached = true;
      } else {
        const geminiKey = process.env.GEMINI_API_KEY;
        const contextStr = citations
          .map((c) => `[${c.index}] ${c.title} (${c.entityType}, ${c.url}): ${c.excerpt}`)
          .join('\n');

        if (geminiKey && process.env.DISABLE_EXTERNAL_AI !== 'true') {
          try {
            const genAI = new GoogleGenerativeAI(geminiKey);
            const model = genAI.getGenerativeModel({ model: AI_SEARCH_MODEL });
            const prompt = `Summarize which startups match the search "${query}".
Rules:
- Use ONLY the listed sources below.
- Put a markdown link [${citations[0]?.title || 'Startup'}](url) or citation [n] after EVERY claim.
- Keep it under 4 sentences.
Sources:
${contextStr}`;
            const resp = await model.generateContent({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: buildGeminiGenerationConfig({ maxOutputTokens: 320, temperature: 0.1, model: AI_SEARCH_MODEL }),
            });
            aiAnswer = sanitizeRichTextInput(resp.response.text() || '');
            await supabase
              .from('search_ai_daily_usage')
              .upsert(
                {
                  usage_date: today,
                  call_count: usedToday + 1,
                  estimated_tokens: Number(usageRow?.estimated_tokens || 0) + Math.ceil((prompt.length + (aiAnswer?.length || 0)) / 4),
                  updated_at: new Date().toISOString(),
                },
                { onConflict: 'usage_date' }
              );
          } catch (err: any) {
            console.warn('[SearchService] AI summary failed, serving results without AI answer:', err?.message);
            aiUnavailable = true;
            aiAnswer = null;
          }
        } else {
          // Deterministic grounded summary citing every claim to its matched startup
          aiAnswer = citations
            .slice(0, 3)
            .map((c) => `${c.excerpt} — [${c.title}](${c.url}) [${c.index}]`)
            .join(' ');
        }
      }
    }

    const payload: PublicSearchResponse = {
      query,
      filters: { domain: domainFilter, type: typeFilter },
      results,
      aiAnswer,
      citations,
      weakMatch,
      weakMatchMessage: weakMatch ? "No strong startup matches found for that search yet." : null,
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
