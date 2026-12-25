import './testEnv';
import assert from 'assert';
import { Request, Response } from 'express';
import {
  AvailabilityWindowInput,
  ExplorerSettingsProfile,
  HuddleSettingsService,
  HuddleSettingsStoreAdapter,
  NormalizedHuddlePriceRow,
} from '../services/HuddleSettingsService';
import { HuddleSettingsController } from '../controllers/HuddleSettingsController';

interface MockSettingsDb {
  profile: ExplorerSettingsProfile;
  prices: NormalizedHuddlePriceRow[];
  availability: AvailabilityWindowInput[];
  queuedRoles: Array<{ explorerId: string; title: string; company: string }>;
}

function createMockDb(): MockSettingsDb {
  return {
    profile: {
      id: 'exp-1',
      user_id: 'user-exp-1',
      pioneer_grade: 'PRO',
      display_name: 'Priya Sharma',
      linkedin_profile_url: 'https://www.linkedin.com/in/priya-sharma',
      linkedin_verified: true,
      role_title: null,
      role_company: null,
      role_status: 'NONE',
      role_verified_at: null,
      paid_huddles_enabled: false,
      free_huddles_enabled: false,
      fixed_price_only: false,
      upi_id: null,
      pan_last4: null,
      pan_verified: false,
      gst_registered: false,
      cashfree_vendor_id: null,
    },
    prices: [],
    availability: [],
    queuedRoles: [],
  };
}

