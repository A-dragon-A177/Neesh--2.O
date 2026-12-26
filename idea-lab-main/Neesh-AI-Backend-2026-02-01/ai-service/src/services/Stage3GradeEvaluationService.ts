import { supabase } from '../config/supabase';
import {
  ExplorerGrade,
  GRADE_ANTI_CHEAT_RULES,
  GRADE_LADDER,
  SENIOR_LANE_RULES,
  isProGradeEnabled,
  isSeniorLaneEnabled,
} from '../constants/gradeRules';
import {
  CountingHelpedTapInput,
  EvaluatedRatingEntry,
  ExplorerCountResult,
  GradeCountingService,
  fetchAllPages,
} from './GradeCountingService';
import { NotificationService } from './NotificationService';
import { HolidayPauseRecord, StreakEvaluationResult, StreakService } from './StreakService';

const NEXT_GRADE: Partial<Record<ExplorerGrade, ExplorerGrade>> = {
  NEW: 'SCOUT',
  SCOUT: 'SEED',
  SEED: 'RISING',
  RISING: 'PRO',
};

const PREV_GRADE: Partial<Record<ExplorerGrade, ExplorerGrade>> = {
  PRO: 'RISING',
  RISING: 'SEED',
  SEED: 'SCOUT',
  SCOUT: 'NEW',
};

const DAY_MS = 24 * 60 * 60 * 1000;
const REJECT_COOLDOWN_DAYS = 14;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SampleSignatureRef {
  tapId: string;
  changeNote: string;
  createdAt: string;
}

export interface ExplorerProfileForStage3 {
  explorerId: string;
  userId: string;
  email?: string | null;
  currentGrade: string;
  createdAt: Date;
  linkedinVerified: boolean;
}

export interface SeniorLaneRow {
  id: string;
  explorer_id: string;
  role: string;
  company: string;
  linkedin_checked_at: string;
  work_email_checked_at: string;
  granted_by?: string | null;
  granted_at: string;
  used_at?: string | null;
}

export interface ExplorerGradeStateRow {
  explorer_id: string;
  warning_started_at: string | null;
  day1_warned_at: string | null;
  day7_warned_at: string | null;
  day14_queued_at: string | null;
  paid_blocked: boolean;
  email_retry_needed?: boolean;
  last_email_error?: string | null;
  last_demoted_at: string | null;
  demoted_from_grade: string | null;
  warning_recovered_at: string | null;
}

export interface GradeReviewQueueRow {
  id?: string;
  explorer_id: string;
  review_type: 'PROMOTION' | 'SENIOR_LANE_PROMOTION' | 'DEMOTION';
  current_grade: string;
  target_grade: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  metrics_snapshot: Record<string, any>;
  sample_signatures: SampleSignatureRef[];
  decided_at?: string | null;
}

export interface Stage3EvaluationSnapshot {
  explorers: ExplorerProfileForStage3[];
  counting: Map<string, ExplorerCountResult>;
  trustedRatingsByExplorer: Map<string, Array<{ fCluster?: string; founderId: string; rating: number; createdAt: Date }>>;
  sampleSignaturesByExplorer: Map<string, SampleSignatureRef[]>;
  streakByExplorer: Map<string, StreakEvaluationResult>;
  seniorLaneByExplorer: Map<string, SeniorLaneRow>;
  approvedFoundersCount: number;
  gradeStates: Map<string, ExplorerGradeStateRow>;
  pendingQueue: GradeReviewQueueRow[];
  rejectedHistory?: GradeReviewQueueRow[];
  pendingThreatExplorerIds?: Set<string>;
  sendEmail: (
    type: string,
    to: string,
    now: Date,
    payload?: Record<string, any>
  ) => Promise<boolean | { success: boolean } | void>;
  persistState?: (state: ExplorerGradeStateRow) => Promise<void>;
  enqueueRow?: (row: GradeReviewQueueRow) => Promise<void>;
  cancelQueueRow?: (queueId: string, reason: string) => Promise<void>;
  dismissPendingDemotionQueue?: (explorerId: string) => Promise<void>;
}

function pickUpTo5Random<T>(items: T[]): T[] {
  if (items.length <= 5) return [...items];
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, 5);
}

function didSendSucceed(res: boolean | { success: boolean } | void): boolean {
  if (typeof res === 'boolean') return res;
  if (res && typeof res === 'object' && 'success' in res) return Boolean(res.success);
  return true;
}

function deduplicateRatingsForDemotion(
  raw: Array<{ fCluster?: string; founderId: string; rating: number; createdAt: Date }>
): Array<{ fCluster: string; founderId: string; rating: number; createdAt: Date }> {
  const latestByCluster = new Map<string, { fCluster: string; founderId: string; rating: number; createdAt: Date }>();
  for (const r of raw) {
    const cluster = r.fCluster || r.founderId;
    const prev = latestByCluster.get(cluster);
    if (!prev || r.createdAt.getTime() >= prev.createdAt.getTime()) {
      latestByCluster.set(cluster, {
        fCluster: cluster,
        founderId: r.founderId,
        rating: r.rating,
        createdAt: r.createdAt,
      });
    }
  }
  return Array.from(latestByCluster.values())
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, GRADE_ANTI_CHEAT_RULES.ratingWindowSize);
}

