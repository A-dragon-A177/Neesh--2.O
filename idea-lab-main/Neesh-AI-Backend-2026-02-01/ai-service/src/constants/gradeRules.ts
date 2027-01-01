/**
 * CANONICAL EXPLORER GRADE LADDER & RULES (v3 FINAL)
 * Single source of truth for Stage 1..5 grade bars, fees, ratings, streaks, and demotion thresholds.
 */

export type ExplorerGrade = 'NEW' | 'SCOUT' | 'SEED' | 'RISING' | 'PRO';
export type LegacyHiddenGrade = 'MASTER' | 'ELITE';
export type AccountStatusGrade = 'SUSPENDED' | 'DELETED';
export type PioneerGrade = ExplorerGrade | LegacyHiddenGrade;
export type AllStoredGrade = PioneerGrade | AccountStatusGrade;

export interface GradeBarConfig {
  readonly grade: ExplorerGrade;
  readonly label: string;
  readonly founders: number;
  readonly huddles: number;
  readonly paidHuddles: number;
  readonly minRating: number | null;
  readonly days: number;
  readonly streak: number;
  readonly maxPricePaise: bigint;
  readonly demotionLine: number | null;
  readonly hidden?: boolean;
}

export const GRADE_ORDER: readonly ExplorerGrade[] = ['NEW', 'SCOUT', 'SEED', 'RISING', 'PRO'] as const;
export const CHARGABLE_GRADES: readonly ExplorerGrade[] = ['SEED', 'RISING', 'PRO'] as const;

export function canCharge(grade?: string | null): boolean {
  return grade === 'SEED' || grade === 'RISING' || grade === 'PRO';
}

export function gradeMaxPricePaise(grade?: string | null): bigint {
  if (!canCharge(grade)) return 0n;
  return BigInt(GRADE_LADDER[grade as ExplorerGrade].maxPricePaise);
}

export const GRADE_LADDER: Record<ExplorerGrade, GradeBarConfig> = {
  NEW: {
    grade: 'NEW',
    label: 'New Explorer',
    founders: 0,
    huddles: 0,
    paidHuddles: 0,
    minRating: null,
    days: 0,
    streak: 0,
    maxPricePaise: 0n,
    demotionLine: null,
  },
  SCOUT: {
    grade: 'SCOUT',
    label: 'Scout',
    founders: 5,
    huddles: 2,
    paidHuddles: 0,
    minRating: 3.8,
    days: 14,
    streak: 7,
    maxPricePaise: 0n,
    demotionLine: 3.6,
  },
  SEED: {
    grade: 'SEED',
    label: 'Seed',
    founders: 16,
    huddles: 5,
    paidHuddles: 0,
    minRating: 4.1,
    days: 30,
    streak: 15,
    maxPricePaise: 39900n,
    demotionLine: 3.9,
  },
  RISING: {
    grade: 'RISING',
    label: 'Rising',
    founders: 36,
    huddles: 11,
    paidHuddles: 0,
    minRating: 4.15,
    days: 90,
    streak: 22,
    maxPricePaise: 79900n,
    demotionLine: 3.95,
  },
  PRO: {
    grade: 'PRO',
    label: 'Pro',
    founders: 65,
    huddles: 20,
    paidHuddles: 8,
    minRating: 4.25,
    days: 150,
    streak: 27,
    maxPricePaise: 199900n,
    demotionLine: 4.05,
  },
} as const;

export const SENIOR_LANE_RULES = {
  targetGrade: 'SEED' as ExplorerGrade,
  founders: 5,
  huddles: 2,
  paidHuddles: 0,
  minRating: 4.0,
  rating: 4.0,
  days: 14,
  streak: 7,
  maxPricePaise: 39900n,
  maxLifetimeGrants: 15,
} as const;

export const HIDDEN_GRADES: readonly LegacyHiddenGrade[] = ['MASTER', 'ELITE'] as const;

export function isProGradeEnabled(): boolean {
  return process.env.PRO_GRADE_ENABLED === 'true';
}

export function isSeniorLaneEnabled(): boolean {
  return process.env.SENIOR_LANE_ENABLED !== 'false';
}

export const GRADE_ANTI_CHEAT_RULES = {
  trustedFounderMinAccountDays: 14,
  trustedFounderMinSparks: 1,
  trustedFounderMinDifferentExplorersSigned: 3,
  founderSignatureRollingWindowDays: 30,
  founderMaxSignaturesIn30Days: 10,
  explorerMaxSignaturesPerDay: 3,
  explorerMaxReviewsPerDay: 5,
  recentReviewsHelpedSampleSize: 40,
  recentReviewsHelpedMinAgeDays: 7,
  recentReviewsMinHelpedRatio: 0.2,
  ratingPriorNumerator: 17.5,
  ratingPriorDenominator: 5,
  ratingWindowSize: 30,
  streakForgivenMissesPer30Days: 4,
  streakHolidayPausesPerYear: 2,
  streakMaxHolidayWeekdaysEach: 10,
  streakLookbackDaysForPromotion: 30,
  demotionMinRealRatings: 10,
  demotionMinLowRatingFounders: 3,
  demotionLowRatingThreshold: 3,
  demotionNoticeDay2: 7,
  demotionQueueDay: 14,
  demotionCooldownDays: 30,
  winBackWaitDays: 14,
  winBackMinNewRatings: 5,
  payoutChangePauseDays: 14,
  complaintPauseCount: 2,
  complaintWindowDays: 180,
  complaintPauseDays: 30,
  appealWindowDays: 14,
} as const;
