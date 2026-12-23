import './testEnv';
import assert from 'assert';
import { ExplorerCardCache } from '../services/ExplorerCardCache';
import {
  containsContactDetails,
  ExplorerCompletionProfile,
  HuddleCompletionService,
  HuddleCompletionStoreAdapter,
  ShowcaseConsentRow,
} from '../services/HuddleCompletionService';
import { HuddlePaymentService, HuddlePaymentStoreAdapter } from '../services/HuddlePaymentService';
import {
  HuddleError,
  HuddleEventRecord,
  HuddleRow,
  HuddleService,
  HuddleStateStoreAdapter,
} from '../services/HuddleService';
import { CreateLedgerEntryInput } from '../services/LedgerService';
import { NotificationService } from '../services/NotificationService';

interface MockCompletionDb {
  huddles: Map<string, HuddleRow>;
  explorers: Map<string, ExplorerCompletionProfile>;
  founders: Map<string, { createdAt: string; sparkCount: number }>;
  consents: Map<string, ShowcaseConsentRow>;
  events: HuddleEventRecord[];
  doneSet: Set<string>;
  ledger: Map<string, CreateLedgerEntryInput>;
}

function makeHuddle(id: string, overrides: Partial<HuddleRow>): HuddleRow {
  return {
    id,
    kind: 'HUDDLE',
    founder_id: 'founder-old',
    explorer_id: 'exp-1',
    spark_id: 'spk-1',
    source_interaction_id: null,
    domain_id: 'dom-saas',
    message: 'Completion test',
    fee_paise: 49900,
    is_free: false,
    agreed_price_paise: 49900,
    agreed_duration_minutes: 30,
    starts_at: '2026-12-22T10:00:00.000Z',
    closes_at: '2026-12-22T10:30:00.000Z',
    pay_by: null,
    paid_at: '2026-12-22T09:00:00.000Z',
    cashfree_order_id: `HDL_${id}_1`,
    split_status: 'HELD',
    counts_toward_record: false,
    note_found: 'Onboarding friction on team invite step.',
    note_next_steps: 'Move team invite after first report creation.',
    note_resource: 'https://neesh.ai/docs/onboarding',
    ever_disputed: false,
    founder_msg_count: 5,
    explorer_msg_count: 5,
    state: 'NOTE_SUBMITTED',
    version: 3,
    completed_at: '2026-12-22T11:00:00.000Z',
    ...overrides,
  };
}

function attachStores(db: MockCompletionDb) {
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
      db.events.push(ev);
    },
    async getExplorerUserId(explorerId) {
      return db.explorers.get(explorerId)?.user_id || null;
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
      return 'neesh_exp_vendor_1';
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
    async hasCompletionEffectsDone(huddleId) {
      return db.doneSet.has(huddleId);
    },
    async markCompletionEffectsDone(huddleId) {
      db.doneSet.add(huddleId);
      db.events.push({
        huddle_id: huddleId,
        from_state: 'COMPLETED',
        to_state: 'COMPLETED',
        actor: 'SYSTEM',
        meta: { eventType: 'COMPLETION_EFFECTS_DONE' },
      });
    },
    async hasEarlierCountedHuddleWithPair({ huddleId, founderId, explorerId }) {
      for (const h of db.huddles.values()) {
        if (
          h.id !== huddleId &&
          h.founder_id === founderId &&
          h.explorer_id === explorerId &&
          h.state === 'COMPLETED' &&
          h.counts_toward_record
        ) {
          return true;
        }
      }
      return false;
    },
    async getFounderAccountAgeAndSparkCount(founderId) {
      const f = db.founders.get(founderId);
      return { accountCreatedAt: f?.createdAt || null, sparkCount: f?.sparkCount || 0 };
    },
    async countFreeCountedHuddlesInRange({ explorerId, startIso, endIso }) {
      let count = 0;
      for (const h of db.huddles.values()) {
        if (
          h.explorer_id === explorerId &&
          h.state === 'COMPLETED' &&
          h.counts_toward_record &&
          h.is_free &&
          h.completed_at &&
          h.completed_at >= startIso &&
          h.completed_at < endIso
        ) {
          count++;
        }
      }
      return count;
    },
    async markHuddleCountedAndIncrementExplorer(huddleId, explorerId) {
      const h = db.huddles.get(huddleId);
      if (h) h.counts_toward_record = true;
      const exp = db.explorers.get(explorerId);
      if (exp) exp.huddles_count += 1;
    },
    async getExplorerCompletionProfile(explorerId) {
      const exp = db.explorers.get(explorerId);
      return exp ? { ...exp } : null;
    },
    async savePaidCompletionBreakdown({ huddleId, explorerId, commissionPaise, tdsPaise, tcsPaise, grossPaise }) {
      const h = db.huddles.get(huddleId);
      if (h) {
        h.explorer_commission_paise = Number(commissionPaise);
        h.tds_paise = Number(tdsPaise);
        h.tcs_paise = Number(tcsPaise);
        h.split_status = 'RELEASED';
      }
      const exp = db.explorers.get(explorerId);
      if (exp) {
        exp.fy_gross_paise = (BigInt(exp.fy_gross_paise) + grossPaise).toString();
      }
    },
    async recordLedgerEntry(input) {
      if (!db.ledger.has(input.idempotencyKey)) db.ledger.set(input.idempotencyKey, input);
    },
    async createInitialConsentRow(huddleId) {
      if (!db.consents.has(huddleId)) {
        db.consents.set(huddleId, {
          huddle_id: huddleId,
          founder_consent: false,
          explorer_consent: false,
          attribution: 'ANONYMOUS',
          pinned: false,
          content_check_passed: false,
        });
      }
      return { ...db.consents.get(huddleId)! };
    },
    async getConsentRow(huddleId) {
      const row = db.consents.get(huddleId);
      return row ? { ...row } : null;
    },
    async upsertConsentRow(row) {
      db.consents.set(row.huddle_id, { ...row });
      return { ...row };
    },
    async countPinnedConsentedNotes(explorerId, excludeHuddleId) {
      let c = 0;
      for (const row of db.consents.values()) {
        if (row.pinned && row.huddle_id !== excludeHuddleId) {
          const h = db.huddles.get(row.huddle_id);
          if (h?.explorer_id === explorerId) c++;
        }
      }
      return c;
    },
    async saveReview({ huddleId, rating, text }) {
      const h = db.huddles.get(huddleId)!;
      h.review_rating = rating;
      h.review_text = text;
      return { ...h };
    },
  };

  HuddleService.setStoreAdapter(stateStore);
  HuddlePaymentService.setStoreAdapter(paymentStore);
  HuddleCompletionService.setStoreAdapter(completionStore);
}

