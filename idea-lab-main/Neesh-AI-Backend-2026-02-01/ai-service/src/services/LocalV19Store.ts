/**
 * Local persistent JSON store for V19/V20 entities (Sparks, Spotlights, Sprints, Interactions).
 * Used alongside Supabase so Spark/Spotlight creation, feeds, Sprints, and Pioneer reviews
 * always persist and remain visible across all pages even when V19 tables are not yet migrated.
 */

import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { findCanonicalDomain, FALLBACK_DOMAINS } from '../controllers/DomainController';
import { isLocalStoreEnabled } from '../config/featureFlags';

export const DEFAULT_FEEDBACK_TAGS = [
  'Market Feasibility',
  'Pricing & WTP',
  'Competitor Moat',
  'GTM Strategy',
  'Technical Architecture',
];

export interface LocalSparkRecord {
  id: string;
  founder_id: string;
  domain_id: string;
  domain: string;
  domain_slug: string;
  startup_name: string;
  title: string;
  one_sentence_pitch: string;
  problem_solving: string;
  current_traction: string;
  biggest_unknown: string;
  feedback_tags?: string[];
  state: 'SPARK' | 'SPOTLIGHT' | 'SPOTLIGHT_ELIGIBLE' | 'CLOSED';
  interaction_count: number;
  created_at: string;
}

export interface LocalSpotlightRecord {
  id: string;
  spark_id: string;
  founder_id: string;
  domain_id: string;
  domain: string;
  domain_slug: string;
  title: string;
  one_sentence_pitch: string;
  state: 'CREATED' | 'FREE_PERIOD' | 'SPRINT_ACTIVE' | 'COMPLETED';
  created_at: string;
}

export interface LocalSprintSessionRecord {
  id: string;
  spotlight_id: string;
  spark_id?: string;
  founder_id: string;
  days_purchased: number;
  amount_paise: string;
  cashfree_order_id: string | null;
  state: 'PAYMENT_PENDING' | 'ACTIVE' | 'GUARANTEE_CLAIMABLE' | 'GUARANTEE_CLAIMED' | 'COMPLETED';
  guarantee_eligible: boolean;
  pioneer_count: number;
  started_at: string;
  ends_at: string;
  expires_at: string;
  claim_window_opens_at: string;
  claim_window_closes_at: string;
  created_at: string;
}

export interface LocalInteractionRecord {
  id: string;
  spark_id: string;
  spotlight_id?: string | null;
  founder_id: string;
  explorer_id: string;
  explorerUsername: string;
  explorerGrade: string;
  content: string;
  rating: number | null;
  founder_rating: number | null;
  founder_response?: string | null;
  interaction_type?: string;
  helped_at?: string | null;
  helped_by?: string | null;
  status: string;
  state: string;
  created_at: string;
}

interface StoreShape {
  sparks: LocalSparkRecord[];
  spotlights: LocalSpotlightRecord[];
  sprintSessions: LocalSprintSessionRecord[];
  interactions: LocalInteractionRecord[];
  assistsCounts?: Record<string, number>;
}

const STORE_FILE_PATH = path.resolve(__dirname, '../../.v19-local-store.json');

