import './testEnv';
import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';
import { supabaseAuth } from '../middleware/supabaseAuth';
import { CashfreeService } from '../services/CashfreeService';
import { HuddlePaymentService, HuddlePaymentStoreAdapter } from '../services/HuddlePaymentService';
import { HuddleCompletionService, HuddleCompletionStoreAdapter } from '../services/HuddleCompletionService';
import { HuddleOfferService, HuddleOfferStoreAdapter } from '../services/HuddleOfferService';
import { HuddleAdminService, HuddleAdminStoreAdapter } from '../services/HuddleAdminService';
import { HuddleService, HuddleStateStoreAdapter, ALLOWED_TRANSITIONS, HuddleError, HuddleRow } from '../services/HuddleService';
import { HuddleTimersJob, HuddleTimersStoreAdapter, runHuddleTimersJob } from '../jobs/HuddleTimersJob';
import { WebhookController } from '../controllers/WebhookController';
import { NotificationService } from '../services/NotificationService';
import { ExplorerCardCache } from '../services/ExplorerCardCache';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const MIGRATIONS_DIR = path.join(REPO_ROOT, 'supabase', 'migrations');

function mockRes() {
  const out: { statusCode: number; body: any } = { statusCode: 200, body: null };
  const res = {
    status(code: number) {
      out.statusCode = code;
      return this;
    },
    json(payload: any) {
      out.body = payload;
      return this;
    },
  } as unknown as Response;
  return { res, out };
}

async function testIssue1_AdminAuthAndAuditPolicy() {
  const { supabase: sbClient } = await import('../config/supabase');
  const origFrom = sbClient.from.bind(sbClient);
  (sbClient as any).from = (tbl: string) =>
    tbl === 'users'
      ? {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { status: 'ACTIVE', deleted_at: null, sessions_revoked_at: null },
                error: null,
              }),
            }),
          }),
        }
      : origFrom(tbl);
  process.env.SUPABASE_JWT_SECRET = 'test-jwt-secret-issue1';

  // Escalation attempt via user_metadata.role = 'ADMIN' must NOT produce req.user.role === 'ADMIN'
  const spoofedToken = jwt.sign(
    { sub: 'attacker-1', email: 'a@x.com', user_metadata: { role: 'ADMIN' }, app_metadata: { role: 'FOUNDER' } },
    process.env.SUPABASE_JWT_SECRET
  );
  const req1 = { method: 'GET', headers: { authorization: `Bearer ${spoofedToken}` } } as unknown as Request;
  const r1 = mockRes();
  let nextCalled = false;
  await supabaseAuth(req1, r1.res, (() => { nextCalled = true; }) as NextFunction);
  assert.strictEqual(nextCalled, true);
  assert.notStrictEqual(req1.user?.role, 'ADMIN', 'Issue 1 FAIL: user_metadata.role=ADMIN escalated to ADMIN');

  // Check migrations include the hardening migration and no later migration re-enables user_metadata ADMIN
  const migFiles = fs.readdirSync(MIGRATIONS_DIR).sort();
  const hardeningFile = migFiles.find((f) => f.includes('huddles_security_hardening')) || migFiles[migFiles.length - 1];
  const hardeningSql = fs.readFileSync(path.join(MIGRATIONS_DIR, hardeningFile), 'utf8');
  assert.ok(
    hardeningSql.includes('admin_view_security_audit_log') && hardeningSql.includes('app_metadata'),
    'Issue 1 FAIL: hardening migration must replace admin_view_security_audit_log to use app_metadata'
  );
}

