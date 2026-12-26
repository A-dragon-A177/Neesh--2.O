import './testEnv';
import assert from 'assert';
import jwt from 'jsonwebtoken';
import { Request, Response } from 'express';
import { requireAdminAuth, signAdminToken } from '../middleware/adminTokenAuth';
import { requireRole } from '../middleware/requireRole';
import { ExplorerCardCache } from '../services/ExplorerCardCache';
import {
  calculateWorkingDaysAge,
  FraudFlagsReport,
  HuddleAdminService,
  HuddleAdminStoreAdapter,
  PendingRoleItem,
} from '../services/HuddleAdminService';
import {
  HuddleCompletionService,
  HuddleCompletionStoreAdapter,
} from '../services/HuddleCompletionService';
import { HuddleMessageRow } from '../services/HuddleChatService';
import { HuddlePaymentService, HuddlePaymentStoreAdapter } from '../services/HuddlePaymentService';
import { HuddleError, HuddleRow, HuddleService, HuddleStateStoreAdapter } from '../services/HuddleService';
import { CreateLedgerEntryInput } from '../services/LedgerService';
import { HuddleAdminController } from '../controllers/HuddleAdminController';

interface MockAdminDb {
  huddles: Map<string, HuddleRow>;
  messages: Map<string, HuddleMessageRow[]>;
  pendingRoles: Map<string, PendingRoleItem & { verifiedAt: string | null }>;
  audits: Array<{ eventType: string; reason: string; metadata: Record<string, any> }>;
  ledger: Map<string, CreateLedgerEntryInput>;
  doneSet: Set<string>;
}

function makeDisputedHuddle(id: string, isFree: boolean, submittedAt: string): HuddleRow {
  return {
    id,
    kind: 'HUDDLE',
    founder_id: 'founder-1',
    explorer_id: 'exp-1',
    spark_id: 'spk-1',
    source_interaction_id: null,
    domain_id: 'dom-saas',
    message: 'Disputed huddle',
    fee_paise: isFree ? 0 : 49900,
    is_free: isFree,
    agreed_price_paise: isFree ? 0 : 49900,
    agreed_duration_minutes: 30,
    starts_at: '2026-12-17T10:00:00.000Z',
    closes_at: '2026-12-17T10:30:00.000Z',
    pay_by: null,
    paid_at: isFree ? null : '2026-12-17T09:00:00.000Z',
    cashfree_order_id: isFree ? null : `HDL_${id}_1`,
    split_status: isFree ? null : 'HELD',
    founder_msg_count: 6,
    explorer_msg_count: 5,
    note_found: 'Found conversion drop at step 2.',
    note_next_steps: 'Simplify pricing table.',
    note_resource: null,
    note_submitted_at: submittedAt,
    reject_reason: 'The note did not address our enterprise SSO question.',
    ever_disputed: true,
    state: 'DISPUTED',
    version: 4,
  };
}

function mockRes() {
  const out = { statusCode: 200, body: null as any };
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
  return { out, res };
}

