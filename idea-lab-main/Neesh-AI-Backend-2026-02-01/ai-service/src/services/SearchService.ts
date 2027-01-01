import { supabase } from '../config/supabase';
import { SPARK_FEED_STATES } from '../constants/sparkStates';
import { isEarlyAccessEnabled } from '../config/featureFlags';
import { sanitizeRichTextInput } from '../utils/htmlSanitizer';
import { PublicVisibilityService } from './PublicVisibilityService';
import { SafetyEnforcementService } from './SafetyEnforcementService';
import { AiAnswer, aiSearchOn, blend, isSentence, MeaningIndex, meaningOn, withoutContacts, writeAnswer } from './search/aiAnswer';
import { Answer, asMarkdown, compose, Doc, excerpt, guideFor, GuideEntry, Hit, isClose, Need, SearchIndex } from './search/engine';
import { shorten } from './search/text';
import { loadChanges, loadEverything } from './search/loadDocs';
import guide from './search/neeshGuide.json';

export interface SearchResultItem {
  id: string;
  entityType: 'SPOTLIGHT' | 'SPARK';
  title: string;
  domain: string;
  summary: string;
  whyMatched: string;
  match: 'close' | 'partly';
  url: string;
  score: number;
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
  /** Set when a typing mistake was fixed. */
  correctedQuery: string | null;
  filters: { domain: string | null; type: 'all' | 'sparks' | 'spotlights' };
  results: SearchResultItem[];
  answer: Answer | null;
  /** The answer as Markdown, for app versions that do not know `answer`. */
  aiAnswer: string | null;
  citations: SearchCitation[];
  weakMatch: boolean;
  weakMatchMessage: string | null;
  postSparkCta: string | null;
  postSparkUrl: string | null;
  aiUnavailable: boolean;
  dailyLimitReached: boolean;
  cached: boolean;
  /** The page may ask for a written answer next, from /api/public/search/answer. */
  aiNext: boolean;
}

export interface WrittenAnswer {
  answer: AiAnswer | null;
  /** Matches by meaning that the words missed. */
  extra: SearchResultItem[];
  limitReached: boolean;
}

const CHECK_CHANGES_MS = 2 * 1000;
const REBUILD_MS = 6 * 60 * 60 * 1000;
const LIVE_CHECK = 60; // best matches that are checked against the database on every search
const SHOWN = 20;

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
 * Search over everything public on Neesh. The index lives in this server's memory. search() is free and no text leaves the server.
 * writtenAnswer() adds AI on top, only when it is switched on.
 * ponytail: one in-memory index per server. It suits tens of thousands of pages; past that, move the word lists to Postgres full-text search.
 */
export class SearchService {
  private index: SearchIndex | null = null;
  private building: Promise<SearchIndex> | null = null;
  private builtAt = 0;
  private checkedAt = 0;
  /** Database time up to which changes were read. */
  private syncedTo = '';
  private stale = false;
  private meaning = new MeaningIndex();
  private meaningAt = 0;
  private found = new Map<string, { needs: Need[]; corrected: string | null; hits: Hit[] }>();

  /** Something public changed: read the changes before the next search. */
  public async clearCache(): Promise<void> {
    this.stale = true;
    this.found.clear();
  }

  private rebuild(): Promise<SearchIndex> {
    return (this.building ||= (async () => {
      const from = new Date(Date.now() - 60 * 1000).toISOString();
      const index = new SearchIndex();
      let n = 0;
      for (const doc of await loadEverything()) {
        index.add(doc);
        if (++n % 50 === 0) await new Promise((next) => setImmediate(next)); // let other requests through
      }
      this.index = index;
      this.syncedTo = from;
      this.builtAt = this.checkedAt = Date.now();
      this.found.clear();
      return index;
    })().finally(() => { this.building = null; }));
  }

  private async current(now = false): Promise<SearchIndex> {
    if (!this.index) { this.stale = false; return this.rebuild(); }
    if (Date.now() - this.builtAt > REBUILD_MS) this.rebuild().catch((e) => console.warn('[Search] rebuild failed:', e?.message));
    if (now || this.stale || Date.now() - this.checkedAt > CHECK_CHANGES_MS) {
      this.stale = false;
      this.checkedAt = Date.now();
      try {
        const from = new Date(Date.now() - 60 * 1000).toISOString();
        const index = this.index, { removed, docs } = await loadChanges(this.syncedTo);
        for (const key of removed) index.remove(key);
        for (const doc of docs) index.add(doc);
        if (removed.length || docs.length) this.found.clear();
        this.syncedTo = from;
      } catch (e: any) {
        console.warn('[Search] could not read changes, using the last index:', e?.message);
      }
    }
    return this.index;
  }

  /** Builds the index when the server starts, so the first visitor does not wait. */
  public async warm(): Promise<void> {
    try { await this.current(); } catch (e: any) { console.warn('[Search] first index failed:', e?.message); }
  }

