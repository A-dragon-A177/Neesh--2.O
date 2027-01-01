import { supabase } from '../config/supabase';
import { GRADE_ANTI_CHEAT_RULES } from '../constants/gradeRules';
import { FounderTrustService } from './FounderTrustService';

export interface CountingFounderInput {
  founderId: string;
  accountCreatedAt: string | Date;
  sparksCount: number;
  phoneVerifiedAt?: string | Date | null;
  linkedinCheckedAt?: string | Date | null;
  status?: 'PENDING' | 'APPROVED' | 'REVOKED' | null;
  verifiedPhoneHash?: string | null;
  verifiedLinkedinUrl?: string | null;
}

export interface CountingExplorerInput {
  explorerId: string;
  userId: string;
  linkedinProfileUrl?: string | null;
}

export interface CountingHelpedTapInput {
  id: string;
  interactionId?: string | null;
  founderId: string;
  explorerId: string;
  changeNote?: string | null;
  createdAt: string | Date;
  undoneAt?: string | Date | null;
}

export interface CountingHuddleInput {
  id: string;
  explorerId: string;
  founderId: string;
  state: string;
  isFree: boolean;
  payerHash?: string | null;
  reviewRating?: number | null;
  reviewText?: string | null;
  createdAt: string | Date;
  completedAt?: string | Date | null;
}

export interface CountingInteractionInput {
  id: string;
  explorerId: string;
  founderId: string;
  content: string;
  rating?: number | null;
  createdAt: string | Date;
}

export interface ExplorerCountResult {
  explorerId: string;
  publicTapsCount: number;
  countedSignatures: number;
  countedHuddles: number;
  countedPaidHuddles: number;
  rating: number; // cut to 2 decimal places using (17.5 + sum) / (5 + count)
  ratingCount: number;
  ratingSum: number;
  helpedRatioPassed: boolean;
  recent7dOldSampleCount: number;
  recent7dOldHelpedCount: number;
  recentReviewsCount: number;
}

export interface EvaluatedRatingEntry {
  fCluster: string;
  founderId: string;
  rating: number;
  createdAt: Date;
}

