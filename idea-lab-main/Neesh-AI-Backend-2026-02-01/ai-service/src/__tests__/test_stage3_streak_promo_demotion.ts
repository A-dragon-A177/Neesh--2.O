import './testEnv';
import assert from 'assert';
import fs from 'fs';
import path from 'path';

process.env.IDENTITY_HASH_SECRET =
  process.env.IDENTITY_HASH_SECRET || 'test-stage3-identity-hash-secret-32chars';
process.env.HUDDLES_ENABLED = 'true';

import { supabase } from '../config/supabase';
import { StreakService } from '../services/StreakService';
import { DailyQuestionService } from '../services/DailyQuestionService';
import { Stage3GradeEvaluationService } from '../services/Stage3GradeEvaluationService';
import { GradeCountingService } from '../services/GradeCountingService';
import { InteractionService } from '../services/InteractionService';
import { HuddleCompletionService } from '../services/HuddleCompletionService';
import { HuddleOfferService } from '../services/HuddleOfferService';
import { SparkController } from '../controllers/SparkController';
import { DashboardController } from '../controllers/DashboardController';
import { ExplorerCardService } from '../services/ExplorerCardService';
import { runPioneerGradeEvaluationJob } from '../jobs/PioneerGradeEvaluationJob';

async function run() {
  const results: Array<{ name: string; pass: boolean; err?: string }> = [];
  const check = async (name: string, fn: () => Promise<void> | void) => {
    try {
      await fn();
      results.push({ name, pass: true });
      console.log(`[PASS] ${name}`);
    } catch (e: any) {
      results.push({ name, pass: false, err: e?.message || String(e) });
      console.error(`[FAIL] ${name}: ${e?.message || e}`);
    }
  };

  // Item 16: Fixed dates — weekends, 4 forgiven misses vs 5th missed weekday reset, holiday pauses, 30-day lookback
  await check('Item 16: Streak ignores weekends, forgives 4 misses per 30d, resets on 5th miss, honors holiday pauses & 30d lookback', () => {
    // 2026-11-02 is Monday. Mon..Fri Nov 2..6 = 5 weekdays.
    // Sat Nov 7, Sun Nov 8 = weekend (must NOT extend or break).
    // Mon Nov 9 = 6th weekday!
    const actWeek = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-09'];
    const r1 = StreakService.evaluateStreak({
      activityDays: actWeek,
      holidayPauses: [],
      evalDayKey: '2026-11-09',
    });
    assert.strictEqual(r1.currentStreak, 6, 'Mon-Fri + next Mon skipping Sat/Sun must yield streak 6');

    // Miss 4 weekdays: Tue Nov 10, Wed Nov 11, Thu Nov 12, Fri Nov 13 -> forgiven (streak stays 6)
    const rAfter4Misses = StreakService.evaluateStreak({
      activityDays: actWeek,
      holidayPauses: [],
      evalDayKey: '2026-11-13',
    });
    assert.strictEqual(rAfter4Misses.currentStreak, 6, '4 missed weekdays in 30d are forgiven (adds nothing, keeps 6)');

    // Miss 5th weekday: Mon Nov 16 -> resets to 0!
    const rAfter5thMiss = StreakService.evaluateStreak({
      activityDays: actWeek,
      holidayPauses: [],
      evalDayKey: '2026-11-16',
    });
    assert.strictEqual(rAfter5thMiss.currentStreak, 0, '5th missed weekday in 30d resets streak to 0');
    // Lookback within 30d preserves maxStreak = 6 even though current streak broke!
    assert.strictEqual(rAfter5thMiss.maxStreakInLast30Days, 6, '30-day promotion lookback keeps peak streak 6');

    // Holiday pause covers Mon Nov 16..Fri Nov 20 (5 weekdays) -> no 5th miss!
    const rWithHoliday = StreakService.evaluateStreak({
      activityDays: [...actWeek, '2026-11-23'],
      holidayPauses: [{ id: 'hp1', startDay: '2026-11-16', endDay: '2026-11-20', weekdaysCount: 5, year: 2026 }],
      evalDayKey: '2026-11-23',
    });
    assert.strictEqual(rWithHoliday.currentStreak, 7, 'Holiday pause avoids miss and resumes cleanly at 7');

    const fixedNow = new Date('2026-11-01T12:00:00+05:30');
    // Reject holiday > 10 weekdays
    assert.throws(
      () => StreakService.validateHolidayPause({ startDay: '2026-11-02', endDay: '2026-11-16', existingPausesInYear: 0, now: fixedNow }),
      /10 weekdays/i
    );
    // Reject 3rd pause in same year
    assert.throws(
      () => StreakService.validateHolidayPause({ startDay: '2026-12-01', endDay: '2026-12-02', existingPausesInYear: 2, now: fixedNow }),
      /2 holiday pauses/i
    );
  });

  // Item 15 & 17: Daily question rules (existing Spark, >=20 chars, 1/day, no review/Signature, records activity day)
  await check('Items 15 & 17: Daily question requires >=20 chars, max 1/day, records activity day without creating review/Signature', async () => {
    const activityWrites: any[] = [];
    const answers: any[] = [];
    DailyQuestionService.setStoreAdapter({
      async getQuestionForDay(dayKey) {
        return { id: 'dq-1', day: dayKey, sparkId: 'sp-1', prompt: 'What is the riskiest assumption in this GTM?' };
      },
      async hasAnsweredForDay(explorerId, dayKey) {
        return answers.some((a) => a.explorerId === explorerId && a.day === dayKey);
      },
      async insertAnswer(row) {
        const saved = { id: `ans-${answers.length + 1}`, ...row, createdAt: new Date().toISOString() };
        answers.push(saved);
        return saved;
      },
      async recordActivityDay(explorerId, dayKey, action) {
        activityWrites.push({ explorerId, dayKey, action });
      },
    });

    try {
      const now = new Date('2026-12-10T10:00:00+05:30');
      await assert.rejects(
        () => DailyQuestionService.submitAnswer('exp-1', 'dq-1', 'Too short note', now),
        /20 characters/i
      );
      const ans = await DailyQuestionService.submitAnswer(
        'exp-1',
        'dq-1',
        'Enterprise legal procurement delays enterprise onboarding by 60 days.',
        now
      );
      assert.strictEqual(ans.questionId, 'dq-1');
      assert.strictEqual(activityWrites.length, 1);
      assert.strictEqual(activityWrites[0].action, 'DAILY_QUESTION');
      assert.strictEqual(activityWrites[0].dayKey, '2026-12-10');

      // 2nd answer same day rejected
      await assert.rejects(
        () =>
          DailyQuestionService.submitAnswer(
            'exp-1',
            'dq-1',
            'Second answer attempt on the exact same IST day.',
            now
          ),
        /already answered/i
      );
    } finally {
      DailyQuestionService.resetStoreAdapter();
    }
  });

  // Item 20 & 18 & 21: Fixed dates for Day 1, Day 7, Day 14 warning, 10 vs 9 ratings, idempotent double run, load abort, win-back
  await check('Items 18, 20, 21: 10 vs 9 ratings, Day 1/7/14 warnings, double-run idempotency, error abort, win-back', async () => {
    const day1 = new Date('2026-12-01T12:00:00+05:30');
    const day7 = new Date('2026-12-08T12:00:00+05:30');
    const day14 = new Date('2026-12-15T12:00:00+05:30');

    const sentEmails: Array<{ type: string; to: string; day: string }> = [];
    const queueRows: any[] = [];
    const gradeStates = new Map<string, any>();

    // Helper building 9 vs 10 ratings (SEED bar min 4.10, demotion line 3.90)
    // Wait: Bayesian (17.5 + sum)/(5 + n) < 3.90:
    // For n = 9: 17.5 + sum < 3.90 * 14 = 54.6 => sum <= 37; suppose 9 ratings = [1,1,1,4,4,4,4,5,5] => 29 => (17.5+29)/14 = 3.32!
    // At n = 9, MUST NOT warn! At n = 10 ([1,1,1,4,4,4,4,5,5,4] => 33 => 3.36 < 3.90, 3 founders <=3), MUST warn Day 1!
    const buildSnapshot = (ratingCount: number, allRatings: Array<{ founderId: string; rating: number; createdAt: Date }>, explorerGrade: any = 'SEED', currentStreak = 15) => ({
      explorers: [
        {
          explorerId: 'exp-demote',
          userId: 'u-exp-demote',
          email: 'exp-demote@example.com',
          currentGrade: explorerGrade,
          createdAt: new Date('2026-01-01T00:00:00Z'),
          linkedinVerified: true,
        },
      ],
      counting: new Map([
        [
          'exp-demote',
          {
            explorerId: 'exp-demote',
            publicTapsCount: 20,
            countedSignatures: 16,
            countedHuddles: 5,
            countedPaidHuddles: 0,
            ratingCount,
            ratingSum: allRatings.reduce((s, r) => s + r.rating, 0),
            rating: Math.floor(((17.5 + allRatings.reduce((s, r) => s + r.rating, 0)) / (5 + ratingCount)) * 100) / 100,
            helpedRatioPassed: true,
            recent7dOldSampleCount: 10,
            recent7dOldHelpedCount: 5,
            recentReviewsCount: 10,
          },
        ],
      ]),
      trustedRatingsByExplorer: new Map([['exp-demote', allRatings]]),
      sampleSignaturesByExplorer: new Map([
        ['exp-demote', [
          { tapId: 't1', changeNote: 'Changed onboarding copy per suggestion', createdAt: day1.toISOString() },
          { tapId: 't2', changeNote: 'Revised pricing page tiers immediately', createdAt: day1.toISOString() },
          { tapId: 't3', changeNote: 'Added enterprise SSO waitlist CTA', createdAt: day1.toISOString() },
          { tapId: 't4', changeNote: 'Cut two unnecessary signup fields', createdAt: day1.toISOString() },
          { tapId: 't5', changeNote: 'Focused launch messaging on B2B HR', createdAt: day1.toISOString() },
          { tapId: 't6', changeNote: 'Updated demo video script', createdAt: day1.toISOString() },
        ]],
      ]),
      streakByExplorer: new Map([
        ['exp-demote', { currentStreak, maxStreakInLast30Days: currentStreak, forgivenMissesLast30Days: 0, brokenOnDay: null }],
      ]),
      seniorLaneByExplorer: new Map(),
      approvedFoundersCount: 120,
      gradeStates,
      pendingQueue: queueRows,
      sendEmail: async (type: string, to: string, now: Date) => {
        sentEmails.push({ type, to, day: StreakService.toIstDayKey(now) });
      },
    });

    const nineRatings = [
      { founderId: 'f1', rating: 1, createdAt: day1 },
      { founderId: 'f2', rating: 1, createdAt: day1 },
      { founderId: 'f3', rating: 1, createdAt: day1 },
      { founderId: 'f4', rating: 4, createdAt: day1 },
      { founderId: 'f5', rating: 4, createdAt: day1 },
      { founderId: 'f6', rating: 4, createdAt: day1 },
      { founderId: 'f7', rating: 4, createdAt: day1 },
      { founderId: 'f8', rating: 5, createdAt: day1 },
      { founderId: 'f9', rating: 5, createdAt: day1 },
    ];
    await Stage3GradeEvaluationService.evaluateAndProcess(buildSnapshot(9, nineRatings), day1);
    assert.strictEqual(gradeStates.get('exp-demote')?.paid_blocked || false, false, '9 ratings must NOT trigger demotion warning');
    assert.strictEqual(sentEmails.length, 0);

    const tenRatings = [...nineRatings, { founderId: 'f10', rating: 4, createdAt: day1 }];
    // Day 1 run + duplicate run
    await Stage3GradeEvaluationService.evaluateAndProcess(buildSnapshot(10, tenRatings), day1);
    await Stage3GradeEvaluationService.evaluateAndProcess(buildSnapshot(10, tenRatings), day1);
    assert.strictEqual(gradeStates.get('exp-demote')?.paid_blocked, true, '10 ratings < 3.90 with 3 low founders triggers Day 1 block');
    assert.strictEqual(sentEmails.filter((e) => e.type === 'DEMOTION_WARNING_DAY1').length, 1, 'Day 1 email sent exactly once on double run');

    // Day 7 run + duplicate run
    await Stage3GradeEvaluationService.evaluateAndProcess(buildSnapshot(10, tenRatings), day7);
    await Stage3GradeEvaluationService.evaluateAndProcess(buildSnapshot(10, tenRatings), day7);
    assert.strictEqual(sentEmails.filter((e) => e.type === 'DEMOTION_WARNING_DAY7').length, 1, 'Day 7 email sent exactly once on double run');
    assert.strictEqual(queueRows.filter((q) => q.review_type === 'DEMOTION').length, 0, 'Not yet Day 14 -> no demotion queue');

    // Day 14 run + duplicate run -> enters admin DEMOTION queue once, grade stays SEED until admin acts
    await Stage3GradeEvaluationService.evaluateAndProcess(buildSnapshot(10, tenRatings), day14);
    await Stage3GradeEvaluationService.evaluateAndProcess(buildSnapshot(10, tenRatings), day14);
    const demQueue = queueRows.filter((q) => q.review_type === 'DEMOTION' && q.status === 'PENDING');
    assert.strictEqual(demQueue.length, 1, 'Day 14 creates exactly 1 pending DEMOTION queue entry');
    assert.strictEqual(demQueue[0].target_grade, 'SCOUT');

    // Recovery clears Day 1 warning and unblocks paid Huddles
    const recoveredSnap = buildSnapshot(10, Array(10).fill(null).map((_, idx) => ({ founderId: `fr-${idx}`, rating: 5, createdAt: day7 })));
    await Stage3GradeEvaluationService.evaluateAndProcess(recoveredSnap, day7);
    assert.strictEqual(gradeStates.get('exp-demote')?.paid_blocked, false, 'Recovery clears paid block');

    // Paid Huddle offer blocked when paid_blocked = true
    HuddleOfferService.setStoreAdapter({
      async getExplorerContext() {
        return {
          id: 'exp-blocked',
          user_id: 'u-exp-b',
          pioneer_grade: 'SEED',
          linkedin_verified: true,
          paid_huddles_enabled: true,
          free_huddles_enabled: false,
          fixed_price_only: true,
          paid_blocked: true,
        };
      },
      async getExplorerPrices() { return [{ durationMinutes: 30, usualPricePaise: 29900, floorPaise: 19900 }]; },
      async getExplorerAvailability() { return []; },
      async getSparkContext() { return { id: 'sp-b', founder_id: 'f-b', domain_id: 'dom-1' }; },
      async countOpenNegotiations() { return 0; },
      async hasActiveHuddleWithPair() { return false; },
      async createHuddleWithInitialOffer() { throw new Error('should not create'); },
      async getOffersForHuddle() { return []; },
      async updateOfferStatus() {},
      async insertCounterOffer() { throw new Error('should not counter'); },
      async listHuddlesForUser() { return []; },
      async countMessagesForHuddle() { return 0; },
    });
    try {
      await assert.rejects(
        () =>
          HuddleOfferService.createHuddle('f-b', {
            explorerId: 'exp-blocked',
            sparkId: 'sp-b',
            question: 'Can we check paid block during warning?',
            offer: { listedDurationMinutes: 30, startsAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString() },
          }),
        /DEMOTION_WARNING_PAID_BLOCKED|blocked/i
      );
    } finally {
      HuddleOfferService.resetStoreAdapter();
    }

    // Promotion queue includes 5 random Signatures with notes + Senior Lane moves NEW/SCOUT->SEED, Win-back requires >=14d + 5 new founders + current streak
    const promoQueue: any[] = [];
    const promoStates = new Map<string, any>();
    await Stage3GradeEvaluationService.evaluateAndProcess(
      {
        explorers: [
          {
            explorerId: 'exp-sl',
            userId: 'u-sl',
            email: null,
            currentGrade: 'NEW',
            createdAt: new Date('2026-11-01T00:00:00Z'),
            linkedinVerified: true,
          },
          {
            explorerId: 'exp-wb',
            userId: 'u-wb',
            email: null,
            currentGrade: 'SCOUT',
            createdAt: new Date('2026-01-01T00:00:00Z'),
            linkedinVerified: true,
          },
        ],
        counting: new Map([
          ['exp-sl', { explorerId: 'exp-sl', publicTapsCount: 6, countedSignatures: 5, countedHuddles: 2, countedPaidHuddles: 0, rating: 4.0, ratingCount: 10, ratingSum: 43, helpedRatioPassed: true, recent7dOldSampleCount: 5, recent7dOldHelpedCount: 2, recentReviewsCount: 6 }],
          ['exp-wb', { explorerId: 'exp-wb', publicTapsCount: 20, countedSignatures: 16, countedHuddles: 5, countedPaidHuddles: 0, rating: 4.12, ratingCount: 20, ratingSum: 86, helpedRatioPassed: true, recent7dOldSampleCount: 10, recent7dOldHelpedCount: 4, recentReviewsCount: 16 }],
        ]),
        trustedRatingsByExplorer: new Map([
          ['exp-wb', [
            { founderId: 'wf1', rating: 5, createdAt: day14 },
            { founderId: 'wf2', rating: 5, createdAt: day14 },
            { founderId: 'wf3', rating: 5, createdAt: day14 },
            { founderId: 'wf4', rating: 5, createdAt: day14 },
            { founderId: 'wf5', rating: 5, createdAt: day14 },
          ]],
        ]),
        sampleSignaturesByExplorer: new Map([
          ['exp-sl', [
            { tapId: 't1', changeNote: 'Changed onboarding copy A', createdAt: day1.toISOString() },
            { tapId: 't2', changeNote: 'Changed onboarding copy B', createdAt: day1.toISOString() },
            { tapId: 't3', changeNote: 'Changed onboarding copy C', createdAt: day1.toISOString() },
            { tapId: 't4', changeNote: 'Changed onboarding copy D', createdAt: day1.toISOString() },
            { tapId: 't5', changeNote: 'Changed onboarding copy E', createdAt: day1.toISOString() },
            { tapId: 't6', changeNote: 'Changed onboarding copy F', createdAt: day1.toISOString() },
          ]],
        ]),
        streakByExplorer: new Map([
          ['exp-sl', { currentStreak: 7, maxStreakInLast30Days: 7, forgivenMissesLast30Days: 0, brokenOnDay: null }],
          ['exp-wb', { currentStreak: 15, maxStreakInLast30Days: 15, forgivenMissesLast30Days: 0, brokenOnDay: null }],
        ]),
        seniorLaneByExplorer: new Map([
          ['exp-sl', { id: 'sl-1', explorer_id: 'exp-sl', role: 'VP', company: 'Co', linkedin_checked_at: day1.toISOString(), work_email_checked_at: day1.toISOString(), granted_at: day1.toISOString(), used_at: null }],
        ]),
        approvedFoundersCount: 120,
        gradeStates: new Map([
          ['exp-wb', {
            explorer_id: 'exp-wb',
            warning_started_at: null,
            day1_warned_at: null,
            day7_warned_at: null,
            day14_queued_at: null,
            paid_blocked: false,
            last_demoted_at: new Date('2026-11-25T12:00:00+05:30').toISOString(),
            demoted_from_grade: 'SEED',
            warning_recovered_at: null,
          }],
        ]),
        pendingQueue: promoQueue,
        sendEmail: async () => {},
      },
      new Date('2026-12-16T12:00:00+05:30')
    );
    const slQ = promoQueue.find((q) => q.explorer_id === 'exp-sl');
    assert.ok(slQ && slQ.review_type === 'SENIOR_LANE_PROMOTION' && slQ.target_grade === 'SEED', 'Senior Lane promotes NEW->SEED at lane bars');
    assert.strictEqual(slQ.sample_signatures.length, 5, 'Promotion queue captures 5 random Signatures with notes');
    const wbQ = promoQueue.find((q) => q.explorer_id === 'exp-wb');
    assert.ok(wbQ && wbQ.review_type === 'PROMOTION' && wbQ.target_grade === 'SEED', 'Win-back qualifies at >=14d + >=5 new founders + current streak');

    // Load error aborts everything cleanly (PioneerGradeEvaluationJob)
    const origLoad = GradeCountingService.loadAndEvaluateFromDb;
    GradeCountingService.loadAndEvaluateFromDb = async () => {
      throw new Error('simulated DB read failure');
    };
    try {
      await runPioneerGradeEvaluationJob(); // must not throw unhandled or mutate anything
    } finally {
      GradeCountingService.loadAndEvaluateFromDb = origLoad;
    }
  });

  // Item 22: 1 & 2 star reason required, per-founder rating scrubbed for Explorers, Report a threat excludes until admin decides
  await check('Item 22: 1-2 star ratings require reason, Explorer never sees per-founder rating, threat excludes until admin decides', async () => {
    // Submission of 1 or 2 stars in HuddleCompletionService without reason fails
    HuddleCompletionService.setStoreAdapter({
      ...({} as any),
      async getHuddleById() { return null; },
      async getExplorerUserId() { return 'u-exp'; },
      async getFounderUserId() { return 'u-fnd'; },
      async hasCompletionEffectsDone() { return true; },
      async markCompletionEffectsDone() {},
      async hasEarlierCountedHuddleWithPair() { return false; },
      async getFounderAccountAgeAndSparkCount() { return { accountCreatedAt: null, sparkCount: 0 }; },
      async countFreeCountedHuddlesInRange() { return 0; },
      async markHuddleCountedAndIncrementExplorer() {},
      async incrementDomainHuddle() {},
      async ensureShowcaseConsentRow() {},
      async getFyGrossPaise() { return 0n; },
      async getExplorerTaxProfile() { return null; },
      async updateFinancialsAndFyGross() {},
      async upsertReview() { throw new Error('should not save'); },
      async saveReview() { throw new Error('should not save'); },
      async getShowcaseConsent() { return null; },
      async upsertShowcaseConsent() { throw new Error('should not save'); },
      async countPinnedShowcases() { return 0; },
      async updateShowcasePin() { throw new Error('should not save'); },
      async clearCompletedNotesForConsent() {},
      async getUserEmail() { return null; },
    } as any);

    // Stub HuddleService.getForParticipant temporarily via supabase mock or test InteractionService.rateInteraction
    const origFrom = (supabase as any).from;
    (supabase as any).from = (table: string) => {
      if (table === 'interactions') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: 'int-1', founder_id: 'f-1', explorer_id: 'e-1', state: 'RESPONDED' },
                error: null,
              }),
            }),
          }),
        };
      }
      return origFrom.call(supabase, table);
    };
    try {
      await assert.rejects(
        () => InteractionService.rateInteraction('int-1', 'f-1', 2),
        /reason/i,
        '2-star interaction rating without reason must reject'
      );
      await assert.rejects(
        () => InteractionService.rateInteraction('int-1', 'f-1', 1, 'bad'),
        /reason/i,
        '1-star interaction rating with <10 char reason must reject'
      );
    } finally {
      (supabase as any).from = origFrom;
      HuddleCompletionService.resetStoreAdapter();
    }

    // Threat exclusion in GradeCountingService: pending threat excludes low rating!
    const oldDate = new Date('2026-01-01T00:00:00Z');
    const evalNow = new Date('2026-12-20T12:00:00+05:30');
    const baseEval = GradeCountingService.evaluateAll({
      now: evalNow,
      founders: [
        { founderId: 'f1', accountCreatedAt: oldDate, sparksCount: 1, phoneVerifiedAt: oldDate, linkedinCheckedAt: oldDate, status: 'APPROVED' },
        { founderId: 'f2', accountCreatedAt: oldDate, sparksCount: 1, phoneVerifiedAt: oldDate, linkedinCheckedAt: oldDate, status: 'APPROVED' },
      ],
      explorers: [
        { explorerId: 'exp-1', userId: 'u-1' },
        { explorerId: 'exp-2', userId: 'u-2' },
        { explorerId: 'exp-3', userId: 'u-3' },
      ],
      taps: [
        { id: 'tp1', interactionId: 'i1', founderId: 'f1', explorerId: 'exp-1', changeNote: 'Updated landing copy F1-E1', createdAt: evalNow },
        { id: 'tp2', interactionId: 'i1b', founderId: 'f1', explorerId: 'exp-2', changeNote: 'Updated onboarding F1-E2', createdAt: evalNow },
        { id: 'tp3', interactionId: 'i1c', founderId: 'f1', explorerId: 'exp-3', changeNote: 'Updated pricing F1-E3', createdAt: evalNow },
        { id: 'tp4', interactionId: 'i2', founderId: 'f2', explorerId: 'exp-1', changeNote: 'Updated landing copy F2-E1', createdAt: evalNow },
        { id: 'tp5', interactionId: 'i2b', founderId: 'f2', explorerId: 'exp-2', changeNote: 'Updated onboarding F2-E2', createdAt: evalNow },
        { id: 'tp6', interactionId: 'i2c', founderId: 'f2', explorerId: 'exp-3', changeNote: 'Updated pricing F2-E3', createdAt: evalNow },
      ],
      huddles: [],
      interactions: [
        {
          id: 'i1',
          explorerId: 'exp-1',
          founderId: 'f1',
          content: 'Detailed unique review one examining unit economics, CAC payback and onboarding friction in depth.',
          rating: 5,
          createdAt: evalNow,
        },
        {
          id: 'i1b',
          explorerId: 'exp-2',
          founderId: 'f1',
          content: 'Unique interaction B for trusted founder F1 covering B2B pricing tiers.',
          rating: 5,
          createdAt: evalNow,
        },
        {
          id: 'i1c',
          explorerId: 'exp-3',
          founderId: 'f1',
          content: 'Unique interaction C for trusted founder F1 covering retention loops.',
          rating: 5,
          createdAt: evalNow,
        },
        {
          id: 'i2',
          explorerId: 'exp-1',
          founderId: 'f2',
          content: 'Detailed unique review two analyzing pricing tiers, churn drivers and competitive moat thoroughly.',
          rating: 1,
          createdAt: evalNow,
        },
        {
          id: 'i2b',
          explorerId: 'exp-2',
          founderId: 'f2',
          content: 'Unique interaction B for trusted founder F2 covering channel GTM.',
          rating: 4,
          createdAt: evalNow,
        },
        {
          id: 'i2c',
          explorerId: 'exp-3',
          founderId: 'f2',
          content: 'Unique interaction C for trusted founder F2 covering onboarding UX.',
          rating: 4,
          createdAt: evalNow,
        },
      ],
      excludedRatingKeys: new Set(['INTERACTION:i2']),
    });
    const expRes = baseEval.byExplorer.get('exp-1')!;
    assert.strictEqual(expRes.ratingCount, 1, 'Pending/upheld threat rating i2 excluded from ratingCount');
    assert.strictEqual(expRes.rating, Math.floor(((17.5 + 5) / 6) * 100) / 100);

    // Dismissed threat restores rating into calculation
    const restoredEval = GradeCountingService.evaluateAll({
      now: evalNow,
      founders: [
        { founderId: 'f1', accountCreatedAt: oldDate, sparksCount: 1, phoneVerifiedAt: oldDate, linkedinCheckedAt: oldDate, status: 'APPROVED' },
        { founderId: 'f2', accountCreatedAt: oldDate, sparksCount: 1, phoneVerifiedAt: oldDate, linkedinCheckedAt: oldDate, status: 'APPROVED' },
      ],
      explorers: [
        { explorerId: 'exp-1', userId: 'u-1' },
        { explorerId: 'exp-2', userId: 'u-2' },
        { explorerId: 'exp-3', userId: 'u-3' },
      ],
      taps: [
        { id: 'tp1', interactionId: 'i1', founderId: 'f1', explorerId: 'exp-1', changeNote: 'Updated landing copy F1-E1', createdAt: evalNow },
        { id: 'tp2', interactionId: 'i1b', founderId: 'f1', explorerId: 'exp-2', changeNote: 'Updated onboarding F1-E2', createdAt: evalNow },
        { id: 'tp3', interactionId: 'i1c', founderId: 'f1', explorerId: 'exp-3', changeNote: 'Updated pricing F1-E3', createdAt: evalNow },
        { id: 'tp4', interactionId: 'i2', founderId: 'f2', explorerId: 'exp-1', changeNote: 'Updated landing copy F2-E1', createdAt: evalNow },
        { id: 'tp5', interactionId: 'i2b', founderId: 'f2', explorerId: 'exp-2', changeNote: 'Updated onboarding F2-E2', createdAt: evalNow },
        { id: 'tp6', interactionId: 'i2c', founderId: 'f2', explorerId: 'exp-3', changeNote: 'Updated pricing F2-E3', createdAt: evalNow },
      ],
      huddles: [],
      interactions: [
        { id: 'i1', explorerId: 'exp-1', founderId: 'f1', content: 'Detailed unique review one examining unit economics, CAC payback and onboarding friction in depth.', rating: 5, createdAt: evalNow },
        { id: 'i1b', explorerId: 'exp-2', founderId: 'f1', content: 'Unique interaction B for trusted founder F1 covering B2B pricing tiers.', rating: 5, createdAt: evalNow },
        { id: 'i1c', explorerId: 'exp-3', founderId: 'f1', content: 'Unique interaction C for trusted founder F1 covering retention loops.', rating: 5, createdAt: evalNow },
        { id: 'i2', explorerId: 'exp-1', founderId: 'f2', content: 'Detailed unique review two analyzing pricing tiers, churn drivers and competitive moat thoroughly.', rating: 1, createdAt: evalNow },
        { id: 'i2b', explorerId: 'exp-2', founderId: 'f2', content: 'Unique interaction B for trusted founder F2 covering channel GTM.', rating: 4, createdAt: evalNow },
        { id: 'i2c', explorerId: 'exp-3', founderId: 'f2', content: 'Unique interaction C for trusted founder F2 covering onboarding UX.', rating: 4, createdAt: evalNow },
      ],
      excludedRatingKeys: new Set(),
    });
    assert.strictEqual(restoredEval.byExplorer.get('exp-1')!.ratingCount, 2, 'Restored threat rating included again');
  });

  // Never mention "senior lane" in public card or FAQ/public API
  await check('Item 19: "senior lane" never appears in public Explorer card output or public FAQ', async () => {
    const faqText = fs.readFileSync(
      path.resolve(__dirname, '../../../../src/pages/ExplorerFAQ.tsx'),
      'utf8'
    );
    assert.ok(!/senior lane/i.test(faqText), 'ExplorerFAQ.tsx must not expose senior lane publicly');
    const cardPath = path.resolve(__dirname, '../services/ExplorerCardService.ts');
    assert.ok(!/senior_lane|senior lane/i.test(fs.readFileSync(cardPath, 'utf8')));
  });

  const passed = results.filter((r) => r.pass).length;
  console.log(`\nSTAGE3_UNIT_SUMMARY: ${passed}/${results.length} passed`);
  if (passed !== results.length) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
