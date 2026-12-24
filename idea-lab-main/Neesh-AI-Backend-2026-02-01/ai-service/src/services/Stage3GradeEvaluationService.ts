import { supabase } from '../config/supabase';
import {
  ExplorerGrade,
  GRADE_ANTI_CHEAT_RULES,
  GRADE_LADDER,
  SENIOR_LANE_RULES,
  isProGradeEnabled,
  isSeniorLaneEnabled,
} from '../constants/gradeRules';
import { ExplorerCountResult, GradeCountingService, fetchAllPages } from './GradeCountingService';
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
}

export interface Stage3EvaluationSnapshot {
  explorers: ExplorerProfileForStage3[];
  counting: Map<string, ExplorerCountResult>;
  trustedRatingsByExplorer: Map<string, Array<{ founderId: string; rating: number; createdAt: Date }>>;
  sampleSignaturesByExplorer: Map<string, SampleSignatureRef[]>;
  streakByExplorer: Map<string, StreakEvaluationResult>;
  seniorLaneByExplorer: Map<string, SeniorLaneRow>;
  approvedFoundersCount: number;
  gradeStates: Map<string, ExplorerGradeStateRow>;
  pendingQueue: GradeReviewQueueRow[];
  sendEmail: (type: string, to: string, now: Date, payload?: Record<string, any>) => Promise<void>;
  persistState?: (state: ExplorerGradeStateRow) => Promise<void>;
  enqueueRow?: (row: GradeReviewQueueRow) => Promise<void>;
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

export class Stage3GradeEvaluationService {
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
    day1Warnings: number;
    day7Warnings: number;
    clearedWarnings: number;
  }> {
    let queuedPromotions = 0;
    let queuedDemotions = 0;
    let day1Warnings = 0;
    let day7Warnings = 0;
    let clearedWarnings = 0;

    const persistState = async (state: ExplorerGradeStateRow) => {
      snapshot.gradeStates.set(state.explorer_id, state);
      if (snapshot.persistState) {
        await snapshot.persistState(state);
      }
    };

    const enqueue = async (row: GradeReviewQueueRow) => {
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

    const proAllowed = isProGradeEnabled() && snapshot.approvedFoundersCount >= 100;

    for (const exp of snapshot.explorers) {
      if (exp.currentGrade === 'SUSPENDED' || exp.currentGrade === 'DELETED') continue;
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
        last_demoted_at: null,
        demoted_from_grade: null,
        warning_recovered_at: null,
      };

      // ── 1. DEMOTION / WARNING CHECK (Item 20) ────────────────────────
      const demotionLine = GRADE_LADDER[grade].demotionLine;
      const ratingsForExp = snapshot.trustedRatingsByExplorer.get(exp.explorerId) || [];
      const lowRatingFounders = new Set(
        ratingsForExp
          .filter((r) => r.rating <= GRADE_ANTI_CHEAT_RULES.demotionLowRatingThreshold)
          .map((r) => r.founderId)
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
        const startedAt = state.warning_started_at ? new Date(state.warning_started_at) : now;
        const elapsedDays = Math.floor((now.getTime() - startedAt.getTime()) / DAY_MS);

        let updatedState = { ...state, warning_started_at: startedAt.toISOString(), paid_blocked: true };
        let dirty = !state.warning_started_at || !state.paid_blocked;

        if (!updatedState.day1_warned_at) {
          updatedState.day1_warned_at = now.toISOString();
          dirty = true;
          day1Warnings += 1;
          if (exp.email) {
            await snapshot.sendEmail('DEMOTION_WARNING_DAY1', exp.email, now, {
              explorerId: exp.explorerId,
              grade,
              rating: counts.rating,
              demotionLine,
            });
          }
        }

        if (elapsedDays >= GRADE_ANTI_CHEAT_RULES.demotionNoticeDay2 && !updatedState.day7_warned_at) {
          updatedState.day7_warned_at = now.toISOString();
          dirty = true;
          day7Warnings += 1;
          if (exp.email) {
            await snapshot.sendEmail('DEMOTION_WARNING_DAY7', exp.email, now, {
              explorerId: exp.explorerId,
              grade,
              rating: counts.rating,
              demotionLine,
            });
          }
        }

        if (elapsedDays >= GRADE_ANTI_CHEAT_RULES.demotionQueueDay) {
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
                rating: counts.rating,
                ratingCount: counts.ratingCount,
                lowRatingFounders: lowRatingFounders.size,
                demotionLine,
                warningStartedAt: updatedState.warning_started_at,
                elapsedDays,
              },
              sample_signatures: [],
            });
            if (inserted) queuedDemotions += 1;
          }
        }

        if (dirty) {
          await persistState(updatedState);
        }
        // While under demotion warning, skip promotion queueing
        continue;
      } else if (state.warning_started_at || state.paid_blocked) {
        // Rating recovered above threshold -> clear warning & paid block!
        await persistState({
          ...state,
          warning_started_at: null,
          day1_warned_at: null,
          day7_warned_at: null,
          day14_queued_at: null,
          paid_blocked: false,
          warning_recovered_at: now.toISOString(),
        });
        if (snapshot.dismissPendingDemotionQueue) {
          await snapshot.dismissPendingDemotionQueue(exp.explorerId);
        }
        clearedWarnings += 1;
      }

      // ── 2. PROMOTION / SENIOR LANE / WIN-BACK CHECK (Items 18, 19, 21) ─
      const normalTarget = NEXT_GRADE[grade];
      if (!normalTarget) continue;

      const sl = snapshot.seniorLaneByExplorer.get(exp.explorerId);
      const isWinBack = Boolean(
        state.demoted_from_grade &&
          state.last_demoted_at &&
          state.demoted_from_grade === normalTarget
      );

      // Senior Lane applies only to NEW/SCOUT moving to SEED (never RISING/PRO or win-back)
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
          const inserted = await enqueue({
            explorer_id: exp.explorerId,
            review_type: 'SENIOR_LANE_PROMOTION',
            current_grade: grade,
            target_grade: SENIOR_LANE_RULES.targetGrade,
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
              seniorLaneId: sl!.id,
            },
            sample_signatures: pickUpTo5Random(
              snapshot.sampleSignaturesByExplorer.get(exp.explorerId) || []
            ),
          });
          if (inserted) queuedPromotions += 1;
          continue;
        }
      }

      if (normalTarget === 'PRO' && !proAllowed) {
        continue;
      }

      const bar = GRADE_LADDER[normalTarget];
      if (isWinBack) {
        const daysSinceDemoted = Math.floor(
          (now.getTime() - new Date(state.last_demoted_at!).getTime()) / DAY_MS
        );
        const newRatingsFounders = new Set(
          ratingsForExp
            .filter((r) => r.createdAt.getTime() >= new Date(state.last_demoted_at!).getTime())
            .map((r) => r.founderId)
        );
        const meetsWinBack =
          daysSinceDemoted >= GRADE_ANTI_CHEAT_RULES.winBackWaitDays &&
          newRatingsFounders.size >= GRADE_ANTI_CHEAT_RULES.winBackMinNewRatings &&
          counts.rating >= (bar.minRating ?? 0) &&
          streak.currentStreak >= bar.streak &&
          counts.countedSignatures >= bar.founders &&
          counts.countedHuddles >= bar.huddles &&
          counts.countedPaidHuddles >= bar.paidHuddles;

        if (!meetsWinBack) continue;
      } else {
        const meetsNormalBars =
          counts.countedSignatures >= bar.founders &&
          counts.countedHuddles >= bar.huddles &&
          counts.countedPaidHuddles >= bar.paidHuddles &&
          (bar.minRating === null || counts.rating >= bar.minRating) &&
          daysSinceJoined >= bar.days &&
          streak.maxStreakInLast30Days >= bar.streak &&
          (normalTarget === 'SCOUT' ? true : counts.helpedRatioPassed); // 20% helped applies across reviews >=7d old; SCOUT allows >=20% once samples exist
        if (!meetsNormalBars) continue;
      }

      const inserted = await enqueue({
        explorer_id: exp.explorerId,
        review_type: 'PROMOTION',
        current_grade: grade,
        target_grade: normalTarget,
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
      day1Warnings,
      day7Warnings,
      clearedWarnings,
    };
  }

  /**
   * Live daily DB evaluation called by PioneerGradeEvaluationJob.
   * Uses GradeCountingService.loadAndEvaluateFromDb exclusively and aborts with zero changes on any error.
   */
  public static async runDailyEvaluation(now: Date = new Date()) {
    const countingEval = await GradeCountingService.loadAndEvaluateFromDb(now);

    const [
      profilesRows,
      activityRows,
      pauseRows,
      seniorLaneRows,
      gradeStateRows,
      pendingQueueRows,
      approvedFounderRows,
      tapRows,
      interactionRows,
      huddleRatingRows,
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
            .range(from, to),
        'explorer_activity_days'
      ),
      fetchAllPages<any>(
        (from, to) =>
          supabase
            .from('explorer_holiday_pauses')
            .select('id, explorer_id, start_day, end_day, weekdays_count, year')
            .order('start_day', { ascending: true })
            .range(from, to),
        'explorer_holiday_pauses'
      ),
      fetchAllPages<SeniorLaneRow>(
        (from, to) =>
          supabase.from('senior_lane').select('*').order('granted_at', { ascending: true }).range(from, to),
        'senior_lane'
      ),
      fetchAllPages<ExplorerGradeStateRow>(
        (from, to) =>
          supabase.from('explorer_grade_state').select('*').order('explorer_id', { ascending: true }).range(from, to),
        'explorer_grade_state'
      ),
      fetchAllPages<any>(
        (from, to) =>
          supabase
            .from('grade_review_queue')
            .select('*')
            .eq('status', 'PENDING')
            .order('created_at', { ascending: true })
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
            .range(from, to),
        'helped_taps'
      ),
      fetchAllPages<any>(
        (from, to) =>
          supabase
            .from('interactions')
            .select('id, explorer_id, founder_id, founder_rating, created_at')
            .not('founder_rating', 'is', null)
            .order('created_at', { ascending: true })
            .range(from, to),
        'interactions(ratings)'
      ),
      fetchAllPages<any>(
        (from, to) =>
          supabase
            .from('huddle_ratings')
            .select('huddle_id, explorer_id, founder_id, rating, created_at')
            .order('created_at', { ascending: true })
            .range(from, to),
        'huddle_ratings'
      ),
      fetchAllPages<any>(
        (from, to) =>
          supabase
            .from('rating_threat_reports')
            .select('source_type, source_id, status')
            .in('status', ['PENDING', 'UPHELD'])
            .order('created_at', { ascending: true })
            .range(from, to),
        'rating_threat_reports'
      ),
    ]);

    const excludedKeys = new Set(
      threatRows.map((t: any) => `${t.source_type}:${t.source_id}`)
    );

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
    const emailMap = new Map<string, string | null>();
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
      emailMap.set(p.id, email);

      explorers.push({
        explorerId: p.id,
        userId: p.user_id,
        email,
        currentGrade: p.pioneer_grade,
        createdAt: new Date(p.created_at),
        linkedinVerified: Boolean(p.linkedin_verified),
      });
    }

    const sampleSignaturesByExplorer = new Map<string, SampleSignatureRef[]>();
    for (const t of tapRows) {
      if (!t.change_note) continue;
      const list = sampleSignaturesByExplorer.get(t.explorer_id) || [];
      list.push({ tapId: t.id, changeNote: t.change_note, createdAt: t.created_at });
      sampleSignaturesByExplorer.set(t.explorer_id, list);
    }

    const trustedRatingsByExplorer = new Map<
      string,
      Array<{ founderId: string; rating: number; createdAt: Date }>
    >();
    for (const it of interactionRows) {
      if (excludedKeys.has(`INTERACTION:${it.id}`)) continue;
      if (!countingEval.trustedFounders.has(it.founder_id)) continue;
      const list = trustedRatingsByExplorer.get(it.explorer_id) || [];
      list.push({
        founderId: it.founder_id,
        rating: Number(it.founder_rating),
        createdAt: new Date(it.created_at),
      });
      trustedRatingsByExplorer.set(it.explorer_id, list);
    }
    for (const hr of huddleRatingRows) {
      if (excludedKeys.has(`HUDDLE:${hr.huddle_id}`)) continue;
      if (!countingEval.trustedFounders.has(hr.founder_id)) continue;
      const list = trustedRatingsByExplorer.get(hr.explorer_id) || [];
      list.push({
        founderId: hr.founder_id,
        rating: Number(hr.rating),
        createdAt: new Date(hr.created_at),
      });
      trustedRatingsByExplorer.set(hr.explorer_id, list);
    }

    const seniorLaneByExplorer = new Map<string, SeniorLaneRow>();
    for (const sl of seniorLaneRows) seniorLaneByExplorer.set(sl.explorer_id, sl);

    const gradeStates = new Map<string, ExplorerGradeStateRow>();
    for (const gs of gradeStateRows) gradeStates.set(gs.explorer_id, gs);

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
        pendingQueue: pendingQueueRows,
        async sendEmail(type, to, _now, payload) {
          await NotificationService.send({ type: type as any, recipientEmail: to, data: payload || {} });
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
        async dismissPendingDemotionQueue(explorerId) {
          await supabase
            .from('grade_review_queue')
            .update({ status: 'CANCELLED', decision_reason: 'Rating recovered above demotion line' })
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

  public static async listPendingQueue() {
    const { data, error } = await supabase
      .from('grade_review_queue')
      .select(`
        id, explorer_id, review_type, current_grade, target_grade, status,
        metrics_snapshot, sample_signatures, created_at,
        explorer_profiles (username, display_name, domain_id, domains(name))
      `)
      .eq('status', 'PENDING')
      .order('created_at', { ascending: true });

    if (error) throw new Error(error.message);
    return data || [];
  }

  public static async decideQueueItem(
    queueOrExplorerId: string,
    decision: 'APPROVE' | 'REJECT',
    adminUserId: string,
    reason?: string,
    now: Date = new Date()
  ) {
    let { data: item } = await supabase
      .from('grade_review_queue')
      .select('*')
      .eq('id', queueOrExplorerId)
      .eq('status', 'PENDING')
      .maybeSingle();

    if (!item) {
      const byExp = await supabase
        .from('grade_review_queue')
        .select('*')
        .eq('explorer_id', queueOrExplorerId)
        .eq('status', 'PENDING')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      item = byExp.data;
    }

    if (!item) {
      throw new Error('Pending grade review item not found');
    }

    const newStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    const { error: updErr } = await supabase
      .from('grade_review_queue')
      .update({
        status: newStatus,
        decided_by: adminUserId,
        decided_at: now.toISOString(),
        decision_reason: reason || null,
      })
      .eq('id', item.id)
      .eq('status', 'PENDING');

    if (updErr) throw new Error(updErr.message);

    if (decision === 'REJECT') {
      return { success: true, decision: 'REJECTED', queueId: item.id, newGrade: item.current_grade };
    }

    const target = item.target_grade as ExplorerGrade;
    const bar = GRADE_LADDER[target];
    const maxPrice = Number(bar.maxPricePaise);
    const minPrice = maxPrice > 0 ? 19900 : 0;

    await supabase
      .from('explorer_profiles')
      .update({
        pioneer_grade: target,
        fee_min_paise: minPrice,
        fee_max_paise: maxPrice,
      })
      .eq('id', item.explorer_id);

    await supabase.from('pioneer_grade_history').insert({
      explorer_id: item.explorer_id,
      previous_grade: item.current_grade,
      new_grade: target,
      reason:
        item.review_type === 'DEMOTION'
          ? `ADMIN_DEMOTION: ${reason || 'Rating below demotion line for 14 days'}`
          : item.review_type === 'SENIOR_LANE_PROMOTION'
            ? `ADMIN_SENIOR_LANE_APPROVAL: ${reason || 'Senior lane criteria met'}`
            : `ADMIN_PROMOTION: ${reason || 'All grade bars met'}`,
    });

    if (item.review_type === 'SENIOR_LANE_PROMOTION') {
      await supabase
        .from('senior_lane')
        .update({ used_at: now.toISOString() })
        .eq('explorer_id', item.explorer_id)
        .is('used_at', null);
    }

    if (item.review_type === 'DEMOTION') {
      await supabase
        .from('explorer_grade_state')
        .upsert(
          {
            explorer_id: item.explorer_id,
            warning_started_at: null,
            day1_warned_at: null,
            day7_warned_at: null,
            day14_queued_at: null,
            paid_blocked: false,
            last_demoted_at: now.toISOString(),
            demoted_from_grade: item.current_grade,
            updated_at: now.toISOString(),
          },
          { onConflict: 'explorer_id' }
        );
    }

    return {
      success: true,
      decision: 'APPROVED',
      queueId: item.id,
      previousGrade: item.current_grade,
      newGrade: target,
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
        .select('id, explorer_id')
        .eq('id', params.sourceId)
        .maybeSingle();
      if (!it || it.explorer_id !== params.explorerId) {
        throw new Error('Rating interaction not found for this Explorer');
      }
    } else {
      const { data: hr } = await supabase
        .from('huddle_ratings')
        .select('huddle_id, explorer_id')
        .eq('huddle_id', params.sourceId)
        .maybeSingle();
      if (!hr || hr.explorer_id !== params.explorerId) {
        throw new Error('Huddle rating not found for this Explorer');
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