  /** Drops anything unpublished, hidden, banned or blocked, checked against the database right now. */
  private async visible(hits: Hit[], viewerUserId?: string | null) {
    const ids = (t: string) => hits.filter((h) => h.doc.type === t).map((h) => h.doc.id);
    const pages = ids('SPOTLIGHT'), sparks = ids('SPARK');
    const [banned, hiddenPages, hiddenReels, hiddenSparks, hiddenComments, blocked, gate, pageRows, sparkRows] = await Promise.all([
      PublicVisibilityService.getBannedUserIds(),
      SafetyEnforcementService.getHiddenTargetIds('SPOTLIGHT'),
      SafetyEnforcementService.getHiddenTargetIds('REEL'),
      SafetyEnforcementService.getHiddenTargetIds('SPARK'),
      SafetyEnforcementService.getHiddenTargetIds('COMMENT'),
      SafetyEnforcementService.getBlockedUserIdsFor(viewerUserId),
      isEarlyAccessGateActive(viewerUserId),
      pages.length ? supabase.from('projects').select('id, owner_id, status, deleted').in('id', pages) : { data: [] as any[] },
      sparks.length ? supabase.from('sparks').select('id, founder_id, state, created_at').in('id', sparks) : { data: [] as any[] },
    ]);
    const allowed = (user: unknown) => !banned.has(String(user || '')) && !blocked.has(String(user || ''));
    const show = new Set<string>();
    for (const p of pageRows.data || []) {
      if (PublicVisibilityService.isProjectStatusPublished(p) && allowed(p.owner_id) && !hiddenPages.has(String(p.id)) && !hiddenReels.has(String(p.id))) show.add(`SPOTLIGHT:${p.id}`);
    }
    const cutoff = Date.now() - 12 * 60 * 60 * 1000;
    for (const s of sparkRows.data || []) {
      const early = gate && s.founder_id !== viewerUserId && new Date(s.created_at || 0).getTime() > cutoff;
      if (SPARK_FEED_STATES.includes(String(s.state || '') as any) && allowed(s.founder_id) && !hiddenSparks.has(String(s.id)) && !early) show.add(`SPARK:${s.id}`);
    }
    return { hits: hits.filter((h) => show.has(h.doc.key)), ok: (p: { authorId?: string; id?: string }) => allowed(p.authorId) && !(p.id && hiddenComments.has(p.id)) };
  }

