import './testEnv';
import assert from 'assert';
import fs from 'fs';
import path from 'path';

process.env.IDENTITY_HASH_SECRET =
  process.env.IDENTITY_HASH_SECRET || 'test-commit-e-identity-hash-secret-32c';

import { NotificationService } from '../services/NotificationService';
import { Stage3GradeEvaluationService } from '../services/Stage3GradeEvaluationService';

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

  // E1: 14-day clock starts on actual Day 1 delivery; Day 7 goes out 7+ days later; demotion queued >=14d after Day 1 & >=7d after Day 7; matching review dates; paid paused from Day 1 bad check
  await check('E1: 14-day clock starts when Day 1 delivered, matching review dates, 7+ days after Day 7 gate, paid paused from first bad check', async () => {
    const dayBadFirst = new Date('2026-12-01T12:00:00+05:30');
    const day1Delivered = new Date('2026-12-03T12:00:00+05:30'); // 2 days late! Review date must be Dec 17
    const day9TooEarlyForDay7 = new Date('2026-12-09T12:00:00+05:30'); // only 6d after Dec 3 -> no Day 7 yet
    const day10Fail = new Date('2026-12-10T12:00:00+05:30'); // 7d after Dec 3, but fails
    const day13DeliveredDay7 = new Date('2026-12-13T12:00:00+05:30'); // Day 7 succeeds on Dec 13 -> review date STILL Dec 17
    const day17 = new Date('2026-12-17T12:00:00+05:30'); // 14d after Day 1, but only 4d after Day 7 -> MUST NOT queue yet
    const day20 = new Date('2026-12-20T12:00:00+05:30'); // 17d after Day 1 AND 7d after Day 7 -> QUEUE NOW!

    const gradeStates = new Map<string, any>();
    const queueRows: any[] = [];
    const deliveredEmails: Array<{ type: string; reviewDate: string; sentAt: string }> = [];
    let allowSend = false;

    const ratings = Array.from({ length: 10 }, (_, idx) => ({
      founderId: `f-${idx}`,
      rating: idx < 3 ? 1 : 4,
      createdAt: dayBadFirst,
    }));

    const snap = () => ({
      explorers: [
        {
          explorerId: 'exp-e1',
          userId: 'u-e1',
          email: 'explorer-e1@test.com',
          currentGrade: 'SEED',
          createdAt: new Date('2026-01-01T00:00:00Z'),
          linkedinVerified: true,
        },
      ],
      counting: new Map([
        [
          'exp-e1',
          {
            explorerId: 'exp-e1',
            publicTapsCount: 16,
            countedSignatures: 16,
            countedHuddles: 5,
            countedPaidHuddles: 0,
            rating: 3.36,
            ratingCount: 10,
            ratingSum: 33,
            helpedRatioPassed: true,
            recent7dOldSampleCount: 10,
            recent7dOldHelpedCount: 5,
            recentReviewsCount: 10,
          },
        ],
      ]),
      trustedRatingsByExplorer: new Map([['exp-e1', ratings]]),
      sampleSignaturesByExplorer: new Map(),
      streakByExplorer: new Map(),
      seniorLaneByExplorer: new Map(),
      approvedFoundersCount: 120,
      gradeStates,
      pendingQueue: queueRows,
      sendEmail: async (type: string, _to: string, now: Date, payload?: Record<string, any>) => {
        if (!allowSend) return false;
        deliveredEmails.push({
          type,
          reviewDate: payload?.demotionReviewDate,
          sentAt: now.toISOString(),
        });
        return true;
      },
    });

    // Dec 1: fails -> paid_blocked MUST be true immediately, day1_warned_at null
    await Stage3GradeEvaluationService.evaluateAndProcess(snap() as any, dayBadFirst);
    assert.strictEqual(gradeStates.get('exp-e1')?.paid_blocked, true, 'Paid Huddles paused from first bad check');
    assert.strictEqual(gradeStates.get('exp-e1')?.day1_warned_at, null);

    // Dec 3: Day 1 succeeds -> clock starts Dec 3 (reviewDate = 2026-12-17)
    allowSend = true;
    await Stage3GradeEvaluationService.evaluateAndProcess(snap() as any, day1Delivered);
    assert.strictEqual(deliveredEmails.length, 1);
    assert.strictEqual(deliveredEmails[0].type, 'DEMOTION_WARNING_DAY1');
    assert.strictEqual(deliveredEmails[0].reviewDate, '2026-12-17');

    // Dec 9 (6d after Dec 3): NOT 7+ days after Day 1 -> NO Day 7 email!
    await Stage3GradeEvaluationService.evaluateAndProcess(snap() as any, day9TooEarlyForDay7);
    assert.strictEqual(deliveredEmails.length, 1, 'Day 7 must wait 7+ days after actual Day 1 delivery');

    // Dec 10 (7d after Dec 3): fails to deliver
    allowSend = false;
    await Stage3GradeEvaluationService.evaluateAndProcess(snap() as any, day10Fail);
    assert.strictEqual(gradeStates.get('exp-e1')?.day7_warned_at, null);

    // Dec 13 (10d after Dec 3): Day 7 succeeds -> reviewDate MUST match Day 1 email ('2026-12-17')!
    allowSend = true;
    await Stage3GradeEvaluationService.evaluateAndProcess(snap() as any, day13DeliveredDay7);
    assert.strictEqual(deliveredEmails.length, 2);
    assert.strictEqual(deliveredEmails[1].type, 'DEMOTION_WARNING_DAY7');
    assert.strictEqual(
      deliveredEmails[1].reviewDate,
      deliveredEmails[0].reviewDate,
      'Review date in Day 7 email must match Day 1 email'
    );

    // Dec 17 (14d after Day 1, only 4d after Day 7): MUST NOT queue demotion yet!
    await Stage3GradeEvaluationService.evaluateAndProcess(snap() as any, day17);
    assert.strictEqual(queueRows.length, 0, 'Must wait 7+ days after Day 7 email before queueing demotion');

    // Dec 20 (17d after Day 1 AND 7d after Day 7): queues DEMOTION!
    await Stage3GradeEvaluationService.evaluateAndProcess(snap() as any, day20);
    assert.strictEqual(queueRows.length, 1);
    assert.strictEqual(queueRows[0].review_type, 'DEMOTION');
  });

  // E2: Missing RESEND_API_KEY means warning emails count as NOT sent; only tests can opt in to test mock; key never printed
  await check('E2: Missing RESEND_API_KEY returns success:false for warning emails unless test-only mock enabled', async () => {
    const prevKey = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    try {
      const res1 = await NotificationService.send({
        type: 'DEMOTION_WARNING_DAY1',
        recipientEmail: 'real@explorer.com',
        data: { grade: 'SEED', rating: 3.5, demotionLine: 3.9, demotionReviewDate: '2026-12-17' },
      });
      assert.strictEqual(res1.success, false, 'DEMOTION_WARNING_DAY1 without RESEND_API_KEY must return { success: false }');

      const res2 = await NotificationService.send({
        type: 'DEMOTION_WARNING_DAY7',
        recipientEmail: 'real@explorer.com',
        data: { grade: 'SEED', rating: 3.5, demotionLine: 3.9, demotionReviewDate: '2026-12-17' },
      });
      assert.strictEqual(res2.success, false, 'DEMOTION_WARNING_DAY7 without RESEND_API_KEY must return { success: false }');

      // Test-only mock helper works ONLY when NODE_ENV === 'test'
      NotificationService.setTestMockSender(async () => ({ success: true, id: 'test-mock-1' }));
      try {
        const mockRes = await NotificationService.send({
          type: 'DEMOTION_WARNING_DAY1',
          recipientEmail: 'real@explorer.com',
          data: { grade: 'SEED', rating: 3.5, demotionLine: 3.9, demotionReviewDate: '2026-12-17' },
        });
        assert.strictEqual(mockRes.success, true);
      } finally {
        NotificationService.setTestMockSender(null);
      }
    } finally {
      if (prevKey !== undefined) process.env.RESEND_API_KEY = prevKey;
    }

    const nsText = fs.readFileSync(
      path.resolve(__dirname, '../services/NotificationService.ts'),
      'utf8'
    );
    assert.ok(!/console\.log\(.*RESEND_API_KEY/i.test(nsText), 'Must never log RESEND_API_KEY');
  });

  const passed = results.filter((r) => r.pass).length;
  console.log(`\nCOMMIT_E_SUMMARY: ${passed}/${results.length} passed`);
  if (passed !== results.length) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