export class GradeApprovalError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class Stage3GradeEvaluationService {
  /**
   * Evaluates what promotion (normal, senior lane, or win-back) an Explorer currently qualifies for.
   */
  public static computeEligiblePromotion(params: {
    exp: ExplorerProfileForStage3;
    counts: ExplorerCountResult;
    ratingsNewest30: Array<{ fCluster: string; founderId: string; rating: number; createdAt: Date }>;
    streak: StreakEvaluationResult;
    sl?: SeniorLaneRow;
    state: ExplorerGradeStateRow;
    approvedFoundersCount: number;
    hasPendingThreat: boolean;
    now: Date;
  }): { reviewType: 'PROMOTION' | 'SENIOR_LANE_PROMOTION'; targetGrade: ExplorerGrade; isWinBack: boolean } | null {
    const {
      exp,
      counts,
      ratingsNewest30,
      streak,
      sl,
      state,
      approvedFoundersCount,
      hasPendingThreat,
      now,
    } = params;

    if (exp.currentGrade === 'SUSPENDED' || exp.currentGrade === 'DELETED') return null;
    if (!(exp.currentGrade in GRADE_LADDER)) return null;
    if (hasPendingThreat) return null; // D11: No promotions while pending threat report exists

    const grade = exp.currentGrade as ExplorerGrade;
    const normalTarget = NEXT_GRADE[grade];
    if (!normalTarget) return null;

    const daysSinceJoined = Math.floor((now.getTime() - exp.createdAt.getTime()) / DAY_MS);
    const proAllowed = isProGradeEnabled() && approvedFoundersCount >= 100;

    const isWinBack = Boolean(
      state.demoted_from_grade &&
        state.last_demoted_at &&
        state.demoted_from_grade === normalTarget
    );

    const eligibleSeniorLane =
      Boolean(sl && !sl.used_at && isSeniorLaneEnabled()) &&
      (grade === 'NEW' || grade === 'SCOUT') &&
      !isWinBack;

    if (eligibleSeniorLane) {
      const meetsSeniorBars =
        counts.countedSignatures >= SENIOR_LANE_RULES.founders &&
        counts.countedHuddles >= SENIOR_LANE_RULES.huddles &&
        counts.rating >= SENIOR_LANE_RULES.minRating &&
        daysSinceJoined >= SENIOR_LANE_RULES.days &&
        streak.maxStreakInLast30Days >= SENIOR_LANE_RULES.streak &&
        counts.helpedRatioPassed;

      if (meetsSeniorBars) {
        return {
          reviewType: 'SENIOR_LANE_PROMOTION',
          targetGrade: SENIOR_LANE_RULES.targetGrade,
          isWinBack: false,
        };
      }
    }

    if (normalTarget === 'PRO' && !proAllowed) return null;

    const bar = GRADE_LADDER[normalTarget];
    if (isWinBack) {
      const daysSinceDemoted = Math.floor(
        (now.getTime() - new Date(state.last_demoted_at!).getTime()) / DAY_MS
      );
      const newRatingsFounders = new Set(
        ratingsNewest30
          .filter((r) => r.createdAt.getTime() >= new Date(state.last_demoted_at!).getTime())
          .map((r) => r.fCluster)
      );
      const meetsWinBack =
        daysSinceDemoted >= GRADE_ANTI_CHEAT_RULES.winBackWaitDays &&
        newRatingsFounders.size >= GRADE_ANTI_CHEAT_RULES.winBackMinNewRatings &&
        counts.rating >= (bar.minRating ?? 0) &&
        streak.currentStreak >= bar.streak &&
        counts.countedSignatures >= bar.founders &&
        counts.countedHuddles >= bar.huddles &&
        counts.countedPaidHuddles >= bar.paidHuddles;
      return meetsWinBack
        ? { reviewType: 'PROMOTION', targetGrade: normalTarget, isWinBack: true }
        : null;
    }

    const meetsNormalBars =
      counts.countedSignatures >= bar.founders &&
      counts.countedHuddles >= bar.huddles &&
      counts.countedPaidHuddles >= bar.paidHuddles &&
      (bar.minRating === null || counts.rating >= bar.minRating) &&
      daysSinceJoined >= bar.days &&
      streak.maxStreakInLast30Days >= bar.streak &&
      (normalTarget === 'SCOUT' ? true : counts.helpedRatioPassed);

    return meetsNormalBars
      ? { reviewType: 'PROMOTION', targetGrade: normalTarget, isWinBack: false }
      : null;
  }