async function runTests() {
  const origEnv = { ...process.env };
  process.env.HUDDLES_ENABLED = 'true';
  process.env.CASHFREE_MOCK = 'true';

  const now = new Date('2026-12-22T12:00:00.000Z');
  const db: MockCompletionDb = {
    huddles: new Map(),
    explorers: new Map([
      [
        'exp-1',
        {
          id: 'exp-1',
          user_id: 'user-exp-1',
          huddles_count: 0,
          pan_last4: '234F',
          pan_verified: true,
          gst_registered: true, // test TCS calculation (0.5%) too!
          fy_gross_paise: '50000000', // Already at ₹5L FY -> TDS 194-O 0.1% applies!
        },
      ],
    ]),
    founders: new Map([
      ['founder-old', { createdAt: '2026-11-01T00:00:00.000Z', sparkCount: 1 }],
      ['founder-new', { createdAt: '2026-12-18T00:00:00.000Z', sparkCount: 1 }],
      ['founder-old-2', { createdAt: '2026-11-01T00:00:00.000Z', sparkCount: 1 }],
      ['founder-old-3', { createdAt: '2026-11-01T00:00:00.000Z', sparkCount: 1 }],
      ['founder-old-4', { createdAt: '2026-11-01T00:00:00.000Z', sparkCount: 1 }],
      ['founder-old-5', { createdAt: '2026-11-01T00:00:00.000Z', sparkCount: 1 }],
      ['founder-old-6', { createdAt: '2026-11-01T00:00:00.000Z', sparkCount: 1 }],
      ['founder-old-7', { createdAt: '2026-11-01T00:00:00.000Z', sparkCount: 1 }],
    ]),
    consents: new Map(),
    events: [],
    doneSet: new Set(),
    ledger: new Map(),
  };

  attachStores(db);
  const unreg = HuddleCompletionService.registerCompletionTransitionHook();
  NotificationService.sentNotificationsLog = [];
  ExplorerCardCache.clearAll();

  let passed = 0;

  try {
    // 1. Contact details detection helper checks
    assert.strictEqual(containsContactDetails('Reach me at test@example.com'), true);
    assert.strictEqual(containsContactDetails('Call +91 98765 43210 today'), true);
    assert.strictEqual(containsContactDetails('Ping @priya_pm on twitter'), true);
    assert.strictEqual(containsContactDetails('Check https://evil.com/phish'), true);
    assert.strictEqual(containsContactDetails('https://neesh.ai/docs', { allowSingleUrl: true }), false);
    assert.strictEqual(containsContactDetails('Clean actionable closing advice.', { allowSingleUrl: false }), false);
    passed++;
    console.log('[PASS] containsContactDetails blocks emails, phones, @handles, non-resource URLs');

    // 2. Paid transition -> COMPLETED triggers onHuddleCompleted ONCE ONLY with counts + money + consent row
    const hPaid = makeHuddle('h-paid-1', { founder_id: 'founder-old' });
    db.huddles.set(hPaid.id, hPaid);
    const completedPaid = await HuddleService.transition(hPaid.id, 'COMPLETED', 'FOUNDER', {
      completed_at: now.toISOString(),
    });
    assert.strictEqual(completedPaid.state, 'COMPLETED');
    assert.strictEqual(db.huddles.get(hPaid.id)!.counts_toward_record, true);
    assert.strictEqual(db.explorers.get('exp-1')!.huddles_count, 1);
    assert.strictEqual(db.huddles.get(hPaid.id)!.split_status, 'RELEASED');
    assert.strictEqual(db.ledger.get(`HUDDLE_EXPLORER_COMMISSION:${hPaid.id}`)?.amountPaise, 998n);
    assert.strictEqual(db.ledger.get(`HUDDLE_TDS_194O:${hPaid.id}`)?.amountPaise, 49n); // round(48902 * 0.1%)
    assert.strictEqual(db.ledger.get(`HUDDLE_TCS_GST:${hPaid.id}`)?.amountPaise, 245n); // round(48902 * 0.5%)
    assert.strictEqual(db.ledger.get(`HUDDLE_PAYOUT_RELEASE:${hPaid.id}`)?.amountPaise, 48608n); // 48902 - 49 - 245
    assert.ok(db.consents.get(hPaid.id));

    // Re-running onHuddleCompleted MUST be a no-op
    const rerun = await HuddleCompletionService.onHuddleCompleted(db.huddles.get(hPaid.id)!, now);
    assert.strictEqual(rerun.alreadyRan, true);
    assert.strictEqual(db.explorers.get('exp-1')!.huddles_count, 1);
    passed++;
    console.log('[PASS] Completion effects run once only (count=1, split released, 4 ledger entries, consent row)');

    // 3. Counting rules: repeat founder -> false; <14d founder account -> false
    const hRepeat = makeHuddle('h-repeat', { founder_id: 'founder-old', state: 'COMPLETED' });
    db.huddles.set(hRepeat.id, hRepeat);
    const repeatRes = await HuddleCompletionService.onHuddleCompleted(hRepeat, now);
    assert.strictEqual(repeatRes.counted, false);
    assert.strictEqual(db.explorers.get('exp-1')!.huddles_count, 1);

    const hNewAccount = makeHuddle('h-new-acct', { founder_id: 'founder-new', state: 'COMPLETED' });
    db.huddles.set(hNewAccount.id, hNewAccount);
    const newAcctRes = await HuddleCompletionService.onHuddleCompleted(hNewAccount, now);
    assert.strictEqual(newAcctRes.counted, false);
    assert.strictEqual(db.explorers.get('exp-1')!.huddles_count, 1);

    // 4. Counting rule: 5 free Huddles in same IST month count; 6th free Huddle does NOT count
    const foundersForFree = ['founder-old-2', 'founder-old-3', 'founder-old-4', 'founder-old-5', 'founder-old-6'];
    for (let i = 0; i < foundersForFree.length; i++) {
      const hf = makeHuddle(`h-free-${i + 1}`, {
        founder_id: foundersForFree[i],
        is_free: true,
        agreed_price_paise: 0,
        fee_paise: 0,
        split_status: null,
        state: 'COMPLETED',
        completed_at: now.toISOString(),
      });
      db.huddles.set(hf.id, hf);
      const r = await HuddleCompletionService.onHuddleCompleted(hf, now);
      assert.strictEqual(r.counted, true);
    }
    assert.strictEqual(db.explorers.get('exp-1')!.huddles_count, 6); // 1 paid + 5 free

    const hFree6th = makeHuddle('h-free-6', {
      founder_id: 'founder-old-7',
      is_free: true,
      agreed_price_paise: 0,
      fee_paise: 0,
      split_status: null,
      state: 'COMPLETED',
      completed_at: now.toISOString(),
    });
    db.huddles.set(hFree6th.id, hFree6th);
    const free6Res = await HuddleCompletionService.onHuddleCompleted(hFree6th, now);
    assert.strictEqual(free6Res.counted, false);
    assert.strictEqual(db.explorers.get('exp-1')!.huddles_count, 6);
    passed++;
    console.log('[PASS] Counting rules enforce distinct founder, >=14d age, and max 5 free/IST month');

    // 5. Showcase double opt-in, founder-only attribution, withdrawal clears card cache
    ExplorerCardCache.set('exp-1', { cached: true });
    let expAttrErr = 0;
    try {
      await HuddleCompletionService.updateShowcaseConsent(hPaid.id, 'user-exp-1', {
        consent: true,
        attribution: 'NAMED',
      });
    } catch (err) {
      assert.ok(err instanceof HuddleError);
      expAttrErr = err.statusCode;
    }
    assert.strictEqual(expAttrErr, 403);

    const fConsent = await HuddleCompletionService.updateShowcaseConsent(hPaid.id, 'founder-old', {
      consent: true,
      attribution: 'NAMED',
    });
    assert.strictEqual(ExplorerCardCache.get('exp-1'), null); // cache cleared
    assert.strictEqual(fConsent.visibleInShowcase, false); // only founder consented so far

    const eConsent = await HuddleCompletionService.updateShowcaseConsent(hPaid.id, 'user-exp-1', {
      consent: true,
    });
    assert.strictEqual(eConsent.visibleInShowcase, true); // BOTH consented & clean text

    // Withdraw clears visibility + clears card cache immediately
    ExplorerCardCache.set('exp-1', { cached: true });
    const withdrawn = await HuddleCompletionService.updateShowcaseConsent(hPaid.id, 'founder-old', {
      consent: false,
    });
    assert.strictEqual(withdrawn.visibleInShowcase, false);
    assert.strictEqual(ExplorerCardCache.get('exp-1'), null);
    passed++;
    console.log('[PASS] Showcase requires both consents, restricts attribution to founder, clears cache on withdrawal');

    // 6. Disputed Huddles NEVER eligible for showcase
    const hDisp = makeHuddle('h-disp', {
      founder_id: 'founder-old-2',
      state: 'COMPLETED',
      ever_disputed: true,
    });
    db.huddles.set(hDisp.id, hDisp);
    let dispStatus = 0;
    try {
      await HuddleCompletionService.updateShowcaseConsent(hDisp.id, 'founder-old-2', { consent: true });
    } catch (err) {
      assert.ok(err instanceof HuddleError);
      dispStatus = err.statusCode;
    }
    assert.strictEqual(dispStatus, 409);
    passed++;
    console.log('[PASS] Disputed Huddles blocked from showcase consent (409)');

    // 7. Pin max 3 -> 4th pin returns 409; Review once only -> 409 on 2nd review
    await HuddleCompletionService.updateShowcaseConsent(hPaid.id, 'founder-old', { consent: true });
    const eligibleIds = [hPaid.id, 'h-free-1', 'h-free-2', 'h-free-3'];
    for (let i = 0; i < eligibleIds.length; i++) {
      const hid = eligibleIds[i];
      if (hid !== hPaid.id) {
        const founderId = db.huddles.get(hid)!.founder_id;
        await HuddleCompletionService.updateShowcaseConsent(hid, founderId, { consent: true });
        await HuddleCompletionService.updateShowcaseConsent(hid, 'user-exp-1', { consent: true });
      }
      if (i < 3) {
        const pinned = await HuddleCompletionService.setShowcasePin(hid, 'user-exp-1', { pinned: true });
        assert.strictEqual(pinned.pinned, true);
      } else {
        let pin4Status = 0;
        try {
          await HuddleCompletionService.setShowcasePin(hid, 'user-exp-1', { pinned: true });
        } catch (err) {
          assert.ok(err instanceof HuddleError);
          pin4Status = err.statusCode;
        }
        assert.strictEqual(pin4Status, 409);
      }
    }

    await HuddleCompletionService.submitReview(hPaid.id, 'founder-old', { rating: 5, text: 'Actionable B2B breakdown!' });
    let dupReviewStatus = 0;
    try {
      await HuddleCompletionService.submitReview(hPaid.id, 'founder-old', { rating: 4, text: 'Duplicate' });
    } catch (err) {
      assert.ok(err instanceof HuddleError);
      dupReviewStatus = err.statusCode;
    }
    assert.strictEqual(dupReviewStatus, 409);
    passed++;
    console.log('[PASS] Max 3 showcase pins (409 on 4th) and one-time founder review (409 on duplicate)');

    console.log(`\nALL_HUDDLE_COMPLETION_TESTS_PASSED (${passed} test groups)`);
  } finally {
    process.env = origEnv;
    unreg();
    HuddleService.resetStoreAdapter();
    HuddlePaymentService.resetStoreAdapter();
    HuddleCompletionService.resetStoreAdapter();
    ExplorerCardCache.clearAll();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