export interface GradeCountingEvaluation {
  trustedClusters: Set<string>;
  trustedFounders: Set<string>;
  byExplorer: Map<string, ExplorerCountResult>;
  countedTapsByExplorer: Map<string, CountingHelpedTapInput[]>;
  evaluatedRatingsByExplorer: Map<string, EvaluatedRatingEntry[]>;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_PAGE_SIZE = 1000;

export function toIstDayKey(dateInput: string | Date): string {
  const d = new Date(new Date(dateInput).getTime() + IST_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysToIstDayKey(dayKey: string, days: number): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function normalizeReviewText(text: string): string {
  return (text || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>,
  label: string,
  pageSize: number = DEFAULT_PAGE_SIZE
): Promise<T[]> {
  const all: T[] = [];
  let offset = 0;
  for (;;) {
    const { data, error } = await fetchPage(offset, offset + pageSize - 1);
    if (error) {
      throw new Error(`Failed loading ${label} page at offset ${offset}: ${error.message || JSON.stringify(error)}`);
    }
    const batch = data || [];
    all.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return all;
}

class UnionFind {
  private parent = new Map<string, string>();

  public find(x: string): string {
    if (!this.parent.has(x)) {
      this.parent.set(x, x);
      return x;
    }
    const p = this.parent.get(x)!;
    if (p === x) return x;
    const root = this.find(p);
    this.parent.set(x, root);
    return root;
  }

  public union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) {
      this.parent.set(rb, ra);
    }
  }
}

export class GradeCountingService {
  /**
   * Computes trusted founders, Signature counts, Huddle counts, and v3 Rating
   * from raw inputs following every rule in Stage 2 (Items 9-14 & B1-B5).
   */
  public static evaluateAll(input: {
    now?: Date;
    founders: CountingFounderInput[];
    explorers: CountingExplorerInput[];
    taps: CountingHelpedTapInput[];
    huddles: CountingHuddleInput[];
    interactions: CountingInteractionInput[];
    excludedRatingKeys?: Set<string>;
    excludedTapIds?: Set<string>;
    excludedHuddleIds?: Set<string>;
    excludedInteractionIds?: Set<string>;
  }): GradeCountingEvaluation {
    const excludedRatingKeys = input.excludedRatingKeys || new Set<string>();
    const excludedTapIds = input.excludedTapIds || new Set<string>();
    const excludedHuddleIds = input.excludedHuddleIds || new Set<string>();
    const excludedInteractionIds = input.excludedInteractionIds || new Set<string>();
    const now = input.now || new Date();
    const todayIst = toIstDayKey(now);

    const explorerById = new Map<string, CountingExplorerInput>();
    for (const e of input.explorers) {
      explorerById.set(e.explorerId, e);
    }

    // 1. Cluster user/founder accounts sharing phone, LinkedIn, or payer hash (Item 11)
    const uf = new UnionFind();
    const byPhone = new Map<string, string>();
    const byLinkedin = new Map<string, string>();
    const byPayer = new Map<string, string>();

    const linkShared = (map: Map<string, string>, key: string | null | undefined, entityId: string) => {
      if (!key) return;
      const clean = key.trim().toLowerCase();
      if (!clean) return;
      const prev = map.get(clean);
      if (prev) {
        uf.union(prev, entityId);
      } else {
        map.set(clean, entityId);
      }
    };

    const founderMap = new Map<string, CountingFounderInput>();
    for (const f of input.founders) {
      founderMap.set(f.founderId, f);
      uf.find(f.founderId);
      linkShared(byPhone, f.verifiedPhoneHash, f.founderId);
      linkShared(byLinkedin, f.verifiedLinkedinUrl, f.founderId);
    }
    for (const e of input.explorers) {
      uf.find(e.userId);
      linkShared(byLinkedin, e.linkedinProfileUrl, e.userId);
    }
    for (const h of input.huddles) {
      if (h.payerHash) {
        linkShared(byPayer, h.payerHash, h.founderId);
      }
    }

    const isSameCluster = (founderId: string, explorerId: string): boolean => {
      const exp = explorerById.get(explorerId);
      if (!exp) return false;
      return uf.find(founderId) === uf.find(exp.userId);
    };

    // Group active helped taps (undoneAt === null and not removed by active abuse cases)
    const activeTaps = input.taps
      .filter((t) => !t.undoneAt && !excludedTapIds.has(t.id))
      .slice()
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    // 2. Validate Spark reviews FIRST (B2: copied-text & 5-a-day rules determine which reviews qualify)
    const interactionsByExplorer = new Map<string, CountingInteractionInput[]>();
    for (const it of input.interactions) {
      if (excludedInteractionIds.has(it.id)) continue;
      const list = interactionsByExplorer.get(it.explorerId) || [];
      list.push(it);
      interactionsByExplorer.set(it.explorerId, list);
    }

    const validSparkReviewsByExplorer = new Map<string, CountingInteractionInput[]>();
    const validReviewIds = new Set<string>();
    const hasAnyInteractionsInInput = input.interactions.length > 0;

    for (const [explorerId, list] of interactionsByExplorer.entries()) {
      const sorted = list.slice().sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      const seenTexts = new Set<string>();
      const dailyReviewCount = new Map<string, number>();
      const validList: CountingInteractionInput[] = [];

      for (const it of sorted) {
        const normText = normalizeReviewText(it.content);
        if (normText.length > 0 && seenTexts.has(normText)) {
          continue; // Identical text never counts (Item 14 / B2)
        }
        const dayKey = toIstDayKey(it.createdAt);
        const dayUsed = dailyReviewCount.get(dayKey) || 0;
        if (dayUsed >= GRADE_ANTI_CHEAT_RULES.explorerMaxReviewsPerDay) {
          continue; // Max 5 reviews per day (Item 14 / B2)
        }
        if (normText.length > 0) seenTexts.add(normText);
        dailyReviewCount.set(dayKey, dayUsed + 1);
        validList.push(it);
        validReviewIds.add(it.id);
      }

      validSparkReviewsByExplorer.set(explorerId, validList);
    }

    // 3. Aggregate per cluster: distinct Explorers helped & check trusted conditions (Item 9 + B1)
    // B1: Own-cluster Explorers NEVER count toward the founder's "3 different Explorers".
    const explorersHelpedPerCluster = new Map<string, Set<string>>();
    for (const t of activeTaps) {
      if (isSameCluster(t.founderId, t.explorerId)) continue;
      if (hasAnyInteractionsInInput && (!t.interactionId || !validReviewIds.has(String(t.interactionId)))) {
        continue;
      }
      const fCluster = uf.find(t.founderId);
      let set = explorersHelpedPerCluster.get(fCluster);
      if (!set) {
        set = new Set();
        explorersHelpedPerCluster.set(fCluster, set);
      }
      set.add(t.explorerId);
    }

    const trustedFounders = new Set<string>();
    const trustedClusters = new Set<string>();

    const clusterRevoked = new Set<string>();
    for (const f of input.founders) {
      if (f.status === 'REVOKED') {
        clusterRevoked.add(uf.find(f.founderId));
      }
    }

    for (const f of input.founders) {
      const clusterId = uf.find(f.founderId);
      if (clusterRevoked.has(clusterId)) continue;
      const distinctExplorersHelped = explorersHelpedPerCluster.get(clusterId)?.size || 0;
      const trusted = FounderTrustService.isFounderTrusted({
        status: f.status || 'PENDING',
        phoneVerifiedAt: f.phoneVerifiedAt,
        linkedinCheckedAt: f.linkedinCheckedAt,
        accountCreatedAt: f.accountCreatedAt,
        sparksCount: f.sparksCount,
        distinctExplorersHelped,
        now,
      });
      if (trusted) {
        trustedFounders.add(f.founderId);
        trustedClusters.add(clusterId);
      }
    }

    // 4. Detect reciprocal signature pairs (Item 11: "Pairs who signed each other do not count")
    const signedEdges = new Set<string>();
    for (const t of activeTaps) {
      const exp = explorerById.get(t.explorerId);
      if (!exp) continue;
      const signerCluster = uf.find(t.founderId);
      const targetCluster = uf.find(exp.userId);
      if (signerCluster !== targetCluster) {
        signedEdges.add(`${signerCluster}->${targetCluster}`);
      }
    }
    const isMutualPair = (signerCluster: string, targetUserId?: string): boolean => {
      if (!targetUserId) return false;
      const targetCluster = uf.find(targetUserId);
      return signedEdges.has(`${signerCluster}->${targetCluster}`) && signedEdges.has(`${targetCluster}->${signerCluster}`);
    };

    const byExplorer = new Map<string, ExplorerCountResult>();
    const ensureExplorerResult = (explorerId: string): ExplorerCountResult => {
      let r = byExplorer.get(explorerId);
      if (!r) {
        r = {
          explorerId,
          publicTapsCount: 0,
          countedSignatures: 0,
          countedHuddles: 0,
          countedPaidHuddles: 0,
          rating: 3.5,
          ratingCount: 0,
          ratingSum: 0,
          helpedRatioPassed: true,
          recent7dOldSampleCount: 0,
          recent7dOldHelpedCount: 0,
          recentReviewsCount: 0,
        };
        byExplorer.set(explorerId, r);
      }
      return r;
    };

    for (const e of input.explorers) {
      ensureExplorerResult(e.explorerId);
    }

    // 5. Public taps + Counted Signatures (Items 9, 10, 11 + B1, B2)
    const seenPair = new Set<string>();
    const founderAcceptedTimes = new Map<string, number[]>();
    const explorerEligibleTaps = new Map<string, CountingHelpedTapInput[]>();

    for (const t of activeTaps) {
      const res = ensureExplorerResult(t.explorerId);
      res.publicTapsCount += 1;

      // B1: Own-cluster founder+Explorer never counts
      if (isSameCluster(t.founderId, t.explorerId)) continue;

      const fCluster = uf.find(t.founderId);
      if (!trustedClusters.has(fCluster)) continue;

      const exp = explorerById.get(t.explorerId);
      if (isMutualPair(fCluster, exp?.userId)) continue;

      // B2: Signature counts only if its review passes copied-text & 5-a-day rules
      if (hasAnyInteractionsInInput && (!t.interactionId || !validReviewIds.has(String(t.interactionId)))) {
        continue;
      }

      if (t.changeNote !== undefined && t.changeNote !== null) {
        const cleaned = t.changeNote.trim();
        if (cleaned.length < 10 || cleaned.length > 200) continue;
      }

      const pairKey = `${fCluster}:${t.explorerId}`;
      if (seenPair.has(pairKey)) continue;

      const tapMs = new Date(t.createdAt).getTime();
      if (tapMs > now.getTime()) continue;
      const history = founderAcceptedTimes.get(fCluster) || [];
      const windowStartMs = tapMs - GRADE_ANTI_CHEAT_RULES.founderSignatureRollingWindowDays * DAY_MS;
      const inWindow = history.filter((ts) => ts > windowStartMs && ts <= tapMs).length;
      if (inWindow >= GRADE_ANTI_CHEAT_RULES.founderMaxSignaturesIn30Days) {
        continue;
      }

      seenPair.add(pairKey);
      history.push(tapMs);
      founderAcceptedTimes.set(fCluster, history);

      const list = explorerEligibleTaps.get(t.explorerId) || [];
      list.push(t);
      explorerEligibleTaps.set(t.explorerId, list);
    }

    // Spillover: max 3 per Explorer per IST day
    const countedTapsByExplorer = new Map<string, CountingHelpedTapInput[]>();
    for (const [explorerId, tapsList] of explorerEligibleTaps.entries()) {
      const daySlots = new Map<string, number>();
      let counted = 0;
      const keptTaps: CountingHelpedTapInput[] = [];
      for (const tap of tapsList) {
        let dayKey = toIstDayKey(tap.createdAt);
        while ((daySlots.get(dayKey) || 0) >= GRADE_ANTI_CHEAT_RULES.explorerMaxSignaturesPerDay) {
          dayKey = addDaysToIstDayKey(dayKey, 1);
        }
        daySlots.set(dayKey, (daySlots.get(dayKey) || 0) + 1);
        if (dayKey <= todayIst) {
          counted += 1;
          keptTaps.push(tap);
        }
      }
      ensureExplorerResult(explorerId).countedSignatures = counted;
      countedTapsByExplorer.set(explorerId, keptTaps);
    }

    // 6. Huddles counting (Item 12 + B1, B5 + Item 26 excludedHuddleIds)
    // B1: Own-cluster never counts.
    // B5: Total stays 1 per founder, AND a paid Huddle still counts as paid even after an earlier free Huddle with the same founder.
    const completedHuddles = input.huddles
      .filter((h) => h.state === 'COMPLETED' && !excludedHuddleIds.has(h.id))
      .slice()
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    const seenHuddleAny = new Set<string>();
    const seenHuddlePaid = new Set<string>();
    const seenPaidPayerPerExplorer = new Map<string, Set<string>>();

    for (const h of completedHuddles) {
      if (isSameCluster(h.founderId, h.explorerId)) continue;

      const fCluster = uf.find(h.founderId);
      if (!trustedClusters.has(fCluster)) continue;

      const pairKey = `${fCluster}:${h.explorerId}`;
      const res = ensureExplorerResult(h.explorerId);

      if (!seenHuddleAny.has(pairKey)) {
        seenHuddleAny.add(pairKey);
        res.countedHuddles += 1;
      }

      if (!h.isFree && !seenHuddlePaid.has(pairKey)) {
        if (h.payerHash) {
          const normPayer = h.payerHash.trim().toLowerCase();
          let payerSet = seenPaidPayerPerExplorer.get(h.explorerId);
          if (!payerSet) {
            payerSet = new Set();
            seenPaidPayerPerExplorer.set(h.explorerId, payerSet);
          }
          if (payerSet.has(normPayer)) continue;
          payerSet.add(normPayer);
        }
        seenHuddlePaid.add(pairKey);
        res.countedPaidHuddles += 1;
      }
    }

    // 7. Rating + 20% Helped gate across all Explorers (Items 13 & 14 + B1)
    const helpedInteractionIds = new Set(
      activeTaps.filter((t) => t.interactionId).map((t) => String(t.interactionId))
    );

    const completedHuddlesByExplorer = new Map<string, CountingHuddleInput[]>();
    for (const h of completedHuddles) {
      if (isSameCluster(h.founderId, h.explorerId)) continue;
      const list = completedHuddlesByExplorer.get(h.explorerId) || [];
      list.push(h);
      completedHuddlesByExplorer.set(h.explorerId, list);
    }

    const allExplorerIds = new Set<string>([
      ...byExplorer.keys(),
      ...validSparkReviewsByExplorer.keys(),
      ...completedHuddlesByExplorer.keys(),
    ]);

    const evaluatedRatingsByExplorer = new Map<string, EvaluatedRatingEntry[]>();
    const sevenDaysMs = GRADE_ANTI_CHEAT_RULES.recentReviewsHelpedMinAgeDays * DAY_MS;

    for (const explorerId of allExplorerIds) {
      const res = ensureExplorerResult(explorerId);
      const validSparkReviews = validSparkReviewsByExplorer.get(explorerId) || [];
      res.recentReviewsCount = validSparkReviews.length;

      const agedReviews = validSparkReviews
        .filter((it) => now.getTime() - new Date(it.createdAt).getTime() >= sevenDaysMs)
        .slice(-GRADE_ANTI_CHEAT_RULES.recentReviewsHelpedSampleSize);
      const helpedAgedCount = agedReviews.filter((it) => helpedInteractionIds.has(it.id)).length;
      res.recent7dOldSampleCount = agedReviews.length;
      res.recent7dOldHelpedCount = helpedAgedCount;
      res.helpedRatioPassed = agedReviews.length === 0 || helpedAgedCount * 5 >= agedReviews.length;

      const combinedRated: Array<{ fCluster: string; founderId: string; rating: number; ts: number }> = [];
      for (const it of validSparkReviews) {
        if (it.rating === null || it.rating === undefined) continue;
        if (excludedRatingKeys.has(`INTERACTION:${it.id}`)) continue;
        if (isSameCluster(it.founderId, explorerId)) continue; // B1
        const rNum = Number(it.rating);
        if (!Number.isFinite(rNum) || rNum < 1 || rNum > 5) continue;
        const fCluster = uf.find(it.founderId);
        if (!trustedClusters.has(fCluster)) continue;
        combinedRated.push({ fCluster, founderId: it.founderId, rating: rNum, ts: new Date(it.createdAt).getTime() });
      }
      for (const h of completedHuddlesByExplorer.get(explorerId) || []) {
        if (h.reviewRating === null || h.reviewRating === undefined) continue;
        if (excludedRatingKeys.has(`HUDDLE:${h.id}`)) continue;
        if (isSameCluster(h.founderId, explorerId)) continue; // B1
        const rNum = Number(h.reviewRating);
        if (!Number.isFinite(rNum) || rNum < 1 || rNum > 5) continue;
        const fCluster = uf.find(h.founderId);
        if (!trustedClusters.has(fCluster)) continue;
        combinedRated.push({ fCluster, founderId: h.founderId, rating: rNum, ts: new Date(h.completedAt || h.createdAt).getTime() });
      }

      const latestByCluster = new Map<string, { fCluster: string; founderId: string; rating: number; ts: number }>();
      for (const entry of combinedRated) {
        const prev = latestByCluster.get(entry.fCluster);
        if (!prev || entry.ts >= prev.ts) {
          latestByCluster.set(entry.fCluster, entry);
        }
      }

      const newest30 = Array.from(latestByCluster.values())
        .sort((a, b) => b.ts - a.ts)
        .slice(0, GRADE_ANTI_CHEAT_RULES.ratingWindowSize);

      evaluatedRatingsByExplorer.set(
        explorerId,
        newest30.map((r) => ({
          fCluster: r.fCluster,
          founderId: r.founderId,
          rating: r.rating,
          createdAt: new Date(r.ts),
        }))
      );

      const sum = newest30.reduce((acc, item) => acc + item.rating, 0);
      const count = newest30.length;
      const raw =
        (GRADE_ANTI_CHEAT_RULES.ratingPriorNumerator + sum) /
        (GRADE_ANTI_CHEAT_RULES.ratingPriorDenominator + count);
      const cut = Math.floor(raw * 100) / 100;

      res.ratingCount = count;
      res.ratingSum = sum;
      res.rating = cut;
    }

    return {
      trustedClusters,
      trustedFounders,
      byExplorer,
      countedTapsByExplorer,
      evaluatedRatingsByExplorer,
    };
  }

  /**
   * B3 & B4: Loads all relevant tables from Supabase in ordered pages (1,000 rows/page)
   * and aborts loudly if any database query or founder auth lookup fails.
   */
  public static async loadAndEvaluateFromDb(
    now: Date = new Date(),
    options?: { pageSize?: number }
  ): Promise<GradeCountingEvaluation> {
    const pageSize = options?.pageSize || DEFAULT_PAGE_SIZE;

    const [
      trustRows,
      sparksRows,
      explorerRows,
      tapRows,
      huddleRows,
      payerHashRows,
      interactionRows,
      huddleRatingRows,
      threatRows,
      abuseRows,
    ] = await Promise.all([
        fetchAllPages<any>(
          (from, to) =>
            supabase.from('founder_trust').select('*').order('founder_id', { ascending: true }).range(from, to),
          'founder_trust',
          pageSize
        ),
        fetchAllPages<any>(
          (from, to) =>
            supabase
              .from('sparks')
              .select('id, founder_id')
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
          'sparks',
          pageSize
        ),
        fetchAllPages<any>(
          (from, to) =>
            supabase
              .from('explorer_profiles')
              .select('id, user_id, linkedin_profile_url')
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
          'explorer_profiles',
          pageSize
        ),
        fetchAllPages<any>(
          (from, to) =>
            supabase
              .from('helped_taps')
              .select('id, interaction_id, founder_id, explorer_id, change_note, created_at, undone_at')
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
          'helped_taps',
          pageSize
        ),
        fetchAllPages<any>(
          (from, to) =>
            supabase
              .from('direct_requests')
              .select('id, explorer_id, founder_id, state, is_free, review_rating, created_at, resolved_at, note_submitted_at')
              .eq('kind', 'HUDDLE')
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
          'direct_requests(HUDDLE)',
          pageSize
        ),
        fetchAllPages<any>(
          (from, to) =>
            supabase
              .from('huddle_payer_hashes')
              .select('huddle_id, payer_hash')
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
          'huddle_payer_hashes',
          pageSize
        ),
        fetchAllPages<any>(
          (from, to) =>
            supabase
              .from('interactions')
              .select('id, explorer_id, founder_id, content, founder_rating, created_at')
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
          'interactions',
          pageSize
        ),
        fetchAllPages<any>(
          (from, to) =>
            supabase
              .from('huddle_ratings')
              .select('huddle_id, rating, created_at')
              .order('created_at', { ascending: true })
              .order('huddle_id', { ascending: true })
              .range(from, to),
          'huddle_ratings',
          pageSize
        ),
        fetchAllPages<any>(
          (from, to) =>
            supabase
              .from('rating_threat_reports')
              .select('source_type, source_id, status')
              .in('status', ['PENDING', 'UPHELD'])
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
          'rating_threat_reports',
          pageSize
        ),
        fetchAllPages<any>(
          (from, to) =>
            supabase
              .from('abuse_cases')
              .select('removed_tap_ids, removed_huddle_ids, removed_interaction_ids')
              .in('status', ['APPLIED', 'APPEALED', 'UPHELD'])
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
          'abuse_cases',
          pageSize
        ),
      ]);

    const excludedTapIds = new Set<string>();
    const excludedHuddleIds = new Set<string>();
    const excludedInteractionIds = new Set<string>();
    for (const ac of abuseRows || []) {
      for (const id of ac.removed_tap_ids || []) excludedTapIds.add(String(id));
      for (const id of ac.removed_huddle_ids || []) excludedHuddleIds.add(String(id));
      for (const id of ac.removed_interaction_ids || []) excludedInteractionIds.add(String(id));
    }

    const huddleRatingMap = new Map<string, number>();
    for (const hr of huddleRatingRows) {
      huddleRatingMap.set(hr.huddle_id, Number(hr.rating));
    }
    const excludedRatingKeys = new Set<string>(
      threatRows.map((t: any) => `${t.source_type}:${t.source_id}`)
    );

    const payerHashByHuddle = new Map<string, string>();
    for (const ph of payerHashRows) {
      payerHashByHuddle.set(ph.huddle_id, ph.payer_hash);
    }

    const sparksCountByFounder = new Map<string, number>();
    const founderIds = new Set<string>();
    for (const s of sparksRows) {
      founderIds.add(s.founder_id);
      sparksCountByFounder.set(s.founder_id, (sparksCountByFounder.get(s.founder_id) || 0) + 1);
    }
    for (const tr of trustRows) founderIds.add(tr.founder_id);
    for (const t of tapRows) founderIds.add(t.founder_id);

    const trustByFounder = new Map<string, any>();
    for (const tr of trustRows) trustByFounder.set(tr.founder_id, tr);

    const accountCreatedMap = new Map<string, string>();
    const founderList = Array.from(founderIds);
    const BATCH = 25;
    for (let i = 0; i < founderList.length; i += BATCH) {
      const slice = founderList.slice(i, i + BATCH);
      await Promise.all(
        slice.map(async (fid) => {
          const { data, error } = await supabase.auth.admin.getUserById(fid);
          if (error || !data?.user?.created_at) {
            throw new Error(
              `Founder auth lookup failed for ${fid}: ${error?.message || 'missing auth user/created_at'}`
            );
          }
          accountCreatedMap.set(fid, data.user.created_at);
        })
      );
    }

    const founders: CountingFounderInput[] = founderList.map((fid) => {
      const tr = trustByFounder.get(fid);
      return {
        founderId: fid,
        accountCreatedAt: accountCreatedMap.get(fid)!,
        sparksCount: sparksCountByFounder.get(fid) || 0,
        phoneVerifiedAt: tr?.phone_verified_at || null,
        linkedinCheckedAt: tr?.linkedin_checked_at || null,
        status: tr?.status || 'PENDING',
        verifiedPhoneHash: tr?.verified_phone_hash || null,
        verifiedLinkedinUrl: tr?.verified_linkedin_url || null,
      };
    });

    return this.evaluateAll({
      now,
      founders,
      explorers: explorerRows.map((e: any) => ({
        explorerId: e.id,
        userId: e.user_id,
        linkedinProfileUrl: e.linkedin_profile_url,
      })),
      taps: tapRows.map((t: any) => ({
        id: t.id,
        interactionId: t.interaction_id,
        founderId: t.founder_id,
        explorerId: t.explorer_id,
        changeNote: t.change_note,
        createdAt: t.created_at,
        undoneAt: t.undone_at,
      })),
      huddles: huddleRows.map((h: any) => ({
        id: h.id,
        explorerId: h.explorer_id,
        founderId: h.founder_id,
        state: h.state,
        isFree: Boolean(h.is_free),
        payerHash: payerHashByHuddle.get(h.id) || null,
        reviewRating: huddleRatingMap.has(h.id) ? huddleRatingMap.get(h.id)! : h.review_rating,
        createdAt: h.created_at,
        completedAt: h.resolved_at || h.note_submitted_at || h.created_at,
      })),
      interactions: interactionRows.map((i: any) => ({
        id: i.id,
        explorerId: i.explorer_id,
        founderId: i.founder_id,
        content: i.content || '',
        rating: i.founder_rating,
        createdAt: i.created_at,
      })),
      excludedRatingKeys,
      excludedTapIds,
      excludedHuddleIds,
      excludedInteractionIds,
    });
  }
}