function buildSeedData(): StoreShape {
  const now = Date.now();
  const sparks: LocalSparkRecord[] = [
    {
      id: 'spk-001',
      founder_id: 'fnd-11111111-0000-0000-0000-000000000001',
      domain_id: '11111111-1111-1111-1111-111111111111',
      domain: 'SaaS',
      domain_slug: 'saas',
      title: 'NexaFlow — Real-time B2B Churn Prevention Co-pilot',
      startup_name: 'NexaFlow — Real-time B2B Churn Prevention Co-pilot',
      one_sentence_pitch:
        'We are building an AI co-pilot that detects churn risk from product telemetry in real time. The platform triggers proactive retention playbooks automatically before customers cancel. We want domain experts to validate whether customer success teams will pay $199/month for this automation.',
      problem_solving:
        'B2B subscription businesses lose 5-10% ARR through silent churn without early intervention signals.',
      current_traction: '12 beta design partners across mid-market SaaS.',
      biggest_unknown: 'Will customer success managers trust automated playbooks over manual intervention?',
      state: 'SPARK',
      interaction_count: 4,
      created_at: new Date(now - 3600000 * 4).toISOString(),
    },
    {
      id: 'spk-002',
      founder_id: 'fnd-22222222-0000-0000-0000-000000000002',
      domain_id: '22222222-2222-2222-2222-222222222222',
      domain: 'FinTech',
      domain_slug: 'fintech',
      title: 'PayLedger — Cross-Border Treasury Protocol',
      startup_name: 'PayLedger — Cross-Border Treasury Protocol',
      one_sentence_pitch:
        'Instant settlement rails aggregator for SMEs paying remote contractors in Asia. Our protocol cuts foreign exchange spreads by 80% using localized liquidity corridors.',
      problem_solving:
        'Traditional SWIFT correspondent banking takes 3 days with opaque 3.5% FX margins.',
      current_traction: '$180k monthly transfer volume processed across 4 corridors.',
      biggest_unknown: 'Regulatory licensing thresholds across Southeast Asian central banks.',
      state: 'SPOTLIGHT',
      interaction_count: 7,
      created_at: new Date(now - 3600000 * 14).toISOString(),
    },
    {
      id: 'spk-003',
      founder_id: 'fnd-33333333-0000-0000-0000-000000000003',
      domain_id: '33333333-3333-3333-3333-333333333333',
      domain: 'HealthTech',
      domain_slug: 'healthtech',
      title: 'PulseMD — Ambient Pediatric Clinical Scribe',
      startup_name: 'PulseMD — Ambient Pediatric Clinical Scribe',
      one_sentence_pitch:
        'Ambient voice-to-EMR synthesis for outpatient pediatric clinics. Doctors save 2.5 hours every evening with 98% accurate medical terminology parsing.',
      problem_solving:
        'Physician burnout from administrative EHR data entry after patient consultations.',
      current_traction: 'Active pilot in 3 regional pediatric centers.',
      biggest_unknown: 'Hospital IT security approval latency for cloud-based audio processing.',
      state: 'SPARK',
      interaction_count: 2,
      created_at: new Date(now - 3600000 * 22).toISOString(),
    },
    {
      id: 'spk-004',
      founder_id: 'fnd-44444444-0000-0000-0000-000000000004',
      domain_id: '44444444-4444-4444-4444-444444444444',
      domain: 'SaaS & Dev Tools',
      domain_slug: 'saas-dev-tools',
      title: 'DevAgent — Automated Flaky Test Healer',
      startup_name: 'DevAgent — Automated Flaky Test Healer',
      one_sentence_pitch:
        'We built a CI/CD plugin that observes flaky Cypress and Playwright tests, identifies race conditions, and generates PR fixes automatically. We reduce build queue bottlenecks by 45%.',
      problem_solving:
        'Engineering teams waste 15% of sprint cycles rerunning and diagnosing flaky CI builds.',
      current_traction: 'Open-source CLI with 1,200 GitHub stars and 40 company installs.',
      biggest_unknown: 'Developer willingness to merge automatically generated synchronization logic.',
      state: 'SPARK',
      interaction_count: 3,
      created_at: new Date(now - 3600000 * 36).toISOString(),
    },
    {
      id: 'spk-005',
      founder_id: 'fnd-55555555-0000-0000-0000-000000000005',
      domain_id: '55555555-5555-5555-5555-555555555555',
      domain: 'EdTech',
      domain_slug: 'edtech',
      title: 'SkillSprint — Micro-credentials for Vocational Tech Careers',
      startup_name: 'SkillSprint — Micro-credentials for Vocational Tech Careers',
      one_sentence_pitch:
        'We provide modular 14-day employer-verified learning paths for career pivoters. Candidates complete actual pull requests and infrastructure exercises reviewed by engineers.',
      problem_solving:
        'Traditional bootcamps lack employer trust and outcome verification.',
      current_traction: '2 hiring partner commitments for top 10% cohort graduates.',
      biggest_unknown: 'Candidate completion rates for self-paced simulation exercises.',
      state: 'SPARK',
      interaction_count: 1,
      created_at: new Date(now - 3600000 * 48).toISOString(),
    },
  ];

  const spotlights: LocalSpotlightRecord[] = [
    {
      id: 'spt-002',
      spark_id: 'spk-002',
      founder_id: 'fnd-22222222-0000-0000-0000-000000000002',
      domain_id: '22222222-2222-2222-2222-222222222222',
      domain: 'FinTech',
      domain_slug: 'fintech',
      title: 'PayLedger — Cross-Border Treasury Protocol',
      one_sentence_pitch: sparks[1].one_sentence_pitch,
      state: 'FREE_PERIOD',
      created_at: sparks[1].created_at,
    },
  ];

  return { sparks, spotlights, sprintSessions: [], interactions: [] };
}

