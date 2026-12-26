import './testEnv';
process.env.PAID_HUDDLES_ENABLED = 'true';
import assert from 'assert';
import { Request, Response } from 'express';
import {
  ACTIVE_HUDDLE_STATES,
  HuddleError,
  HuddleEventRecord,
  HuddleRow,
  HuddleService,
  HuddleState,
  HuddleStateStoreAdapter,
} from '../services/HuddleService';
import {
  CounterOfferInput,
  CreateHuddleInput,
  ExplorerAvailabilityContext,
  ExplorerOfferContext,
  ExplorerPriceContext,
  HuddleOfferRow,
  HuddleOfferService,
  HuddleOfferStoreAdapter,
  SparkOfferContext,
} from '../services/HuddleOfferService';
import { HuddleController } from '../controllers/HuddleController';

interface MockOffersDb {
  explorers: Map<string, ExplorerOfferContext>;
  prices: Map<string, ExplorerPriceContext[]>;
  availability: Map<string, ExplorerAvailabilityContext[]>;
  sparks: Map<string, SparkOfferContext>;
  huddles: Map<string, HuddleRow>;
  offers: Map<string, HuddleOfferRow>;
  events: HuddleEventRecord[];
  seq: number;
}

function createMockDb(): MockOffersDb {
  return {
    explorers: new Map([
      [
        'exp-bargain',
        {
          id: 'exp-bargain',
          user_id: 'user-exp-1',
          pioneer_grade: 'PRO',
          paid_huddles_enabled: true,
          free_huddles_enabled: false,
          fixed_price_only: false,
          email: 'priya@example.com',
        },
      ],
      [
        'exp-fixed',
        {
          id: 'exp-fixed',
          user_id: 'user-exp-2',
          pioneer_grade: 'PRO',
          paid_huddles_enabled: true,
          free_huddles_enabled: false,
          fixed_price_only: true,
          email: 'leah@example.com',
        },
      ],
      [
        'exp-free',
        {
          id: 'exp-free',
          user_id: 'user-exp-3',
          pioneer_grade: 'SCOUT',
          paid_huddles_enabled: false,
          free_huddles_enabled: true,
          fixed_price_only: false,
          email: 'freya@example.com',
        },
      ],
    ]),
    prices: new Map([
      [
        'exp-bargain',
        [
          { durationMinutes: 30, usualPricePaise: 49900, floorPaise: 29900 },
          { durationMinutes: 60, usualPricePaise: 99900, floorPaise: 49900 },
        ],
      ],
      [
        'exp-fixed',
        [
          { durationMinutes: 30, usualPricePaise: 150000, floorPaise: 150000 },
          { durationMinutes: 60, usualPricePaise: 199900, floorPaise: 199900 },
        ],
      ],
      ['exp-free', []],
    ]),
    availability: new Map([
      // Monday 20:00–22:00 IST (1200–1320 min)
      ['exp-bargain', [{ weekday: 1, startMinute: 1200, endMinute: 1320 }]],
    ]),
    sparks: new Map([
      ['spk-1', { id: 'spk-1', founder_id: 'user-founder-1', domain_id: 'dom-saas' }],
    ]),
    huddles: new Map(),
    offers: new Map(),
    events: [],
    seq: 1,
  };
}

