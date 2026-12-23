import './testEnv';
import assert from 'assert';
import { V19_JOB_DEFINITIONS } from '../jobs';
import {
  ExpiredOfferRow,
  HuddleTimersJob,
  HuddleTimersStoreAdapter,
  runHuddleTimersJob,
} from '../jobs/HuddleTimersJob';
import {
  HuddleEventRecord,
  HuddleRow,
  HuddleService,
  HuddleStateStoreAdapter,
} from '../services/HuddleService';
import { HuddlePaymentService, HuddlePaymentStoreAdapter } from '../services/HuddlePaymentService';
import { CreateLedgerEntryInput } from '../services/LedgerService';
import { NotificationService } from '../services/NotificationService';

interface MockTimersDb {
  huddles: Map<string, HuddleRow>;
  offers: Map<string, ExpiredOfferRow & { status: string }>;
  events: HuddleEventRecord[];
  ledger: Map<string, CreateLedgerEntryInput>;
}

function baseHuddle(id: string, overrides: Partial<HuddleRow>): HuddleRow {
  return {
    id,
    kind: 'HUDDLE',
    founder_id: 'founder-1',
    explorer_id: 'exp-1',
    spark_id: 'spk-1',
    source_interaction_id: null,
    domain_id: 'dom-saas',
    message: 'Timer test huddle',
    fee_paise: 49900,
    is_free: false,
    agreed_price_paise: 49900,
    agreed_duration_minutes: 30,
    starts_at: null,
    closes_at: null,
    pay_by: null,
    paid_at: null,
    hold_expires_at: null,
    hold_expiry_alerted_at: null,
    cashfree_order_id: `HDL_${id}_1`,
    split_status: 'HELD',
    founder_msg_count: 0,
    explorer_msg_count: 0,
    state: 'NEGOTIATING',
    version: 0,
    ...overrides,
  };
}

