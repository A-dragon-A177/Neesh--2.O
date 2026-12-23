import './testEnv';
import assert from 'assert';
import crypto from 'crypto';
import { Request, Response } from 'express';
import { assertCashfreeStartupConfig } from '../config/featureFlags';
import { HUDDLE_HOLD_DAYS } from '../constants/huddlePricing';
import { CashfreeService } from '../services/CashfreeService';
import { HuddleError, HuddleEventRecord, HuddleRow, HuddleService, HuddleStateStoreAdapter } from '../services/HuddleService';
import { HuddlePaymentService, HuddlePaymentStoreAdapter } from '../services/HuddlePaymentService';
import { CreateLedgerEntryInput } from '../services/LedgerService';
import { WebhookController } from '../controllers/WebhookController';

interface MockPaymentDb {
  huddles: Map<string, HuddleRow>;
  events: HuddleEventRecord[];
  ledger: Map<string, CreateLedgerEntryInput>;
  vendors: Map<string, string>;
  audits: Array<Record<string, any>>;
}

function makeAgreedHuddle(id: string, startsAt: string, payBy: string): HuddleRow {
  return {
    id,
    kind: 'HUDDLE',
    founder_id: 'founder-1',
    explorer_id: 'exp-1',
    spark_id: 'spk-1',
    source_interaction_id: null,
    domain_id: 'dom-saas',
    message: 'Pricing review',
    fee_paise: 49900,
    is_free: false,
    agreed_price_paise: 49900,
    agreed_duration_minutes: 30,
    starts_at: startsAt,
    closes_at: null,
    pay_by: payBy,
    paid_at: null,
    hold_expires_at: null,
    cashfree_order_id: null,
    founder_fee_paise: 1497,
    gst_on_fee_paise: 269,
    explorer_commission_paise: 998,
    split_status: null,
    founder_msg_count: 0,
    explorer_msg_count: 0,
    state: 'AGREED',
    version: 1,
  };
}

function attachStores(db: MockPaymentDb) {
  const stateStore: HuddleStateStoreAdapter = {
    async getHuddleById(huddleId: string) {
      const h = db.huddles.get(huddleId);
      return h ? { ...h } : null;
    },
    async compareAndSwapState({ huddleId, fromState, toState, expectedVersion, patch }) {
      const h = db.huddles.get(huddleId);
      if (!h || h.state !== fromState || h.version !== expectedVersion) return null;
      const next: HuddleRow = { ...h, ...patch, state: toState, version: expectedVersion + 1 };
      db.huddles.set(huddleId, next);
      return { ...next };
    },
    async insertEvent(ev) {
      db.events.push(ev);
    },
    async getExplorerUserId() {
      return 'user-exp-1';
    },
  };

  const paymentStore: HuddlePaymentStoreAdapter = {
    async getHuddleByOrderId(orderId: string) {
      for (const h of db.huddles.values()) {
        if (h.cashfree_order_id === orderId) return { ...h };
      }
      return null;
    },
    async getHuddleById(huddleId: string) {
      const h = db.huddles.get(huddleId);
      return h ? { ...h } : null;
    },
    async saveOrderId(huddleId: string, orderId: string) {
      const h = db.huddles.get(huddleId);
      if (h) h.cashfree_order_id = orderId;
    },
    async updateSplitStatus(huddleId: string, splitStatus: string) {
      const h = db.huddles.get(huddleId);
      if (h) h.split_status = splitStatus;
    },
    async getExplorerVendorId(explorerId: string) {
      return db.vendors.get(explorerId) || null;
    },
    async hasLedgerIdempotencyKey(key: string) {
      return db.ledger.has(key);
    },
    async recordLedgerEntry(input: CreateLedgerEntryInput) {
      if (!db.ledger.has(input.idempotencyKey)) {
        db.ledger.set(input.idempotencyKey, input);
      }
    },
    async logSecurityAudit(params) {
      db.audits.push(params);
    },
  };

  HuddleService.setStoreAdapter(stateStore);
  HuddlePaymentService.setStoreAdapter(paymentStore);
}

function signBody(bodyStr: string, secret: string, timestamp: string): string {
  return crypto.createHmac('sha256', secret).update(timestamp + bodyStr).digest('base64');
}