function attachAdapters(db: MockOffersDb) {
  const activeSet = new Set<HuddleState>(ACTIVE_HUDDLE_STATES);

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
    async getExplorerUserId(explorerId: string) {
      return db.explorers.get(explorerId)?.user_id || null;
    },
  };

  const offerStore: HuddleOfferStoreAdapter = {
    async getExplorerContext(explorerId: string) {
      const e = db.explorers.get(explorerId);
      return e ? { ...e } : null;
    },
    async getExplorerPrices(explorerId: string) {
      return (db.prices.get(explorerId) || []).map((p) => ({ ...p }));
    },
    async getExplorerAvailability(explorerId: string) {
      return (db.availability.get(explorerId) || []).map((a) => ({ ...a }));
    },
    async getSparkContext(sparkId: string) {
      const s = db.sparks.get(sparkId);
      return s ? { ...s } : null;
    },
    async countOpenNegotiations(founderUserId: string) {
      let c = 0;
      for (const h of db.huddles.values()) {
        if (h.founder_id === founderUserId && h.state === 'NEGOTIATING') c++;
      }
      return c;
    },
    async hasActiveHuddleWithPair(founderUserId: string, explorerId: string) {
      for (const h of db.huddles.values()) {
        if (h.founder_id === founderUserId && h.explorer_id === explorerId && activeSet.has(h.state)) {
          return true;
        }
      }
      return false;
    },
    async createHuddleWithInitialOffer({ huddle, offer }) {
      const huddleId = `hdl-${db.seq++}`;
      const row: HuddleRow = { ...huddle, id: huddleId, version: 0 };
      db.huddles.set(huddleId, row);

      const offerId = `off-${db.seq++}`;
      const offerRow: HuddleOfferRow = { ...offer, id: offerId, huddle_id: huddleId };
      db.offers.set(offerId, offerRow);

      db.events.push({
        huddle_id: huddleId,
        from_state: null,
        to_state: 'NEGOTIATING',
        actor: 'FOUNDER',
        meta: { round: 1 },
      });

      return { huddle: { ...row }, offer: { ...offerRow } };
    },
    async getOffersForHuddle(huddleId: string) {
      return Array.from(db.offers.values())
        .filter((o) => o.huddle_id === huddleId)
        .sort((a, b) => a.round - b.round)
        .map((o) => ({ ...o }));
    },
    async updateOfferStatus(offerId: string, status) {
      const existing = db.offers.get(offerId);
      if (existing) existing.status = status;
    },
    async insertCounterOffer(offer) {
      const offerId = `off-${db.seq++}`;
      const row: HuddleOfferRow = { ...offer, id: offerId };
      db.offers.set(offerId, row);
      return { ...row };
    },
    async listHuddlesForUser(userId: string, asRole) {
      return Array.from(db.huddles.values()).filter((h) => {
        if (asRole === 'founder') return h.founder_id === userId;
        return db.explorers.get(h.explorer_id)?.user_id === userId;
      });
    },
    async countMessagesForHuddle() {
      return 0;
    },
  };

  HuddleService.setStoreAdapter(stateStore);
  HuddleOfferService.setStoreAdapter(offerStore);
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

async function expectErrorCode(fn: () => Promise<any>, expectedStatus: number, expectedCode: string): Promise<HuddleError> {
  try {
    await fn();
    assert.fail(`Expected ${expectedCode} (${expectedStatus}), but succeeded`);
  } catch (err) {
    assert.ok(err instanceof HuddleError, `Expected HuddleError, got ${String(err)}`);
    assert.strictEqual(err.statusCode, expectedStatus, `Expected status ${expectedStatus}, got ${err.statusCode} (${err.code})`);
    assert.strictEqual(err.code, expectedCode, `Expected code ${expectedCode}, got ${err.code}`);
    return err;
  }
}

