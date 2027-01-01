import './testEnv';
process.env.PAID_HUDDLES_ENABLED = 'true';
import assert from 'assert';
import crypto from 'crypto';
import { Request, Response } from 'express';
import { CashfreeService } from '../services/CashfreeService';
import { ExplorerCardCache } from '../services/ExplorerCardCache';
import {
  CachedExplorerBundle,
  ExplorerCardService,
  ExplorerCardStoreAdapter,
} from '../services/ExplorerCardService';
import {
  HuddleAdminService,
  HuddleAdminStoreAdapter,
  PendingRoleItem,
} from '../services/HuddleAdminService';
import {
  HuddleChatService,
  HuddleChatStoreAdapter,
  HuddleMessageRow,
} from '../services/HuddleChatService';
import {
  ExplorerCompletionProfile,
  HuddleCompletionService,
  HuddleCompletionStoreAdapter,
  ShowcaseConsentRow,
} from '../services/HuddleCompletionService';
import {
  ExplorerAvailabilityContext,
  ExplorerOfferContext,
  ExplorerPriceContext,
  HuddleOfferRow,
  HuddleOfferService,
  HuddleOfferStoreAdapter,
  SparkOfferContext,
} from '../services/HuddleOfferService';
import {
  HuddlePaymentService,
  HuddlePaymentStoreAdapter,
} from '../services/HuddlePaymentService';
import {
  HuddleError,
  HuddleEventRecord,
  HuddleRow,
  HuddleService,
  HuddleStateStoreAdapter,
} from '../services/HuddleService';
import { ExpiredOfferRow, HuddleTimersJob, HuddleTimersStoreAdapter, runHuddleTimersJob } from '../jobs/HuddleTimersJob';
import { CreateLedgerEntryInput } from '../services/LedgerService';
import { NotificationService } from '../services/NotificationService';
import { WebhookController } from '../controllers/WebhookController';

interface E2EDb {
  huddles: Map<string, HuddleRow>;
  offers: Map<string, HuddleOfferRow>;
  messages: Map<string, HuddleMessageRow[]>;
  events: HuddleEventRecord[];
  consents: Map<string, ShowcaseConsentRow>;
  ledger: Map<string, CreateLedgerEntryInput>;
  audits: Array<Record<string, any>>;
  doneSet: Set<string>;
  explorers: Map<
    string,
    ExplorerOfferContext &
      ExplorerCompletionProfile & {
        display_name: string;
        assists_count: number;
        prices: ExplorerPriceContext[];
        availability: ExplorerAvailabilityContext[];
        vendors: string | null;
      }
  >;
  founders: Map<string, { createdAt: string; sparkCount: number }>;
  sparks: Map<string, SparkOfferContext & { domainName: string }>;
}

