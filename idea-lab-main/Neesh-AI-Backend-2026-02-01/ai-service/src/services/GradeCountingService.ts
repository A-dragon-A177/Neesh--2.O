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
  payerIdentifier?: string | null;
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

export interface GradeCountingEvaluation {
  trustedClusters: Set<string>;
  trustedFounders: Set<string>;
  byExplorer: Map<string, ExplorerCountResult>;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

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
   * from raw inputs following every rule in Stage 2 (Items 9-14).
   */
  public static evaluateAll(input: {
    now?: Date;
    founders: CountingFounderInput[];
    explorers: CountingExplorerInput[];
    taps: CountingHelpedTapInput[];
    huddles: CountingHuddleInput[];
    interactions: CountingInteractionInput[];
  }): GradeCountingEvaluation {
    const now = input.now || new Date();
    const todayIst = toIstDayKey(now);

    const explorerById = new Map<string, CountingExplorerInput>();
    for (const e of input.explorers) {
      explorerById.set(e.explorerId, e);
    }

    // 1. Cluster user/founder accounts sharing phone, LinkedIn, or payer identifier (Item 11)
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
      if (h.payerIdentifier) {
        linkShared(byPayer, h.payerIdentifier, h.founderId);
      }
    }

    // Group active helped taps (undoneAt === null)
    const activeTaps = input.taps
      .filter((t) => !t.undoneAt)
      .slice()
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    // Aggregate per cluster: distinct Explorers helped & check trusted conditions (Item 9)
    const explorersHelpedPerCluster = new Map<string, Set<string>>();
    for (const t of activeTaps) {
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

    // Track cluster-level trust: a cluster has a revoked member? Then revoked! Else if any member account is approved + checked + age>=14 + sparks>=1 and cluster helped >= 3 distinct explorers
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

    // 2. Detect reciprocal signature pairs (Item 11: "Pairs who signed each other do not count")
    const signedEdges = new Set<string>(); // `${signerCluster}->${explorerCluster}`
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

    // Prepare results map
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

    // 3. Public taps + Counted Signatures (Items 9, 10, 11)
    const seenPair = new Set<string>(); // `${fCluster}:${explorerId}`
    const founderAcceptedTimes = new Map<string, number[]>(); // fCluster -> sorted epoch ms
    const explorerEligibleTaps = new Map<string, CountingHelpedTapInput[]>();

    for (const t of activeTaps) {
      const res = ensureExplorerResult(t.explorerId);
      res.publicTapsCount += 1;

      const fCluster = uf.find(t.founderId);
      if (!trustedClusters.has(fCluster)) continue;

      const exp = explorerById.get(t.explorerId);
      if (isMutualPair(fCluster, exp?.userId)) continue;

      // Require valid 10-200 char note when changeNote is present or enforce on new taps
      if (t.changeNote !== undefined && t.changeNote !== null) {
        const cleaned = t.changeNote.trim();
        if (cleaned.length < 10 || cleaned.length > 200) continue;
      }

      const pairKey = `${fCluster}:${t.explorerId}`;
      if (seenPair.has(pairKey)) continue; // Each trusted founder counts once per Explorer

      // Founder rolling 30-day cap (max 10 per founder in any 30 days)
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

    // Spillover: max 3 per Explorer per IST day; extras spill to subsequent days <= todayIst
    for (const [explorerId, tapsList] of explorerEligibleTaps.entries()) {
      const daySlots = new Map<string, number>();
      let counted = 0;
      for (const tap of tapsList) {
        let dayKey = toIstDayKey(tap.createdAt);
        while ((daySlots.get(dayKey) || 0) >= GRADE_ANTI_CHEAT_RULES.explorerMaxSignaturesPerDay) {
          dayKey = addDaysToIstDayKey(dayKey, 1);
        }
        daySlots.set(dayKey, (daySlots.get(dayKey) || 0) + 1);
        if (dayKey <= todayIst) {
          counted += 1;
        }
      }
      ensureExplorerResult(explorerId).countedSignatures = counted;
    }

    // 4. Huddles counting (Item 12: COMPLETED only, one per trusted founder, paid needs distinct payer)
    const completedHuddles = input.huddles
      .filter((h) => h.state === 'COMPLETED')
      .slice()
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    const seenHuddlePair = new Set<string>();
    const seenPaidPayerPerExplorer = new Map<string, Set<string>>();

    for (const h of completedHuddles) {
      const fCluster = uf.find(h.founderId);
      if (!trustedClusters.has(fCluster)) continue;

      const pairKey = `${fCluster}:${h.explorerId}`;
      if (seenHuddlePair.has(pairKey)) continue;

      if (!h.isFree && h.payerIdentifier) {
        const normPayer = h.payerIdentifier.trim().toLowerCase();
        let payerSet = seenPaidPayerPerExplorer.get(h.explorerId);
        if (!payerSet) {
          payerSet = new Set();
          seenPaidPayerPerExplorer.set(h.explorerId, payerSet);
        }
        if (payerSet.has(normPayer)) continue;
        payerSet.add(normPayer);
      }

      seenHuddlePair.add(pairKey);
      const res = ensureExplorerResult(h.explorerId);
      res.countedHuddles += 1;
      if (!h.isFree) {
        res.countedPaidHuddles += 1;
      }
    }

    // 5. Review anti-spam & 20% Helped gate + Rating calculation (Items 13 & 14)
    const helpedInteractionIds = new Set(
      activeTaps.filter((t) => t.interactionId).map((t) => String(t.interactionId))
    );

    const interactionsByExplorer = new Map<string, CountingInteractionInput[]>();
    for (const it of input.interactions) {
      const list = interactionsByExplorer.get(it.explorerId) || [];
      list.push(it);
      interactionsByExplorer.set(it.explorerId, list);
    }

    const completedHuddlesByExplorer = new Map<string, CountingHuddleInput[]>();
    for (const h of completedHuddles) {
      const list = completedHuddlesByExplorer.get(h.explorerId) || [];
      list.push(h);
      completedHuddlesByExplorer.set(h.explorerId, list);
    }

    const allExplorerIds = new Set<string>([
      ...byExplorer.keys(),
      ...interactionsByExplorer.keys(),
      ...completedHuddlesByExplorer.keys(),
    ]);

    const sevenDaysMs = GRADE_ANTI_CHEAT_RULES.recentReviewsHelpedMinAgeDays * DAY_MS;

    for (const explorerId of allExplorerIds) {
      const res = ensureExplorerResult(explorerId);
      const expInteractions = (interactionsByExplorer.get(explorerId) || [])
        .slice()
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

      // Item 14a: Filter Spark reviews by unique normalized text and max 5 reviews per IST day
      const seenTexts = new Set<string>();
      const dailyReviewCount = new Map<string, number>();
      const validSparkReviews: CountingInteractionInput[] = [];

      for (const it of expInteractions) {
        const normText = normalizeReviewText(it.content);
        if (normText.length > 0) {
          if (seenTexts.has(normText)) continue; // Identical text never counts
        }
        const dayKey = toIstDayKey(it.createdAt);
        const dayUsed = dailyReviewCount.get(dayKey) || 0;
        if (dayUsed >= GRADE_ANTI_CHEAT_RULES.explorerMaxReviewsPerDay) {
          continue; // Max 5 reviews per day
        }
        if (normText.length > 0) seenTexts.add(normText);
        dailyReviewCount.set(dayKey, dayUsed + 1);
        validSparkReviews.push(it);
      }
      res.recentReviewsCount = validSparkReviews.length;

      // Item 14b: At least 20% of the last 40 reviews aged >= 7 days must be marked Helped
      const agedReviews = validSparkReviews
        .filter((it) => now.getTime() - new Date(it.createdAt).getTime() >= sevenDaysMs)
        .slice(-GRADE_ANTI_CHEAT_RULES.recentReviewsHelpedSampleSize);
      const helpedAgedCount = agedReviews.filter((it) => helpedInteractionIds.has(it.id)).length;
      res.recent7dOldSampleCount = agedReviews.length;
      res.recent7dOldHelpedCount = helpedAgedCount;
      res.helpedRatioPassed = agedReviews.length === 0 || helpedAgedCount * 5 >= agedReviews.length;

      // Item 13: Combine rated Spark reviews + rated COMPLETED Huddles from trusted founders
      // Latest rating per trusted founder cluster, newest 30 overall, (17.5 + sum) / (5 + count) cut to 2 decimals
      const combinedRated: Array<{ fCluster: string; rating: number; ts: number }> = [];
      for (const it of validSparkReviews) {
        if (it.rating === null || it.rating === undefined) continue; // Remove silence=3.0
        const rNum = Number(it.rating);
        if (!Number.isFinite(rNum) || rNum < 1 || rNum > 5) continue;
        const fCluster = uf.find(it.founderId);
        if (!trustedClusters.has(fCluster)) continue;
        combinedRated.push({ fCluster, rating: rNum, ts: new Date(it.createdAt).getTime() });
      }
      for (const h of completedHuddlesByExplorer.get(explorerId) || []) {
        if (h.reviewRating === null || h.reviewRating === undefined) continue;
        const rNum = Number(h.reviewRating);
        if (!Number.isFinite(rNum) || rNum < 1 || rNum > 5) continue;
        const fCluster = uf.find(h.founderId);
        if (!trustedClusters.has(fCluster)) continue;
        combinedRated.push({ fCluster, rating: rNum, ts: new Date(h.completedAt || h.createdAt).getTime() });
      }

      // Keep latest rating from each trusted founder cluster
      const latestByCluster = new Map<string, { rating: number; ts: number }>();
      for (const entry of combinedRated) {
        const prev = latestByCluster.get(entry.fCluster);
        if (!prev || entry.ts >= prev.ts) {
          latestByCluster.set(entry.fCluster, { rating: entry.rating, ts: entry.ts });
        }
      }

      const newest30 = Array.from(latestByCluster.values())
        .sort((a, b) => b.ts - a.ts)
        .slice(0, GRADE_ANTI_CHEAT_RULES.ratingWindowSize);

      const sum = newest30.reduce((acc, item) => acc + item.rating, 0);
      const count = newest30.length;
      const raw = (GRADE_ANTI_CHEAT_RULES.ratingPriorNumerator + sum) / (GRADE_ANTI_CHEAT_RULES.ratingPriorDenominator + count);
      const cut = Math.floor(raw * 100) / 100;

      res.ratingCount = count;
      res.ratingSum = sum;
      res.rating = cut;
    }

    return { trustedClusters, trustedFounders, byExplorer };
  }

  /**
   * Loads all relevant tables from Supabase and executes Stage 2 evaluation at `now`.
   */
  public static async loadAndEvaluateFromDb(now: Date = new Date()): Promise<GradeCountingEvaluation> {
    const [
      { data: trustRows },
      { data: sparksRows },
      { data: explorerRows },
      { data: tapRows },
      { data: huddleRows },
      { data: interactionRows },
    ] = await Promise.all([
      supabase.from('founder_trust').select('*'),
      supabase.from('sparks').select('id, founder_id'),
      supabase.from('explorer_profiles').select('id, user_id, linkedin_profile_url'),
      supabase.from('helped_taps').select('id, interaction_id, founder_id, explorer_id, change_note, created_at, undone_at'),
      supabase
        .from('direct_requests')
        .select('id, explorer_id, founder_id, state, is_free, payer_identifier, review_rating, created_at, resolved_at, note_submitted_at')
        .eq('kind', 'HUDDLE'),
      supabase.from('interactions').select('id, explorer_id, founder_id, content, founder_rating, created_at'),
    ]);

    const sparksCountByFounder = new Map<string, number>();
    const founderIds = new Set<string>();
    for (const s of (sparksRows || []) as any[]) {
      founderIds.add(s.founder_id);
      sparksCountByFounder.set(s.founder_id, (sparksCountByFounder.get(s.founder_id) || 0) + 1);
    }
    for (const tr of (trustRows || []) as any[]) founderIds.add(tr.founder_id);
    for (const t of (tapRows || []) as any[]) founderIds.add(t.founder_id);

    const trustByFounder = new Map<string, any>();
    for (const tr of (trustRows || []) as any[]) trustByFounder.set(tr.founder_id, tr);

    const accountCreatedMap = new Map<string, string>();
    await Promise.all(
      Array.from(founderIds).map(async (fid) => {
        try {
          const { data } = await supabase.auth.admin.getUserById(fid);
          if (data?.user?.created_at) {
            accountCreatedMap.set(fid, data.user.created_at);
          }
        } catch {
          // ignore
        }
      })
    );

    const founders: CountingFounderInput[] = Array.from(founderIds).map((fid) => {
      const tr = trustByFounder.get(fid);
      return {
        founderId: fid,
        accountCreatedAt: accountCreatedMap.get(fid) || now.toISOString(),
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
      explorers: (explorerRows || []).map((e: any) => ({
        explorerId: e.id,
        userId: e.user_id,
        linkedinProfileUrl: e.linkedin_profile_url,
      })),
      taps: (tapRows || []).map((t: any) => ({
        id: t.id,
        interactionId: t.interaction_id,
        founderId: t.founder_id,
        explorerId: t.explorer_id,
        changeNote: t.change_note,
        createdAt: t.created_at,
        undoneAt: t.undone_at,
      })),
      huddles: (huddleRows || []).map((h: any) => ({
        id: h.id,
        explorerId: h.explorer_id,
        founderId: h.founder_id,
        state: h.state,
        isFree: Boolean(h.is_free),
        payerIdentifier: h.payer_identifier || null,
        reviewRating: h.review_rating,
        createdAt: h.created_at,
        completedAt: h.resolved_at || h.note_submitted_at || h.created_at,
      })),
      interactions: (interactionRows || []).map((i: any) => ({
        id: i.id,
        explorerId: i.explorer_id,
        founderId: i.founder_id,
        content: i.content || '',
        rating: i.founder_rating,
        createdAt: i.created_at,
      })),
    });
  }
}