function readStore(): StoreShape {
  if (!isLocalStoreEnabled()) {
    return { sparks: [], spotlights: [], sprintSessions: [], interactions: [], assistsCounts: {} };
  }
  try {
    if (fs.existsSync(STORE_FILE_PATH)) {
      const raw = fs.readFileSync(STORE_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        sparks: Array.isArray(parsed.sparks) ? parsed.sparks : [],
        spotlights: Array.isArray(parsed.spotlights) ? parsed.spotlights : [],
        sprintSessions: Array.isArray(parsed.sprintSessions) ? parsed.sprintSessions : [],
        interactions: Array.isArray(parsed.interactions) ? parsed.interactions : [],
        assistsCounts: parsed.assistsCounts && typeof parsed.assistsCounts === 'object' ? parsed.assistsCounts : {},
      };
    }
  } catch (err) {
    console.warn('[LocalV19Store] Failed reading store, reinitializing:', err);
  }

  const seed = buildSeedData();
  writeStore(seed);
  return seed;
}

function writeStore(data: StoreShape): void {
  if (!isLocalStoreEnabled()) {
    throw new Error('Local store is disabled unless ALLOW_LOCAL_STORE=true in development or test.');
  }
  try {
    fs.writeFileSync(STORE_FILE_PATH, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.warn('[LocalV19Store] Failed persisting store:', err);
  }
}

export class LocalV19Store {
  public static saveSpark(input: {
    id?: string;
    founder_id: string;
    domain_id: string;
    domainName?: string;
    domainSlug?: string;
    startup_name: string;
    one_sentence_pitch: string;
    problem_solving?: string;
    current_traction?: string;
    biggest_unknown?: string;
    feedback_tags?: string[];
    state?: LocalSparkRecord['state'];
    created_at?: string;
  }): { spark: LocalSparkRecord; spotlight: LocalSpotlightRecord } {
    const store = readStore();
    const canon =
      findCanonicalDomain(input.domainSlug || input.domainName || input.domain_id) ||
      FALLBACK_DOMAINS[0];

    const sparkId = input.id || randomUUID();
    const nowIso = input.created_at || new Date().toISOString();
    const cleanTags =
      Array.isArray(input.feedback_tags) && input.feedback_tags.length > 0
        ? input.feedback_tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
        : [...DEFAULT_FEEDBACK_TAGS];

    const spark: LocalSparkRecord = {
      id: sparkId,
      founder_id: input.founder_id,
      domain_id: input.domain_id || canon.id,
      domain: input.domainName || canon.name,
      domain_slug: input.domainSlug || canon.slug,
      startup_name: input.startup_name,
      title: input.startup_name,
      one_sentence_pitch: input.one_sentence_pitch,
      problem_solving: input.problem_solving || input.one_sentence_pitch,
      current_traction: input.current_traction || 'Early ideation and initial market validation',
      biggest_unknown: input.biggest_unknown || 'Customer willingness to pay and retention',
      feedback_tags: cleanTags,
      state: input.state || 'SPARK',
      interaction_count: 0,
      created_at: nowIso,
    };

    const existingIdx = store.sparks.findIndex((s) => s.id === sparkId);
    if (existingIdx >= 0) {
      store.sparks[existingIdx] = { ...store.sparks[existingIdx], ...spark };
    } else {
      store.sparks.unshift(spark);
    }

    // Also link a Spotlight shell so the founder can launch a Sprint immediately
    let spotlight = store.spotlights.find((sp) => sp.spark_id === sparkId);
    if (!spotlight) {
      spotlight = {
        id: `spt-${sparkId}`,
        spark_id: sparkId,
        founder_id: spark.founder_id,
        domain_id: spark.domain_id,
        domain: spark.domain,
        domain_slug: spark.domain_slug,
        title: spark.startup_name,
        one_sentence_pitch: spark.one_sentence_pitch,
        state: 'CREATED',
        created_at: nowIso,
      };
      store.spotlights.unshift(spotlight);
    }

    writeStore(store);
    return { spark, spotlight };
  }

  public static listSparks(filters?: {
    domainSlug?: string;
    search?: string;
    founderId?: string;
  }): LocalSparkRecord[] {
    const store = readStore();
    let results = [...store.sparks];

    if (filters?.founderId) {
      results = results.filter((s) => s.founder_id === filters.founderId);
    }

    if (filters?.domainSlug) {
      const slug = filters.domainSlug.toLowerCase().trim();
      const canon = findCanonicalDomain(slug);
      const candidates = new Set([
        slug,
        ...(canon ? [canon.slug, canon.name.toLowerCase(), ...(canon.aliases || [])] : []),
      ]);
      results = results.filter(
        (s) =>
          candidates.has((s.domain_slug || '').toLowerCase()) ||
          candidates.has((s.domain || '').toLowerCase())
      );
    }

    if (filters?.search) {
      const q = filters.search.toLowerCase().trim();
      results = results.filter(
        (s) =>
          (s.title || '').toLowerCase().includes(q) ||
          (s.one_sentence_pitch || '').toLowerCase().includes(q) ||
          (s.domain || '').toLowerCase().includes(q)
      );
    }

    return results.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }

  public static getSparkById(id: string): {
    spark: LocalSparkRecord | null;
    spotlight: LocalSpotlightRecord | null;
    activeSprint: LocalSprintSessionRecord | null;
    interactions: LocalInteractionRecord[];
  } {
    const store = readStore();
    const spark = store.sparks.find((s) => s.id === id) || null;
    if (!spark) {
      return { spark: null, spotlight: null, activeSprint: null, interactions: [] };
    }
    const spotlight = store.spotlights.find((sp) => sp.spark_id === id) || null;
    const activeSprint =
      store.sprintSessions.find(
        (ss) => (ss.spark_id === id || (spotlight && ss.spotlight_id === spotlight.id)) && ss.state === 'ACTIVE'
      ) || null;
    const interactions = store.interactions
      .filter((it) => it.spark_id === id)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return { spark, spotlight, activeSprint, interactions };
  }

  public static resolveSpotlightOrSpark(targetId: string): {
    spotlight: LocalSpotlightRecord | null;
    spark: LocalSparkRecord | null;
  } {
    const store = readStore();
    let spotlight = store.spotlights.find((sp) => sp.id === targetId || sp.spark_id === targetId) || null;
    let spark =
      store.sparks.find((s) => s.id === targetId || (spotlight && s.id === spotlight.spark_id)) || null;

    if (!spotlight && spark) {
      spotlight = {
        id: `spt-${spark.id}`,
        spark_id: spark.id,
        founder_id: spark.founder_id,
        domain_id: spark.domain_id,
        domain: spark.domain,
        domain_slug: spark.domain_slug,
        title: spark.startup_name,
        one_sentence_pitch: spark.one_sentence_pitch,
        state: 'CREATED',
        created_at: spark.created_at,
      };
      store.spotlights.unshift(spotlight);
      writeStore(store);
    }

    return { spotlight, spark };
  }

  public static createSprintSession(input: {
    spotlightId: string;
    sparkId?: string;
    founderId: string;
    days: number;
    amountPaise: string;
    cashfreeOrderId: string | null;
    activateImmediately: boolean;
  }): LocalSprintSessionRecord {
    const store = readStore();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + input.days * 24 * 60 * 60 * 1000);
    const claimClosesAt = new Date(expiresAt.getTime() + 13 * 24 * 60 * 60 * 1000);

    const session: LocalSprintSessionRecord = {
      id: `spr-${randomUUID()}`,
      spotlight_id: input.spotlightId,
      spark_id: input.sparkId,
      founder_id: input.founderId,
      days_purchased: input.days,
      amount_paise: input.amountPaise,
      cashfree_order_id: input.cashfreeOrderId,
      state: input.activateImmediately ? 'ACTIVE' : 'PAYMENT_PENDING',
      guarantee_eligible: input.days >= 7,
      pioneer_count: 0,
      started_at: now.toISOString(),
      ends_at: expiresAt.toISOString(),
      expires_at: expiresAt.toISOString(),
      claim_window_opens_at: expiresAt.toISOString(),
      claim_window_closes_at: claimClosesAt.toISOString(),
      created_at: now.toISOString(),
    };

    store.sprintSessions.unshift(session);

    // Promote linked Spotlight & Spark so they appear immediately as active Spotlights
    const spotlight = store.spotlights.find(
      (sp) => sp.id === input.spotlightId || (input.sparkId && sp.spark_id === input.sparkId)
    );
    if (spotlight) {
      spotlight.state = input.activateImmediately ? 'SPRINT_ACTIVE' : spotlight.state;
    }
    const targetSparkId = input.sparkId || spotlight?.spark_id;
    if (targetSparkId) {
      const spark = store.sparks.find((s) => s.id === targetSparkId);
      if (spark && input.activateImmediately) {
        spark.state = 'SPOTLIGHT';
      }
    }

    writeStore(store);
    return session;
  }

  public static getSprintById(id: string): LocalSprintSessionRecord | null {
    const store = readStore();
    return store.sprintSessions.find((s) => s.id === id) || null;
  }

  public static listFounderSprints(founderId: string): LocalSprintSessionRecord[] {
    const store = readStore();
    return store.sprintSessions.filter((s) => s.founder_id === founderId);
  }

  public static addInteraction(input: {
    sparkId?: string;
    spotlightId?: string;
    founderId: string;
    explorerId: string;
    explorerUsername?: string;
    explorerGrade?: string;
    content: string;
    rating?: number | null;
  }): LocalInteractionRecord {
    const store = readStore();
    let sparkId = input.sparkId || '';
    if (!sparkId && input.spotlightId) {
      const sp = store.spotlights.find((s) => s.id === input.spotlightId);
      if (sp) sparkId = sp.spark_id;
    }

    const record: LocalInteractionRecord = {
      id: `int-${randomUUID()}`,
      spark_id: sparkId,
      spotlight_id: input.spotlightId || null,
      founder_id: input.founderId,
      explorer_id: input.explorerId,
      explorerUsername: input.explorerUsername || 'Verified Pioneer',
      explorerGrade: input.explorerGrade || 'SEED',
      content: input.content,
      rating: input.rating ?? null,
      founder_rating: null,
      interaction_type: 'ORGANIC',
      helped_at: null,
      helped_by: null,
      status: 'COMPLETED',
      state: 'PENDING',
      created_at: new Date().toISOString(),
    };

    store.interactions.unshift(record);

    if (sparkId) {
      const spark = store.sparks.find((s) => s.id === sparkId);
      if (spark) {
        spark.interaction_count = (spark.interaction_count || 0) + 1;
        if (spark.interaction_count >= 5) {
          spark.state = 'SPOTLIGHT';
        }
      }
    }

    writeStore(store);
    return record;
  }

  public static updateSparkTags(sparkId: string, tags: string[]): LocalSparkRecord | null {
    const store = readStore();
    const spark = store.sparks.find((s) => s.id === sparkId);
    if (!spark) return null;
    spark.feedback_tags = tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8);
    if (spark.feedback_tags.length === 0) {
      spark.feedback_tags = [...DEFAULT_FEEDBACK_TAGS];
    }
    writeStore(store);
    return spark;
  }

  public static respondToInteraction(
    interactionId: string,
    founderId: string,
    responseText: string
  ): LocalInteractionRecord | null {
    const store = readStore();
    const it = store.interactions.find((i) => i.id === interactionId);
    if (!it) return null;
    if (it.founder_id && it.founder_id !== founderId) {
      throw new Error('Unauthorized: Only the founder of this Spark can respond');
    }
    it.founder_response = responseText.trim();
    it.state = 'RESPONDED';
    writeStore(store);
    return it;
  }

  public static rateInteraction(
    interactionId: string,
    founderId: string,
    rating: number
  ): LocalInteractionRecord | null {
    const store = readStore();
    const it = store.interactions.find((i) => i.id === interactionId);
    if (!it) return null;
    if (it.founder_id && it.founder_id !== founderId) {
      throw new Error('Unauthorized: Only the founder of this Spark can rate');
    }
    it.founder_rating = rating;
    it.rating = rating;
    it.state = 'RATED';
    writeStore(store);
    return it;
  }

  public static getExplorerAssistsCount(explorerId: string): number {
    const store = readStore();
    return Number(store.assistsCounts?.[explorerId] ?? 0);
  }

  public static tapHelpedLocal(founderUserId: string, interactionId: string, changeNote?: string): {
    ok: boolean;
    status: number;
    code?: string;
    message?: string;
    tapId?: string;
    interactionId?: string;
    explorerId?: string;
    assistsCount?: number;
  } {
    const cleanNote = String(changeNote || '').replace(/[\r\n]+/g, ' ').trim();
    if (cleanNote.length < 10 || cleanNote.length > 200) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_CHANGE_NOTE',
        message: 'Please write a one-line "What I will change" note (10-200 characters).',
      };
    }
    const store = readStore();
    const it = store.interactions.find((row) => row.id === interactionId);
    if (!it) {
      return { ok: false, status: 404, code: 'INTERACTION_NOT_FOUND', message: 'Interaction not found' };
    }
    const spark = store.sparks.find((s) => s.id === it.spark_id);
    const ownerFounderId = spark?.founder_id || it.founder_id;
    if (ownerFounderId !== founderUserId) {
      return { ok: false, status: 403, code: 'NOT_OWNER', message: 'Only the Spark owner can tap Helped' };
    }
    if ((it.interaction_type || 'ORGANIC') !== 'ORGANIC') {
      return { ok: false, status: 400, code: 'ONLY_ORGANIC_INTERACTIONS', message: 'Helped is only allowed on organic comments' };
    }
    const selfExplorerFallback = 'exp-' + founderUserId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
    if (it.explorer_id === founderUserId || it.explorer_id === selfExplorerFallback) {
      return { ok: false, status: 403, code: 'SELF_HELP_FORBIDDEN', message: 'Cannot tap Helped on your own comment' };
    }
    if (it.helped_at) {
      return { ok: false, status: 409, code: 'ALREADY_HELPED', message: 'Helped already recorded for this comment' };
    }

    it.helped_at = new Date().toISOString();
    it.helped_by = founderUserId;
    (it as any).helped_change_note = cleanNote;
    store.assistsCounts = store.assistsCounts || {};
    const nextCount = Number(store.assistsCounts[it.explorer_id] ?? 0) + 1;
    store.assistsCounts[it.explorer_id] = nextCount;
    writeStore(store);

    return {
      ok: true,
      status: 200,
      tapId: `tap-local-${it.id}`,
      interactionId: it.id,
      explorerId: it.explorer_id,
      assistsCount: nextCount,
    };
  }

  public static undoHelpedLocal(founderUserId: string, interactionId: string): {
    ok: boolean;
    status: number;
    code?: string;
    message?: string;
    tapId?: string;
    interactionId?: string;
    explorerId?: string;
    assistsCount?: number;
  } {
    const store = readStore();
    const it = store.interactions.find((row) => row.id === interactionId);
    if (!it) {
      return { ok: false, status: 404, code: 'INTERACTION_NOT_FOUND', message: 'Interaction not found' };
    }
    const spark = store.sparks.find((s) => s.id === it.spark_id);
    const ownerFounderId = spark?.founder_id || it.founder_id;
    if (ownerFounderId !== founderUserId) {
      return { ok: false, status: 403, code: 'NOT_OWNER', message: 'Only the Spark owner can undo Helped' };
    }
    if (!it.helped_at) {
      return { ok: false, status: 409, code: 'NOT_HELPED', message: 'No active Helped tap found' };
    }
    const elapsedMs = Date.now() - new Date(it.helped_at).getTime();
    if (elapsedMs > 10 * 60 * 1000) {
      return { ok: false, status: 409, code: 'UNDO_WINDOW_EXPIRED', message: 'Undo is only allowed within 10 minutes' };
    }

    it.helped_at = null;
    it.helped_by = null;
    store.assistsCounts = store.assistsCounts || {};
    const nextCount = Math.max(0, Number(store.assistsCounts[it.explorer_id] ?? 0) - 1);
    store.assistsCounts[it.explorer_id] = nextCount;
    writeStore(store);

    return {
      ok: true,
      status: 200,
      tapId: `tap-local-${it.id}`,
      interactionId: it.id,
      explorerId: it.explorer_id,
      assistsCount: nextCount,
    };
  }

  public static listExplorerInteractions(explorerId: string): LocalInteractionRecord[] {
    const store = readStore();
    return store.interactions
      .filter((i) => i.explorer_id === explorerId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public static listInteractionsForSpark(sparkId: string): LocalInteractionRecord[] {
    const store = readStore();
    return store.interactions
      .filter((i) => i.spark_id === sparkId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public static listSpotlightReels(): any[] {
    const store = readStore();
    const sorted = [...store.sparks].sort((a, b) => {
      const aSpot = a.state === 'SPOTLIGHT' ? 1 : 0;
      const bSpot = b.state === 'SPOTLIGHT' ? 1 : 0;
      if (bSpot !== aSpot) return bSpot - aSpot;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

    return sorted.map((s) => ({
      projectId: s.id,
      title: s.startup_name || s.title,
      oneLineSummary: s.one_sentence_pitch || s.problem_solving,
      slug: (s.startup_name || s.id).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48),
      elevatorPitchUrl: null,
      elevatorPitchThumbnail: null,
      elevatorPitchDuration: 45,
      coverImageUrl: null,
      authorName: s.state === 'SPOTLIGHT' ? 'Spotlight Founder' : 'Spark Founder',
      authorProfileImageUrl: null,
      domain: s.domain || 'Startup',
      traction: s.current_traction,
      biggestUnknown: s.biggest_unknown,
      isSparkSpotlight: true,
    }));
  }
}