function createE2EHarness() {
  const db: E2EDb = {
    huddles: new Map(),
    offers: new Map(),
    messages: new Map(),
    events: [],
    consents: new Map(),
    ledger: new Map(),
    audits: [],
    doneSet: new Set(),
    explorers: new Map(),
    founders: new Map(),
    sparks: new Map(),
  };

  let idCounter = 1;
  const nextId = (prefix: string) => `${prefix}-${idCounter++}`;

  const stateStore: HuddleStateStoreAdapter = {
    async getHuddleById(huddleId) {
      const h = db.huddles.get(huddleId);
      return h ? { ...h } : null;
    },
    async compareAndSwapState({ huddleId, fromState, toState, expectedVersion, patch }) {
      const h = db.huddles.get(huddleId);
      if (!h || h.state !== fromState || h.version !== expectedVersion) return null;
      const updated: HuddleRow = { ...h, ...patch, state: toState, version: h.version + 1 };
      db.huddles.set(huddleId, updated);
      return { ...updated };
    },
    async insertEvent(event) {
      db.events.push({ ...event, id: nextId('evt'), created_at: new Date().toISOString() });
    },
    async getExplorerUserId(explorerId) {
      return db.explorers.get(explorerId)?.user_id || null;
    },
    async getUserEmail(userId) {
      return `${userId}@realcompany.co`;
    },
  };

  const offerStore: HuddleOfferStoreAdapter = {
    async getExplorerContext(explorerId) {
      return db.explorers.get(explorerId) || null;
    },
    async getExplorerPrices(explorerId) {
      return db.explorers.get(explorerId)?.prices || [];
    },
    async getExplorerAvailability(explorerId) {
      return db.explorers.get(explorerId)?.availability || [];
    },
    async getSparkContext(sparkId) {
      return db.sparks.get(sparkId) || null;
    },
    async countOpenNegotiations(founderUserId) {
      return Array.from(db.huddles.values()).filter(
        (h) => h.founder_id === founderUserId && h.state === 'NEGOTIATING'
      ).length;
    },
    async hasActiveHuddleWithPair(founderUserId, explorerId) {
      const terminal = new Set([
        'DECLINED',
        'EXPIRED',
        'CANCELLED',
        'COMPLETED',
        'REFUNDED',
        'NOT_COMPLETED',
      ]);
      return Array.from(db.huddles.values()).some(
        (h) =>
          h.founder_id === founderUserId &&
          h.explorer_id === explorerId &&
          !terminal.has(h.state)
      );
    },
    async createHuddleWithInitialOffer({ huddle, offer }) {
      const hId = nextId('hdl');
      const oId = nextId('off');
      const createdHuddle: HuddleRow = { ...huddle, id: hId, version: 0 };
      const createdOffer: HuddleOfferRow = { ...offer, id: oId, huddle_id: hId };
      db.huddles.set(hId, createdHuddle);
      db.offers.set(oId, createdOffer);
      db.messages.set(hId, []);
      return { huddle: { ...createdHuddle }, offer: { ...createdOffer } };
    },
    async getOffersForHuddle(huddleId) {
      return Array.from(db.offers.values())
        .filter((o) => o.huddle_id === huddleId)
        .sort((a, b) => a.round - b.round);
    },
    async updateOfferStatus(offerId, status) {
      const o = db.offers.get(offerId);
      if (o) o.status = status;
    },
    async insertCounterOffer(offer) {
      const oId = nextId('off');
      const row: HuddleOfferRow = { ...offer, id: oId };
      db.offers.set(oId, row);
      return { ...row };
    },
    async listHuddlesForUser(userId, asRole) {
      return Array.from(db.huddles.values()).filter((h) => {
        if (asRole === 'founder') return h.founder_id === userId;
        return db.explorers.get(h.explorer_id)?.user_id === userId;
      });
    },
    async countMessagesForHuddle(huddleId) {
      return (db.messages.get(huddleId) || []).length;
    },
  };

  const paymentStore: HuddlePaymentStoreAdapter = {
    async getHuddleByOrderId(orderId) {
      const found = Array.from(db.huddles.values()).find((h) => h.cashfree_order_id === orderId);
      return found ? { ...found } : null;
    },
    async getHuddleById(huddleId) {
      const h = db.huddles.get(huddleId);
      return h ? { ...h } : null;
    },
    async saveOrderId(huddleId, orderId) {
      const h = db.huddles.get(huddleId);
      if (h) h.cashfree_order_id = orderId;
    },
    async updateSplitStatus(huddleId, splitStatus) {
      const h = db.huddles.get(huddleId);
      if (h) h.split_status = splitStatus;
    },
    async getExplorerVendorId(explorerId) {
      return db.explorers.get(explorerId)?.vendors || 'cf_vendor_test';
    },
    async hasLedgerIdempotencyKey(key) {
      return db.ledger.has(key);
    },
    async recordLedgerEntry(input) {
      db.ledger.set(input.idempotencyKey, input);
    },
    async logSecurityAudit(params) {
      db.audits.push(params);
    },
  };

  const chatStore: HuddleChatStoreAdapter = {
    async sendMessageTransactional({ huddleId, senderId, body, now }) {
      const h = db.huddles.get(huddleId);
      if (!h) return { ok: false, status: 404, code: 'HUDDLE_NOT_FOUND', messageText: 'Not found' };
      const exp = db.explorers.get(h.explorer_id);
      const isFounder = h.founder_id === senderId;
      const isExplorer = exp?.user_id === senderId;
      if (!isFounder && !isExplorer) {
        return { ok: false, status: 404, code: 'HUDDLE_NOT_FOUND', messageText: 'Not participant' };
      }
      if (h.state !== 'OPEN') {
        return { ok: false, status: 409, code: 'HUDDLE_NOT_OPEN', messageText: 'Not open' };
      }
      if (h.closes_at && now > new Date(h.closes_at)) {
        return { ok: false, status: 409, code: 'HUDDLE_CLOSED', messageText: 'Closed' };
      }

      const counted = body.trim().length >= 2;
      const prevF = h.founder_msg_count;
      const prevE = h.explorer_msg_count;
      if (counted) {
        if (isFounder) h.founder_msg_count += 1;
        else h.explorer_msg_count += 1;
      }
      const msg: HuddleMessageRow = {
        id: nextId('msg'),
        huddle_id: huddleId,
        sender_id: senderId,
        body,
        counted,
        created_at: now.toISOString(),
      };
      const list = db.messages.get(huddleId) || [];
      list.push(msg);
      db.messages.set(huddleId, list);
      return {
        ok: true,
        status: 201,
        senderRole: isFounder ? 'FOUNDER' : 'EXPLORER',
        founderMsgCount: h.founder_msg_count,
        explorerMsgCount: h.explorer_msg_count,
        prevFounderMsgCount: prevF,
        prevExplorerMsgCount: prevE,
        messageRow: msg,
      };
    },
    async listMessages({ huddleId, limit }) {
      const list = db.messages.get(huddleId) || [];
      return list.slice(-limit);
    },
  };

  const completionStore: HuddleCompletionStoreAdapter = {
    async hasCompletionEffectsDone(huddleId) {
      return db.doneSet.has(huddleId);
    },
    async markCompletionEffectsDone(huddleId) {
      db.doneSet.add(huddleId);
    },
    async hasEarlierCountedHuddleWithPair({ huddleId, founderId, explorerId }) {
      return Array.from(db.huddles.values()).some(
        (h) =>
          h.id !== huddleId &&
          h.founder_id === founderId &&
          h.explorer_id === explorerId &&
          h.state === 'COMPLETED' &&
          Boolean(h.counts_toward_record)
      );
    },
    async getFounderAccountAgeAndSparkCount(founderId) {
      const f = db.founders.get(founderId);
      return {
        accountCreatedAt: f?.createdAt || null,
        sparkCount: f?.sparkCount || 0,
      };
    },
    async countFreeCountedHuddlesInRange({ explorerId, startIso, endIso }) {
      const s = new Date(startIso).getTime();
      const e = new Date(endIso).getTime();
      return Array.from(db.huddles.values()).filter((h) => {
        if (h.explorer_id !== explorerId || !h.is_free || !h.counts_toward_record) return false;
        const ts = new Date(h.completed_at || h.created_at || 0).getTime();
        return ts >= s && ts < e;
      }).length;
    },
    async markHuddleCountedAndIncrementExplorer(huddleId, explorerId) {
      const h = db.huddles.get(huddleId);
      if (h) h.counts_toward_record = true;
      const exp = db.explorers.get(explorerId);
      if (exp) exp.huddles_count += 1;
    },
    async getExplorerCompletionProfile(explorerId) {
      return db.explorers.get(explorerId) || null;
    },
    async savePaidCompletionBreakdown({ huddleId, explorerId, commissionPaise, tdsPaise, tcsPaise, grossPaise }) {
      const h = db.huddles.get(huddleId);
      if (h) {
        h.explorer_commission_paise = Number(commissionPaise);
        h.tds_paise = Number(tdsPaise);
        h.tcs_paise = Number(tcsPaise);
      }
      const exp = db.explorers.get(explorerId);
      if (exp) {
        exp.fy_gross_paise = Number(BigInt(exp.fy_gross_paise || 0) + grossPaise);
      }
    },
    async recordLedgerEntry(input) {
      db.ledger.set(input.idempotencyKey, input);
    },
    async createInitialConsentRow(huddleId) {
      const row: ShowcaseConsentRow = {
        huddle_id: huddleId,
        founder_consent: false,
        explorer_consent: false,
        attribution: 'ANONYMOUS',
        pinned: false,
        content_check_passed: false,
        updated_at: new Date().toISOString(),
      };
      db.consents.set(huddleId, row);
      return { ...row };
    },
    async getConsentRow(huddleId) {
      const c = db.consents.get(huddleId);
      return c ? { ...c } : null;
    },
    async upsertConsentRow(row) {
      db.consents.set(row.huddle_id, { ...row });
      return { ...row };
    },
    async countPinnedConsentedNotes(explorerId, excludeHuddleId) {
      return Array.from(db.consents.values()).filter((c) => {
        if (!c.pinned || c.huddle_id === excludeHuddleId) return false;
        const h = db.huddles.get(c.huddle_id);
        return h?.explorer_id === explorerId && c.founder_consent && c.explorer_consent;
      }).length;
    },
    async saveReview({ huddleId, rating, text }) {
      const h = db.huddles.get(huddleId)!;
      h.review_rating = rating;
      h.review_text = text;
      return { ...h };
    },
  };

  const timersStore: HuddleTimersStoreAdapter = {
    async findExpiredOpenOffers(nowIso, limit) {
      const nowMs = new Date(nowIso).getTime();
      return Array.from(db.offers.values())
        .filter((o) => o.status === 'OPEN' && new Date(o.expires_at).getTime() <= nowMs)
        .slice(0, limit)
        .map((o) => ({ id: o.id, huddle_id: o.huddle_id, expires_at: o.expires_at } as ExpiredOfferRow));
    },
    async markOfferExpired(offerId) {
      const o = db.offers.get(offerId);
      if (o) o.status = 'EXPIRED';
    },
    async findAgreedPastPayBy(nowIso, limit) {
      const nowMs = new Date(nowIso).getTime();
      return Array.from(db.huddles.values())
        .filter((h) => !h.is_free && h.state === 'AGREED' && h.pay_by && new Date(h.pay_by).getTime() <= nowMs)
        .slice(0, limit);
    },
    async findScheduledToOpen(nowIso, limit) {
      const nowMs = new Date(nowIso).getTime();
      return Array.from(db.huddles.values())
        .filter((h) => h.state === 'SCHEDULED' && h.starts_at && new Date(h.starts_at).getTime() <= nowMs)
        .slice(0, limit);
    },
    async findOpenPastClose(nowIso, limit) {
      const nowMs = new Date(nowIso).getTime();
      return Array.from(db.huddles.values())
        .filter((h) => h.state === 'OPEN' && h.closes_at && new Date(h.closes_at).getTime() <= nowMs)
        .slice(0, limit);
    },
    async findClosedAwaitingNotePastDeadline(nowIso, limit) {
      const nowMs = new Date(nowIso).getTime();
      return Array.from(db.huddles.values())
        .filter(
          (h) =>
            h.state === 'CLOSED_AWAITING_NOTE' &&
            h.note_deadline_at &&
            new Date(h.note_deadline_at).getTime() <= nowMs
        )
        .slice(0, limit);
    },
    async findNoteSubmittedPastAutoAccept(nowIso, limit) {
      const nowMs = new Date(nowIso).getTime();
      return Array.from(db.huddles.values())
        .filter(
          (h) =>
            h.state === 'NOTE_SUBMITTED' &&
            h.note_auto_accept_at &&
            new Date(h.note_auto_accept_at).getTime() <= nowMs
        )
        .slice(0, limit);
    },
    async findPayReminders() {
      return [];
    },
    async findStartingSoonReminders() {
      return [];
    },
    async findAutoAcceptReminders() {
      return [];
    },
    async findHeldHuddlesExpiringBefore() {
      return [];
    },
    async hasReminderEvent() {
      return false;
    },
    async recordReminderEvent() {},
    async markHoldExpiryAlerted() {},
  };

  const adminStore: HuddleAdminStoreAdapter = {
    async listDisputedHuddlesWithMessages() {
      return Array.from(db.huddles.values())
        .filter((h) => h.state === 'DISPUTED')
        .map((h) => ({ huddle: { ...h }, messages: db.messages.get(h.id) || [] }));
    },
    async getHuddleById(huddleId) {
      const h = db.huddles.get(huddleId);
      return h ? { ...h } : null;
    },
    async listPendingRoles(): Promise<PendingRoleItem[]> {
      return [];
    },
    async updateExplorerRoleStatus() {
      return true;
    },
    async writeSecurityAudit(params) {
      db.audits.push(params);
    },
    async collectFraudFlags() {
      return { sameIpOrDevicePairs: [], freeBurstExplorers: [], youngAccountCompletions: [] };
    },
  };

  const cardStore: ExplorerCardStoreAdapter = {
    async fetchExplorerBaseBundle(explorerId): Promise<CachedExplorerBundle | null> {
      const exp = db.explorers.get(explorerId);
      if (!exp) return null;

      const domainCounts = new Map<string, { domainName: string; count: number }>();
      let latestReview: { rating: number; text: string | null } | null = null;
      const showcase: CachedExplorerBundle['showcase'] = [];

      for (const h of db.huddles.values()) {
        if (h.explorer_id !== explorerId || h.state !== 'COMPLETED') continue;
        if (h.counts_toward_record && h.domain_id) {
          const prev = domainCounts.get(h.domain_id) || { domainName: 'B2B SaaS', count: 0 };
          domainCounts.set(h.domain_id, { domainName: 'B2B SaaS', count: prev.count + 1 });
        }
        if (h.review_rating && !latestReview) {
          latestReview = { rating: h.review_rating, text: h.review_text || null };
        }
        const consent = db.consents.get(h.id);
        if (
          !h.ever_disputed &&
          consent &&
          consent.founder_consent &&
          consent.explorer_consent &&
          consent.content_check_passed
        ) {
          showcase.push({
            found: h.note_found || '',
            nextSteps: h.note_next_steps || '',
            resource: h.note_resource || null,
            attribution: 'Founder · B2B SaaS',
            month: (h.note_submitted_at || '2026-12').slice(0, 7),
          });
        }
      }

      return {
        displayName: exp.display_name,
        role: { title: 'Principal PM', company: 'SaaSCo', status: 'VERIFIED' },
        assists: exp.assists_count,
        huddles: exp.huddles_count,
        defaultDomainId: 'dom-saas',
        defaultDomainName: 'B2B SaaS',
        domainCounts,
        latestReview,
        fromPricePaise: exp.prices.length ? Math.min(...exp.prices.map((p) => p.floorPaise)) : null,
        prices: exp.prices,
        freeHuddles: exp.free_huddles_enabled,
        fixedPriceOnly: exp.fixed_price_only,
        paidHuddles: exp.paid_huddles_enabled,
        showcase: showcase.slice(0, 3),
      };
    },
    async fetchSparkDomain(sparkId) {
      const s = db.sparks.get(sparkId);
      return s ? { domainId: s.domain_id, domainName: s.domainName } : null;
    },
  };

  HuddleService.setStoreAdapter(stateStore);
  HuddleOfferService.setStoreAdapter(offerStore);
  HuddlePaymentService.setStoreAdapter(paymentStore);
  HuddleChatService.setStoreAdapter(chatStore);
  HuddleCompletionService.setStoreAdapter(completionStore);
  HuddleTimersJob.setStoreAdapter(timersStore);
  HuddleAdminService.setStoreAdapter(adminStore);
  ExplorerCardService.setStoreAdapter(cardStore);
  ExplorerCardCache.clearAll();
  HuddleService.clearTransitionHooks();
  HuddleService.registerTransitionHook(async ({ huddle, toState }) => {
    if (toState === 'COMPLETED') {
      await HuddleCompletionService.onHuddleCompleted(huddle);
    }
  });

  // Avoid real Supabase queries in NotificationService.send during unit E2E
  NotificationService.send = async () => ({ success: true });

  return db;
}