  /**
   * Core idempotent evaluation logic parameterized with fixed dates and preloaded data.
   * NEVER alters explorer_profiles.pioneer_grade directly (admin approval always required).
   */
  public static async evaluateAndProcess(
    snapshot: Stage3EvaluationSnapshot,
    now: Date = new Date()
  ): Promise<{
    queuedPromotions: number;
    queuedDemotions: number;
    cancelledPromotions: number;
    day1Warnings: number;
    day7Warnings: number;
    clearedWarnings: number;
  }> {
    let queuedPromotions = 0;
    let queuedDemotions = 0;
    let cancelledPromotions = 0;
    let day1Warnings = 0;
    let day7Warnings = 0;
    let clearedWarnings = 0;

    const rejectedHistory = snapshot.rejectedHistory || [];
    const pendingThreatExplorerIds = snapshot.pendingThreatExplorerIds || new Set<string>();

    const isRejectedWithinCooldown = (
      explorerId: string,
      reviewType: GradeReviewQueueRow['review_type'],
      targetGrade: string
    ) => {
      return rejectedHistory.some((r) => {
        if (
          r.status !== 'REJECTED' ||
          r.explorer_id !== explorerId ||
          r.review_type !== reviewType ||
          r.target_grade !== targetGrade ||
          !r.decided_at
        ) {
          return false;
        }
        return now.getTime() - new Date(r.decided_at).getTime() < REJECT_COOLDOWN_DAYS * DAY_MS;
      });
    };

    const persistState = async (state: ExplorerGradeStateRow) => {
      snapshot.gradeStates.set(state.explorer_id, state);
      if (snapshot.persistState) {
        await snapshot.persistState(state);
      }
    };

    const cancelRow = async (qRow: GradeReviewQueueRow, reason: string) => {
      qRow.status = 'CANCELLED';
      if (qRow.id && snapshot.cancelQueueRow) {
        await snapshot.cancelQueueRow(qRow.id, reason);
      }
      cancelledPromotions += 1;
    };

    const cancelAllPendingPromotionsFor = async (explorerId: string, reason: string) => {
      for (const qRow of snapshot.pendingQueue) {
        if (
          qRow.explorer_id === explorerId &&
          qRow.status === 'PENDING' &&
          (qRow.review_type === 'PROMOTION' || qRow.review_type === 'SENIOR_LANE_PROMOTION')
        ) {
          await cancelRow(qRow, reason);
        }
      }
    };

    const enqueue = async (row: GradeReviewQueueRow) => {
      if (isRejectedWithinCooldown(row.explorer_id, row.review_type, row.target_grade)) {
        return false;
      }
      const exists = snapshot.pendingQueue.some(
        (q) =>
          q.status === 'PENDING' &&
          q.explorer_id === row.explorer_id &&
          q.review_type === row.review_type &&
          q.target_grade === row.target_grade
      );
      if (exists) return false;
      snapshot.pendingQueue.push(row);
      if (snapshot.enqueueRow) {
        await snapshot.enqueueRow(row);
      }
      return true;
    };

    for (const exp of snapshot.explorers) {
      if (exp.currentGrade === 'SUSPENDED' || exp.currentGrade === 'DELETED') {
        await cancelAllPendingPromotionsFor(exp.explorerId, `Account is ${exp.currentGrade}`);
        continue;
      }
      if (!(exp.currentGrade in GRADE_LADDER)) continue;

      const grade = exp.currentGrade as ExplorerGrade;
      const counts = snapshot.counting.get(exp.explorerId) || {
        explorerId: exp.explorerId,
        publicTapsCount: 0,
        countedSignatures: 0,
        countedHuddles: 0,
        countedPaidHuddles: 0,
        rating: 3.5,
        ratingCount: 0,
        ratingSum: 0,
        helpedRatioPassed: false,
        recent7dOldSampleCount: 0,
        recent7dOldHelpedCount: 0,
        recentReviewsCount: 0,
      };
      const streak = snapshot.streakByExplorer.get(exp.explorerId) || {
        currentStreak: 0,
        maxStreakInLast30Days: 0,
        forgivenMissesLast30Days: 0,
        brokenOnDay: null,
      };
      const daysSinceJoined = Math.floor((now.getTime() - exp.createdAt.getTime()) / DAY_MS);
      const state: ExplorerGradeStateRow = snapshot.gradeStates.get(exp.explorerId) || {
        explorer_id: exp.explorerId,
        warning_started_at: null,
        day1_warned_at: null,
        day7_warned_at: null,
        day14_queued_at: null,
        paid_blocked: false,
        email_retry_needed: false,
        last_email_error: null,
        last_demoted_at: null,
        demoted_from_grade: null,
        warning_recovered_at: null,
      };

      // ── 1. DEMOTION / WARNING CHECK (Items 20, D6, D9) ───────────────
      const demotionLine = GRADE_LADDER[grade].demotionLine;
      const ratingsNewest30 = deduplicateRatingsForDemotion(
        snapshot.trustedRatingsByExplorer.get(exp.explorerId) || []
      );
      const lowRatingFounders = new Set(
        ratingsNewest30
          .filter((r) => r.rating <= GRADE_ANTI_CHEAT_RULES.demotionLowRatingThreshold)
          .map((r) => r.fCluster)
      );

      const cooldownElapsed =
        !state.last_demoted_at ||
        now.getTime() - new Date(state.last_demoted_at).getTime() >=
          GRADE_ANTI_CHEAT_RULES.demotionCooldownDays * DAY_MS;

      const inDemotionBreach =
        demotionLine !== null &&
        counts.ratingCount >= GRADE_ANTI_CHEAT_RULES.demotionMinRealRatings &&
        lowRatingFounders.size >= GRADE_ANTI_CHEAT_RULES.demotionMinLowRatingFounders &&
        counts.rating < demotionLine &&
        cooldownElapsed;

      if (inDemotionBreach) {
        // D3: Cancel any open promotion request when warning starts
        await cancelAllPendingPromotionsFor(exp.explorerId, 'Explorer entered rating warning');

        const startedAt = state.warning_started_at ? new Date(state.warning_started_at) : now;

        let updatedState: ExplorerGradeStateRow = {
          ...state,
          warning_started_at: startedAt.toISOString(),
          paid_blocked: true,
        };
        let dirty = !state.warning_started_at || !state.paid_blocked;

        // E1: The 14-day clock starts when Day 1 email is truly delivered.
        // If Day 1 has not yet been delivered, anchor review date at `now + 14 days`;
        // once delivered, reuse `day1_warned_at + 14 days` so both Day 1 & Day 7 emails match.
        const clockAnchor = updatedState.day1_warned_at ? new Date(updatedState.day1_warned_at) : now;
        const demotionReviewDate = StreakService.toIstDayKey(
          new Date(clockAnchor.getTime() + GRADE_ANTI_CHEAT_RULES.demotionQueueDay * DAY_MS)
        );

        const dispatchWarningEmail = async (emailType: 'DEMOTION_WARNING_DAY1' | 'DEMOTION_WARNING_DAY7'): Promise<boolean> => {
          if (!exp.email || !exp.email.trim()) {
            updatedState.email_retry_needed = true;
            updatedState.last_email_error = `Missing email for ${emailType}`;
            dirty = true;
            return false;
          }
          try {
            const res = await snapshot.sendEmail(emailType, exp.email, now, {
              explorerId: exp.explorerId,
              grade,
              rating: counts.rating,
              demotionLine,
              barRating: GRADE_LADDER[grade].minRating,
              demotionReviewDate,
            });
            const ok = didSendSucceed(res);
            if (!ok) {
              updatedState.email_retry_needed = true;
              updatedState.last_email_error = `Failed delivering ${emailType}`;
              dirty = true;
              return false;
            }
            if (exp.userId) {
              const { InAppNotificationService } = await import('./InAppNotificationService');
              await InAppNotificationService.notify({
                userId: exp.userId,
                kind: emailType,
                title: `Rating warning for ${grade}`,
                body: `Rating is ${counts.rating} (needs ${GRADE_LADDER[grade].minRating} by ${demotionReviewDate}).`,
                link: '/dashboard/explorer',
                dedupKey: `warn_${emailType}_${exp.explorerId}_${demotionReviewDate}`,
              }).catch(() => {});
            }
            updatedState.email_retry_needed = false;
            updatedState.last_email_error = null;
            dirty = true;
            return true;
          } catch (err: any) {
            updatedState.email_retry_needed = true;
            updatedState.last_email_error = err?.message || `Error delivering ${emailType}`;
            dirty = true;
            return false;
          }
        };

        // Day 1 warning: mark warned ONLY after real email succeeds; retry next day on failure
        if (!updatedState.day1_warned_at) {
          const sent = await dispatchWarningEmail('DEMOTION_WARNING_DAY1');
          if (sent) {
            updatedState.day1_warned_at = now.toISOString();
            day1Warnings += 1;
          }
        } else {
          const daysSinceDay1Delivered = Math.floor(
            (now.getTime() - new Date(updatedState.day1_warned_at).getTime()) / DAY_MS
          );
          if (
            daysSinceDay1Delivered >= GRADE_ANTI_CHEAT_RULES.demotionNoticeDay2 &&
            !updatedState.day7_warned_at
          ) {
            // Day 7 goes out 7+ days after Day 1 delivery with the exact same review date
            const sent = await dispatchWarningEmail('DEMOTION_WARNING_DAY7');
            if (sent) {
              updatedState.day7_warned_at = now.toISOString();
              day7Warnings += 1;
            }
          }
        }

        // E1: Demotion queued only 14+ days after Day 1 email AND 7+ days after Day 7 email
        const daysSinceDay1Delivered = updatedState.day1_warned_at
          ? Math.floor((now.getTime() - new Date(updatedState.day1_warned_at).getTime()) / DAY_MS)
          : -1;
        const daysSinceDay7Delivered = updatedState.day7_warned_at
          ? Math.floor((now.getTime() - new Date(updatedState.day7_warned_at).getTime()) / DAY_MS)
          : -1;

        if (
          daysSinceDay1Delivered >= GRADE_ANTI_CHEAT_RULES.demotionQueueDay &&
          daysSinceDay7Delivered >= GRADE_ANTI_CHEAT_RULES.demotionNoticeDay2
        ) {
          const targetDemote = PREV_GRADE[grade];
          if (targetDemote) {
            if (!updatedState.day14_queued_at) {
              updatedState.day14_queued_at = now.toISOString();
              dirty = true;
            }
            const inserted = await enqueue({
              explorer_id: exp.explorerId,
              review_type: 'DEMOTION',
              current_grade: grade,
              target_grade: targetDemote,
              status: 'PENDING',
              metrics_snapshot: {
                countedSignatures: counts.countedSignatures,
                countedHuddles: counts.countedHuddles,
                rating: counts.rating,
                ratingCount: counts.ratingCount,
                lowRatingFounders: lowRatingFounders.size,
                demotionLine,
                daysSinceJoined,
                currentStreak: streak.currentStreak,
                maxStreakInLast30Days: streak.maxStreakInLast30Days,
                warningStartedAt: updatedState.warning_started_at,
                day1WarnedAt: updatedState.day1_warned_at,
                day7WarnedAt: updatedState.day7_warned_at,
                demotionReviewDate,
                elapsedDays: daysSinceDay1Delivered,
              },
              sample_signatures: [],
            });
            if (inserted) queuedDemotions += 1;
          }
        }

        if (dirty) {
          await persistState(updatedState);
        }
        continue;
      } else if (state.warning_started_at || state.paid_blocked || state.email_retry_needed) {
        await persistState({
          ...state,
          warning_started_at: null,
          day1_warned_at: null,
          day7_warned_at: null,
          day14_queued_at: null,
          paid_blocked: false,
          email_retry_needed: false,
          last_email_error: null,
          warning_recovered_at: now.toISOString(),
        });
        if (snapshot.dismissPendingDemotionQueue) {
          await snapshot.dismissPendingDemotionQueue(exp.explorerId);
        }
        clearedWarnings += 1;
      }

      // ── 2. PROMOTION / SENIOR LANE / WIN-BACK CHECK (D3, D8, D11) ────
      const hasPendingThreat = pendingThreatExplorerIds.has(exp.explorerId);
      const sl = snapshot.seniorLaneByExplorer.get(exp.explorerId);

      const eligible = this.computeEligiblePromotion({
        exp,
        counts,
        ratingsNewest30,
        streak,
        sl,
        state,
        approvedFoundersCount: snapshot.approvedFoundersCount,
        hasPendingThreat,
        now,
      });

      // D3: Cancel any stale pending promotion queue entries that no longer match current eligibility
      for (const qRow of snapshot.pendingQueue) {
        if (
          qRow.explorer_id === exp.explorerId &&
          qRow.status === 'PENDING' &&
          (qRow.review_type === 'PROMOTION' || qRow.review_type === 'SENIOR_LANE_PROMOTION')
        ) {
          const matchesEligible =
            eligible &&
            eligible.reviewType === qRow.review_type &&
            eligible.targetGrade === qRow.target_grade &&
            qRow.current_grade === exp.currentGrade;
          if (!matchesEligible) {
            await cancelRow(
              qRow,
              hasPendingThreat
                ? 'Pending threat report opened'
                : 'Explorer no longer qualifies for queued promotion'
            );
          }
        }
      }

      if (!eligible) continue;

      const isWinBack =
        eligible.reviewType === 'PROMOTION' &&
        Boolean(state.demoted_from_grade && state.demoted_from_grade === eligible.targetGrade);

      const inserted = await enqueue({
        explorer_id: exp.explorerId,
        review_type: eligible.reviewType,
        current_grade: grade,
        target_grade: eligible.targetGrade,
        status: 'PENDING',
        metrics_snapshot: {
          countedSignatures: counts.countedSignatures,
          countedHuddles: counts.countedHuddles,
          countedPaidHuddles: counts.countedPaidHuddles,
          rating: counts.rating,
          ratingCount: counts.ratingCount,
          daysSinceJoined,
          currentStreak: streak.currentStreak,
          maxStreakInLast30Days: streak.maxStreakInLast30Days,
          helpedRatioPassed: counts.helpedRatioPassed,
          isWinBack,
          ...(eligible.reviewType === 'SENIOR_LANE_PROMOTION' && sl ? { seniorLaneId: sl.id } : {}),
        },
        sample_signatures: pickUpTo5Random(
          snapshot.sampleSignaturesByExplorer.get(exp.explorerId) || []
        ),
      });
      if (inserted) queuedPromotions += 1;
    }

    return {
      queuedPromotions,
      queuedDemotions,
      cancelledPromotions,
      day1Warnings,
      day7Warnings,
      clearedWarnings,
    };
  }