async function testIssue2_3_4_MigrationHardening() {
  const migFiles = fs.readdirSync(MIGRATIONS_DIR).sort();
  const allSql = migFiles.map((f) => fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8')).join('\n');
  const hardeningFile = migFiles.find((f) => f.includes('huddles_security_hardening')) || migFiles[migFiles.length - 1];
  const latestSql = fs.readFileSync(path.join(MIGRATIONS_DIR, hardeningFile), 'utf8');

  // Issue 2: explorer_private table + service_role only + drop private columns from explorer_profiles
  assert.ok(latestSql.includes('CREATE TABLE IF NOT EXISTS explorer_private'), 'Issue 2 FAIL: explorer_private table missing');
  assert.ok(latestSql.includes('REVOKE ALL ON TABLE explorer_private FROM PUBLIC, anon, authenticated'), 'Issue 2 FAIL: explorer_private privileges not revoked');
  assert.ok(latestSql.includes('DROP COLUMN IF EXISTS cashfree_vendor_id'), 'Issue 2 FAIL: private columns not dropped from explorer_profiles');

  // Issue 3: drop FOR ALL explorer_own_profile, restrict columns
  assert.ok(latestSql.includes('DROP POLICY IF EXISTS "explorer_own_profile" ON explorer_profiles'), 'Issue 3 FAIL: FOR ALL explorer_own_profile policy not dropped');
  assert.ok(
    latestSql.includes('REVOKE INSERT, UPDATE, DELETE ON TABLE explorer_profiles FROM PUBLIC, anon, authenticated') &&
      latestSql.includes('GRANT UPDATE (display_name, bio'),
    'Issue 3 FAIL: column-level UPDATE restriction missing on explorer_profiles'
  );

  // Issue 4: revoke anon/authenticated on public_showcase_notes & explorer_domain_huddles; no founder_id in public_showcase_notes
  assert.ok(latestSql.includes('REVOKE ALL ON public_showcase_notes FROM PUBLIC, anon, authenticated'), 'Issue 4 FAIL: public_showcase_notes not revoked');
  assert.ok(latestSql.includes('REVOKE ALL ON explorer_domain_huddles FROM PUBLIC, anon, authenticated'), 'Issue 4 FAIL: explorer_domain_huddles not revoked');
  const viewMatch = latestSql.match(/CREATE OR REPLACE VIEW public_showcase_notes AS[\s\S]*?;/);
  assert.ok(viewMatch && !viewMatch[0].includes('founder_id'), 'Issue 4 FAIL: public_showcase_notes view still exposes founder_id');
  assert.ok(allSql.length > 0);
}

async function testIssue6_WebhookTimestampSignature() {
  const secret = 'cashfree-test-secret';
  const ts = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({ event: 'PAYMENT_SUCCESS_WEBHOOK', data: { order: { order_id: 'HDL_1_1' } } });

  const tsBodyBase64 = crypto.createHmac('sha256', secret).update(ts + body).digest('base64');
  const bodyOnlyBase64 = crypto.createHmac('sha256', secret).update(body).digest('base64');
  const tsBodyHex = crypto.createHmac('sha256', secret).update(ts + body).digest('hex');

  assert.strictEqual(
    (CashfreeService.verifyWebhookSignature as any)(body, tsBodyBase64, ts, secret),
    true,
    'Issue 6 FAIL: base64(HMAC_SHA256(timestamp + rawBody)) must pass'
  );
  assert.strictEqual(
    (CashfreeService.verifyWebhookSignature as any)(body, bodyOnlyBase64, ts, secret),
    false,
    'Issue 6 FAIL: body-only signature must be rejected'
  );
  assert.strictEqual(
    (CashfreeService.verifyWebhookSignature as any)(body, tsBodyHex, ts, secret),
    false,
    'Issue 6 FAIL: hex signature must be rejected'
  );
}

async function testIssue7_Webhook5xxAndReconciliation() {
  process.env.HUDDLES_ENABLED = 'true';
  process.env.CASHFREE_SECRET_KEY = 'wh-secret-7';
  process.env.CASHFREE_WEBHOOK_SECRET = 'wh-secret-7';
  const origProcess = HuddlePaymentService.processWebhookOrder;
  HuddlePaymentService.processWebhookOrder = async () => {
    throw new Error('Transient DB connection timeout');
  };

  try {
    const bodyObj = { type: 'PAYMENT_SUCCESS_WEBHOOK', data: { order: { order_id: 'HDL_err_1' }, payment: { cf_payment_id: 'p1' } } };
    const rawBody = JSON.stringify(bodyObj);
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = crypto.createHmac('sha256', 'wh-secret-7').update(ts + rawBody).digest('base64');
    const r = mockRes();
    await WebhookController.handleCashfree(
      { headers: { 'x-webhook-timestamp': ts, 'x-webhook-signature': sig }, rawBody, body: bodyObj, socket: { remoteAddress: '127.0.0.1' } } as unknown as Request,
      r.res
    );
    assert.ok(r.out.statusCode >= 500, `Issue 7 FAIL: expected 5xx when Huddle webhook errors, got ${r.out.statusCode}`);
  } finally {
    HuddlePaymentService.processWebhookOrder = origProcess;
  }

  // Step 2 check: AGREED past pay_by MUST NOT cancel if Cashfree shows PAID!
  process.env.HUDDLES_ENABLED = 'true';
  process.env.CASHFREE_MOCK = 'true';
  process.env.CASHFREE_APP_ID = 'app';
  process.env.CASHFREE_SECRET_KEY = 'sec';
  const now = new Date('2026-12-23T10:00:00.000Z');
  const h: HuddleRow = {
    id: 'hdl-missed-1',
    kind: 'HUDDLE',
    founder_id: 'f1',
    explorer_id: 'e1',
    spark_id: 's1',
    source_interaction_id: null,
    domain_id: 'd1',
    message: 'q',
    fee_paise: 49900,
    is_free: false,
    agreed_price_paise: 49900,
    agreed_duration_minutes: 30,
    starts_at: '2026-12-23T14:00:00.000Z',
    closes_at: null,
    pay_by: '2026-12-23T09:00:00.000Z',
    paid_at: null,
    cashfree_order_id: 'HDL_hdl-missed-1_1',
    founder_msg_count: 0,
    explorer_msg_count: 0,
    state: 'AGREED',
    version: 1,
  };
  CashfreeService.clearMockState();
  CashfreeService.setMockOrderStatus('HDL_hdl-missed-1_1', {
    orderId: 'HDL_hdl-missed-1_1',
    orderStatus: 'PAID',
    orderAmount: 516.66,
    orderCurrency: 'INR',
  });

  HuddleService.setStoreAdapter({
    async getHuddleById() { return { ...h }; },
    async compareAndSwapState({ toState, patch }) { Object.assign(h, patch, { state: toState, version: h.version + 1 }); return { ...h }; },
    async insertEvent() {},
    async getExplorerUserId() { return 'eu1'; },
  });
  HuddlePaymentService.setStoreAdapter({
    async getHuddleByOrderId() { return { ...h }; },
    async getHuddleById() { return { ...h }; },
    async saveOrderId() {},
    async updateSplitStatus(_id, s) { h.split_status = s; },
    async getExplorerVendorId() { return 'v1'; },
    async hasLedgerIdempotencyKey() { return false; },
    async recordLedgerEntry() {},
    async logSecurityAudit() {},
  } as HuddlePaymentStoreAdapter);

  HuddleTimersJob.setStoreAdapter({
    async findExpiredOpenOffers() { return []; },
    async markOfferExpired() {},
    async findAgreedPastPayBy() { return [{ ...h }]; },
    async findScheduledToOpen() { return []; },
    async findOpenPastClose() { return []; },
    async findClosedAwaitingNotePastDeadline() { return []; },
    async findNoteSubmittedPastAutoAccept() { return []; },
    async findPayReminders() { return []; },
    async findStartingSoonReminders() { return []; },
    async findAutoAcceptReminders() { return []; },
    async findHeldHuddlesExpiringBefore() { return []; },
    async hasReminderEvent() { return false; },
    async recordReminderEvent() {},
    async markHoldExpiryAlerted() {},
  } as HuddleTimersStoreAdapter);

  await runHuddleTimersJob(now);
  assert.strictEqual(h.split_status, 'REFUNDED', 'Issue 7 FAIL: overdue paid order was cancelled without checking Cashfree & refunding');
}

async function testIssue8_CompletionAtomicityAndNoRefundCompleted() {
  const h: HuddleRow = {
    id: 'hdl-comp-fail',
    kind: 'HUDDLE',
    founder_id: 'f1',
    explorer_id: 'e1',
    spark_id: 's1',
    source_interaction_id: null,
    domain_id: 'd1',
    message: 'q',
    fee_paise: 49900,
    is_free: false,
    agreed_price_paise: 49900,
    agreed_duration_minutes: 30,
    starts_at: '2026-12-23T08:00:00.000Z',
    closes_at: '2026-12-23T08:30:00.000Z',
    pay_by: null,
    paid_at: '2026-12-23T07:00:00.000Z',
    cashfree_order_id: 'HDL_comp_1',
    founder_msg_count: 5,
    explorer_msg_count: 5,
    state: 'COMPLETED',
    split_status: 'HELD',
    version: 3,
  };

  let doneMarked = false;
  let ledgerWritten = false;
  let shouldFailPayout = true;
  const audits: any[] = [];

  HuddleCompletionService.setStoreAdapter({
    async hasCompletionEffectsDone() { return doneMarked; },
    async markCompletionEffectsDone() { doneMarked = true; },
    async hasEarlierCountedHuddleWithPair() { return false; },
    async getFounderAccountAgeAndSparkCount() { return { accountCreatedAt: '2025-01-01T00:00:00.000Z', sparkCount: 1 }; },
    async countFreeCountedHuddlesInRange() { return 0; },
    async markHuddleCountedAndIncrementExplorer() { h.counts_toward_record = true; },
    async getExplorerCompletionProfile() {
      return { id: 'e1', user_id: 'eu1', huddles_count: 0, pan_last4: '1234', pan_verified: true, gst_registered: false, fy_gross_paise: 0 };
    },
    async savePaidCompletionBreakdown() {},
    async recordLedgerEntry() { ledgerWritten = true; },
    async createInitialConsentRow() {
      return { huddle_id: h.id, founder_consent: false, explorer_consent: false, attribution: 'ANONYMOUS', pinned: false, content_check_passed: false };
    },
    async getConsentRow() { return null; },
    async upsertConsentRow(r) { return r; },
    async countPinnedConsentedNotes() { return 0; },
    async saveReview() { return h; },
  } as HuddleCompletionStoreAdapter);

  HuddlePaymentService.setStoreAdapter({
    async getHuddleByOrderId() { return h; },
    async getHuddleById() { return h; },
    async saveOrderId() {},
    async updateSplitStatus(_id, s) { h.split_status = s; },
    async getExplorerVendorId() { return 'v1'; },
    async hasLedgerIdempotencyKey() { return false; },
    async recordLedgerEntry() {},
    async logSecurityAudit(p) { audits.push(p); },
  } as HuddlePaymentStoreAdapter);

  const origRelease = CashfreeService.releaseHuddleSplit;
  CashfreeService.releaseHuddleSplit = async () => {
    if (shouldFailPayout) throw new HuddleError(502, 'TEMP_GATEWAY_DOWN', 'Cashfree 502');
    return { status: 'RELEASED', splitStatus: 'RELEASED', idempotent: false, amountPaise: '48902' };
  };

  try {
    let caught = false;
    try {
      await HuddleCompletionService.onHuddleCompleted(h);
    } catch {
      caught = true;
    }
    assert.ok(caught || !doneMarked, 'Issue 8 FAIL: COMPLETION_EFFECTS_DONE must NOT be marked when payout failed');
    assert.strictEqual(doneMarked, false, 'Issue 8 FAIL: COMPLETION_EFFECTS_DONE was prematurely marked before payout succeeded');

    // Retry once Cashfree recovers
    shouldFailPayout = false;
    await HuddleCompletionService.onHuddleCompleted(h);
    assert.strictEqual(doneMarked, true, 'Issue 8 FAIL: retry after payout recovery must complete');
    assert.strictEqual(ledgerWritten, true, 'Issue 8 FAIL: retry must write payout ledger entries');
  } finally {
    CashfreeService.releaseHuddleSplit = origRelease;
  }

  // Must never auto-refund a COMPLETED Huddle
  await assert.rejects(
    () => CashfreeService.refundHuddle(h, { reason: 'Should fail' }),
    (e: HuddleError) => e.statusCode === 409,
    'Issue 8 FAIL: CashfreeService.refundHuddle must block refund on COMPLETED Huddle'
  );
  assert.ok(audits.length >= 0);
}

async function testIssue9_PayRetryAndOldOrderPreserved() {
  process.env.HUDDLES_ENABLED = 'true';
  process.env.CASHFREE_DEFERRED_HOLD_CONFIRMED = 'true';
  process.env.CASHFREE_MOCK = 'true';
  process.env.CASHFREE_ENV = 'SANDBOX';
  process.env.CASHFREE_APP_ID = 'app';
  process.env.CASHFREE_SECRET_KEY = 'sec';
  const h: HuddleRow = {
    id: 'hdl-retry-1',
    kind: 'HUDDLE',
    founder_id: 'f1',
    explorer_id: 'e1',
    spark_id: 's1',
    source_interaction_id: null,
    domain_id: 'd1',
    message: 'q',
    fee_paise: 49900,
    is_free: false,
    agreed_price_paise: 49900,
    agreed_duration_minutes: 30,
    starts_at: '2026-12-25T10:00:00.000Z',
    closes_at: null,
    pay_by: '2026-12-25T09:00:00.000Z',
    paid_at: null,
    cashfree_order_id: null,
    founder_msg_count: 0,
    explorer_msg_count: 0,
    state: 'AGREED',
    version: 1,
  };
  CashfreeService.clearMockState();
  const orders: Array<{ orderId: string; status: string; paymentSessionId: string; cfOrderId?: string }> = [];
  HuddleService.setStoreAdapter({
    async getHuddleById() { return { ...h }; },
    async compareAndSwapState() { return { ...h }; },
    async insertEvent() {},
    async getExplorerUserId() { return 'eu1'; },
  });
  const adapter: any = {
    async getHuddleByOrderId(orderId: string) {
      return orders.some((o) => o.orderId === orderId) || h.cashfree_order_id === orderId ? { ...h } : null;
    },
    async getHuddleById() { return { ...h }; },
    async saveOrderId(huddleId: string, orderId: string, meta?: any) {
      h.cashfree_order_id = orderId;
      orders.push({ orderId, status: 'ACTIVE', paymentSessionId: meta?.paymentSessionId || '', cfOrderId: meta?.cfOrderId });
    },
    async getLatestOrderForHuddle() {
      return orders.length ? orders[orders.length - 1] : null;
    },
    async updateSplitStatus() {},
    async getExplorerVendorId() { return 'v1'; },
    async hasLedgerIdempotencyKey() { return false; },
    async recordLedgerEntry() {},
    async logSecurityAudit() {},
  };
  HuddlePaymentService.setStoreAdapter(adapter);

  const first = await HuddlePaymentService.initiatePayment(h.id, 'f1', { email: 'founder@real.co', phone: '9876543210' } as any, new Date('2026-12-23T10:00:00.000Z'));
  const second = await HuddlePaymentService.initiatePayment(h.id, 'f1', { email: 'founder@real.co', phone: '9876543210' } as any, new Date('2026-12-23T10:01:00.000Z'));
  assert.strictEqual(second.orderId, first.orderId, 'Issue 9 FAIL: ACTIVE payment retry must reuse existing order/session');
  assert.strictEqual(second.paymentSessionId, first.paymentSessionId, 'Issue 9 FAIL: ACTIVE retry must reuse paymentSessionId');
}

async function testIssue10_PanActiveOnlyAndNoPlaceholders() {
  process.env.CASHFREE_MOCK = 'false';
  process.env.CASHFREE_ENV = 'SANDBOX';
  process.env.CASHFREE_APP_ID = 'app';
  process.env.CASHFREE_SECRET_KEY = 'sec';

  // Reject missing/placeholder phone or email
  await assert.rejects(
    () =>
      CashfreeService.registerExplorerVendorPan({
        explorerId: 'exp-10',
        pan: 'ABCDE1234F',
        name: 'Priya',
        email: 'priya@example.com',
        phone: '',
      }),
    /phone/i,
    'Issue 10 FAIL: placeholder/missing phone must be rejected'
  );

  // Non-ACTIVE Cashfree vendor response must stay panVerified=false (PENDING)
  CashfreeService.setHttpFetch((async () =>
    ({
      ok: true,
      status: 200,
      json: async () => ({ vendor_id: 'v_10', status: 'IN_BENE_BANK_VERIFICATION', kyc_details: { status: 'PENDING' } }),
    }) as unknown as globalThis.Response) as typeof fetch);

  try {
    const res = await CashfreeService.registerExplorerVendorPan({
      explorerId: 'exp-10',
      pan: 'ABCDE1234F',
      name: 'Priya',
      email: 'priya@company.com',
      phone: '9876543210',
    });
    assert.strictEqual(res.panVerified, false, 'Issue 10 FAIL: non-ACTIVE vendor must NOT be marked panVerified=true');
  } finally {
    CashfreeService.resetHttpFetch();
  }
}

async function testIssue11_RefundScheduledRecoverAndAdminPersist() {
  assert.ok(
    ALLOWED_TRANSITIONS.SCHEDULED.includes('REFUNDED'),
    'Issue 11 FAIL: ALLOWED_TRANSITIONS.SCHEDULED must include REFUNDED'
  );

  // Admin resolveDispute REFUND must persist resolution fields to DB
  let persistedHuddle: HuddleRow = {
    id: 'hdl-disp-ref',
    kind: 'HUDDLE',
    founder_id: 'f1',
    explorer_id: 'e1',
    spark_id: 's1',
    source_interaction_id: null,
    domain_id: 'd1',
    message: 'q',
    fee_paise: 49900,
    is_free: false,
    agreed_price_paise: 49900,
    agreed_duration_minutes: 30,
    starts_at: '2026-12-23T10:00:00.000Z',
    closes_at: '2026-12-23T10:30:00.000Z',
    pay_by: null,
    paid_at: '2026-12-23T09:00:00.000Z',
    cashfree_order_id: 'HDL_disp_1',
    founder_msg_count: 5,
    explorer_msg_count: 5,
    state: 'DISPUTED',
    split_status: 'HELD',
    version: 3,
  };
  process.env.CASHFREE_MOCK = 'true';
  CashfreeService.clearMockState();
  HuddleService.setStoreAdapter({
    async getHuddleById() { return { ...persistedHuddle }; },
    async compareAndSwapState({ toState, patch }) {
      persistedHuddle = { ...persistedHuddle, ...patch, state: toState, version: persistedHuddle.version + 1 };
      return { ...persistedHuddle };
    },
    async insertEvent() {},
    async getExplorerUserId() { return 'eu1'; },
  });
  HuddlePaymentService.setStoreAdapter({
    async getHuddleByOrderId() { return { ...persistedHuddle }; },
    async getHuddleById() { return { ...persistedHuddle }; },
    async saveOrderId() {},
    async updateSplitStatus(_id, s) { persistedHuddle.split_status = s; },
    async getExplorerVendorId() { return 'v1'; },
    async hasLedgerIdempotencyKey() { return false; },
    async recordLedgerEntry() {},
    async logSecurityAudit() {},
  } as HuddlePaymentStoreAdapter);
  HuddleAdminService.setStoreAdapter({
    async listDisputedHuddlesWithMessages() { return []; },
    async getHuddleById() { return { ...persistedHuddle }; },
    async listPendingRoles() { return []; },
    async updateExplorerRoleStatus() { return true; },
    async writeSecurityAudit() {},
    async collectFraudFlags() { return { sameIpOrDevicePairs: [], freeBurstExplorers: [], youngAccountCompletions: [] }; },
    async updateDisputeResolution(id: string, patch: any) {
      if (id === persistedHuddle.id) Object.assign(persistedHuddle, patch);
    },
  } as HuddleAdminStoreAdapter);

  await HuddleAdminService.resolveDispute(persistedHuddle.id, '00000000-0000-0000-0000-000000000099', {
    outcome: 'REFUND',
    internalReason: 'Explorer note lacked actionable steps',
  });
  assert.strictEqual(persistedHuddle.resolution, 'REFUND', 'Issue 11 FAIL: admin REFUND resolution not persisted to DB');
}

async function testIssue12_NoPhantomColumns() {
  const offerSrc = fs.readFileSync(path.join(REPO_ROOT, 'Neesh-AI-Backend-2026-02-01/ai-service/src/services/HuddleOfferService.ts'), 'utf8');
  const cardSrc = fs.readFileSync(path.join(REPO_ROOT, 'Neesh-AI-Backend-2026-02-01/ai-service/src/services/ExplorerCardService.ts'), 'utf8');
  assert.ok(!offerSrc.includes("select('id, user_id, state,"), 'Issue 12 FAIL: HuddleOfferService selects non-existent explorer_profiles.state');
  assert.ok(!cardSrc.includes('sparks(startup_name, title)'), 'Issue 12 FAIL: ExplorerCardService selects non-existent sparks.title');
}

async function testIssue13_NoUserExampleComFallback() {
  NotificationService.sentNotificationsLog = [];
  const res = await NotificationService.send({
    type: 'HUDDLE_OPEN',
    data: { huddleId: 'h-no-email' },
  });
  assert.strictEqual(res.success, false, 'Issue 13 FAIL: missing recipient must fail/log error instead of sending');
  assert.strictEqual(
    NotificationService.sentNotificationsLog.some((e) => e.to === 'user@example.com'),
    false,
    'Issue 13 FAIL: sent email to user@example.com'
  );
}

async function testIssue14_LongHuddleStartDates() {
  process.env.HUDDLES_ENABLED = 'true';
  const now = new Date('2026-12-23T10:00:00.000Z');
  HuddleOfferService.setStoreAdapter({
    async getExplorerContext() {
      return { id: 'e1', user_id: 'eu1', paid_huddles_enabled: false, free_huddles_enabled: true, fixed_price_only: false };
    },
    async getExplorerPrices() { return []; },
    async getExplorerAvailability() { return []; },
    async getSparkContext() { return { id: 's1', founder_id: 'f1', domain_id: 'd1' }; },
    async countOpenNegotiations() { return 0; },
    async hasActiveHuddleWithPair() { return false; },
    async createHuddleWithInitialOffer() { throw new Error('Should not reach insert'); },
    async getOffersForHuddle() { return []; },
    async updateOfferStatus() {},
    async insertCounterOffer() { throw new Error('unused'); },
    async listHuddlesForUser() { return []; },
    async countMessagesForHuddle() { return 0; },
  } as HuddleOfferStoreAdapter);

  // Past start date for long Huddle
  await assert.rejects(
    () =>
      HuddleOfferService.createHuddle(
        'f1',
        { explorerId: 'e1', sparkId: 's1', question: 'Test past', offer: { listedDurationMinutes: 1440, free: true, startsAt: '2026-12-22T10:00:00.000Z' } },
        now
      ),
    (e: HuddleError) => e.statusCode === 422 && e.code === 'INVALID_START_TIME',
    'Issue 14 FAIL: long Huddle accepted past start date'
  );

  // >14 days ahead for long Huddle
  await assert.rejects(
    () =>
      HuddleOfferService.createHuddle(
        'f1',
        { explorerId: 'e1', sparkId: 's1', question: 'Test >14d', offer: { listedDurationMinutes: 1440, free: true, startsAt: '2027-01-20T10:00:00.000Z' } },
        now
      ),
    (e: HuddleError) => e.statusCode === 422 && e.code === 'INVALID_START_TIME',
    'Issue 14 FAIL: long Huddle accepted >14 days ahead'
  );
}

async function run() {
  const tests: Array<[string, () => Promise<void>]> = [
    ['Issue 1', testIssue1_AdminAuthAndAuditPolicy],
    ['Issue 2/3/4', testIssue2_3_4_MigrationHardening],
    ['Issue 6', testIssue6_WebhookTimestampSignature],
    ['Issue 7', testIssue7_Webhook5xxAndReconciliation],
    ['Issue 8', testIssue8_CompletionAtomicityAndNoRefundCompleted],
    ['Issue 9', testIssue9_PayRetryAndOldOrderPreserved],
    ['Issue 10', testIssue10_PanActiveOnlyAndNoPlaceholders],
    ['Issue 11', testIssue11_RefundScheduledRecoverAndAdminPersist],
    ['Issue 12', testIssue12_NoPhantomColumns],
    ['Issue 13', testIssue13_NoUserExampleComFallback],
    ['Issue 14', testIssue14_LongHuddleStartDates],
  ];

  let failed = 0;
  for (const [label, fn] of tests) {
    try {
      await fn();
      console.log(`[PASS] ${label}`);
    } catch (err: any) {
      failed++;
      console.error(`[FAIL] ${label}: ${err?.message || err}`);
    } finally {
      ExplorerCardCache.clearAll();
      HuddleService.resetStoreAdapter();
      HuddleOfferService.resetStoreAdapter();
      HuddlePaymentService.resetStoreAdapter();
      HuddleCompletionService.resetStoreAdapter();
      HuddleAdminService.resetStoreAdapter();
      HuddleTimersJob.resetStoreAdapter();
    }
  }

  if (failed > 0) {
    console.error(`HARDENING_REGRESSION_SUMMARY: ${failed}/${tests.length} failed`);
    process.exit(1);
  }
  console.log(`ALL_HARDENING_REGRESSION_TESTS_PASSED (${tests.length}/${tests.length})`);
}

run();