function createAdapter(db: MockSettingsDb): HuddleSettingsStoreAdapter {
  return {
    async getProfileByUserId(userId: string) {
      return db.profile.user_id === userId ? { ...db.profile } : null;
    },
    async getPrices() {
      return db.prices.map((p) => ({ ...p }));
    },
    async getAvailability() {
      return db.availability.map((a) => ({ ...a }));
    },
    async updateProfile(_explorerId: string, patch: Partial<ExplorerSettingsProfile>) {
      assert.ok(!('pan' in (patch as any)), 'Full PAN must never be persisted to explorer_profiles');
      db.profile = { ...db.profile, ...patch };
      return { ...db.profile };
    },
    async replacePrices(_explorerId: string, prices: NormalizedHuddlePriceRow[]) {
      db.prices = prices.map((p) => ({ ...p }));
      return db.prices;
    },
    async replaceAvailability(_explorerId: string, windows: AvailabilityWindowInput[]) {
      db.availability = windows.map((w) => ({ ...w }));
      return db.availability;
    },
    async submitVendorPanKyc({ explorerId, pan }) {
      return {
        vendorId: `neesh_exp_${explorerId}`,
        panLast4: pan.slice(-4),
        panVerified: true,
      };
    },
    async queueRoleReview(explorerId, data) {
      db.queuedRoles.push({ explorerId, title: data.title, company: data.company });
    },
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

function reqFor(body: any = {}, userId = 'user-exp-1'): Request {
  return {
    user: { id: userId, email: 'priya@example.com', role: 'EXPLORER' },
    body,
  } as unknown as Request;
}

async function runTests() {
  const db = createMockDb();
  HuddleSettingsService.setStoreAdapter(createAdapter(db));
  let passed = 0;

  try {
    // 1. floor > usual -> 400
    const floorAboveRes = mockRes();
    await HuddleSettingsController.updatePrices(
      reqFor([{ durationMinutes: 60, usualPricePaise: 50000, floorPaise: 60000 }]),
      floorAboveRes.res
    );
    assert.strictEqual(floorAboveRes.out.statusCode, 400);
    assert.strictEqual(floorAboveRes.out.body.error, 'FLOOR_ABOVE_USUAL');
    passed++;
    console.log('[PASS] floor > usual rejected with 400');

    // 2. floor < ₹199 (19900 paise) -> 400
    const floorLowRes = mockRes();
    await HuddleSettingsController.updatePrices(
      reqFor([{ durationMinutes: 30, usualPricePaise: 30000, floorPaise: 19899 }]),
      floorLowRes.res
    );
    assert.strictEqual(floorLowRes.out.statusCode, 400);
    assert.strictEqual(floorLowRes.out.body.error, 'FLOOR_BELOW_MINIMUM');
    passed++;
    console.log('[PASS] floor < ₹199 (19899 paise) rejected with 400');

    // 3. paidEnabled without PAN -> 400
    const paidNoPanRes = mockRes();
    await HuddleSettingsController.updateSettings(
      reqFor({ paidEnabled: true, upiId: 'priya@okaxis' }),
      paidNoPanRes.res
    );
    assert.strictEqual(paidNoPanRes.out.statusCode, 400);
    assert.strictEqual(paidNoPanRes.out.body.error, 'PAN_REQUIRED_FOR_PAID');
    passed++;
    console.log('[PASS] paidEnabled without PAN rejected with 400');

    // 4. fixedPriceOnly with no price rows -> 400
    const fixedNoPricesRes = mockRes();
    await HuddleSettingsController.updateSettings(
      reqFor({ fixedPriceOnly: true }),
      fixedNoPricesRes.res
    );
    assert.strictEqual(fixedNoPricesRes.out.statusCode, 400);
    assert.strictEqual(fixedNoPricesRes.out.body.error, 'PRICES_REQUIRED_FOR_FIXED_PRICE');
    passed++;
    console.log('[PASS] fixedPriceOnly with no price rows rejected with 400');

    // 5. Free Huddles allowed without PAN (PRD FR-3.3)
    const freeOnlyRes = mockRes();
    await HuddleSettingsController.updateSettings(
      reqFor({ freeEnabled: true }),
      freeOnlyRes.res
    );
    assert.strictEqual(freeOnlyRes.out.statusCode, 200);
    assert.strictEqual(freeOnlyRes.out.body.freeEnabled, true);
    passed++;
    console.log('[PASS] freeEnabled succeeds without PAN');

    // 6. Save prices + PAN KYC -> only panLast4 stored, paidEnabled + fixedPriceOnly now succeed
    const savePricesRes = mockRes();
    await HuddleSettingsController.updatePrices(
      reqFor([
        { durationMinutes: 30, usualPricePaise: 49900, floorPaise: 19900 },
        { durationMinutes: 60, usualPricePaise: 99900, floorPaise: 49900 },
      ]),
      savePricesRes.res
    );
    assert.strictEqual(savePricesRes.out.statusCode, 200);
    assert.strictEqual(savePricesRes.out.body.prices.length, 2);

    const panRes = mockRes();
    await HuddleSettingsController.submitPan(reqFor({ pan: 'ABCDE1234F', phone: '9876543210' }), panRes.res);
    assert.strictEqual(panRes.out.statusCode, 200);
    assert.strictEqual(panRes.out.body.panLast4, '234F');
    assert.strictEqual(panRes.out.body.panVerified, true);
    assert.strictEqual(panRes.out.body.panKycStatus, 'VERIFIED');
    assert.strictEqual(db.profile.pan_last4, '234F');
    assert.strictEqual(db.profile.pan_verified, true);

    const paidOkRes = mockRes();
    await HuddleSettingsController.updateSettings(
      reqFor({ paidEnabled: true, fixedPriceOnly: true, upiId: 'priya@okaxis', gstRegistered: false }),
      paidOkRes.res
    );
    assert.strictEqual(paidOkRes.out.statusCode, 200);
    assert.strictEqual(paidOkRes.out.body.paidEnabled, true);
    assert.strictEqual(paidOkRes.out.body.fixedPriceOnly, true);
    assert.strictEqual(paidOkRes.out.body.panLast4, '234F');
    passed++;
    console.log('[PASS] PAN KYC stores panLast4 only and unlocks paidEnabled + fixedPriceOnly');

    // 7. Replace prices wipes old rows with new list
    const replacePricesRes = mockRes();
    await HuddleSettingsController.updatePrices(
      reqFor([{ durationMinutes: 60, usualPricePaise: 79900, floorPaise: 39900 }]),
      replacePricesRes.res
    );
    assert.strictEqual(replacePricesRes.out.statusCode, 200);
    assert.strictEqual(db.prices.length, 1);
    assert.strictEqual(db.prices[0].durationMinutes, 60);
    passed++;
    console.log('[PASS] updatePrices replaces the full price list');

    // 8. Role update -> SELF_REPORTED + queued for admin review (Case 2 / PRD Q1)
    const roleRes = mockRes();
    await HuddleSettingsController.updateRole(
      reqFor({ title: 'Senior Product Manager', company: 'Freshworks' }),
      roleRes.res
    );
    assert.strictEqual(roleRes.out.statusCode, 200);
    assert.strictEqual(roleRes.out.body.role.status, 'SELF_REPORTED');
    assert.strictEqual(db.queuedRoles.length, 1);
    assert.strictEqual(db.queuedRoles[0].title, 'Senior Product Manager');
    passed++;
    console.log('[PASS] Role saved as SELF_REPORTED and queued for Admin review');

    // 9. Availability validation & save
    const badAvailRes = mockRes();
    await HuddleSettingsController.updateAvailability(
      reqFor([{ weekday: 1, startMinute: 1200, endMinute: 1200 }]),
      badAvailRes.res
    );
    assert.strictEqual(badAvailRes.out.statusCode, 400);

    const okAvailRes = mockRes();
    await HuddleSettingsController.updateAvailability(
      reqFor([{ weekday: 1, startMinute: 1200, endMinute: 1320 }]),
      okAvailRes.res
    );
    assert.strictEqual(okAvailRes.out.statusCode, 200);
    assert.strictEqual(okAvailRes.out.body.availability.length, 1);
    passed++;
    console.log('[PASS] Availability validates range and replaces weekly windows');

    console.log(`\nALL_HUDDLE_SETTINGS_TESTS_PASSED (${passed} assertions)`);
  } finally {
    HuddleSettingsService.resetStoreAdapter();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