async function runTests() {
  const origEnv = { ...process.env };
  process.env.HUDDLES_ENABLED = 'true';
  process.env.CASHFREE_MOCK = 'true';
  process.env.ADMIN_TOKEN_SECRET = 'test_admin_secret_32_bytes_minimum';
  process.env.SUPABASE_JWT_SECRET = 'test_supabase_jwt_secret_minimum_len';

  const db: MockAdminDb = {
    huddles: new Map(),
    messages: new Map(),
    pendingRoles: new Map([
      [
        'exp-1',
        {
          explorerId: 'exp-1',
          userId: 'user-exp-1',
          username: 'priya_pm',
          displayName: 'Priya Sharma',
          roleTitle: 'Senior PM',
          roleCompany: 'Freshworks',
          roleStatus: 'SELF_REPORTED',
          linkedinProfileUrl: 'https://www.linkedin.com/in/priya-sharma',
          updatedAt: '2026-12-20T10:00:00.000Z',
          verifiedAt: null,
        },
      ],
    ]),
    audits: [],
    ledger: new Map(),
    doneSet: new Set(),
  };

  const stateStore: HuddleStateStoreAdapter = {
    async getHuddleById(id) {
      const h = db.huddles.get(id);
      return h ? { ...h } : null;
    },
    async compareAndSwapState({ huddleId, fromState, toState, expectedVersion, patch }) {
      const h = db.huddles.get(huddleId);
      if (!h || h.state !== fromState || h.version !== expectedVersion) return null;
      const next: HuddleRow = { ...h, ...patch, state: toState, version: expectedVersion + 1 };
      db.huddles.set(huddleId, next);
      return { ...next };
    },
    async insertEvent() {},
    async getExplorerUserId() {
      return 'user-exp-1';
    },
  };

  const paymentStore: HuddlePaymentStoreAdapter = {
    async getHuddleByOrderId() {
      return null;
    },
    async getHuddleById(id) {
      const h = db.huddles.get(id);
      return h ? { ...h } : null;
    },
    async saveOrderId() {},
    async updateSplitStatus(id, splitStatus) {
      const h = db.huddles.get(id);
      if (h) h.split_status = splitStatus;
    },
    async getExplorerVendorId() {
      return 'vendor_1';
    },
    async hasLedgerIdempotencyKey(key) {
      return db.ledger.has(key);
    },
    async recordLedgerEntry(input) {
      if (!db.ledger.has(input.idempotencyKey)) db.ledger.set(input.idempotencyKey, input);
    },
    async logSecurityAudit() {},
  };

  const completionStore: HuddleCompletionStoreAdapter = {
    async hasCompletionEffectsDone(id) {
      return db.doneSet.has(id);
    },
    async markCompletionEffectsDone(id) {
      db.doneSet.add(id);
    },
    async hasEarlierCountedHuddleWithPair() {
      return false;
    },
    async getFounderAccountAgeAndSparkCount() {
      return { accountCreatedAt: '2026-10-01T00:00:00.000Z', sparkCount: 1 };
    },
    async countFreeCountedHuddlesInRange() {
      return 0;
    },
    async markHuddleCountedAndIncrementExplorer(id) {
      const h = db.huddles.get(id);
      if (h) h.counts_toward_record = true;
    },
    async getExplorerCompletionProfile() {
      return {
        id: 'exp-1',
        user_id: 'user-exp-1',
        huddles_count: 0,
        pan_last4: '234F',
        pan_verified: true,
        gst_registered: false,
        fy_gross_paise: '0',
      };
    },
    async savePaidCompletionBreakdown() {},
    async recordLedgerEntry(input) {
      if (!db.ledger.has(input.idempotencyKey)) db.ledger.set(input.idempotencyKey, input);
    },
    async createInitialConsentRow(id) {
      return {
        huddle_id: id,
        founder_consent: false,
        explorer_consent: false,
        attribution: 'ANONYMOUS',
        pinned: false,
        content_check_passed: true,
      };
    },
    async getConsentRow() {
      return null;
    },
    async upsertConsentRow(r) {
      return r;
    },
    async countPinnedConsentedNotes() {
      return 0;
    },
    async saveReview({ huddleId }) {
      return db.huddles.get(huddleId)!;
    },
  };

  const mockFlags: FraudFlagsReport = {
    sameIpOrDevicePairs: [
      { huddleId: 'h-flag-1', founderId: 'f-dup', explorerId: 'exp-dup', matchedSignal: 'signup_ip' },
    ],
    freeBurstExplorers: [{ explorerId: 'exp-burst', freeHuddlesLast24h: 4 }],
    youngAccountCompletions: [
      {
        huddleId: 'h-flag-2',
        founderId: 'f-young',
        explorerId: 'exp-1',
        founderAgeDays: 3,
        completedAt: '2026-12-22T09:00:00.000Z',
      },
    ],
  };

  const adminStore: HuddleAdminStoreAdapter = {
    async listDisputedHuddlesWithMessages() {
      return Array.from(db.huddles.values())
        .filter((h) => h.state === 'DISPUTED')
        .map((h) => ({ huddle: { ...h }, messages: db.messages.get(h.id) || [] }));
    },
    async getHuddleById(id) {
      const h = db.huddles.get(id);
      return h ? { ...h } : null;
    },
    async listPendingRoles() {
      return Array.from(db.pendingRoles.values()).filter((r) => r.roleStatus === 'SELF_REPORTED');
    },
    async updateExplorerRoleStatus({ explorerId, status, verifiedAt }) {
      const r = db.pendingRoles.get(explorerId);
      if (!r) return false;
      r.roleStatus = status;
      r.verifiedAt = verifiedAt;
      return true;
    },
    async writeSecurityAudit(entry) {
      db.audits.push(entry);
    },
    async collectFraudFlags() {
      return mockFlags;
    },
  };

  HuddleService.setStoreAdapter(stateStore);
  HuddlePaymentService.setStoreAdapter(paymentStore);
  HuddleCompletionService.setStoreAdapter(completionStore);
  HuddleAdminService.setStoreAdapter(adminStore);

  let passed = 0;

  try {
    // 1. Admin Auth hardening checks (SECURITY-TODO-ADMIN-AUTH.md)
    // 1a. Missing auth -> 401
    const unauthRes = mockRes();
    requireAdminAuth({ method: 'GET', headers: {} } as unknown as Request, unauthRes.res, () => {
      assert.fail('Should not allow unauthenticated admin request');
    });
    assert.strictEqual(unauthRes.out.statusCode, 401);

    // 1b. AdminToken missing role='ADMIN' -> 403
    const badRoleToken = jwt.sign(
      { adminId: 'admin', displayName: 'Fake', role: 'FOUNDER' },
      process.env.ADMIN_TOKEN_SECRET
    );
    const badRoleRes = mockRes();
    requireAdminAuth(
      { method: 'GET', headers: { authorization: `AdminToken ${badRoleToken}` } } as unknown as Request,
      badRoleRes.res,
      () => assert.fail('Should reject non-ADMIN AdminToken')
    );
    assert.strictEqual(badRoleRes.out.statusCode, 403);

    // 1c. Supabase FOUNDER Bearer JWT -> 403
    // Stub users account-status lookup for offline unit test (keeps production 503 fail-closed intact)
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

    const founderJwt = jwt.sign(
      { sub: 'founder-1', email: 'f@x.com', user_metadata: { role: 'FOUNDER' } },
      process.env.SUPABASE_JWT_SECRET
    );
    const founderRes = mockRes();
    await new Promise<void>((resolve) => {
      requireAdminAuth(
        { method: 'GET', headers: { authorization: `Bearer ${founderJwt}` } } as unknown as Request,
        {
          status(code: number) {
            founderRes.out.statusCode = code;
            return this;
          },
          json(p: any) {
            founderRes.out.body = p;
            resolve();
            return this;
          },
        } as unknown as Response,
        () => assert.fail('Should reject FOUNDER JWT on admin endpoint')
      );
    });
    assert.strictEqual(founderRes.out.statusCode, 403);

    // 1d. Valid AdminToken from signAdminToken -> passes with req.user.role === 'ADMIN'
    const validAdminToken = signAdminToken('admin', 'Admin');
    const okReq = {
      method: 'GET',
      headers: { authorization: `AdminToken ${validAdminToken}` },
    } as unknown as Request;
    let passedAdminAuth = false;
    requireAdminAuth(okReq, mockRes().res, () => {
      requireRole('ADMIN')(okReq, mockRes().res, () => {
        passedAdminAuth = true;
      });
    });
    assert.strictEqual(passedAdminAuth, true);
    assert.strictEqual(okReq.user?.role, 'ADMIN');
    passed++;
    console.log('[PASS] Admin auth rejects missing/non-ADMIN tokens (401/403) and enforces ADMIN role');

    // 2. Working days calculation across weekend (Fri Dec 18 -> Tue Dec 22 = 2 working days: Mon + Tue)
    assert.strictEqual(
      calculateWorkingDaysAge('2026-12-18T10:00:00.000Z', new Date('2026-12-22T12:00:00.000Z')),
      2
    );

    // 3. Disputes list ordered oldest first with chat, counters, note, reason, working days
    db.huddles.set('h-disp-newer', makeDisputedHuddle('h-disp-newer', true, '2026-12-21T10:00:00.000Z'));
    db.huddles.set('h-disp-older', makeDisputedHuddle('h-disp-older', false, '2026-12-18T10:00:00.000Z'));
    db.messages.set('h-disp-older', [
      {
        id: 'm1',
        huddle_id: 'h-disp-older',
        sender_id: 'founder-1',
        body: 'Can you cover SSO pricing?',
        counted: true,
        created_at: '2026-12-17T10:05:00.000Z',
      },
    ]);

    const disputes = await HuddleAdminService.listDisputes(new Date('2026-12-22T12:00:00.000Z'));
    assert.strictEqual(disputes.length, 2);
    assert.strictEqual(disputes[0].huddle.id, 'h-disp-older');
    assert.strictEqual(disputes[0].messages.length, 1);
    assert.strictEqual(disputes[0].counters.founderMsgCount, 6);
    assert.strictEqual(disputes[0].ageWorkingDays, 2);
    assert.ok(disputes[0].reason);
    passed++;
    console.log('[PASS] Disputes queue sorted oldest-first with chat, counters, note, reason, and working-days age');

    // 4. Resolve paid PAY -> COMPLETED + T10 payout + audit log + keeps ever_disputed=true
    const resolvedPaid = await HuddleAdminService.resolveDispute('h-disp-older', 'admin', {
      outcome: 'PAY',
      internalReason: 'Explorer answered all core questions in chat.',
    });
    assert.strictEqual(resolvedPaid.state, 'COMPLETED');
    assert.strictEqual(resolvedPaid.ever_disputed, true);
    assert.strictEqual(db.huddles.get('h-disp-older')!.split_status, 'RELEASED');
    assert.ok(db.audits.some((a) => a.eventType === 'huddle_dispute_resolved' && a.metadata.outcome === 'PAY'));

    // Resolve paid REFUND -> REFUNDED
    db.huddles.set('h-disp-refund', makeDisputedHuddle('h-disp-refund', false, '2026-12-20T10:00:00.000Z'));
    const resolvedRefund = await HuddleAdminService.resolveDispute('h-disp-refund', 'admin', {
      outcome: 'REFUND',
      internalReason: 'Closing note completely off-topic.',
    });
    assert.strictEqual(resolvedRefund.state, 'REFUNDED');
    assert.strictEqual(resolvedRefund.split_status, 'REFUNDED');

    // Invalid outcome for free huddle -> 400
    let badFreeErr = 0;
    try {
      await HuddleAdminService.resolveDispute('h-disp-newer', 'admin', {
        outcome: 'PAY',
        internalReason: 'Wrong outcome type',
      });
    } catch (err) {
      assert.ok(err instanceof HuddleError);
      badFreeErr = err.statusCode;
    }
    assert.strictEqual(badFreeErr, 400);

    const resolvedFree = await HuddleAdminService.resolveDispute('h-disp-newer', 'admin', {
      outcome: 'NOT_COUNT',
      internalReason: 'Insufficient note quality.',
    });
    assert.strictEqual(resolvedFree.state, 'NOT_COMPLETED');
    passed++;
    console.log('[PASS] Dispute resolution handles PAY, REFUND, NOT_COUNT, validates outcomes, and writes audit log');

    // 5. Pending roles queue + approve/reject + cache invalidation + audit log
    const pendingRes = mockRes();
    await HuddleAdminController.listPendingRoles({} as Request, pendingRes.res);
    assert.strictEqual(pendingRes.out.statusCode, 200);
    assert.strictEqual(pendingRes.out.body.pending.length, 1);

    ExplorerCardCache.set('exp-1', { stale: true });
    const approveRes = mockRes();
    await HuddleAdminController.decideRole(
      {
        user: { id: 'admin', email: 'a@neesh.ai', role: 'ADMIN' },
        params: { explorerId: 'exp-1' },
        body: { approve: true, reason: 'Verified via LinkedIn URL' },
      } as unknown as Request,
      approveRes.res
    );
    assert.strictEqual(approveRes.out.statusCode, 200);
    assert.strictEqual(approveRes.out.body.roleStatus, 'VERIFIED');
    assert.strictEqual(ExplorerCardCache.get('exp-1'), null);
    assert.ok(db.audits.some((a) => a.eventType === 'role_verification_approved'));
    passed++;
    console.log('[PASS] Pending roles queue approves role to VERIFIED, clears cache, and logs audit event');

    // 6. Fraud flags endpoint returns all 3 signal buckets
    const flagsRes = mockRes();
    await HuddleAdminController.getFlags({} as Request, flagsRes.res);
    assert.strictEqual(flagsRes.out.statusCode, 200);
    assert.strictEqual(flagsRes.out.body.sameIpOrDevicePairs.length, 1);
    assert.strictEqual(flagsRes.out.body.freeBurstExplorers.length, 1);
    assert.strictEqual(flagsRes.out.body.youngAccountCompletions.length, 1);
    passed++;
    console.log('[PASS] Fraud flags returns same-IP/device, >3 free in 24h, and <14d founder signals');

    console.log(`\nALL_HUDDLE_ADMIN_TESTS_PASSED (${passed} test groups)`);
  } finally {
    process.env = origEnv;
    ExplorerCardCache.clearAll();
    HuddleService.resetStoreAdapter();
    HuddlePaymentService.resetStoreAdapter();
    HuddleCompletionService.resetStoreAdapter();
    HuddleAdminService.resetStoreAdapter();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
