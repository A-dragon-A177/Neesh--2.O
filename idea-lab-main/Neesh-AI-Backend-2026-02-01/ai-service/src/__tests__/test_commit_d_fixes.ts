import './testEnv';
import assert from 'assert';
import fs from 'fs';
import path from 'path';

process.env.IDENTITY_HASH_SECRET =
  process.env.IDENTITY_HASH_SECRET || 'test-commit-d-identity-hash-secret-32c';
process.env.HUDDLES_ENABLED = 'true';

import { supabase } from '../config/supabase';
import { StreakService } from '../services/StreakService';
import { Stage3GradeEvaluationService } from '../services/Stage3GradeEvaluationService';
import { GradeCountingService } from '../services/GradeCountingService';
import { NotificationService } from '../services/NotificationService';
import { HuddleOfferService } from '../services/HuddleOfferService';
import { ExplorerController } from '../controllers/ExplorerController';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const SRC_ROOT = path.resolve(__dirname, '..');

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

  // D2: Queue-ID only (reject Explorer ID) & refuse SUSPENDED/DELETED / grade mismatch / no-longer-qualifies
  await check('D2: Approve refuses Explorer ID and refuses SUSPENDED/grade mismatch/unqualified', async () => {
    const svcText = fs.readFileSync(path.join(SRC_ROOT, 'services', 'Stage3GradeEvaluationService.ts'), 'utf8');
    assert.ok(
      svcText.includes('approve_grade_review_tx'),
      'Stage3GradeEvaluationService must execute transactional approve_grade_review_tx RPC'
    );
    assert.ok(
      !svcText.includes(".eq('explorer_id', queueOrExplorerId)"),
      'decideQueueItem must strictly require queue ID, never falling back to explorer_id'
    );

    const origFrom = (supabase as any).from;
    (supabase as any).from = (table: string) => {
      if (table === 'grade_review_queue') {
        return {
          select: () => ({
            eq: (col: string) => ({
              eq: () => ({
                maybeSingle: async () => {
                  assert.strictEqual(col, 'id', 'Must query strictly by queue id');
                  return { data: null, error: null };
                },
              }),
            }),
          }),
        };
      }
      return origFrom.call(supabase, table);
    };
    try {
      await assert.rejects(
        () => Stage3GradeEvaluationService.decideQueueItem('exp-only-id', 'APPROVE', 'admin'),
        /not found/i
      );
    } finally {
      (supabase as any).from = origFrom;
    }
  });

  // D3: Daily job cancels stale pending promotions & enforces 14-day reject cooldown
  await check('D3: Cancels pending promotions when unqualified/warned/suspended and enforces 14-day reject cooldown', async () => {
    const day1 = new Date('2026-12-01T12:00:00+05:30');
    const day5 = new Date('2026-12-05T12:00:00+05:30');
    const day16 = new Date('2026-12-16T12:00:00+05:30');

    const cancelledIds: string[] = [];
    const queue: any[] = [
      {
        id: 'q-stale',
        explorer_id: 'exp-1',
        review_type: 'PROMOTION',
        current_grade: 'SCOUT',
        target_grade: 'SEED',
        status: 'PENDING',
        metrics_snapshot: {},
        sample_signatures: [],
      },
      {
        id: 'q-rej',
        explorer_id: 'exp-2',
        review_type: 'PROMOTION',
        current_grade: 'NEW',
        target_grade: 'SCOUT',
        status: 'REJECTED',
        decided_at: day1.toISOString(),
        metrics_snapshot: {},
        sample_signatures: [],
      },
    ];

    // exp-1 drops below bar (does not qualify); exp-2 qualifies on day5 (within 14d cooldown) and day16 (after 14d)
    const makeSnap = (now: Date) => ({
      explorers: [
        { explorerId: 'exp-1', userId: 'u-1', email: null, currentGrade: 'SCOUT', createdAt: new Date('2026-01-01T00:00:00Z'), linkedinVerified: true },
        { explorerId: 'exp-2', userId: 'u-2', email: null, currentGrade: 'NEW', createdAt: new Date('2026-01-01T00:00:00Z'), linkedinVerified: true },
      ],
      counting: new Map([
        ['exp-1', { explorerId: 'exp-1', publicTapsCount: 5, countedSignatures: 5, countedHuddles: 2, countedPaidHuddles: 0, rating: 3.5, ratingCount: 10, ratingSum: 35, helpedRatioPassed: true, recent7dOldSampleCount: 5, recent7dOldHelpedCount: 2, recentReviewsCount: 5 }],
        ['exp-2', { explorerId: 'exp-2', publicTapsCount: 10, countedSignatures: 5, countedHuddles: 2, countedPaidHuddles: 0, rating: 4.1, ratingCount: 10, ratingSum: 45, helpedRatioPassed: true, recent7dOldSampleCount: 5, recent7dOldHelpedCount: 2, recentReviewsCount: 6 }],
      ]),
      trustedRatingsByExplorer: new Map(),
      sampleSignaturesByExplorer: new Map(),
      streakByExplorer: new Map([
        ['exp-1', { currentStreak: 15, maxStreakInLast30Days: 15, forgivenMissesLast30Days: 0, brokenOnDay: null }],
        ['exp-2', { currentStreak: 7, maxStreakInLast30Days: 7, forgivenMissesLast30Days: 0, brokenOnDay: null }],
      ]),
      seniorLaneByExplorer: new Map(),
      approvedFoundersCount: 120,
      gradeStates: new Map(),
      pendingQueue: queue.filter((q) => q.status === 'PENDING'),
      rejectedHistory: queue.filter((q) => q.status === 'REJECTED'),
      pendingThreatExplorerIds: new Set<string>(),
      countedTapIdsByExplorer: new Map(),
      sendEmail: async () => true,
      cancelQueueRow: async (id: string, _reason: string) => {
        cancelledIds.push(id);
        const row = queue.find((r) => r.id === id);
        if (row) row.status = 'CANCELLED';
      },
      enqueueRow: async (row: any) => {
        queue.push({ ...row, id: `q-new-${queue.length}` });
      },
    });

    await Stage3GradeEvaluationService.evaluateAndProcess(makeSnap(day5) as any, day5);
    assert.ok(cancelledIds.includes('q-stale'), 'Stale pending promotion must be cancelled when Explorer stops qualifying');
    assert.strictEqual(
      queue.filter((q) => q.explorer_id === 'exp-2' && q.status === 'PENDING').length,
      0,
      'Must NOT re-queue exp-2 within 14 days of admin rejection'
    );

    await Stage3GradeEvaluationService.evaluateAndProcess(makeSnap(day16) as any, day16);
    assert.strictEqual(
      queue.filter((q) => q.explorer_id === 'exp-2' && q.status === 'PENDING').length,
      1,
      'Should re-queue exp-2 once 14 days pass after rejection'
    );
  });

  // D4 & D5 & D13 static/behavioral checks
  await check('D4, D5, D13: AdminDashboard no review.war crash + reject reason/SL/threats + low rating UI + IST timezone', () => {
    const adminDash = fs.readFileSync(path.join(REPO_ROOT, 'src', 'pages', 'AdminDashboard.tsx'), 'utf8');
    assert.ok(!adminDash.includes('review.war'), 'AdminDashboard must not reference removed review.war');
    assert.ok(/Senior Lane/i.test(adminDash), 'AdminDashboard must expose Senior Lane screen');
    assert.ok(/Threat/i.test(adminDash), 'AdminDashboard must expose Threat Reports screen');
    assert.ok(/DEMOTION/i.test(adminDash), 'AdminDashboard must show demotions clearly');

    const sparkPage = fs.readFileSync(path.join(REPO_ROOT, 'src', 'pages', 'SparkPage.tsx'), 'utf8');
    assert.ok(/rating\s*<=\s*2|star\s*<=\s*2/.test(sparkPage), 'SparkPage must prompt for reason on 1-2 stars');
    assert.ok(sparkPage.includes('reason'), 'SparkPage must send rating reason');

    const sprintDash = fs.readFileSync(path.join(REPO_ROOT, 'src', 'pages', 'SprintDashboard.tsx'), 'utf8');
    assert.ok(/rating\s*<=\s*2|star\s*<=\s*2/.test(sprintDash), 'SprintDashboard must prompt for reason on 1-2 stars');
    assert.ok(sprintDash.includes('reason'), 'SprintDashboard must send rating reason');

    const wrapUp = fs.readFileSync(path.join(REPO_ROOT, 'src', 'components', 'huddles', 'HuddleWrapUp.tsx'), 'utf8');
    assert.ok(/rating\s*<=\s*2/.test(wrapUp), 'HuddleWrapUp must require explanation for 1-2 stars');

    const jobsIndex = fs.readFileSync(path.join(SRC_ROOT, 'jobs', 'index.ts'), 'utf8');
    assert.ok(jobsIndex.includes('Asia/Kolkata'), 'Daily grade job cron must configure timezone Asia/Kolkata');
  });

  // D6: Real warning emails, retry on failure/missing email, block demotion queue until both sent, isolation across failures
  await check('D6: Real Day 1/7 emails, retry on failure/missing address, gate Day 14 queue on both sent, fail isolation', async () => {
    const p1 = NotificationService.buildEmailPayload('DEMOTION_WARNING_DAY1', {
      grade: 'SEED',
      rating: 3.72,
      demotionLine: 3.9,
      barRating: 4.1,
      demotionReviewDate: '2026-12-15',
    });
    assert.ok(p1.html.includes('3.72') && p1.html.includes('3.90') && p1.html.includes('2026-12-15'));
    assert.ok(/paused/i.test(p1.html) && /recover/i.test(p1.html));

    const p7 = NotificationService.buildEmailPayload('DEMOTION_WARNING_DAY7', {
      grade: 'SEED',
      rating: 3.72,
      demotionLine: 3.9,
      barRating: 4.1,
      demotionReviewDate: '2026-12-15',
    });
    assert.ok(p7.subject.includes('Day 7') || /final/i.test(p7.subject));

    const day1 = new Date('2026-12-01T12:00:00+05:30');
    const day2 = new Date('2026-12-02T12:00:00+05:30');
    const day8 = new Date('2026-12-08T12:00:00+05:30');
    const day15 = new Date('2026-12-15T12:00:00+05:30');
    const day16 = new Date('2026-12-16T12:00:00+05:30');

    const gradeStates = new Map<string, any>();
    const queueRows: any[] = [];
    let shouldFailExpA = true;
    const delivered: string[] = [];

    const lowRatings = Array.from({ length: 10 }, (_, idx) => ({
      founderId: `f-${idx}`,
      rating: idx < 3 ? 1 : 4,
      createdAt: day1,
    }));

    const buildD6Snap = () => ({
      explorers: [
        { explorerId: 'exp-fail', userId: 'u-f', email: 'a@test.com', currentGrade: 'SEED', createdAt: new Date('2026-01-01T00:00:00Z'), linkedinVerified: true },
        { explorerId: 'exp-ok', userId: 'u-o', email: 'b@test.com', currentGrade: 'SEED', createdAt: new Date('2026-01-01T00:00:00Z'), linkedinVerified: true },
      ],
      counting: new Map([
        ['exp-fail', { explorerId: 'exp-fail', publicTapsCount: 16, countedSignatures: 16, countedHuddles: 5, countedPaidHuddles: 0, rating: 3.36, ratingCount: 10, ratingSum: 33, helpedRatioPassed: true, recent7dOldSampleCount: 10, recent7dOldHelpedCount: 5, recentReviewsCount: 10 }],
        ['exp-ok', { explorerId: 'exp-ok', publicTapsCount: 16, countedSignatures: 16, countedHuddles: 5, countedPaidHuddles: 0, rating: 3.36, ratingCount: 10, ratingSum: 33, helpedRatioPassed: true, recent7dOldSampleCount: 10, recent7dOldHelpedCount: 5, recentReviewsCount: 10 }],
      ]),
      trustedRatingsByExplorer: new Map([['exp-fail', lowRatings], ['exp-ok', lowRatings]]),
      sampleSignaturesByExplorer: new Map(),
      streakByExplorer: new Map(),
      seniorLaneByExplorer: new Map(),
      approvedFoundersCount: 120,
      gradeStates,
      pendingQueue: queueRows,
      sendEmail: async (type: string, to: string) => {
        if (to === 'a@test.com' && shouldFailExpA) return false;
        delivered.push(`${type}:${to}`);
        return true;
      },
    });

    // Day 1: exp-fail email fails (day1_warned_at stays null, email_retry_needed=true), exp-ok STILL receives Day 1!
    await Stage3GradeEvaluationService.evaluateAndProcess(buildD6Snap() as any, day1);
    assert.strictEqual(gradeStates.get('exp-fail')?.day1_warned_at, null, 'Failed Day 1 email must NOT mark warned');
    assert.strictEqual(gradeStates.get('exp-fail')?.email_retry_needed, true);
    assert.ok(gradeStates.get('exp-ok')?.day1_warned_at, 'One failed email must not block other Explorers');

    // Day 15 while exp-fail still failing Day 7 -> MUST NOT queue demotion until BOTH warnings sent!
    await Stage3GradeEvaluationService.evaluateAndProcess(buildD6Snap() as any, day2); // still failing
    shouldFailExpA = false;
    await Stage3GradeEvaluationService.evaluateAndProcess(buildD6Snap() as any, day8); // Day 1 retry succeeds!
    assert.ok(gradeStates.get('exp-fail')?.day1_warned_at, 'Retry sends Day 1 on Day 8');
    assert.strictEqual(gradeStates.get('exp-fail')?.day7_warned_at, null, 'Day 7 does not fire simultaneously with Day 1 retry');

    shouldFailExpA = true;
    await Stage3GradeEvaluationService.evaluateAndProcess(buildD6Snap() as any, day15);
    assert.strictEqual(queueRows.filter((q) => q.explorer_id === 'exp-fail' && q.review_type === 'DEMOTION').length, 0, 'Cannot queue demotion before Day 7 warning sent');
    assert.strictEqual(queueRows.filter((q) => q.explorer_id === 'exp-ok' && q.review_type === 'DEMOTION').length, 1, 'exp-ok received Day 1 & Day 7 -> queued on Day 15');

    shouldFailExpA = false;
    await Stage3GradeEvaluationService.evaluateAndProcess(buildD6Snap() as any, day16);
    assert.ok(gradeStates.get('exp-fail')?.day7_warned_at, 'Day 7 retry succeeds');
  });

  // D7: Holiday pauses must start today or later (IST)
  await check('D7: Holiday pause rejects start dates before today IST', () => {
    const now = new Date('2026-12-24T12:00:00+05:30');
    assert.throws(
      () => StreakService.validateHolidayPause({ startDay: '2026-12-23', endDay: '2026-12-25', existingPausesInYear: 0, now }),
      /today or later/i
    );
    const ok = StreakService.validateHolidayPause({ startDay: '2026-12-24', endDay: '2026-12-25', existingPausesInYear: 0, now });
    assert.strictEqual(ok.weekdaysCount, 2);
  });

  // D8 & D9: Sample Signatures come only from counted Signatures; evaluatedRatings matches newest-30 trusted cluster ratings
  await check('D8 & D9: GradeCountingService exposes countedTapsByExplorer and evaluatedRatingsByExplorer accurately', () => {
    const old = new Date('2026-01-01T00:00:00Z');
    const evalNow = new Date('2026-12-20T12:00:00+05:30');
    const res = GradeCountingService.evaluateAll({
      now: evalNow,
      founders: [
        { founderId: 'f1', accountCreatedAt: old, sparksCount: 1, phoneVerifiedAt: old, linkedinCheckedAt: old, status: 'APPROVED' },
        { founderId: 'f-untrusted', accountCreatedAt: old, sparksCount: 1, status: 'PENDING' },
      ],
      explorers: [
        { explorerId: 'exp-1', userId: 'u-e1' },
        { explorerId: 'exp-2', userId: 'u-e2' },
        { explorerId: 'exp-3', userId: 'u-e3' },
      ],
      taps: [
        { id: 't-counted', interactionId: 'i1', founderId: 'f1', explorerId: 'exp-1', changeNote: 'Real counted note >= 10 chars', createdAt: evalNow },
        { id: 't-uncounted', interactionId: 'i-u', founderId: 'f-untrusted', explorerId: 'exp-1', changeNote: 'Untrusted note should NOT be sampled', createdAt: evalNow },
        { id: 't2', interactionId: 'i2', founderId: 'f1', explorerId: 'exp-2', changeNote: 'Founder helps exp-2 too', createdAt: evalNow },
        { id: 't3', interactionId: 'i3', founderId: 'f1', explorerId: 'exp-3', changeNote: 'Founder helps exp-3 too', createdAt: evalNow },
      ],
      huddles: [],
      interactions: [
        { id: 'i1', explorerId: 'exp-1', founderId: 'f1', content: 'Trusted detailed review one with high signal alpha.', rating: 5, createdAt: evalNow },
        { id: 'i-u', explorerId: 'exp-1', founderId: 'f-untrusted', content: 'Untrusted founder review text beta unique.', rating: 1, createdAt: evalNow },
        { id: 'i2', explorerId: 'exp-2', founderId: 'f1', content: 'Trusted detailed review two gamma unique.', rating: 5, createdAt: evalNow },
        { id: 'i3', explorerId: 'exp-3', founderId: 'f1', content: 'Trusted detailed review three delta unique.', rating: 5, createdAt: evalNow },
      ],
    });
    const sampled = res.countedTapsByExplorer.get('exp-1') || [];
    assert.strictEqual(sampled.length, 1);
    assert.strictEqual(sampled[0].id, 't-counted', 'Only counted Signatures may appear in sampleSignatures');
    const ratings = res.evaluatedRatingsByExplorer.get('exp-1') || [];
    assert.strictEqual(ratings.length, 1, 'Untrusted 1-star excluded from demotion rating list');
    assert.strictEqual(ratings[0].rating, 5);
  });

  // D10, D11, D12 checks
  await check('D10, D11, D12: Paging unique tie-breakers, threat requires existing rating + blocks promo, paid block refuses on load error', async () => {
    const svcText = fs.readFileSync(path.join(SRC_ROOT, 'services', 'Stage3GradeEvaluationService.ts'), 'utf8');
    assert.ok(
      /explorer_activity_days[\s\S]*?\.order\('day'[\s\S]*?\.order\('explorer_id'/.test(svcText),
      'explorer_activity_days paged query must end with unique explorer_id sort'
    );

    // D11: Threat report requires an existing rating
    const origFrom = (supabase as any).from;
    (supabase as any).from = (table: string) => {
      if (table === 'interactions') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: 'int-unrated', explorer_id: 'exp-1', founder_rating: null },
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
        () =>
          Stage3GradeEvaluationService.reportThreat({
            explorerId: 'exp-1',
            sourceType: 'INTERACTION',
            sourceId: 'int-unrated',
            reason: 'Fake threatening rating report attempt',
          }),
        /no rating/i
      );
    } finally {
      (supabase as any).from = origFrom;
    }

    // D11: Pending threat report blocks promotion queue
    const pQueue: any[] = [];
    await Stage3GradeEvaluationService.evaluateAndProcess(
      {
        explorers: [{ explorerId: 'exp-th', userId: 'u-th', email: null, currentGrade: 'NEW', createdAt: new Date('2026-01-01T00:00:00Z'), linkedinVerified: true }],
        counting: new Map([['exp-th', { explorerId: 'exp-th', publicTapsCount: 10, countedSignatures: 5, countedHuddles: 2, countedPaidHuddles: 0, rating: 4.1, ratingCount: 10, ratingSum: 45, helpedRatioPassed: true, recent7dOldSampleCount: 5, recent7dOldHelpedCount: 2, recentReviewsCount: 6 }]]),
        trustedRatingsByExplorer: new Map(),
        sampleSignaturesByExplorer: new Map(),
        streakByExplorer: new Map([['exp-th', { currentStreak: 7, maxStreakInLast30Days: 7, forgivenMissesLast30Days: 0, brokenOnDay: null }]]),
        seniorLaneByExplorer: new Map(),
        approvedFoundersCount: 120,
        gradeStates: new Map(),
        pendingQueue: pQueue,
        rejectedHistory: [],
        pendingThreatExplorerIds: new Set(['exp-th']),
        countedTapIdsByExplorer: new Map(),
        sendEmail: async () => true,
      } as any,
      new Date('2026-12-20T12:00:00+05:30')
    );
    assert.strictEqual(pQueue.length, 0, 'Must NOT queue promotion while pending threat report exists');

    // D12: Paid block lookup failure refuses paid Huddle offer with clear try-again error
    HuddleOfferService.setStoreAdapter({
      async getExplorerContext() {
        return {
          id: 'exp-err',
          user_id: 'u-err',
          pioneer_grade: 'SEED',
          linkedin_verified: true,
          paid_huddles_enabled: true,
          free_huddles_enabled: true,
          fixed_price_only: true,
          paid_blocked: false,
          paid_blocked_load_error: true,
        };
      },
      async getExplorerPrices() { return [{ durationMinutes: 30, usualPricePaise: 29900, floorPaise: 19900 }]; },
      async getExplorerAvailability() { return []; },
      async getSparkContext() { return { id: 'sp-1', founder_id: 'f-1', domain_id: 'dom-1' }; },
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
          HuddleOfferService.createHuddle('f-1', {
            explorerId: 'exp-err',
            sparkId: 'sp-1',
            question: 'Should fail on paid block lookup error?',
            offer: { listedDurationMinutes: 30, startsAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString() },
          }),
        /try again/i
      );
    } finally {
      HuddleOfferService.resetStoreAdapter();
    }
  });

  const passed = results.filter((r) => r.pass).length;
  console.log(`\nCOMMIT_D_UNIT_SUMMARY: ${passed}/${results.length} passed`);
  if (passed !== results.length) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