function mockWebhookRes() {
  const out = { statusCode: 0, body: null as any };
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
  let passed = 0;

  const db: MockPaymentDb = {
    huddles: new Map(),
    events: [],
    ledger: new Map(),
    vendors: new Map([['exp-1', 'neesh_exp_vendor_1']]),
    audits: [],
  };
  attachStores(db);

  try {
    process.env.HUDDLES_ENABLED = 'true';
    process.env.NODE_ENV = 'test';
    process.env.CASHFREE_ENV = 'SANDBOX';
    process.env.CASHFREE_WEBHOOK_SECRET = 'test_webhook_secret_123';

    // 1. Missing keys without CASHFREE_MOCK=true MUST throw (Rule 2)
    delete process.env.CASHFREE_APP_ID;
    delete process.env.CASHFREE_SECRET_KEY;
    delete process.env.CASHFREE_MOCK;
    const hMissing = makeAgreedHuddle(
      'hdl-missing',
      new Date(Date.now() + 6 * 3600 * 1000).toISOString(),
      new Date(Date.now() + 5 * 3600 * 1000).toISOString()
    );
    db.huddles.set(hMissing.id, hMissing);
    let missingErrCode = '';
    try {
      await HuddlePaymentService.initiatePayment(hMissing.id, 'founder-1', {
        email: 'founder@real.co',
        phone: '9876543210',
      });
    } catch (err) {
      assert.ok(err instanceof HuddleError);
      missingErrCode = err.code;
    }
    assert.strictEqual(missingErrCode, 'CASHFREE_CREDENTIALS_MISSING');
    passed++;
    console.log('[PASS] Rule 2: Missing Cashfree keys throw CASHFREE_CREDENTIALS_MISSING (no silent mock)');

    // 2. Startup must refuse if CASHFREE_MOCK=true in production (Rule 2)
    process.env.NODE_ENV = 'production';
    process.env.CASHFREE_MOCK = 'true';
    assert.throws(() => assertCashfreeStartupConfig(), /forbidden in production/i);
    passed++;
    console.log('[PASS] Rule 2: Server startup guard refuses CASHFREE_MOCK=true in production');

    // 3. Rule 3: Production blocks paid Huddles when CASHFREE_DEFERRED_HOLD_CONFIRMED=false, free works
    process.env.CASHFREE_MOCK = 'false';
    process.env.CASHFREE_DEFERRED_HOLD_CONFIRMED = 'false';
    process.env.CASHFREE_APP_ID = 'real_looking_app_id';
    process.env.CASHFREE_SECRET_KEY = 'real_looking_secret';
    let prodBlockCode = '';
    try {
      await HuddlePaymentService.initiatePayment(hMissing.id, 'founder-1', {
        email: 'founder@real.co',
        phone: '9876543210',
      });
    } catch (err) {
      assert.ok(err instanceof HuddleError);
      prodBlockCode = err.code;
    }
    assert.strictEqual(prodBlockCode, 'DEFERRED_HOLD_UNCONFIRMED');
    passed++;
    console.log('[PASS] Rule 3: Paid Huddle payment blocked in production until CASHFREE_DEFERRED_HOLD_CONFIRMED=true');

    // Switch back to sandbox HTTP stub to verify exact Split After Payment payload & headers (Rule 1 + Rule 7)
    process.env.NODE_ENV = 'test';
    process.env.CASHFREE_ENV = 'SANDBOX';
    const capturedCalls: Array<{ url: string; method: string; headers: Record<string, string>; body: any }> = [];
    let remoteStatusToReturn = 'ACTIVE';

    CashfreeService.setHttpFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = (init?.headers || {}) as Record<string, string>;
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : null;
      capturedCalls.push({ url, method, headers, body: parsedBody });

      if (url.endsWith('/orders') && method === 'POST') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            cf_order_id: 'cf_sandbox_1',
            order_id: parsedBody.order_id,
            payment_session_id: 'sess_sandbox_1',
            order_status: 'ACTIVE',
            order_amount: parsedBody.order_amount,
          }),
        } as unknown as globalThis.Response;
      }
      if (url.includes('/orders/HDL_') && url.endsWith('/refunds')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ refund_id: parsedBody.refund_id, refund_status: 'PENDING' }),
        } as unknown as globalThis.Response;
      }
      if (url.includes('/easy-split/orders/HDL_') && url.endsWith('/split')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: 'SUCCESS' }),
        } as unknown as globalThis.Response;
      }
      if (url.includes('/orders/HDL_') && method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            order_id: url.split('/').pop(),
            cf_order_id: 'cf_sandbox_1',
            order_status: remoteStatusToReturn,
            order_amount: 516.66,
            order_currency: 'INR',
          }),
        } as unknown as globalThis.Response;
      }
      return { ok: false, status: 404, text: async () => 'Not found' } as unknown as globalThis.Response;
    }) as typeof fetch);

    // 4. Create Huddle order -> sandbox URL, x-api-version 2026-01-01, NO order_splits
    const hPaid = makeAgreedHuddle(
      'hdl-pay-1',
      new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
      new Date(Date.now() + 6 * 3600 * 1000).toISOString()
    );
    db.huddles.set(hPaid.id, hPaid);
    const payInit = await HuddlePaymentService.initiatePayment(hPaid.id, 'founder-1', {
      email: 'founder@real.co',
      phone: '9876543210',
    });
    assert.ok(payInit.orderId.startsWith(`HDL_${hPaid.id}_`));
    assert.strictEqual(payInit.amountPaise, '51666');
    const createCall = capturedCalls.find((c) => c.url.endsWith('/orders'));
    assert.ok(createCall);
    assert.strictEqual(createCall.url, 'https://sandbox.cashfree.com/pg/orders');
    assert.strictEqual(createCall.headers['x-api-version'], '2026-01-01');
    assert.strictEqual(createCall.body.order_currency, 'INR');
    assert.strictEqual(createCall.body.order_amount, 516.66);
    assert.strictEqual('order_splits' in createCall.body, false);
    passed++;
    console.log('[PASS] Rule 1: Order created on sandbox without order_splits (Split After Payment)');

    // 5. Forged webhook signature is ignored and state stays AGREED
    const webhookBodyObj = {
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: { order_id: payInit.orderId, order_amount: '516.66', order_currency: 'INR', order_status: 'PAID' },
        payment: { cf_payment_id: 'cf_pay_1', payment_status: 'SUCCESS' },
      },
    };
    const rawBody = JSON.stringify(webhookBodyObj);
    const nowSec = String(Math.floor(Date.now() / 1000));

    const forgedRes = mockWebhookRes();
    await WebhookController.handleCashfree(
      {
        headers: {
          'x-webhook-signature': 'forged_sig_123',
          'x-webhook-timestamp': nowSec,
        },
        body: webhookBodyObj,
        rawBody,
        socket: { remoteAddress: '127.0.0.1' },
      } as unknown as Request,
      forgedRes.res
    );
    assert.strictEqual(forgedRes.out.statusCode, 200);
    assert.strictEqual(forgedRes.out.body.reason, 'invalid_signature');
    assert.strictEqual(db.huddles.get(hPaid.id)!.state, 'AGREED');
    passed++;
    console.log('[PASS] Forged webhook signature ignored; Huddle stays AGREED');

    // 6. Webhook claiming SUCCESS while GET /pg/orders returns ACTIVE MUST NOT mark paid (Rule 7)
    const validSig = signBody(rawBody, process.env.CASHFREE_WEBHOOK_SECRET, nowSec);
    remoteStatusToReturn = 'ACTIVE';
    const spoofedStatusRes = mockWebhookRes();
    await WebhookController.handleCashfree(
      {
        headers: {
          'x-webhook-signature': validSig,
          'x-webhook-timestamp': nowSec,
        },
        body: webhookBodyObj,
        rawBody,
        socket: { remoteAddress: '127.0.0.1' },
      } as unknown as Request,
      spoofedStatusRes.res
    );
    assert.strictEqual(spoofedStatusRes.out.body.status, 'ignored');
    assert.strictEqual(db.huddles.get(hPaid.id)!.state, 'AGREED');
    passed++;
    console.log('[PASS] Rule 7: Server-side GET /pg/orders/{id} prevents non-PAID webhook spoofing');

    // 7. Valid webhook + server GET /pg/orders == PAID -> SCHEDULED + hold_expires_at (+45d) + 3 ledger entries
    remoteStatusToReturn = 'PAID';
    const validRes = mockWebhookRes();
    await WebhookController.handleCashfree(
      {
        headers: {
          'x-webhook-signature': validSig,
          'x-webhook-timestamp': nowSec,
        },
        body: webhookBodyObj,
        rawBody,
        socket: { remoteAddress: '127.0.0.1' },
      } as unknown as Request,
      validRes.res
    );
    assert.strictEqual(validRes.out.statusCode, 200);
    assert.strictEqual(validRes.out.body.state, 'SCHEDULED');
    const paidRow = db.huddles.get(hPaid.id)!;
    assert.ok(paidRow.paid_at);
    assert.ok(paidRow.hold_expires_at);
    assert.strictEqual(paidRow.split_status, 'HELD');
    const holdDiffDays = Math.round(
      (new Date(paidRow.hold_expires_at!).getTime() - new Date(paidRow.paid_at!).getTime()) /
        (24 * 60 * 60 * 1000)
    );
    assert.strictEqual(holdDiffDays, HUDDLE_HOLD_DAYS);
    assert.strictEqual(db.ledger.get(`HUDDLE_FOUNDER_PAYMENT:${payInit.orderId}`)?.amountPaise, 51666n);
    assert.strictEqual(db.ledger.get(`HUDDLE_FOUNDER_FEE:${payInit.orderId}`)?.amountPaise, 1497n);
    assert.strictEqual(db.ledger.get(`HUDDLE_GST_ON_FEE:${payInit.orderId}`)?.amountPaise, 269n);
    passed++;
    console.log('[PASS] Verified webhook moves Huddle to SCHEDULED, sets 45d hold_expires_at, and writes 3 ledger entries');

    // 8. Replayed webhook does not double-transition or re-call GET /orders
    const versionBeforeReplay = db.huddles.get(hPaid.id)!.version;
    const callsBeforeReplay = capturedCalls.length;
    const replayRes = mockWebhookRes();
    await WebhookController.handleCashfree(
      {
        headers: {
          'x-webhook-signature': validSig,
          'x-webhook-timestamp': nowSec,
        },
        body: webhookBodyObj,
        rawBody,
        socket: { remoteAddress: '127.0.0.1' },
      } as unknown as Request,
      replayRes.res
    );
    assert.strictEqual(replayRes.out.body.reason, 'already_processed');
    assert.strictEqual(db.huddles.get(hPaid.id)!.version, versionBeforeReplay);
    assert.strictEqual(capturedCalls.length, callsBeforeReplay);
    passed++;
    console.log('[PASS] Replayed webhook is a clean idempotent no-op');

    // 9. Double release is idempotent; refund after release is blocked (Rule 1 + Rule 6)
    db.huddles.set(hPaid.id, { ...db.huddles.get(hPaid.id)!, state: 'COMPLETED' });
    const rel1 = await HuddlePaymentService.releaseSplitSafely(hPaid.id);
    assert.strictEqual(rel1.status, 'RELEASED');
    assert.strictEqual(db.huddles.get(hPaid.id)!.split_status, 'RELEASED');
    const splitCallsAfterRel1 = capturedCalls.filter((c) => c.url.includes('/split')).length;
    assert.strictEqual(splitCallsAfterRel1, 1);

    const rel2 = await HuddlePaymentService.releaseSplitSafely(hPaid.id);
    assert.strictEqual(rel2.status, 'ALREADY_RELEASED');
    assert.strictEqual(capturedCalls.filter((c) => c.url.includes('/split')).length, 1);

    let refundAfterReleaseCode = '';
    try {
      await HuddlePaymentService.refundSafely(hPaid.id, 'ADMIN', 'Attempt after release');
    } catch (err) {
      assert.ok(err instanceof HuddleError);
      refundAfterReleaseCode = err.code;
    }
    assert.strictEqual(refundAfterReleaseCode, 'HUDDLE_ALREADY_COMPLETED');

    // Also verify SPLIT_ALREADY_RELEASED guard when state isn't COMPLETED
    db.huddles.set(hPaid.id, { ...db.huddles.get(hPaid.id)!, state: 'CLOSED_AWAITING_NOTE' });
    let splitReleasedErr = '';
    try {
      await HuddlePaymentService.refundSafely(hPaid.id, 'ADMIN', 'Attempt after release');
    } catch (err) {
      assert.ok(err instanceof HuddleError);
      splitReleasedErr = err.code;
    }
    assert.strictEqual(splitReleasedErr, 'SPLIT_ALREADY_RELEASED');
    passed++;
    console.log('[PASS] Double release is idempotent and refund after release is blocked (409)');

    // 10. Late payment -> auto-refunded + double refund idempotent + release after refund blocked (Rule 6)
    const hLate = makeAgreedHuddle(
      'hdl-late-1',
      '2026-12-22T12:00:00.000Z',
      '2026-12-22T11:00:00.000Z'
    );
    db.huddles.set(hLate.id, hLate);
    const lateOrder = await HuddlePaymentService.initiatePayment(
      hLate.id,
      'founder-1',
      { email: 'founder@real.co', phone: '9876543210' },
      new Date('2026-12-22T10:30:00.000Z')
    );
    const lateResult = await HuddlePaymentService.processWebhookOrder({
      orderId: lateOrder.orderId,
      paymentId: 'cf_pay_late_1',
      now: new Date('2026-12-22T11:30:00.000Z'), // past pay_by!
    });
    assert.strictEqual(lateResult.status, 'refunded');
    assert.strictEqual(lateResult.state, 'REFUNDED');
    assert.strictEqual(db.huddles.get(hLate.id)!.split_status, 'REFUNDED');
    assert.strictEqual(db.ledger.get(`HUDDLE_LATE_REFUND:${lateOrder.orderId}`)?.amountPaise, 51666n);

    // Double refund is idempotent
    const refundCallsBefore = capturedCalls.filter((c) => c.url.includes('/refunds')).length;
    const secondRefund = await HuddlePaymentService.refundSafely(hLate.id, 'SYSTEM', 'Duplicate refund');
    assert.strictEqual(secondRefund.status, 'ALREADY_REFUNDED');
    assert.strictEqual(capturedCalls.filter((c) => c.url.includes('/refunds')).length, refundCallsBefore);

    // Release after refund is blocked (even if row were COMPLETED)
    db.huddles.set(hLate.id, { ...db.huddles.get(hLate.id)!, state: 'COMPLETED' });
    let releaseAfterRefundCode = '';
    try {
      await HuddlePaymentService.releaseSplitSafely(hLate.id);
    } catch (err) {
      assert.ok(err instanceof HuddleError);
      releaseAfterRefundCode = err.code;
    }
    assert.strictEqual(releaseAfterRefundCode, 'SPLIT_ALREADY_REFUNDED');
    passed++;
    console.log('[PASS] Late payment auto-refunded, double refund idempotent, and release after refund blocked');

    // 11. Explicit CASHFREE_MOCK=true mode in non-production works when keys are absent
    delete process.env.CASHFREE_APP_ID;
    delete process.env.CASHFREE_SECRET_KEY;
    process.env.CASHFREE_MOCK = 'true';
    CashfreeService.clearMockState();
    const hMock = makeAgreedHuddle(
      'hdl-mock-1',
      new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
      new Date(Date.now() + 6 * 3600 * 1000).toISOString()
    );
    db.huddles.set(hMock.id, hMock);
    const mockPay = await HuddlePaymentService.initiatePayment(hMock.id, 'founder-1', {
      email: 'founder@real.co',
      phone: '9876543210',
    });
    CashfreeService.setMockOrderStatus(mockPay.orderId, {
      orderId: mockPay.orderId,
      orderStatus: 'PAID',
      orderAmount: 516.66,
      orderCurrency: 'INR',
    });
    const mockHook = await HuddlePaymentService.processWebhookOrder({
      orderId: mockPay.orderId,
      paymentId: 'mock_pay_1',
    });
    assert.strictEqual(mockHook.state, 'SCHEDULED');
    passed++;
    console.log('[PASS] Explicit CASHFREE_MOCK=true works end-to-end in non-production');

    console.log(`\nALL_HUDDLE_PAYMENT_TESTS_PASSED (${passed} test groups)`);
  } finally {
    process.env = origEnv;
    CashfreeService.resetHttpFetch();
    CashfreeService.clearMockState();
    HuddleService.resetStoreAdapter();
    HuddlePaymentService.resetStoreAdapter();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