function attachStores(db: MockTimersDb) {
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
    async insertEvent(ev) {
      db.events.push({ ...ev, created_at: new Date().toISOString() });
    },
    async getExplorerUserId() {
      return 'user-exp-1';
    },
  };

  const paymentStore: HuddlePaymentStoreAdapter = {
    async getHuddleByOrderId(orderId) {
      for (const h of db.huddles.values()) {
        if (h.cashfree_order_id === orderId) return { ...h };
      }
      return null;
    },
    async getHuddleById(id) {
      const h = db.huddles.get(id);
      return h ? { ...h } : null;
    },
    async saveOrderId(id, orderId) {
      const h = db.huddles.get(id);
      if (h) h.cashfree_order_id = orderId;
    },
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
      if (!db.ledger.has(input.idempotencyKey)) {
        db.ledger.set(input.idempotencyKey, input);
      }
    },
    async logSecurityAudit() {},
  };

  const timersStore: HuddleTimersStoreAdapter = {
    async findExpiredOpenOffers(nowIso, limit) {
      return Array.from(db.offers.values())
        .filter((o) => o.status === 'OPEN' && o.expires_at <= nowIso)
        .slice(0, limit);
    },
    async markOfferExpired(offerId) {
      const o = db.offers.get(offerId);
      if (o) o.status = 'EXPIRED';
    },
    async findAgreedPastPayBy(nowIso, limit) {
      return Array.from(db.huddles.values())
        .filter((h) => !h.is_free && h.state === 'AGREED' && h.pay_by && h.pay_by <= nowIso)
        .slice(0, limit)
        .map((h) => ({ ...h }));
    },
    async findScheduledToOpen(nowIso, limit) {
      return Array.from(db.huddles.values())
        .filter((h) => h.state === 'SCHEDULED' && h.starts_at && h.starts_at <= nowIso)
        .slice(0, limit)
        .map((h) => ({ ...h }));
    },
    async findOpenPastClose(nowIso, limit) {
      return Array.from(db.huddles.values())
        .filter((h) => h.state === 'OPEN' && h.closes_at && h.closes_at <= nowIso)
        .slice(0, limit)
        .map((h) => ({ ...h }));
    },
    async findClosedAwaitingNotePastDeadline(nowIso, limit) {
      return Array.from(db.huddles.values())
        .filter((h) => h.state === 'CLOSED_AWAITING_NOTE' && h.note_deadline_at && h.note_deadline_at <= nowIso)
        .slice(0, limit)
        .map((h) => ({ ...h }));
    },
    async findNoteSubmittedPastAutoAccept(nowIso, limit) {
      return Array.from(db.huddles.values())
        .filter((h) => h.state === 'NOTE_SUBMITTED' && h.note_auto_accept_at && h.note_auto_accept_at <= nowIso)
        .slice(0, limit)
        .map((h) => ({ ...h }));
    },
    async findPayReminders(nowIso, upperIso, limit) {
      return Array.from(db.huddles.values())
        .filter((h) => !h.is_free && h.state === 'AGREED' && h.pay_by && h.pay_by > nowIso && h.pay_by <= upperIso)
        .slice(0, limit)
        .map((h) => ({ ...h }));
    },
    async findStartingSoonReminders(nowIso, upperIso, limit) {
      return Array.from(db.huddles.values())
        .filter((h) => h.state === 'SCHEDULED' && h.starts_at && h.starts_at > nowIso && h.starts_at <= upperIso)
        .slice(0, limit)
        .map((h) => ({ ...h }));
    },
    async findAutoAcceptReminders(nowIso, upperIso, limit) {
      return Array.from(db.huddles.values())
        .filter(
          (h) =>
            h.state === 'NOTE_SUBMITTED' &&
            h.note_auto_accept_at &&
            h.note_auto_accept_at > nowIso &&
            h.note_auto_accept_at <= upperIso
        )
        .slice(0, limit)
        .map((h) => ({ ...h }));
    },
    async findHeldHuddlesExpiringBefore(upperIso, limit) {
      return Array.from(db.huddles.values())
        .filter((h) => !h.is_free && h.split_status === 'HELD' && h.hold_expires_at && h.hold_expires_at <= upperIso)
        .slice(0, limit)
        .map((h) => ({ ...h }));
    },
    async hasReminderEvent(huddleId, reminderType) {
      return db.events.some((e) => e.huddle_id === huddleId && e.meta?.reminderType === reminderType);
    },
    async recordReminderEvent(huddle, reminderType, meta = {}) {
      db.events.push({
        huddle_id: huddle.id,
        from_state: huddle.state,
        to_state: huddle.state,
        actor: 'SYSTEM',
        meta: { ...meta, reminderType },
      });
    },
    async markHoldExpiryAlerted(huddleId, nowIso) {
      const h = db.huddles.get(huddleId);
      if (h) h.hold_expiry_alerted_at = nowIso;
    },
  };

  HuddleService.setStoreAdapter(stateStore);
  HuddlePaymentService.setStoreAdapter(paymentStore);
  HuddleTimersJob.setStoreAdapter(timersStore);
}

