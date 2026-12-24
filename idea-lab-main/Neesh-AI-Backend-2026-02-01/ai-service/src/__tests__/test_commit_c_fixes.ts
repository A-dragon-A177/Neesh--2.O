import './testEnv';
import assert from 'assert';
import fs from 'fs';
import path from 'path';

import { CashfreeService } from '../services/CashfreeService';
import { HuddlePaymentService } from '../services/HuddlePaymentService';
import { HuddleService } from '../services/HuddleService';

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

  const FRONTEND_SRC = path.resolve(__dirname, '../../../../src');

  // C1: Payer hashing/saving failure must NEVER block confirmed payment or late refund, logs audit without raw payer ID, and supports safe retry
  await check('C1: Payer hash failure (missing secret or DB failure) never blocks confirmed payment and logs clean audit + supports retry', async () => {
    process.env.HUDDLES_ENABLED = 'true';
    process.env.CASHFREE_MOCK = 'true';

    // Case 1: Missing IDENTITY_HASH_SECRET
    const savedSecret = process.env.IDENTITY_HASH_SECRET;
    delete process.env.IDENTITY_HASH_SECRET;

    const audits: any[] = [];
    const ledgers = new Set<string>();
    let currentHuddle: any = {
      id: 'c1-hdl-1',
      kind: 'HUDDLE',
      founder_id: 'f-c1',
      explorer_id: 'e-c1',
      agreed_price_paise: 49900,
      agreed_duration_minutes: 60,
      starts_at: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
      pay_by: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      state: 'AGREED',
      is_free: false,
      cashfree_order_id: 'HDL_C1_1',
      split_status: null,
      paid_at: null,
      version: 0,
    };

    try {
      CashfreeService.clearMockState();
      CashfreeService.setMockOrderStatus('HDL_C1_1', {
        orderId: 'HDL_C1_1',
        cfOrderId: 'cf_c1_1',
        orderStatus: 'PAID',
        orderAmount: 516.66,
        orderCurrency: 'INR',
      });

      HuddleService.setStoreAdapter({
        async compareAndSwapState({ huddleId, fromState, toState, expectedVersion, patch }) {
          if (huddleId !== currentHuddle.id || currentHuddle.state !== fromState || currentHuddle.version !== expectedVersion) {
            return null;
          }
          currentHuddle = { ...currentHuddle, ...patch, state: toState, version: expectedVersion + 1 };
          return currentHuddle;
        },
        async getHuddleById(id) {
          return id === currentHuddle.id ? currentHuddle : null;
        },
        async insertEvent() {},
        async getExplorerUserId() {
          return 'u-e-c1';
        },
      });

      const recordedPayers: any[] = [];
      let failDbWrite = false;
      HuddlePaymentService.setStoreAdapter({
        async getHuddleByOrderId(orderId) {
          return orderId === 'HDL_C1_1' ? currentHuddle : null;
        },
        async getHuddleById(id) {
          return id === currentHuddle.id ? currentHuddle : null;
        },
        async saveOrderId() {},
        async updateSplitStatus(id, status) {
          if (id === currentHuddle.id) currentHuddle.split_status = status;
        },
        async getExplorerVendorId() {
          return 'v_c1';
        },
        async hasLedgerIdempotencyKey(key) {
          return ledgers.has(key);
        },
        async recordLedgerEntry(entry) {
          if (entry.idempotencyKey) ledgers.add(entry.idempotencyKey);
        },
        async logSecurityAudit(params) {
          audits.push(params);
        },
        async recordPayerHash(input) {
          if (failDbWrite) throw new Error('Simulated payer hash DB error');
          recordedPayers.push(input);
        },
      });

      const webhookRes = await HuddlePaymentService.processWebhookOrder({
        orderId: 'HDL_C1_1',
        paymentId: 'pay_c1_1',
        payerIdentifier: 'upi:secretbuyer@okicici',
        sourceIp: '127.0.0.1',
      });

      assert.strictEqual(webhookRes.status, 'success', 'Missing IDENTITY_HASH_SECRET must NOT fail webhook confirmation');
      assert.strictEqual(currentHuddle.state, 'SCHEDULED', 'Huddle must still transition to SCHEDULED');
      assert.ok(audits.some((a) => a.eventType === 'huddle_payer_hash_record_failed'), 'Must log security audit on failure');
      assert.ok(
        !JSON.stringify(audits).includes('secretbuyer@okicici'),
        'security_audit_log must NOT contain raw payer ID'
      );

      // Replayed webhook must remain idempotent
      const replayRes = await HuddlePaymentService.processWebhookOrder({
        orderId: 'HDL_C1_1',
        paymentId: 'pay_c1_1',
        payerIdentifier: 'upi:secretbuyer@okicici',
      });
      assert.strictEqual(replayRes.reason, 'already_processed');
      assert.strictEqual(currentHuddle.version, 1);

      // Case 2: Simulated DB write failure + safe retry
      process.env.IDENTITY_HASH_SECRET = 'test-c1-secret-must-be-32-chars!!';
      failDbWrite = true;
      currentHuddle = { ...currentHuddle, state: 'AGREED', paid_at: null, split_status: null, version: 0 };
      ledgers.clear();

      const res2 = await HuddlePaymentService.processWebhookOrder({
        orderId: 'HDL_C1_1',
        paymentId: 'pay_c1_2',
        payerIdentifier: 'upi:retrybuyer@okicici',
      });
      assert.strictEqual(res2.status, 'success', 'DB payer write error must NOT fail webhook confirmation');
      assert.strictEqual(currentHuddle.state, 'SCHEDULED');

      failDbWrite = false;
      assert.strictEqual(
        typeof (HuddlePaymentService as any).retryRecordPayerHash,
        'function',
        'HuddlePaymentService.retryRecordPayerHash must exist'
      );
      await (HuddlePaymentService as any).retryRecordPayerHash({
        huddleId: currentHuddle.id,
        orderId: 'HDL_C1_1',
        founderId: currentHuddle.founder_id,
        explorerId: currentHuddle.explorer_id,
        payerIdentifier: 'upi:retrybuyer@okicici',
      });
      assert.strictEqual(recordedPayers.length, 1);
      assert.match(recordedPayers[0].payerHash, /^[0-9a-f]{64}$/);
    } finally {
      HuddleService.resetStoreAdapter();
      HuddlePaymentService.resetStoreAdapter();
      CashfreeService.clearMockState();
      if (savedSecret === undefined) delete process.env.IDENTITY_HASH_SECRET;
      else process.env.IDENTITY_HASH_SECRET = savedSecret;
    }
  });

  // C2: Require IDENTITY_HASH_SECRET at startup when HUDDLES_ENABLED is on
  await check('C2: assertHuddleIdentityStartupConfig throws when HUDDLES_ENABLED=true and IDENTITY_HASH_SECRET missing', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const flags = require('../config/featureFlags');
    assert.strictEqual(typeof flags.assertHuddleIdentityStartupConfig, 'function', 'assertHuddleIdentityStartupConfig must exist');
    const savedEnabled = process.env.HUDDLES_ENABLED;
    const savedSecret = process.env.IDENTITY_HASH_SECRET;
    try {
      process.env.HUDDLES_ENABLED = 'true';
      delete process.env.IDENTITY_HASH_SECRET;
      assert.throws(() => flags.assertHuddleIdentityStartupConfig(), /IDENTITY_HASH_SECRET/i);
    } finally {
      if (savedEnabled === undefined) delete process.env.HUDDLES_ENABLED;
      else process.env.HUDDLES_ENABLED = savedEnabled;
      if (savedSecret === undefined) delete process.env.IDENTITY_HASH_SECRET;
      else process.env.IDENTITY_HASH_SECRET = savedSecret;
    }
    const validateSrc = fs.readFileSync(path.resolve(__dirname, '../config/validateEnv.ts'), 'utf8');
    assert.ok(validateSrc.includes('assertHuddleIdentityStartupConfig'), 'validateEnv.ts must check IDENTITY_HASH_SECRET when HUDDLES_ENABLED=true');
  });

  // C3: usePitches retries sleeping server, shows Try again button, never shows made-up startups
  await check('C3: usePitches retries sleeping server without made-up startups and PitchFeed/SharedPitchFeed have Try again button', () => {
    const usePitchesSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'hooks', 'usePitches.ts'), 'utf8');
    assert.ok(!usePitchesSrc.includes('PayLedger') && !usePitchesSrc.includes('NexaFlow') && !usePitchesSrc.includes('FALLBACK_PITCHES'), 'usePitches must never show made-up startups');
    assert.ok(usePitchesSrc.includes('error') && usePitchesSrc.includes('isWakingServer'), 'usePitches must expose retry/waking state and error');

    const pitchFeedSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'pages', 'PitchFeed.tsx'), 'utf8');
    const sharedFeedSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'pages', 'SharedPitchFeed.tsx'), 'utf8');
    assert.ok(pitchFeedSrc.includes('Try again'), 'PitchFeed must render a "Try again" button on error');
    assert.ok(sharedFeedSrc.includes('Try again'), 'SharedPitchFeed must render a "Try again" button on error');
  });

  // C4: Direct browser fallbacks removed and pitch view counted once per session
  await check('C4: Direct Supabase fallbacks removed from usePromotions, useValidatedBuyers, ProjectOverview, useNotifications, PitchFeed, SharedPitchFeed, BlogPreview', () => {
    const checkFileNoMatch = (relPath: string, banned: string[], msg: string) => {
      const content = fs.readFileSync(path.join(FRONTEND_SRC, relPath), 'utf8');
      for (const b of banned) {
        assert.ok(!content.includes(b), `${relPath}: ${msg} (found ${b})`);
      }
    };

    checkFileNoMatch('hooks/usePromotions.ts', ['.from("blog_promotions"', '.from("blogs"', '.from("projects"'], 'must use backend only');
    checkFileNoMatch('hooks/useValidatedBuyers.ts', ['.from("audience_members"'], 'must use backend only');
    checkFileNoMatch('components/project/ProjectOverview.tsx', ['.from("question_clusters"', '.from("audience_members"', '.from("audience_questions"'], 'must use backend only');
    checkFileNoMatch('hooks/useNotifications.ts', ['question_clusters'], 'must not subscribe directly to locked question_clusters');
    checkFileNoMatch('pages/PitchFeed.tsx', ['pitch_view_count'], 'must not update pitch_view_count directly from browser');
    checkFileNoMatch('pages/SharedPitchFeed.tsx', ['pitch_view_count'], 'must not update pitch_view_count directly from browser');
    checkFileNoMatch('pages/BlogPreview.tsx', ['pitch_view_count'], 'must not update pitch_view_count directly from browser');
  });

  const failed = results.filter((r) => !r.pass);
  console.log(`\nCOMMIT_C_SUMMARY: ${results.length - failed.length}/${results.length} passed (${failed.length} failed)`);
  if (failed.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