async function runTests() {
  process.env.HUDDLES_ENABLED = 'true';
  const db = createMockDb();
  attachAdapters(db);

  const now = new Date('2026-12-22T10:00:00.000Z');
  const startIn5Hours = new Date(now.getTime() + 5 * 60 * 60 * 1000).toISOString();
  const startIn30Hours = new Date(now.getTime() + 30 * 60 * 60 * 1000).toISOString();

  let passed = 0;

  try {
    // 1. Below floor -> 422 BELOW_FLOOR with floorPaise via HTTP controller
    const belowFloorRes = mockRes();
    await HuddleController.create(
      {
        user: { id: 'user-founder-1', email: 'ravi@x.com', role: 'FOUNDER' },
        body: {
          explorerId: 'exp-bargain',
          sparkId: 'spk-1',
          question: 'Can you review our SaaS pricing?',
          offer: { custom: { pricePaise: 25000, durationMinutes: 30, startsAt: startIn5Hours } },
        },
      } as unknown as Request,
      belowFloorRes.res
    );
    assert.strictEqual(belowFloorRes.out.statusCode, 422);
    assert.strictEqual(belowFloorRes.out.body.error, 'BELOW_FLOOR');
    assert.strictEqual(belowFloorRes.out.body.floorPaise, 29900);
    passed++;
    console.log('[PASS] Below floor rejected with 422 BELOW_FLOOR + { floorPaise: 29900 }');

    // 2. Free when off -> 422 FREE_NOT_OFFERED
    await expectErrorCode(
      () =>
        HuddleOfferService.createHuddle(
          'user-founder-1',
          {
            explorerId: 'exp-bargain',
            sparkId: 'spk-1',
            question: 'Free check?',
            offer: { listedDurationMinutes: 30, free: true, startsAt: startIn30Hours },
          },
          now
        ),
      422,
      'FREE_NOT_OFFERED'
    );
    passed++;
    console.log('[PASS] Free offer when free_huddles_enabled=false rejected with 422');

    // 3. Fixed price: custom offer blocked + counter blocked with 409 FIXED_PRICE_ONLY
    await expectErrorCode(
      () =>
        HuddleOfferService.createHuddle(
          'user-founder-1',
          {
            explorerId: 'exp-fixed',
            sparkId: 'spk-1',
            question: 'Custom offer?',
            offer: { custom: { pricePaise: 150000, durationMinutes: 30, startsAt: startIn30Hours } },
          },
          now
        ),
      409,
      'FIXED_PRICE_ONLY'
    );

    const fixedHuddle = await HuddleOfferService.createHuddle(
      'user-founder-1',
      {
        explorerId: 'exp-fixed',
        sparkId: 'spk-1',
        question: 'Listed price fixed check',
        offer: { listedDurationMinutes: 30, startsAt: startIn30Hours },
      },
      now
    );
    assert.strictEqual(fixedHuddle.offer.price_paise, 150000);

    await expectErrorCode(
      () =>
        HuddleOfferService.counterOffer(
          fixedHuddle.huddle.id,
          'user-exp-2',
          { pricePaise: 150000, durationMinutes: 30, startsAt: startIn30Hours },
          now
        ),
      409,
      'FIXED_PRICE_ONLY'
    );
    await HuddleOfferService.declineOffer(fixedHuddle.huddle.id, 'user-exp-2', now);
    passed++;
    console.log('[PASS] Fixed price rejects custom offers and counters with 409 FIXED_PRICE_ONLY');

    // 4. Paid happy path + Wrong turn (403) + 4th round (409) + Expiry boundary check
    // With startsAt = now + 5h, expires_at MUST equal startsAt - 1h (= now + 4h), NOT now + 24h!
    const createdPaid = await HuddleOfferService.createHuddle(
      'user-founder-1',
      {
        explorerId: 'exp-bargain',
        sparkId: 'spk-1',
        question: 'Pricing feedback for SaaS PLG',
        offer: { custom: { pricePaise: 35000, durationMinutes: 30, startsAt: startIn5Hours } },
      },
      now
    );
    assert.strictEqual(createdPaid.huddle.domain_id, 'dom-saas');
    assert.ok(createdPaid.warnings.includes('OUTSIDE_AVAILABILITY'));
    const expectedExpiry = new Date(new Date(startIn5Hours).getTime() - 60 * 60 * 1000).toISOString();
    assert.strictEqual(createdPaid.offer.expires_at, expectedExpiry);

    // Wrong turn: founder tries to counter/accept Round 1 (their own offer) -> 403 NOT_YOUR_TURN
    await expectErrorCode(
      () =>
        HuddleOfferService.counterOffer(
          createdPaid.huddle.id,
          'user-founder-1',
          { pricePaise: 40000, durationMinutes: 30, startsAt: startIn5Hours },
          now
        ),
      403,
      'NOT_YOUR_TURN'
    );
    await expectErrorCode(
      () => HuddleOfferService.acceptOffer(createdPaid.huddle.id, 'user-founder-1', now),
      403,
      'NOT_YOUR_TURN'
    );

    // Expiry boundary: at exact expires_at, offer is expired -> 409 OFFER_EXPIRED
    await expectErrorCode(
      () =>
        HuddleOfferService.acceptOffer(
          createdPaid.huddle.id,
          'user-exp-1',
          new Date(expectedExpiry)
        ),
      409,
      'OFFER_EXPIRED'
    );

    // Explorer counters Round 2 (60m @ ₹499 = 49900 paise >= floor 49900)
    const r2 = await HuddleOfferService.counterOffer(
      createdPaid.huddle.id,
      'user-exp-1',
      { pricePaise: 49900, durationMinutes: 60, startsAt: startIn30Hours },
      new Date(now.getTime() + 10 * 60 * 1000)
    );
    assert.strictEqual(r2.offer.round, 2);
    assert.strictEqual(db.offers.get(createdPaid.offer.id)!.status, 'COUNTERED');

    // Founder counters Round 3 (max round!)
    const r3 = await HuddleOfferService.counterOffer(
      createdPaid.huddle.id,
      'user-founder-1',
      { pricePaise: 49900, durationMinutes: 60, startsAt: startIn30Hours },
      new Date(now.getTime() + 20 * 60 * 1000)
    );
    assert.strictEqual(r3.offer.round, 3);

    // 4th round counter -> 409 MAX_ROUNDS_REACHED
    await expectErrorCode(
      () =>
        HuddleOfferService.counterOffer(
          createdPaid.huddle.id,
          'user-exp-1',
          { pricePaise: 59900, durationMinutes: 60, startsAt: startIn30Hours },
          new Date(now.getTime() + 30 * 60 * 1000)
        ),
      409,
      'MAX_ROUNDS_REACHED'
    );

    // Explorer accepts Round 3 -> AGREED + exact HuddleMoney values + pay_by
    const acceptedPaid = await HuddleOfferService.acceptOffer(
      createdPaid.huddle.id,
      'user-exp-1',
      new Date(now.getTime() + 35 * 60 * 1000)
    );
    assert.strictEqual(acceptedPaid.huddle.state, 'AGREED');
    assert.strictEqual(acceptedPaid.huddle.agreed_price_paise, 49900);
    assert.strictEqual(acceptedPaid.huddle.founder_fee_paise, 1497);
    assert.strictEqual(acceptedPaid.huddle.gst_on_fee_paise, 269);
    assert.strictEqual(acceptedPaid.huddle.explorer_commission_paise, 998);
    assert.strictEqual(acceptedPaid.huddle.is_free, false);
    assert.ok(acceptedPaid.huddle.pay_by !== null);
    passed++;
    console.log('[PASS] Paid happy path (R1->R2->R3->AGREED), wrong turn (403), 4th round (409), and expiry boundary');

    // 5. Free happy path: short (30m -> SCHEDULED) and long (1440m -> OPEN)
    const freeShort = await HuddleOfferService.createHuddle(
      'user-founder-1',
      {
        explorerId: 'exp-free',
        sparkId: 'spk-1',
        question: 'Quick 30m free brainstorm',
        offer: { listedDurationMinutes: 30, free: true, startsAt: startIn30Hours },
      },
      now
    );
    const freeShortAcc = await HuddleOfferService.acceptOffer(freeShort.huddle.id, 'user-exp-3', now);
    assert.strictEqual(freeShortAcc.huddle.state, 'SCHEDULED');
    assert.strictEqual(freeShortAcc.huddle.is_free, true);
    assert.strictEqual(freeShortAcc.huddle.pay_by, null);

    // Pair another founder for long free Huddle
    db.sparks.set('spk-2', { id: 'spk-2', founder_id: 'user-founder-2', domain_id: 'dom-saas' });
    const freeLong = await HuddleOfferService.createHuddle(
      'user-founder-2',
      {
        explorerId: 'exp-free',
        sparkId: 'spk-2',
        question: '1-day async free dive',
        offer: { listedDurationMinutes: 1440, free: true },
      },
      now
    );
    const freeLongAcc = await HuddleOfferService.acceptOffer(freeLong.huddle.id, 'user-exp-3', now);
    assert.strictEqual(freeLongAcc.huddle.state, 'OPEN');
    assert.strictEqual(freeLongAcc.huddle.starts_at, now.toISOString());
    assert.strictEqual(
      freeLongAcc.huddle.closes_at,
      new Date(now.getTime() + 1440 * 60 * 1000).toISOString()
    );
    passed++;
    console.log('[PASS] Free happy paths: short -> SCHEDULED, long -> OPEN with closes_at');

    // 6. Active pair duplicate & max 3 open negotiations guard
    await expectErrorCode(
      () =>
        HuddleOfferService.createHuddle(
          'user-founder-2',
          {
            explorerId: 'exp-free',
            sparkId: 'spk-2',
            question: 'Duplicate active huddle with Freya',
            offer: { listedDurationMinutes: 1440, free: true },
          },
          now
        ),
      409,
      'ACTIVE_HUDDLE_EXISTS'
    );
    passed++;
    console.log('[PASS] Active pair guard enforces 1 active Huddle per founder+explorer (409)');

    console.log(`\nALL_HUDDLE_OFFER_TESTS_PASSED (${passed} test groups)`);
  } finally {
    delete process.env.HUDDLES_ENABLED;
    HuddleService.resetStoreAdapter();
    HuddleOfferService.resetStoreAdapter();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