async function runTests() {
  const origEnv = { ...process.env };
  process.env.HUDDLES_ENABLED = 'true';
  process.env.CASHFREE_MOCK = 'true';

  const db: MockTimersDb = {
    huddles: new Map(),
    offers: new Map(),
    events: [],
    ledger: new Map(),
  };
  attachStores(db);
  NotificationService.sentNotificationsLog = [];

  const t0 = new Date('2026-12-22T12:00:00.000Z');
  const hrs = (n: number) => new Date(t0.getTime() + n * 3600 * 1000).toISOString();
  const mins = (n: number) => new Date(t0.getTime() + n * 60 * 1000).toISOString();
  const days = (n: number) => new Date(t0.getTime() + n * 86400 * 1000).toISOString();

  let passed = 0;

  try {
    // Verify registered in V19_JOB_DEFINITIONS with '* * * * *'
    const jobDef = V19_JOB_DEFINITIONS.find((j) => j.name === 'HuddleTimersJob');
    assert.ok(jobDef);
    assert.strictEqual(jobDef.schedule, '* * * * *');
    passed++;
    console.log('[PASS] HuddleTimersJob registered in V19_JOB_DEFINITIONS with schedule * * * * *');

    // Seed one Huddle per timer scenario:
    // 1. Expired offer -> EXPIRED
    db.huddles.set('h-exp', baseHuddle('h-exp', { state: 'NEGOTIATING', split_status: null }));
    db.offers.set('o-exp', { id: 'o-exp', huddle_id: 'h-exp', expires_at: mins(-5), status: 'OPEN' });

    // 2. AGREED past pay_by -> CANCELLED
    db.huddles.set('h-pay-exp', baseHuddle('h-pay-exp', { state: 'AGREED', split_status: null, pay_by: mins(-1) }));

    // 3. SCHEDULED starts_at <= now -> OPEN with closes_at = starts_at + 30m
    db.huddles.set('h-open', baseHuddle('h-open', { state: 'SCHEDULED', starts_at: mins(-2), agreed_duration_minutes: 30 }));

    // 4a. OPEN closes_at <= now with explorer >= 5 -> CLOSED_AWAITING_NOTE (+24h deadline)
    db.huddles.set('h-await', baseHuddle('h-await', { state: 'OPEN', closes_at: mins(-1), explorer_msg_count: 5 }));

    // 4b. OPEN closes_at <= now (paid, explorer < 5) -> REFUNDED
    db.huddles.set('h-open-refund', baseHuddle('h-open-refund', { state: 'OPEN', closes_at: mins(-1), explorer_msg_count: 3 }));

    // 4c. OPEN closes_at <= now (free, explorer < 5) -> NOT_COMPLETED
    db.huddles.set('h-open-free-nc', baseHuddle('h-open-free-nc', { state: 'OPEN', is_free: true, split_status: null, closes_at: mins(-1), explorer_msg_count: 2 }));

    // 5a. CLOSED_AWAITING_NOTE past deadline (paid) -> REFUNDED
    db.huddles.set('h-note-exp-paid', baseHuddle('h-note-exp-paid', { state: 'CLOSED_AWAITING_NOTE', note_deadline_at: mins(-1), explorer_msg_count: 6 }));

    // 5b. CLOSED_AWAITING_NOTE past deadline (free) -> NOT_COMPLETED
    db.huddles.set('h-note-exp-free', baseHuddle('h-note-exp-free', { state: 'CLOSED_AWAITING_NOTE', is_free: true, split_status: null, note_deadline_at: mins(-1), explorer_msg_count: 6 }));

    // 6. NOTE_SUBMITTED past auto-accept -> COMPLETED (actor SYSTEM)
    db.huddles.set('h-auto', baseHuddle('h-auto', { state: 'NOTE_SUBMITTED', note_auto_accept_at: mins(-1) }));

    // 7a/b/c Reminders
    db.huddles.set('h-rem-pay', baseHuddle('h-rem-pay', { state: 'AGREED', split_status: null, pay_by: hrs(5) }));
    db.huddles.set('h-rem-start', baseHuddle('h-rem-start', { state: 'SCHEDULED', starts_at: mins(10) }));
    db.huddles.set('h-rem-auto', baseHuddle('h-rem-auto', { state: 'NOTE_SUBMITTED', note_auto_accept_at: hrs(10) }));

    // 8a/b Hold expiry protection (<= 15 days alert, <= 5 days auto-refund)
    db.huddles.set('h-hold-alert', baseHuddle('h-hold-alert', { state: 'DISPUTED', split_status: 'HELD', hold_expires_at: days(12) }));
    db.huddles.set('h-hold-refund', baseHuddle('h-hold-refund', { state: 'DISPUTED', split_status: 'HELD', hold_expires_at: days(4) }));

    // Run 1 at fake clock t0
    const s1 = await runHuddleTimersJob(t0);

    assert.strictEqual(s1.expiredOffers, 1);
    assert.strictEqual(db.offers.get('o-exp')!.status, 'EXPIRED');
    assert.strictEqual(db.huddles.get('h-exp')!.state, 'EXPIRED');

    assert.strictEqual(s1.cancelledPayExpired, 1);
    assert.strictEqual(db.huddles.get('h-pay-exp')!.state, 'CANCELLED');

    assert.strictEqual(s1.openedScheduled, 1);
    assert.strictEqual(db.huddles.get('h-open')!.state, 'OPEN');
    assert.strictEqual(db.huddles.get('h-open')!.closes_at, mins(28));

    assert.strictEqual(s1.closedAwaitingNote, 1);
    assert.strictEqual(db.huddles.get('h-await')!.state, 'CLOSED_AWAITING_NOTE');
    assert.strictEqual(db.huddles.get('h-await')!.note_deadline_at, hrs(24));

    assert.strictEqual(s1.closedRefundedOrNotCompleted, 2);
    assert.strictEqual(db.huddles.get('h-open-refund')!.state, 'REFUNDED');
    assert.strictEqual(db.huddles.get('h-open-refund')!.split_status, 'REFUNDED');
    assert.strictEqual(db.huddles.get('h-open-free-nc')!.state, 'NOT_COMPLETED');

    assert.strictEqual(s1.expiredNoteDeadline, 2);
    assert.strictEqual(db.huddles.get('h-note-exp-paid')!.state, 'REFUNDED');
    assert.strictEqual(db.huddles.get('h-note-exp-free')!.state, 'NOT_COMPLETED');

    assert.strictEqual(s1.autoAcceptedNotes, 1);
    assert.strictEqual(db.huddles.get('h-auto')!.state, 'COMPLETED');

    assert.strictEqual(s1.remindersSent, 3);
    assert.strictEqual(s1.holdAlertsSent, 1);
    assert.ok(db.huddles.get('h-hold-alert')!.hold_expiry_alerted_at);
    assert.strictEqual(s1.holdAutoRefunded, 1);
    assert.strictEqual(db.huddles.get('h-hold-refund')!.state, 'REFUNDED');
    assert.strictEqual(db.huddles.get('h-hold-refund')!.split_status, 'REFUNDED');
    passed++;
    console.log('[PASS] First run at fake clock t0 processed all 8 timer steps accurately');

    // Run 2 at the same fake clock t0 -> MUST change ZERO items!
    const eventsBeforeSecond = db.events.length;
    const notifsBeforeSecond = NotificationService.sentNotificationsLog.length;
    const s2 = await runHuddleTimersJob(t0);

    assert.deepStrictEqual(s2, {
      expiredOffers: 0,
      cancelledPayExpired: 0,
      openedScheduled: 0,
      closedAwaitingNote: 0,
      closedRefundedOrNotCompleted: 0,
      expiredNoteDeadline: 0,
      autoAcceptedNotes: 0,
      remindersSent: 0,
      holdAlertsSent: 0,
      holdAutoRefunded: 0,
      reconciledOrders: 0,
      retriedPayouts: 0,
    });
    assert.strictEqual(db.events.length, eventsBeforeSecond);
    assert.strictEqual(NotificationService.sentNotificationsLog.length, notifsBeforeSecond);
    passed++;
    console.log('[PASS] Second run at same timestamp is completely idempotent (0 changes, 0 duplicate reminders)');

    console.log(`\nALL_HUDDLE_TIMER_TESTS_PASSED (${passed} test groups)`);
  } finally {
    process.env = origEnv;
    HuddleService.resetStoreAdapter();
    HuddlePaymentService.resetStoreAdapter();
    HuddleTimersJob.resetStoreAdapter();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