  private static async loadStage3Context(now: Date = new Date()) {
    const countingEval = await GradeCountingService.loadAndEvaluateFromDb(now);

    const [
      profilesRows,
      activityRows,
      pauseRows,
      seniorLaneRows,
      gradeStateRows,
      queueRows,
      approvedFounderRows,
      tapRows,
      threatRows,
    ] = await Promise.all([
      fetchAllPages<any>(
        (from, to) =>
          supabase
            .from('explorer_profiles')
            .select('id, user_id, pioneer_grade, linkedin_verified, created_at')
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        'explorer_profiles'
      ),
      fetchAllPages<any>(
        (from, to) =>
          supabase
            .from('explorer_activity_days')
            .select('explorer_id, day')
            .order('day', { ascending: true })
            .order('explorer_id', { ascending: true })
            .range(from, to),
        'explorer_activity_days'
      ),
      fetchAllPages<any>(
        (from, to) =>
          supabase
            .from('explorer_holiday_pauses')
            .select('id, explorer_id, start_day, end_day, weekdays_count, year')
            .order('start_day', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        'explorer_holiday_pauses'
      ),
      fetchAllPages<SeniorLaneRow>(
        (from, to) =>
          supabase
            .from('senior_lane')
            .select('*')
            .order('granted_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        'senior_lane'
      ),
      fetchAllPages<ExplorerGradeStateRow>(
        (from, to) =>
          supabase
            .from('explorer_grade_state')
            .select('*')
            .order('explorer_id', { ascending: true })
            .range(from, to),
        'explorer_grade_state'
      ),
      fetchAllPages<any>(
        (from, to) =>
          supabase
            .from('grade_review_queue')
            .select('*')
            .in('status', ['PENDING', 'REJECTED'])
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        'grade_review_queue'
      ),
      fetchAllPages<any>(
        (from, to) =>
          supabase
            .from('founder_trust')
            .select('founder_id')
            .eq('status', 'APPROVED')
            .order('founder_id', { ascending: true })
            .range(from, to),
        'founder_trust(APPROVED)'
      ),
      fetchAllPages<any>(
        (from, to) =>
          supabase
            .from('helped_taps')
            .select('id, explorer_id, change_note, created_at')
            .is('undone_at', null)
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        'helped_taps'
      ),
      fetchAllPages<any>(
        (from, to) =>
          supabase
            .from('rating_threat_reports')
            .select('explorer_id, status')
            .eq('status', 'PENDING')
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        'rating_threat_reports(PENDING)'
      ),
    ]);

    return {
      countingEval,
      profilesRows,
      activityRows,
      pauseRows,
      seniorLaneRows,
      gradeStateRows,
      queueRows,
      approvedFounderRows,
      tapRows,
      threatRows,
    };
  }

  /**
   * Live daily DB evaluation called by PioneerGradeEvaluationJob.
   * Uses GradeCountingService.loadAndEvaluateFromDb exclusively and aborts with zero changes on any error.
   */
  public static async runDailyEvaluation(now: Date = new Date()) {
    const ctx = await this.loadStage3Context(now);
    const {
      countingEval,
      profilesRows,
      activityRows,
      pauseRows,
      seniorLaneRows,
      gradeStateRows,
      queueRows,
      approvedFounderRows,
      tapRows,
      threatRows,
    } = ctx;

    const activityByExp = new Map<string, string[]>();
    for (const r of activityRows) {
      const list = activityByExp.get(r.explorer_id) || [];
      list.push(r.day);
      activityByExp.set(r.explorer_id, list);
    }

    const pausesByExp = new Map<string, HolidayPauseRecord[]>();
    for (const r of pauseRows) {
      const list = pausesByExp.get(r.explorer_id) || [];
      list.push({
        id: r.id,
        startDay: r.start_day,
        endDay: r.end_day,
        weekdaysCount: r.weekdays_count,
        year: r.year,
      });
      pausesByExp.set(r.explorer_id, list);
    }

    const evalDayKey = StreakService.toIstDayKey(now);
    const streakByExplorer = new Map<string, StreakEvaluationResult>();
    const explorers: ExplorerProfileForStage3[] = [];

    for (const p of profilesRows) {
      streakByExplorer.set(
        p.id,
        StreakService.evaluateStreak({
          activityDays: activityByExp.get(p.id) || [],
          holidayPauses: pausesByExp.get(p.id) || [],
          evalDayKey,
          forgiveOpenEvalDay: true,
        })
      );

      let email: string | null = null;
      try {
        const { data: uRes } = await supabase.auth.admin.getUserById(p.user_id);
        email = uRes?.user?.email || null;
      } catch {
        email = null;
      }

      explorers.push({
        explorerId: p.id,
        userId: p.user_id,
        email,
        currentGrade: p.pioneer_grade,
        createdAt: new Date(p.created_at),
        linkedinVerified: Boolean(p.linkedin_verified),
      });
    }

    // D8: Sample Signatures strictly from counted Signatures returned by GradeCountingService
    const countedIdSetByExplorer = new Map<string, Set<string>>();
    for (const [expId, countedTaps] of countingEval.countedTapsByExplorer.entries()) {
      countedIdSetByExplorer.set(expId, new Set(countedTaps.map((t: CountingHelpedTapInput) => t.id)));
    }
    const sampleSignaturesByExplorer = new Map<string, SampleSignatureRef[]>();
    for (const t of tapRows) {
      if (!t.change_note) continue;
      if (!countedIdSetByExplorer.get(t.explorer_id)?.has(t.id)) continue;
      const list = sampleSignaturesByExplorer.get(t.explorer_id) || [];
      list.push({ tapId: t.id, changeNote: t.change_note, createdAt: t.created_at });
      sampleSignaturesByExplorer.set(t.explorer_id, list);
    }

    // D9: Ratings used in demotion checks strictly match GradeCountingService's evaluated ratings
    const trustedRatingsByExplorer = new Map<string, EvaluatedRatingEntry[]>(
      countingEval.evaluatedRatingsByExplorer
    );

    const seniorLaneByExplorer = new Map<string, SeniorLaneRow>();
    for (const sl of seniorLaneRows) seniorLaneByExplorer.set(sl.explorer_id, sl);

    const gradeStates = new Map<string, ExplorerGradeStateRow>();
    for (const gs of gradeStateRows) gradeStates.set(gs.explorer_id, gs);

    const pendingQueue = queueRows.filter((q: any) => q.status === 'PENDING');
    const rejectedHistory = queueRows.filter((q: any) => q.status === 'REJECTED');
    const pendingThreatExplorerIds = new Set<string>(threatRows.map((t: any) => t.explorer_id));

    return this.evaluateAndProcess(
      {
        explorers,
        counting: countingEval.byExplorer,
        trustedRatingsByExplorer,
        sampleSignaturesByExplorer,
        streakByExplorer,
        seniorLaneByExplorer,
        approvedFoundersCount: approvedFounderRows.length,
        gradeStates,
        pendingQueue,
        rejectedHistory,
        pendingThreatExplorerIds,
        async sendEmail(type, to, _now, payload) {
          return NotificationService.send({ type: type as any, recipientEmail: to, data: payload || {} });
        },
        async persistState(st) {
          const { error } = await supabase
            .from('explorer_grade_state')
            .upsert({ ...st, updated_at: new Date().toISOString() }, { onConflict: 'explorer_id' });
          if (error) throw new Error(`Failed saving explorer_grade_state: ${error.message}`);
        },
        async enqueueRow(row) {
          const { error } = await supabase.from('grade_review_queue').insert(row);
          if (error && error.code !== '23505') {
            throw new Error(`Failed enqueueing grade_review_queue: ${error.message}`);
          }
        },
        async cancelQueueRow(queueId, reason) {
          await supabase
            .from('grade_review_queue')
            .update({ status: 'CANCELLED', decision_reason: reason, decided_at: new Date().toISOString() })
            .eq('id', queueId)
            .eq('status', 'PENDING');
        },
        async dismissPendingDemotionQueue(explorerId) {
          await supabase
            .from('grade_review_queue')
            .update({
              status: 'CANCELLED',
              decision_reason: 'Rating recovered above demotion line',
              decided_at: new Date().toISOString(),
            })
            .eq('explorer_id', explorerId)
            .eq('review_type', 'DEMOTION')
            .eq('status', 'PENDING');
        },
      },
      now
    );
  }

  public static async grantSeniorLane(params: {
    explorerId: string;
    role: string;
    company: string;
    linkedinCheckedAt: string;
    workEmailCheckedAt: string;
    adminUserId: string;
  }) {
    if (!params.role?.trim() || !params.company?.trim()) {
      throw new Error('role and company are required');
    }
    if (!params.linkedinCheckedAt || !params.workEmailCheckedAt) {
      throw new Error('Both LinkedIn and work email checks are required before granting senior lane');
    }
    const { data, error } = await supabase
      .from('senior_lane')
      .insert({
        explorer_id: params.explorerId,
        role: params.role.trim(),
        company: params.company.trim(),
        linkedin_checked_at: params.linkedinCheckedAt,
        work_email_checked_at: params.workEmailCheckedAt,
        granted_by: params.adminUserId,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Failed granting senior lane');
    }
    return data;
  }

  public static async listSeniorLaneGrants() {
    const { data, error } = await supabase
      .from('senior_lane')
      .select('*, explorer_profiles(username, display_name, pioneer_grade)')
      .order('granted_at', { ascending: false });
    if (error) throw new Error(error.message);
    return {
      grants: data || [],
      count: (data || []).length,
      maxLifetimeGrants: SENIOR_LANE_RULES.maxLifetimeGrants,
    };
  }

  public static async listWarningEmailAlerts() {
    const { data, error } = await supabase
      .from('explorer_grade_state')
      .select('*, explorer_profiles(username, display_name, pioneer_grade)')
      .eq('email_retry_needed', true)
      .order('updated_at', { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  }

  public static async listPendingQueue() {
    const { data, error } = await supabase
      .from('grade_review_queue')
      .select(`
        id, explorer_id, review_type, current_grade, target_grade, status,
        metrics_snapshot, sample_signatures, created_at,
        explorer_profiles (username, display_name, domain_id, created_at, domains(name))
      `)
      .eq('status', 'PENDING')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true });

    if (error) throw new Error(error.message);
    return data || [];
  }

  /**
   * D2: Approve/reject strictly by grade_review_queue.id (never falls back to explorer_id).
   * Approval re-checks live status & qualification and runs atomically inside approve_grade_review_tx RPC.
   */
  public static async decideQueueItem(
    queueId: string,
    decision: 'APPROVE' | 'REJECT',
    adminUserId: string,
    reason?: string,
    now: Date = new Date()
  ) {
    if (!queueId || !UUID_REGEX.test(queueId)) {
      throw new GradeApprovalError(404, 'QUEUE_ITEM_NOT_FOUND', 'Pending grade review item not found');
    }

    const { data: item, error: qErr } = await supabase
      .from('grade_review_queue')
      .select('*')
      .eq('id', queueId)
      .eq('status', 'PENDING')
      .maybeSingle();

    if (qErr) {
      throw new GradeApprovalError(500, 'DB_ERROR', qErr.message);
    }
    if (!item) {
      throw new GradeApprovalError(404, 'QUEUE_ITEM_NOT_FOUND', 'Pending grade review item not found');
    }

    if (decision === 'REJECT') {
      const cleanReason = (reason || '').trim();
      if (!cleanReason) {
        throw new GradeApprovalError(400, 'REJECT_REASON_REQUIRED', 'A rejection reason is required');
      }
      const { error: updErr, data: updRow } = await supabase
        .from('grade_review_queue')
        .update({
          status: 'REJECTED',
          decided_by: adminUserId,
          decided_at: now.toISOString(),
          decision_reason: cleanReason,
        })
        .eq('id', queueId)
        .eq('status', 'PENDING')
        .select('id')
        .maybeSingle();

      if (updErr) throw new GradeApprovalError(500, 'DB_ERROR', updErr.message);
      if (!updRow) throw new GradeApprovalError(409, 'ALREADY_DECIDED', 'Grade review item was already decided');
      return { success: true, decision: 'REJECTED', queueId: item.id, newGrade: item.current_grade };
    }

    // Re-verify live eligibility before calling the single-transaction approval RPC
    const { data: expRow, error: expErr } = await supabase
      .from('explorer_profiles')
      .select('id, user_id, pioneer_grade, linkedin_verified, created_at')
      .eq('id', item.explorer_id)
      .maybeSingle();

    if (expErr || !expRow) {
      throw new GradeApprovalError(404, 'EXPLORER_NOT_FOUND', 'Explorer profile not found');
    }
    if (expRow.pioneer_grade === 'SUSPENDED' || expRow.pioneer_grade === 'DELETED') {
      throw new GradeApprovalError(409, 'ACCOUNT_INACTIVE', `Cannot approve while account is ${expRow.pioneer_grade}`);
    }
    if (expRow.pioneer_grade !== item.current_grade) {
      throw new GradeApprovalError(
        409,
        'GRADE_MISMATCH',
        `Current grade changed from ${item.current_grade} to ${expRow.pioneer_grade}`
      );
    }

    const countingEval = await GradeCountingService.loadAndEvaluateFromDb(now);
    const counts = countingEval.byExplorer.get(expRow.id) || {
      explorerId: expRow.id,
      publicTapsCount: 0,
      countedSignatures: 0,
      countedHuddles: 0,
      countedPaidHuddles: 0,
      rating: 3.5,
      ratingCount: 0,
      ratingSum: 0,
      helpedRatioPassed: false,
      recent7dOldSampleCount: 0,
      recent7dOldHelpedCount: 0,
      recentReviewsCount: 0,
    };

    if (item.review_type === 'DEMOTION') {
      const line = GRADE_LADDER[expRow.pioneer_grade as ExplorerGrade]?.demotionLine;
      const ratingsNewest30 = deduplicateRatingsForDemotion(
        countingEval.evaluatedRatingsByExplorer.get(expRow.id) || []
      );
      const lowFounders = new Set(
        ratingsNewest30
          .filter((r) => r.rating <= GRADE_ANTI_CHEAT_RULES.demotionLowRatingThreshold)
          .map((r) => r.fCluster)
      );
      const stillDemoteEligible =
        line !== null &&
        line !== undefined &&
        counts.ratingCount >= GRADE_ANTI_CHEAT_RULES.demotionMinRealRatings &&
        lowFounders.size >= GRADE_ANTI_CHEAT_RULES.demotionMinLowRatingFounders &&
        counts.rating < line;
      if (!stillDemoteEligible) {
        throw new GradeApprovalError(409, 'NO_LONGER_QUALIFIES', 'Explorer rating recovered; demotion no longer applies');
      }
    } else {
      const [{ data: pendingThreat }, { data: gs }, { data: sl }, { count: appFoundersCount }, streakSummary] =
        await Promise.all([
          supabase
            .from('rating_threat_reports')
            .select('id')
            .eq('explorer_id', expRow.id)
            .eq('status', 'PENDING')
            .limit(1)
            .maybeSingle(),
          supabase.from('explorer_grade_state').select('*').eq('explorer_id', expRow.id).maybeSingle(),
          supabase.from('senior_lane').select('*').eq('explorer_id', expRow.id).is('used_at', null).maybeSingle(),
          supabase.from('founder_trust').select('founder_id', { count: 'exact', head: true }).eq('status', 'APPROVED'),
          StreakService.getExplorerStreakSummary(expRow.id, now),
        ]);

      if (pendingThreat) {
        throw new GradeApprovalError(409, 'PENDING_THREAT_REPORT', 'Cannot approve promotion while a threat report is pending');
      }

      const eligible = this.computeEligiblePromotion({
        exp: {
          explorerId: expRow.id,
          userId: expRow.user_id,
          currentGrade: expRow.pioneer_grade,
          createdAt: new Date(expRow.created_at),
          linkedinVerified: Boolean(expRow.linkedin_verified),
        },
        counts,
        ratingsNewest30: deduplicateRatingsForDemotion(
          countingEval.evaluatedRatingsByExplorer.get(expRow.id) || []
        ),
        streak: streakSummary,
        sl: sl || undefined,
        state: gs || {
          explorer_id: expRow.id,
          warning_started_at: null,
          day1_warned_at: null,
          day7_warned_at: null,
          day14_queued_at: null,
          paid_blocked: false,
          last_demoted_at: null,
          demoted_from_grade: null,
          warning_recovered_at: null,
        },
        approvedFoundersCount: appFoundersCount || 0,
        hasPendingThreat: false,
        now,
      });

      if (
        !eligible ||
        eligible.reviewType !== item.review_type ||
        eligible.targetGrade !== item.target_grade
      ) {
        throw new GradeApprovalError(409, 'NO_LONGER_QUALIFIES', 'Explorer no longer qualifies for this grade change');
      }
    }

    const target = item.target_grade as ExplorerGrade;
    const bar = GRADE_LADDER[target];
    const maxPrice = Number(bar.maxPricePaise);
    const minPrice = maxPrice > 0 ? 19900 : 0;
    const histReason =
      item.review_type === 'DEMOTION'
        ? `ADMIN_DEMOTION: ${reason || 'Rating below demotion line for 14 days'}`
        : item.review_type === 'SENIOR_LANE_PROMOTION'
          ? `ADMIN_SENIOR_LANE_APPROVAL: ${reason || 'Senior lane criteria met'}`
          : `ADMIN_PROMOTION: ${reason || 'All grade bars met'}`;

    const { data: txData, error: txErr } = await supabase.rpc('approve_grade_review_tx', {
      p_queue_id: item.id,
      p_admin_id: adminUserId,
      p_reason: reason || null,
      p_now: now.toISOString(),
      p_fee_min: minPrice,
      p_fee_max: maxPrice,
      p_hist_reason: histReason,
    });

    if (txErr) {
      const msg = txErr.message || 'Transactional grade approval failed';
      if (
        /ALREADY_DECIDED|ACCOUNT_INACTIVE|GRADE_MISMATCH|PENDING_THREAT_REPORT|SENIOR_LANE_UNAVAILABLE/.test(msg)
      ) {
        throw new GradeApprovalError(409, msg.split(':')[0], msg);
      }
      if (/QUEUE_ITEM_NOT_FOUND|EXPLORER_NOT_FOUND/.test(msg)) {
        throw new GradeApprovalError(404, msg.split(':')[0], msg);
      }
      throw new GradeApprovalError(500, 'TX_FAILED', msg);
    }

    const closedHuddles: Array<{
      huddleId: string;
      founderId: string;
      explorerId: string;
      pricePaise: number;
    }> = Array.isArray((txData as any)?.closedHuddles) ? (txData as any).closedHuddles : [];

    // Notify both parties when a grade drop closes unpaid offers that exceed the new max
    if (closedHuddles.length > 0) {
      const userIds = new Set<string>([expRow.user_id]);
      for (const ch of closedHuddles) {
        if (ch.founderId) userIds.add(ch.founderId);
      }
      const { data: userRows } = await supabase
        .from('users')
        .select('id, email')
        .in('id', Array.from(userIds));
      const emailByUserId = new Map<string, string>();
      for (const u of userRows || []) {
        if (u.email) emailByUserId.set(u.id, u.email);
      }

      for (const ch of closedHuddles) {
        const explorerEmail = emailByUserId.get(expRow.user_id);
        const founderEmail = emailByUserId.get(ch.founderId);
        if (explorerEmail) {
          await NotificationService.send({
            type: 'HUDDLE_OFFER_CLOSED_GRADE_DROP',
            recipientEmail: explorerEmail,
            data: { huddleId: ch.huddleId, pricePaise: ch.pricePaise, newGrade: target },
          }).catch(() => {});
        }
        if (founderEmail) {
          await NotificationService.send({
            type: 'HUDDLE_OFFER_CLOSED_GRADE_DROP',
            recipientEmail: founderEmail,
            data: { huddleId: ch.huddleId, pricePaise: ch.pricePaise, newGrade: target },
          }).catch(() => {});
        }
      }
    }

    // Record reason & email Explorer about grade change (Item 29)
    const { data: expUser } = await supabase
      .from('users')
      .select('email')
      .eq('id', expRow.user_id)
      .maybeSingle();
    if (expRow.user_id) {
      const { InAppNotificationService } = await import('./InAppNotificationService');
      await InAppNotificationService.notify({
        userId: String(expRow.user_id),
        kind: 'GRADE_CHANGED',
        title: `Explorer grade updated to ${target}`,
        body: histReason || `Your grade changed from ${item.current_grade} to ${target}.`,
        link: '/dashboard/explorer',
        dedupKey: `grade_${item.id}_${target}`,
      }).catch(() => {});
    }
    if (expUser?.email) {
      await NotificationService.send({
        userId: String(expRow.user_id),
        type: 'PIONEER_GRADE_UPGRADED',
        recipientEmail: expUser.email,
        data: {
          newGrade: target,
          reason: histReason,
        },
      }).catch(() => {});
    }

    return {
      success: true,
      decision: 'APPROVED',
      queueId: item.id,
      previousGrade: item.current_grade,
      newGrade: target,
      ...(typeof txData === 'object' && txData ? txData : {}),
    };
  }

  public static async reportThreat(params: {
    explorerId: string;
    sourceType: 'INTERACTION' | 'HUDDLE';
    sourceId: string;
    reason: string;
  }) {
    const reason = (params.reason || '').trim();
    if (reason.length < 10) {
      throw new Error('Threat report reason must be at least 10 characters');
    }

    if (params.sourceType === 'INTERACTION') {
      const { data: it } = await supabase
        .from('interactions')
        .select('id, explorer_id, founder_rating')
        .eq('id', params.sourceId)
        .maybeSingle();
      if (!it || it.explorer_id !== params.explorerId) {
        throw new Error('Rating interaction not found for this Explorer');
      }
      if (it.founder_rating === null || it.founder_rating === undefined) {
        throw new Error('Cannot report threat: no rating exists on this interaction yet');
      }
    } else {
      const { data: hr } = await supabase
        .from('huddle_ratings')
        .select('huddle_id, explorer_id, rating')
        .eq('huddle_id', params.sourceId)
        .maybeSingle();
      if (!hr || hr.explorer_id !== params.explorerId || hr.rating === null || hr.rating === undefined) {
        throw new Error('Cannot report threat: no rating exists for this Huddle yet');
      }
    }

    const { data, error } = await supabase
      .from('rating_threat_reports')
      .insert({
        explorer_id: params.explorerId,
        source_type: params.sourceType,
        source_id: params.sourceId,
        reason,
        status: 'PENDING',
      })
      .select('*')
      .single();

    if (error || !data) {
      if (error?.code === '23505') {
        throw new Error('A threat report already exists for this rating');
      }
      throw new Error(error?.message || 'Failed reporting threat');
    }
    return data;
  }

  public static async decideThreat(
    reportId: string,
    decision: 'UPHELD' | 'DISMISSED',
    adminUserId: string,
    note?: string,
    now: Date = new Date()
  ) {
    const { data, error } = await supabase
      .from('rating_threat_reports')
      .update({
        status: decision,
        decided_by: adminUserId,
        decided_at: now.toISOString(),
        decision_note: note || null,
      })
      .eq('id', reportId)
      .eq('status', 'PENDING')
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Pending threat report not found');
    }
    return data;
  }
}