  /** What was asked, and the pages this person may see, best first. */
  private async find(params: SearchParams) {
    const query = sanitizeRichTextInput(params.query || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const domain = params.domain ? String(params.domain).trim() : null;
    const raw = String(params.type || 'all').trim().toLowerCase();
    const type: 'all' | 'sparks' | 'spotlights' = raw === 'sparks' ? 'sparks' : raw === 'spotlights' ? 'spotlights' : 'all';
    if (!query) return { query, domain, type, needs: [] as Need[], corrected: null, hits: [] as Hit[], ok: () => true, cached: false, index: null, allowed: () => false };

    const cacheKey = JSON.stringify([query.toLowerCase(), (domain || '').toLowerCase(), type]);
    const want = (domain || '').toLowerCase();
    const allowed = (d: Doc) =>
      (type === 'all' || (type === 'sparks') === (d.type === 'SPARK')) &&
      (!want || d.domain.toLowerCase().includes(want) || Boolean(d.domainSlug?.toLowerCase().includes(want)));
    const match = (index: SearchIndex) => {
      const { needs, corrected } = index.understand(query);
      const hits = index.search(needs, allowed);
      return { needs, corrected, hits: hits.slice(0, LIVE_CHECK) };
    };
    const index = await this.current();
    let work = this.found.get(cacheKey);
    const cached = Boolean(work);
    if (!work) {
      work = match(index);
      // Before saying "nothing found", look for a post made in the last seconds.
      if (!work.hits.length) work = match(await this.current(true));
      if (this.found.size > 500) this.found.clear();
      this.found.set(cacheKey, work);
    }
    const { needs, corrected } = work;
    const live = await this.visible(work.hits, params.viewerUserId);

    return { query, domain, type, needs, corrected, hits: onePerStartup(live.hits), ok: live.ok, cached, index, allowed };
  }

  public async search(params: SearchParams): Promise<PublicSearchResponse> {
    const { query, domain, type, needs, corrected, hits, ok, cached } = await this.find(params);
    const empty: PublicSearchResponse = {
      query, correctedQuery: null, filters: { domain, type }, results: [], answer: null, aiAnswer: null, citations: [],
      weakMatch: false, weakMatchMessage: null, postSparkCta: null, postSparkUrl: null, aiUnavailable: false, dailyLimitReached: false, cached: false, aiNext: false,
    };
    if (!query) return empty;

    const help = guideFor(query, guide as GuideEntry[]);
    const weak = hits.length === 0 && !help;
    const answer = weak ? null : compose(corrected || query, needs, hits, help, ok);
    return {
      ...empty,
      correctedQuery: corrected,
      results: hits.slice(0, SHOWN).map((h) => item(h, `About ${h.met.filter((n) => n.topic || !n.extra).map((n) => n.label).join(', ')}`)),
      answer,
      aiAnswer: answer && asMarkdown(answer),
      citations: (answer?.picks || []).map((p) => ({ index: p.index, title: p.title, url: p.url, entityType: p.entityType, excerpt: p.says })),
      weakMatch: weak,
      weakMatchMessage: weak ? 'No strong startup matches found for that search yet.' : null,
      postSparkCta: weak ? 'Post this as a Spark' : null,
      postSparkUrl: weak ? `/onboarding/founder?q=${encodeURIComponent(query)}` : null,
      cached,
      // The guide already answers questions about Neesh itself.
      aiNext: !help && isSentence(query) && (hits.length > 0 || meaningOn()) && aiSearchOn(params.viewerUserId),
    };
  }

  /** The AI step, asked for after the results are on screen. `person` is the user id or the network address, for the daily limit. */
  public async writtenAnswer(params: SearchParams & { person: string }): Promise<WrittenAnswer> {
    const nothing: WrittenAnswer = { answer: null, extra: [], limitReached: false };
    if (!aiSearchOn(params.viewerUserId)) return nothing;
    const { query, needs, hits, ok, index, allowed } = await this.find(params);
    const clean = withoutContacts(query);
    if (!index || !isSentence(clean) || guideFor(query, guide as GuideEntry[])) return nothing;

    let top = hits, extra: Hit[] = [];
    if (meaningOn()) {
      try {
        this.readMeanings(index);
        const near = (await this.meaning.near(clean)).map((n) => ({ doc: index.get(n.key), score: n.score })).filter((n): n is { doc: Doc; score: number } => Boolean(n.doc && allowed(n.doc)));
        const known = new Set(hits.map((h) => h.doc.key));
        const live = (await this.visible(near.map(({ doc, score }) => ({ doc, score, cover: 0, met: [], missing: [] })), params.viewerUserId)).hits;
        const both = new Map([...live, ...hits].map((h) => [h.doc.key, h]));
        top = onePerStartup(blend(hits.map((h) => h.doc.key), live.map((h) => h.doc.key)).map((k) => both.get(k)!));
        extra = top.filter((h) => !known.has(h.doc.key));
      } catch (e: any) {
        console.warn('[Search] search by meaning was skipped:', e?.message);
      }
    }
    const pages = top.slice(0, 5).map((h) => ({ doc: h.doc, text: excerpt(h.doc, needs, ok) }));
    const { answer, limit } = await writeAnswer(clean, pages, params.person, Boolean(params.viewerUserId));
    return { answer, extra: extra.slice(0, 5).map((h) => item(h, 'Close in meaning to your search')), limitReached: Boolean(limit) };
  }

  /** Runs in the background, so nobody waits for it. */
  private readMeanings(index: SearchIndex) {
    if (Date.now() - this.meaningAt < 60 * 1000) return;
    this.meaningAt = Date.now();
    (async () => {
      const docs = index.all(), shown: Doc[] = [];
      for (let i = 0; i < docs.length; i += 100) {
        const part = docs.slice(i, i + 100).map((doc) => ({ doc, score: 0, cover: 0, met: [], missing: [] }));
        shown.push(...(await this.visible(part)).hits.map((h) => h.doc));
      }
      await this.meaning.fill(shown);
    })().catch((e) => console.warn('[Search] meanings were not read:', e?.message));
  }
}

type SearchParams = { query: string; domain?: string | null; type?: string | null; viewerUserId?: string | null };

const item = (h: Hit, whyMatched: string): SearchResultItem => ({
  id: h.doc.id, entityType: h.doc.type, title: h.doc.title, domain: h.doc.domain,
  summary: shorten((h.doc.passages.find((p) => !p.by && !p.document)?.text || h.doc.title).replace(/\s+/g, ' '), 220),
  whyMatched, match: isClose(h) ? 'close' : 'partly', url: h.doc.url, score: Math.round(h.score * 1000) / 1000,
});

/** A Spotlight stands in for the Spark it grew from. */
function onePerStartup(all: Hit[]): Hit[] {
  const pageOf = new Map(all.filter((h) => h.doc.linkedSparkId).map((h) => [h.doc.linkedSparkId!, h]));
  const seen = new Set<string>(), hits: Hit[] = [];
  for (const h of all) {
    const use = (h.doc.type === 'SPARK' && pageOf.get(h.doc.id)) || h;
    const name = `${use.doc.ownerId}:${use.doc.title.toLowerCase()}`;
    if (seen.has(use.doc.key) || seen.has(name)) continue;
    seen.add(use.doc.key).add(name);
    hits.push(use);
  }
  return hits;
}

export const searchService = new SearchService();
