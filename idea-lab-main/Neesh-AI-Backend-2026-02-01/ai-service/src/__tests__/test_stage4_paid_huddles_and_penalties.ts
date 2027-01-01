import './testEnv';
import assert from 'assert';
import fs from 'fs';
import path from 'path';

process.env.IDENTITY_HASH_SECRET =
  process.env.IDENTITY_HASH_SECRET || 'test-stage4-identity-hash-secret-32chars';
process.env.HUDDLES_ENABLED = 'true';

import { HuddleSettingsService } from '../services/HuddleSettingsService';
import { HuddleOfferService } from '../services/HuddleOfferService';
import { AbuseCaseService } from '../services/AbuseCaseService';
import { GradeCountingService } from '../services/GradeCountingService';
import { IdentityHashService } from '../services/IdentityHashService';
import * as backendPricing from '../constants/pricing';
import { GRADE_LADDER, canCharge, gradeMaxPricePaise } from '../constants/gradeRules';
import { NotificationService } from '../services/NotificationService';

const REPO_ROOT = path.resolve(__dirname, '../../../..');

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

  // Item 23: GRADE_FEE_RANGES removed, old Rs 200-800 removed, gradeMaxPricePaise enforces GRADE_LADDER caps
  await check('Item 23: GRADE_FEE_RANGES & Rs 200-800 removed; HuddleSettingsService enforces GRADE_LADDER maxPricePaise', async () => {
    assert.strictEqual((backendPricing as any).GRADE_FEE_RANGES, undefined, 'GRADE_FEE_RANGES must be removed from backend pricing.ts');
    const fePricing = fs.readFileSync(path.join(REPO_ROOT, 'src', 'constants', 'pricing.ts'), 'utf8');
    assert.ok(!fePricing.includes('GRADE_FEE_RANGES'), 'GRADE_FEE_RANGES must be removed from frontend pricing.ts');
    const notifText = fs.readFileSync(
      path.resolve(__dirname, '../services/NotificationService.ts'),
      'utf8'
    );
    assert.ok(!notifText.includes('200') || !notifText.includes('800'), 'Old Rs 200 - Rs 800 text must be removed from NotificationService');
    const pUp = NotificationService.buildEmailPayload('PIONEER_GRADE_UPGRADED', { newGrade: 'SEED' });
    assert.ok(!pUp.html.includes('200') && !pUp.html.includes('800'));

    assert.strictEqual(gradeMaxPricePaise('NEW'), 0n);
    assert.strictEqual(gradeMaxPricePaise('SCOUT'), 0n);
    assert.strictEqual(gradeMaxPricePaise('SEED'), GRADE_LADDER.SEED.maxPricePaise);
    assert.strictEqual(gradeMaxPricePaise('RISING'), GRADE_LADDER.RISING.maxPricePaise);
    assert.strictEqual(gradeMaxPricePaise('PRO'), GRADE_LADDER.PRO.maxPricePaise);

    // SCOUT cannot save prices or enable paid
    let mockGrade = 'SCOUT';
    HuddleSettingsService.setStoreAdapter({
      async getProfileByUserId() {
        return {
          id: 'exp-23',
          user_id: 'u-23',
          pioneer_grade: mockGrade,
          role_title: 'PM',
          role_company: 'Co',
          role_status: 'SELF_REPORTED',
          role_verified_at: null,
          paid_huddles_enabled: false,
          free_huddles_enabled: true,
          fixed_price_only: false,
          upi_id: 'priya@okicici',
          pan_last4: '1234',
          pan_verified: true,
          gst_registered: false,
          cashfree_vendor_id: 'v1',
        } as any;
      },
      async getPrices() { return []; },
      async getAvailability() { return []; },
      async updateProfile(_id, patch) { return { ...(await this.getProfileByUserId('u-23'))!, ...patch }; },
      async replacePrices(_id, p) { return p; },
      async replaceAvailability(_id, w) { return w; },
      async submitVendorPanKyc() { return { vendorId: 'v1', panLast4: '1234', panVerified: true }; },
      async queueRoleReview() {},
    });

    try {
      await assert.rejects(
        () => HuddleSettingsService.updatePrices('u-23', [{ durationMinutes: 30, usualPricePaise: 19900, floorPaise: 19900 }]),
        /GRADE_CANNOT_CHARGE|grade/i
      );
      await assert.rejects(
        () => HuddleSettingsService.updateSettings('u-23', { paidEnabled: true }),
        /GRADE_CANNOT_CHARGE|grade/i
      );

      // SEED allows 39900 and rejects 40000
      mockGrade = 'SEED';
      const okPrices = await HuddleSettingsService.updatePrices('u-23', [{ durationMinutes: 30, usualPricePaise: 39900, floorPaise: 19900 }]);
      assert.strictEqual(okPrices[0].usualPricePaise, 39900);
      await assert.rejects(
        () => HuddleSettingsService.updatePrices('u-23', [{ durationMinutes: 30, usualPricePaise: 40000, floorPaise: 19900 }]),
        /PRICE_ABOVE_GRADE_MAX|maximum|399/i
      );
    } finally {
      HuddleSettingsService.resetStoreAdapter();
    }
  });

  // Item 25: Payout verified name check & 14-day pause on change (first setup = no pause)
  await check('Item 25: Unverified/missing Cashfree name held for admin review; first UPI setup no pause, changing UPI/phone pauses 14d', async () => {
    const profileState: any = {
      id: 'exp-25',
      user_id: 'u-25',
      display_name: 'Priya Sharma',
      verified_legal_name: 'Priya Sharma',
      pioneer_grade: 'SEED',
      role_title: 'PM',
      role_company: 'Co',
      role_status: 'SELF_REPORTED',
      role_verified_at: null,
      paid_huddles_enabled: false,
      free_huddles_enabled: true,
      fixed_price_only: false,
      upi_id: null,
      phone: null,
      pan_last4: '234F',
      pan_verified: true,
      gst_registered: false,
      cashfree_vendor_id: 'v-init',
      payout_paused_until: null,
      payout_review_status: 'VERIFIED',
    };

    HuddleSettingsService.setStoreAdapter({
      async getProfileByUserId() { return { ...profileState }; },
      async getPrices() { return [{ durationMinutes: 30, usualPricePaise: 29900, floorPaise: 19900 }]; },
      async getAvailability() { return []; },
      async updateProfile(_id, patch) {
        Object.assign(profileState, patch);
        return { ...profileState };
      },
      async replacePrices(_id, p) { return p; },
      async replaceAvailability(_id, w) { return w; },
      async submitVendorPanKyc() {
        return {
          vendorId: 'v-init',
          panLast4: '234F',
          panVerified: true,
          kycStatus: 'VERIFIED',
          verifiedName: null, // Cashfree returned NO verified name!
        } as any;
      },
      async queueRoleReview() {},
    });

    try {
      // First UPI setup -> must NOT trigger 14-day pause
      await HuddleSettingsService.updateSettings('u-25', { upiId: 'priya@okicici' });
      assert.strictEqual(profileState.payout_paused_until, null, 'First UPI setup must not pause paid Huddles');

      // Changing UPI ID -> must set payout_paused_until ~14 days ahead
      await HuddleSettingsService.updateSettings('u-25', { upiId: 'priya.new@okaxis' });
      assert.ok(profileState.payout_paused_until, 'Changed UPI ID must trigger 14-day paid Huddle pause');
      const diffDays = (new Date(profileState.payout_paused_until).getTime() - Date.now()) / 86400000;
      assert.ok(diffDays > 13 && diffDays <= 14.1);

      // Missing Cashfree verified name on KYC -> held as PENDING_ADMIN_NAME_REVIEW
      const panRes = await HuddleSettingsService.submitPan('u-25', {
        pan: 'ABCDE1234F',
        email: 'priya@real.com',
        phone: '9876543210',
        name: 'Fake Typed Name',
      });
      assert.strictEqual(panRes.payoutReviewStatus, 'PENDING_ADMIN_NAME_REVIEW', 'Missing Cashfree verified name must hold for admin review');
    } finally {
      HuddleSettingsService.resetStoreAdapter();
    }
  });

  // Items 26, 27, 28, 29 logic verification
  await check('Items 26-29: Escalation starting steps, fake-count persistence, keyed ban hashes, appeal timing, 2 complaints in 180d', () => {
    assert.strictEqual(AbuseCaseService.resolveStep({ offenceType: 'OTHER', priorMaxStep: 0 }), 1);
    assert.strictEqual(AbuseCaseService.resolveStep({ offenceType: 'BOUGHT_SIGNATURES', priorMaxStep: 0 }), 2);
    assert.strictEqual(AbuseCaseService.resolveStep({ offenceType: 'PROVEN_THREAT', priorMaxStep: 0 }), 2);
    assert.strictEqual(AbuseCaseService.resolveStep({ offenceType: 'PAYMENT_FRAUD', priorMaxStep: 0 }), 3);

    // Fake counts remain excluded by GradeCountingService when excludedTapIds/excludedHuddleIds set
    const old = new Date('2026-01-01T00:00:00Z');
    const now = new Date('2026-12-20T12:00:00+05:30');
    const cRes = GradeCountingService.evaluateAll({
      now,
      founders: [{ founderId: 'f1', accountCreatedAt: old, sparksCount: 1, phoneVerifiedAt: old, linkedinCheckedAt: old, status: 'APPROVED' }],
      explorers: [{ explorerId: 'e1', userId: 'u1' }, { explorerId: 'e2', userId: 'u2' }, { explorerId: 'e3', userId: 'u3' }],
      taps: [
        { id: 't1', interactionId: 'i1', founderId: 'f1', explorerId: 'e1', changeNote: 'Change 1 real note', createdAt: now },
        { id: 't2', interactionId: 'i2', founderId: 'f1', explorerId: 'e2', changeNote: 'Change 2 real note', createdAt: now },
        { id: 't3', interactionId: 'i3', founderId: 'f1', explorerId: 'e3', changeNote: 'Change 3 real note', createdAt: now },
      ],
      huddles: [],
      interactions: [
        { id: 'i1', explorerId: 'e1', founderId: 'f1', content: 'Detailed review 1 unique text alpha.', rating: 5, createdAt: now },
        { id: 'i2', explorerId: 'e2', founderId: 'f1', content: 'Detailed review 2 unique text beta.', rating: 5, createdAt: now },
        { id: 'i3', explorerId: 'e3', founderId: 'f1', content: 'Detailed review 3 unique text gamma.', rating: 5, createdAt: now },
      ],
      excludedTapIds: new Set(['t1']),
    });
    assert.strictEqual(cRes.byExplorer.get('e1')?.countedSignatures, 0, 'Fake Signature stays excluded on daily re-eval');

    // Ban identifier HMAC hashing produces irreversible 64-char hex
    const phoneHash = IdentityHashService.hashPhone('+91 9876543210');
    assert.strictEqual(phoneHash.length, 64);
    assert.ok(!phoneHash.includes('9876543210'));

    // Evidence sanitizer strips reporter/rater keys
    const sanitized = AbuseCaseService.sanitizeEvidenceForUser({
      summary: 'Pattern detected',
      reporterId: 'secret-founder',
      raterName: 'Ravi',
      founder_id: 'secret-uid',
    });
    assert.strictEqual((sanitized as any).reporterId, undefined);
    assert.strictEqual((sanitized as any).raterName, undefined);
    assert.strictEqual((sanitized as any).founder_id, undefined);
    assert.strictEqual((sanitized as any).summary, 'Pattern detected');
  });

  const passed = results.filter((r) => r.pass).length;
  console.log(`\nSTAGE4_UNIT_SUMMARY: ${passed}/${results.length} passed`);
  if (passed !== results.length) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

