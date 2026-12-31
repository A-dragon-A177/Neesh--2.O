/**
 * Shared Explorer Ranking Algorithm
 * Ranks Explorers using ONLY real, verified metrics from `explorer_profiles`.
 *
 * Score = ratingScore + huddlesScore + signaturesScore + interactionsScore + gradeBonus
 * - Confidence-weighted rating (Bayesian smoothing with prior C = 3.80, m = 5)
 *   so a single lucky 5.0 review cannot outrank proven high-volume Explorers.
 * - Logarithmic diminishing returns on counts so volume helps without drowning out quality.
 */

export interface RankableExplorer {
  avg_founder_rating?: number | string | null;
  avg_rating?: number | string | null;
  huddles_count?: number | string | null;
  assists_count?: number | string | null;
  verified_interaction_count?: number | string | null;
  interaction_count?: number | string | null;
  pioneer_grade?: string | null;
  username?: string | null;
}

const PRIOR_RATING = 3.8; // Matches SCOUT rating bar in GRADE_LADDER
const PRIOR_WEIGHT = 5;

const GRADE_BONUS: Record<string, number> = {
  NEW: 0,
  SCOUT: 10,
  SEED: 20,
  RISING: 30,
  PRO: 40,
};

function toNonNegNumber(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function extractRankMetrics(ep: RankableExplorer) {
  const avgRating = toNonNegNumber(ep.avg_founder_rating ?? ep.avg_rating);
  const huddles = toNonNegNumber(ep.huddles_count);
  const assists = toNonNegNumber(ep.assists_count);
  const interactions = toNonNegNumber(ep.verified_interaction_count ?? ep.interaction_count);
  const grade = String(ep.pioneer_grade || 'NEW').toUpperCase();
  return { avgRating, huddles, assists, interactions, grade };
}

export function computeExplorerRankScore(ep: RankableExplorer): number {
  const { avgRating, huddles, assists, interactions, grade } = extractRankMetrics(ep);
  const evidenceCount = huddles + assists + interactions;

  const bayesianRating =
    avgRating > 0
      ? (evidenceCount * avgRating + PRIOR_WEIGHT * PRIOR_RATING) / (evidenceCount + PRIOR_WEIGHT)
      : 0;

  const ratingScore = bayesianRating * 20;
  const huddlesScore = 40 * Math.log1p(huddles);
  const signaturesScore = 25 * Math.log1p(assists);
  const interactionsScore = 15 * Math.log1p(interactions);
  const gradeBonus = GRADE_BONUS[grade] ?? 0;

  return Math.round((ratingScore + huddlesScore + signaturesScore + interactionsScore + gradeBonus) * 100) / 100;
}

export function sortExplorersByRank<T extends RankableExplorer>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const scoreDiff = computeExplorerRankScore(b) - computeExplorerRankScore(a);
    if (Math.abs(scoreDiff) > 1e-6) return scoreDiff;

    const ma = extractRankMetrics(a);
    const mb = extractRankMetrics(b);
    if (mb.avgRating !== ma.avgRating) return mb.avgRating - ma.avgRating;
    if (mb.huddles !== ma.huddles) return mb.huddles - ma.huddles;
    if (mb.assists !== ma.assists) return mb.assists - ma.assists;
    if (mb.interactions !== ma.interactions) return mb.interactions - ma.interactions;

    return String(a.username || '').localeCompare(String(b.username || ''));
  });
}