function sendCashfreePaidWebhook(orderId: string, amountRupees: number) {
  const payloadObj = {
    type: 'PAYMENT_SUCCESS_WEBHOOK',
    data: {
      order: { order_id: orderId, order_amount: amountRupees },
      payment: { cf_payment_id: `pay_${orderId}`, payment_amount: amountRupees },
    },
  };
  const rawBody = JSON.stringify(payloadObj);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const secret = process.env.CASHFREE_WEBHOOK_SECRET || process.env.CASHFREE_SECRET_KEY!;
  const sig = crypto.createHmac('sha256', secret).update(timestamp + rawBody).digest('base64');

  const req = {
    headers: {
      'x-webhook-timestamp': timestamp,
      'x-webhook-signature': sig,
    },
    rawBody,
    body: payloadObj,
    ip: '127.0.0.1',
    socket: { remoteAddress: '127.0.0.1' },
  } as unknown as Request;

  let statusCode = 0;
  let jsonBody: any = null;
  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: any) {
      jsonBody = body;
      return this;
    },
  } as unknown as Response;

  return WebhookController.handleCashfree(req, res).then(() => ({ statusCode, jsonBody }));
}

async function run() {
  process.env.HUDDLES_ENABLED = 'true';
  process.env.CASHFREE_MOCK = 'true';
  process.env.CASHFREE_APP_ID = 'cf-app';
  process.env.CASHFREE_SECRET_KEY = 'sandbox-secret-key-test';
  process.env.CASHFREE_WEBHOOK_SECRET = 'sandbox-secret-key-test';
  process.env.CASHFREE_DEFERRED_HOLD_CONFIRMED = 'true';

  const db = createE2EHarness();
  const baseNow = new Date();
  const founderCreatedAt = '2026-01-01T00:00:00.000Z';

  // Seed 5 Explorers & Founders
  db.founders.set('fnd-1', { createdAt: founderCreatedAt, sparkCount: 2 });
  db.founders.set('fnd-2', { createdAt: founderCreatedAt, sparkCount: 1 });
  db.founders.set('fnd-3', { createdAt: founderCreatedAt, sparkCount: 1 });
  db.founders.set('fnd-4', { createdAt: founderCreatedAt, sparkCount: 1 });
  db.founders.set('fnd-5', { createdAt: founderCreatedAt, sparkCount: 1 });

  db.sparks.set('spk-1', { id: 'spk-1', founder_id: 'fnd-1', domain_id: 'dom-saas', domainName: 'B2B SaaS' });
  db.sparks.set('spk-2', { id: 'spk-2', founder_id: 'fnd-2', domain_id: 'dom-saas', domainName: 'B2B SaaS' });
  db.sparks.set('spk-3', { id: 'spk-3', founder_id: 'fnd-3', domain_id: 'dom-saas', domainName: 'B2B SaaS' });
  db.sparks.set('spk-4', { id: 'spk-4', founder_id: 'fnd-4', domain_id: 'dom-saas', domainName: 'B2B SaaS' });
  db.sparks.set('spk-5', { id: 'spk-5', founder_id: 'fnd-5', domain_id: 'dom-saas', domainName: 'B2B SaaS' });

  for (let i = 1; i <= 5; i++) {
    db.explorers.set(`exp-${i}`, {
      id: `exp-${i}`,
      user_id: `exp-u-${i}`,
      display_name: `Explorer ${i}`,
      pioneer_grade: i === 4 ? 'SCOUT' : 'RISING',
      paid_huddles_enabled: i !== 4,
      free_huddles_enabled: i === 4,
      fixed_price_only: i === 5,
      huddles_count: 0,
      assists_count: 10,
      pan_last4: '1234',
      pan_verified: true,
      gst_registered: false,
      fy_gross_paise: 0,
      vendors: `cf_v_${i}`,
      prices: [{ durationMinutes: 30, usualPricePaise: 49900, floorPaise: 49900 }],
      availability: [],
    });
  }

  // (a) Paid happy path -> payout released
  {
    const slotStart = new Date(baseNow.getTime() + 4 * 60 * 60 * 1000).toISOString();
    const { huddle } = await HuddleOfferService.createHuddle(
      'fnd-1',
      {
        explorerId: 'exp-1',
        sparkId: 'spk-1',
        question: 'Review our SaaS PLG funnel and activation drop-off',
        offer: { listedDurationMinutes: 30, startsAt: slotStart },
      },
      baseNow
    );
    await HuddleOfferService.acceptOffer(huddle.id, 'exp-u-1', baseNow);
    const payInit = await HuddlePaymentService.initiatePayment(
      huddle.id,
      'fnd-1',
      { email: 'fnd-1@realcompany.co', phone: '9876543210' },
      baseNow
    );
    assert.strictEqual(payInit.amountPaise, '51666', 'PRD §9: founderTotal(49900) = 51666');

    CashfreeService.setMockOrderStatus(payInit.orderId, {
      orderId: payInit.orderId,
      orderStatus: 'PAID',
      orderAmount: 516.66,
      orderCurrency: 'INR',
    });
    const wh = await sendCashfreePaidWebhook(payInit.orderId, 516.66);
    assert.strictEqual(wh.statusCode, 200);
    assert.strictEqual(db.huddles.get(huddle.id)!.state, 'SCHEDULED');

    await runHuddleTimersJob(new Date(new Date(slotStart).getTime() + 60 * 1000));
    assert.strictEqual(db.huddles.get(huddle.id)!.state, 'OPEN');

    for (let m = 1; m <= 5; m++) {
      await HuddleChatService.sendMessage(
        huddle.id,
        'fnd-1',
        `Founder detailed question number ${m}`,
        new Date(new Date(slotStart).getTime() + m * 60 * 1000)
      );
      await HuddleChatService.sendMessage(
        huddle.id,
        'exp-u-1',
        `Explorer concrete recommendation ${m}`,
        new Date(new Date(slotStart).getTime() + m * 60 * 1000 + 30000)
      );
    }

    await HuddleChatService.submitNote(
      huddle.id,
      'exp-u-1',
      { found: 'Onboarding leaked 60% before step 2', nextSteps: 'Remove mandatory credit card wall' },
      new Date(new Date(slotStart).getTime() + 20 * 60 * 1000)
    );
    assert.strictEqual(db.huddles.get(huddle.id)!.state, 'NOTE_SUBMITTED');

    const completed = await HuddleChatService.acceptNote(huddle.id, 'fnd-1');
    assert.strictEqual(completed.state, 'COMPLETED');
    assert.strictEqual(db.huddles.get(huddle.id)!.split_status, 'RELEASED');
    assert.strictEqual(db.huddles.get(huddle.id)!.explorer_commission_paise, 998);
    assert.strictEqual(db.explorers.get('exp-1')!.huddles_count, 1);
    assert.ok(db.ledger.has(`HUDDLE_PAYOUT_RELEASE:${huddle.id}`));
  }

  // (b) Explorer < 5 messages -> auto-refund on close
  {
    const slotStart = new Date(baseNow.getTime() + 4 * 60 * 60 * 1000).toISOString();
    const { huddle } = await HuddleOfferService.createHuddle(
      'fnd-2',
      {
        explorerId: 'exp-2',
        sparkId: 'spk-2',
        question: 'Review outbound cold email angles',
        offer: { listedDurationMinutes: 30, startsAt: slotStart },
      },
      baseNow
    );
    await HuddleOfferService.acceptOffer(huddle.id, 'exp-u-2', baseNow);
    const payInit = await HuddlePaymentService.initiatePayment(
      huddle.id,
      'fnd-2',
      { email: 'fnd-2@realcompany.co', phone: '9876543210' },
      baseNow
    );
    CashfreeService.setMockOrderStatus(payInit.orderId, {
      orderId: payInit.orderId,
      orderStatus: 'PAID',
      orderAmount: 516.66,
      orderCurrency: 'INR',
    });
    await sendCashfreePaidWebhook(payInit.orderId, 516.66);

    await runHuddleTimersJob(new Date(new Date(slotStart).getTime() + 1000));
    for (let m = 1; m <= 3; m++) {
      await HuddleChatService.sendMessage(
        huddle.id,
        'exp-u-2',
        `Short msg ${m}`,
        new Date(new Date(slotStart).getTime() + m * 60 * 1000)
      );
    }

    const afterClose = new Date(new Date(slotStart).getTime() + 31 * 60 * 1000);
    await runHuddleTimersJob(afterClose);
    assert.strictEqual(db.huddles.get(huddle.id)!.state, 'REFUNDED');
    assert.strictEqual(db.huddles.get(huddle.id)!.split_status, 'REFUNDED');
    assert.ok(db.ledger.has(`HUDDLE_REFUND:${huddle.id}`));
  }

  // (c) Note rejected -> Admin PAY resolves dispute & releases payout (never shown in showcase)
  {
    const slotStart = new Date(baseNow.getTime() + 4 * 60 * 60 * 1000).toISOString();
    const { huddle } = await HuddleOfferService.createHuddle(
      'fnd-3',
      {
        explorerId: 'exp-3',
        sparkId: 'spk-3',
        question: 'Enterprise procurement pricing review',
        offer: { listedDurationMinutes: 30, startsAt: slotStart },
      },
      baseNow
    );
    await HuddleOfferService.acceptOffer(huddle.id, 'exp-u-3', baseNow);
    const payInit = await HuddlePaymentService.initiatePayment(
      huddle.id,
      'fnd-3',
      { email: 'fnd-3@realcompany.co', phone: '9876543210' },
      baseNow
    );
    CashfreeService.setMockOrderStatus(payInit.orderId, {
      orderId: payInit.orderId,
      orderStatus: 'PAID',
      orderAmount: 516.66,
      orderCurrency: 'INR',
    });
    await sendCashfreePaidWebhook(payInit.orderId, 516.66);
    await runHuddleTimersJob(new Date(new Date(slotStart).getTime() + 1000));

    for (let m = 1; m <= 5; m++) {
      await HuddleChatService.sendMessage(
        huddle.id,
        'fnd-3',
        `Question ${m} on contracts`,
        new Date(new Date(slotStart).getTime() + m * 60 * 1000)
      );
      await HuddleChatService.sendMessage(
        huddle.id,
        'exp-u-3',
        `Answer ${m} with SLA benchmarks`,
        new Date(new Date(slotStart).getTime() + m * 60 * 1000 + 10000)
      );
    }

    await HuddleChatService.submitNote(
      huddle.id,
      'exp-u-3',
      { found: 'Missing SOC2 readiness', nextSteps: 'Add 2-tier enterprise plan' },
      new Date(new Date(slotStart).getTime() + 20 * 60 * 1000)
    );
    await HuddleChatService.rejectNote(
      huddle.id,
      'fnd-3',
      { reason: 'Wanted deeper breakdown of annual upfront discounting tiers.' }
    );
    assert.strictEqual(db.huddles.get(huddle.id)!.state, 'DISPUTED');

    const resolved = await HuddleAdminService.resolveDispute(huddle.id, 'admin-1', {
      outcome: 'PAY',
      internalReason: 'Transcript shows concrete SLA and tier advice meeting completion rule',
    });
    assert.strictEqual(resolved.state, 'COMPLETED');
    assert.strictEqual(db.huddles.get(huddle.id)!.split_status, 'RELEASED');
    assert.strictEqual(db.huddles.get(huddle.id)!.ever_disputed, true);
  }

  // (d) Free Huddle -> counts, double showcase consent shows note, withdrawal hides it
  {
    const { huddle } = await HuddleOfferService.createHuddle(
      'fnd-4',
      {
        explorerId: 'exp-4',
        sparkId: 'spk-4',
        question: 'First customer discovery script check',
        offer: { free: true, listedDurationMinutes: 1440 },
      },
      baseNow
    );
    await HuddleOfferService.acceptOffer(huddle.id, 'exp-u-4', baseNow);
    assert.strictEqual(db.huddles.get(huddle.id)!.state, 'OPEN');

    for (let m = 1; m <= 5; m++) {
      await HuddleChatService.sendMessage(
        huddle.id,
        'fnd-4',
        `Discovery prompt ${m}`,
        new Date(baseNow.getTime() + m * 60 * 1000)
      );
      await HuddleChatService.sendMessage(
        huddle.id,
        'exp-u-4',
        `Discovery rewrite ${m}`,
        new Date(baseNow.getTime() + m * 60 * 1000 + 5000)
      );
    }

    await HuddleChatService.submitNote(
      huddle.id,
      'exp-u-4',
      { found: 'Script asks leading future questions', nextSteps: 'Switch to past behavior questions' },
      new Date(baseNow.getTime() + 20 * 60 * 1000)
    );
    await HuddleChatService.acceptNote(huddle.id, 'fnd-4');
    assert.strictEqual(db.explorers.get('exp-4')!.huddles_count, 1);

    let card = await ExplorerCardService.getHuddleCard('exp-4', 'spk-4');
    assert.strictEqual(card.showcase.length, 0, 'Hidden before double consent');

    await HuddleCompletionService.updateShowcaseConsent(huddle.id, 'fnd-4', {
      consent: true,
      attribution: 'ANONYMOUS',
    });
    card = await ExplorerCardService.getHuddleCard('exp-4', 'spk-4');
    assert.strictEqual(card.showcase.length, 0, 'Hidden with founder consent only');

    await HuddleCompletionService.updateShowcaseConsent(huddle.id, 'exp-u-4', {
      consent: true,
    });
    card = await ExplorerCardService.getHuddleCard('exp-4', 'spk-4');
    assert.strictEqual(card.showcase.length, 1, 'Visible after double consent');

    await HuddleCompletionService.updateShowcaseConsent(huddle.id, 'exp-u-4', {
      consent: false,
    });
    card = await ExplorerCardService.getHuddleCard('exp-4', 'spk-4');
    assert.strictEqual(card.showcase.length, 0, 'Disappears immediately after withdrawal');
  }

  // (e) Fixed price: counter rejected (409 FIXED_PRICE_ONLY)
  {
    const slotStart = new Date(baseNow.getTime() + 4 * 60 * 60 * 1000).toISOString();
    const { huddle } = await HuddleOfferService.createHuddle(
      'fnd-5',
      {
        explorerId: 'exp-5',
        sparkId: 'spk-5',
        question: 'Architecture scale bottleneck audit',
        offer: { listedDurationMinutes: 30, startsAt: slotStart },
      },
      baseNow
    );
    await assert.rejects(
      () =>
        HuddleOfferService.counterOffer(
          huddle.id,
          'exp-u-5',
          { pricePaise: 59900, durationMinutes: 30, startsAt: slotStart },
          baseNow
        ),
      (err: HuddleError) => err.statusCode === 409 && err.code === 'FIXED_PRICE_ONLY'
    );
  }

  // (f) Below floor: rejected (422 BELOW_FLOOR)
  {
    const slotStart = new Date(baseNow.getTime() + 4 * 60 * 60 * 1000).toISOString();
    await assert.rejects(
      () =>
        HuddleOfferService.createHuddle(
          'fnd-5',
          {
            explorerId: 'exp-1',
            sparkId: 'spk-5',
            question: 'Discounted custom offer check',
            offer: { custom: { pricePaise: 39900, durationMinutes: 30, startsAt: slotStart } },
          },
          baseNow
        ),
      (err: HuddleError) =>
        err.statusCode === 422 &&
        err.code === 'BELOW_FLOOR' &&
        err.details?.floorPaise === 49900
    );
  }

  console.log('ALL_HUDDLES_E2E_SCENARIOS_PASSED (6/6: a,b,c,d,e,f)');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
