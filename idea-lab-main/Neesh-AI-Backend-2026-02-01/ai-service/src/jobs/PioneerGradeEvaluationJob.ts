/**
 * NEESH V19 / STAGE 3 DAILY JOB: PioneerGradeEvaluationJob
 *
 * Uses GradeCountingService + StreakService + Stage3GradeEvaluationService daily.
 * NEVER changes grades or fees automatically (all promotions & demotions go to grade_review_queue).
 * If loading data fails, aborts immediately without modifying warnings, queues, or emails.
 */

import { Stage3GradeEvaluationService } from '../services/Stage3GradeEvaluationService';

export async function runPioneerGradeEvaluationJob(now: Date = new Date()): Promise<void> {
  const startTime = Date.now();
  const isoTimestamp = now.toISOString();
  console.log(`[JOB:START] PioneerGradeEvaluationJob (Stage 3 daily) triggered at ${isoTimestamp}`);

  try {
    const summary = await Stage3GradeEvaluationService.runDailyEvaluation(now);
    const duration = Date.now() - startTime;
    console.log(
      `[JOB:END] PioneerGradeEvaluationJob completed in ${duration}ms ` +
        `(promotionsQueued=${summary.queuedPromotions}, demotionsQueued=${summary.queuedDemotions}, ` +
        `day1Warnings=${summary.day1Warnings}, day7Warnings=${summary.day7Warnings}, cleared=${summary.clearedWarnings})`
    );
  } catch (err: any) {
    console.error(
      `[PioneerGradeEvaluationJob] Aborting evaluation due to data load/evaluation error (no state changed):`,
      err?.message || err
    );
  }
}
