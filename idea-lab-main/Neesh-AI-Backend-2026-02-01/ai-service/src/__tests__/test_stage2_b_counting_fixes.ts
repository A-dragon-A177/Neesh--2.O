import './testEnv';
import assert from 'assert';
import fs from 'fs';
import path from 'path';

// Require explicit test secret BEFORE loading services that validate B8
const ORIGINAL_IDENTITY_SECRET = process.env.IDENTITY_HASH_SECRET;
process.env.IDENTITY_HASH_SECRET = 'test-stage2-b-identity-hash-secret-32c';

import { GradeCountingService } from '../services/GradeCountingService';
import { FounderTrustService } from '../services/FounderTrustService';
import { CashfreeService } from '../services/CashfreeService';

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

  const oldDate = new Date('2026-01-01T00:00:00Z');
  const now = new Date('2026-12-24T12:00:00+05:30');

  // B1: Own-cluster Founder+Explorer must NEVER count Signature, Huddle, Rating, or toward "3 different Explorers"
  await check('B1: Same-cluster founder & Explorer never counts Signature, Huddle, rating, or toward 3 different Explorers', () => {
    const res = GradeCountingService.evaluateAll({
      now,
      founders: [
        {
          founderId: 'F-SHARED-USER',
          accountCreatedAt: oldDate,
          sparksCount: 1,
          phoneVerifiedAt: oldDate,
          linkedinCheckedAt: oldDate,
          status: 'APPROVED',
          verifiedLinkedinUrl: 'https://www.linkedin.com/in/same-person',
        },
        {
          founderId: 'F-ALT-PHONE',
          accountCreatedAt: oldDate,
          sparksCount: 1,
          phoneVerifiedAt: oldDate,
          linkedinCheckedAt: oldDate,
          status: 'APPROVED',
          verifiedPhoneHash: 'hash_shared_phone_1',
        },
        {
          founderId: 'F-ALT-PHONE-EXP-LINK',
          accountCreatedAt: oldDate,
          sparksCount: 1,
          phoneVerifiedAt: oldDate,
          linkedinCheckedAt: oldDate,
          status: 'APPROVED',
          verifiedPhoneHash: 'hash_shared_phone_1',
        },
      ],
      explorers: [
        { explorerId: 'E-OWN-1', userId: 'U-OTHER-1', linkedinProfileUrl: 'https://www.linkedin.com/in/same-person' },
        { explorerId: 'E-OWN-2', userId: 'F-SHARED-USER' }, // literally same user_id
        { explorerId: 'E-EXT-1', userId: 'U-EXT-1' },
        { explorerId: 'E-EXT-2', userId: 'U-EXT-2' },
      ],
      interactions: [
        { id: 'i-own-1', explorerId: 'E-OWN-1', founderId: 'F-SHARED-USER', content: 'Detailed feedback from own cluster 1.', rating: 5, createdAt: '2026-12-01T10:00:00+05:30' },
        { id: 'i-own-2', explorerId: 'E-OWN-2', founderId: 'F-SHARED-USER', content: 'Detailed feedback from own cluster 2.', rating: 5, createdAt: '2026-12-02T10:00:00+05:30' },
        { id: 'i-ext-1', explorerId: 'E-EXT-1', founderId: 'F-SHARED-USER', content: 'External feedback number 1 valid.', rating: 5, createdAt: '2026-12-03T10:00:00+05:30' },
        { id: 'i-ext-2', explorerId: 'E-EXT-2', founderId: 'F-SHARED-USER', content: 'External feedback number 2 valid.', rating: 5, createdAt: '2026-12-04T10:00:00+05:30' },
      ],
      taps: [
        // F-SHARED-USER taps 2 own-cluster Explorers + 2 external Explorers -> only 2 external (< 3 required)!
        { id: 't-own-1', interactionId: 'i-own-1', founderId: 'F-SHARED-USER', explorerId: 'E-OWN-1', changeNote: 'Change step one note.', createdAt: '2026-12-01T11:00:00+05:30' },
        { id: 't-own-2', interactionId: 'i-own-2', founderId: 'F-SHARED-USER', explorerId: 'E-OWN-2', changeNote: 'Change step two note.', createdAt: '2026-12-02T11:00:00+05:30' },
        { id: 't-ext-1', interactionId: 'i-ext-1', founderId: 'F-SHARED-USER', explorerId: 'E-EXT-1', changeNote: 'Change ext step one note.', createdAt: '2026-12-03T11:00:00+05:30' },
        { id: 't-ext-2', interactionId: 'i-ext-2', founderId: 'F-SHARED-USER', explorerId: 'E-EXT-2', changeNote: 'Change ext step two note.', createdAt: '2026-12-04T11:00:00+05:30' },
      ],
      huddles: [
        { id: 'h-own-1', explorerId: 'E-OWN-1', founderId: 'F-SHARED-USER', state: 'COMPLETED', isFree: false, reviewRating: 5, createdAt: '2026-12-05T10:00:00+05:30' },
      ],
    });

    assert.strictEqual(res.trustedFounders.has('F-SHARED-USER'), false, 'Own-cluster Explorers must not count toward 3 different Explorers');
    assert.strictEqual(res.byExplorer.get('E-OWN-1')?.countedSignatures, 0, 'Same-cluster Signature must be 0');
    assert.strictEqual(res.byExplorer.get('E-OWN-1')?.countedHuddles, 0, 'Same-cluster Huddle must be 0');
    assert.strictEqual(res.byExplorer.get('E-OWN-1')?.ratingCount, 0, 'Same-cluster rating must not count');
    assert.strictEqual(res.byExplorer.get('E-OWN-2')?.countedSignatures, 0, 'Same-user Signature must be 0');
  });

  // B2: Signature counts ONLY if its review passes copied-text and 5-a-day rules
  await check('B2: Signature is blocked when underlying review fails duplicate-text or 5-per-day rule', () => {
    const founders = Array.from({ length: 7 }, (_, i) => ({
      founderId: `BF-${i}`,
      accountCreatedAt: oldDate,
      sparksCount: 1,
      phoneVerifiedAt: oldDate,
      linkedinCheckedAt: oldDate,
      status: 'APPROVED' as const,
    }));
    const explorers = [
      { explorerId: 'B2-EXP', userId: 'u-b2' },
      { explorerId: 'B2-S1', userId: 'u-s1' },
      { explorerId: 'B2-S2', userId: 'u-s2' },
    ];
    const interactions = [
      { id: 'bi-1', explorerId: 'B2-EXP', founderId: 'BF-0', content: 'Review body alpha unique.', rating: 5, createdAt: '2026-12-05T09:00:00+05:30' },
      { id: 'bi-dup', explorerId: 'B2-EXP', founderId: 'BF-1', content: 'REVIEW BODY ALPHA UNIQUE!!', rating: 5, createdAt: '2026-12-05T09:05:00+05:30' }, // duplicate text!
      { id: 'bi-2', explorerId: 'B2-EXP', founderId: 'BF-2', content: 'Review body beta unique.', rating: 5, createdAt: '2026-12-05T09:10:00+05:30' },
      { id: 'bi-3', explorerId: 'B2-EXP', founderId: 'BF-3', content: 'Review body gamma unique.', rating: 5, createdAt: '2026-12-05T09:15:00+05:30' },
      { id: 'bi-4', explorerId: 'B2-EXP', founderId: 'BF-4', content: 'Review body delta unique.', rating: 5, createdAt: '2026-12-05T09:20:00+05:30' },
      { id: 'bi-5', explorerId: 'B2-EXP', founderId: 'BF-5', content: 'Review body epsilon unique.', rating: 5, createdAt: '2026-12-05T09:25:00+05:30' },
      { id: 'bi-6th', explorerId: 'B2-EXP', founderId: 'BF-6', content: 'Review body zeta 6th same day.', rating: 5, createdAt: '2026-12-05T09:30:00+05:30' }, // 6th on same IST day!
      // Seed valid interactions for B2-S1 & B2-S2 across distinct days (<=5/day) so BF-0..BF-6 are trusted
      ...Array.from({ length: 7 }, (_, i) => ({
        id: `seed1-${i}`,
        explorerId: 'B2-S1',
        founderId: `BF-${i}`,
        content: `Seed one review ${i}`,
        rating: 5,
        createdAt: `2026-11-${String(10 + i).padStart(2, '0')}T10:00:00+05:30`,
      })),
      ...Array.from({ length: 7 }, (_, i) => ({
        id: `seed2-${i}`,
        explorerId: 'B2-S2',
        founderId: `BF-${i}`,
        content: `Seed two review ${i}`,
        rating: 5,
        createdAt: `2026-11-${String(20 + i).padStart(2, '0')}T10:00:00+05:30`,
      })),
    ];
    const taps = [
      ...Array.from({ length: 7 }, (_, i) => ({
        id: `ts1-${i}`,
        interactionId: `seed1-${i}`,
        founderId: `BF-${i}`,
        explorerId: 'B2-S1',
        changeNote: 'Valid seed note 1.',
        createdAt: `2026-11-${String(10 + i).padStart(2, '0')}T11:00:00+05:30`,
      })),
      ...Array.from({ length: 7 }, (_, i) => ({
        id: `ts2-${i}`,
        interactionId: `seed2-${i}`,
        founderId: `BF-${i}`,
        explorerId: 'B2-S2',
        changeNote: 'Valid seed note 2.',
        createdAt: `2026-11-${String(20 + i).padStart(2, '0')}T11:00:00+05:30`,
      })),
      { id: 'bt-1', interactionId: 'bi-1', founderId: 'BF-0', explorerId: 'B2-EXP', changeNote: 'Helpful valid note 1.', createdAt: '2026-12-05T10:00:00+05:30' },
      { id: 'bt-dup', interactionId: 'bi-dup', founderId: 'BF-1', explorerId: 'B2-EXP', changeNote: 'Helpful note on dup review.', createdAt: '2026-12-05T10:05:00+05:30' },
      { id: 'bt-2', interactionId: 'bi-2', founderId: 'BF-2', explorerId: 'B2-EXP', changeNote: 'Helpful valid note 2.', createdAt: '2026-12-05T10:10:00+05:30' },
      { id: 'bt-3', interactionId: 'bi-3', founderId: 'BF-3', explorerId: 'B2-EXP', changeNote: 'Helpful valid note 3.', createdAt: '2026-12-05T10:15:00+05:30' },
      { id: 'bt-4', interactionId: 'bi-4', founderId: 'BF-4', explorerId: 'B2-EXP', changeNote: 'Helpful valid note 4.', createdAt: '2026-12-05T10:20:00+05:30' },
      { id: 'bt-5', interactionId: 'bi-5', founderId: 'BF-5', explorerId: 'B2-EXP', changeNote: 'Helpful valid note 5.', createdAt: '2026-12-05T10:25:00+05:30' },
      { id: 'bt-6th', interactionId: 'bi-6th', founderId: 'BF-6', explorerId: 'B2-EXP', changeNote: 'Helpful note on 6th review.', createdAt: '2026-12-06T10:00:00+05:30' }, // tapped next day, but review was 6th of Dec 5!
    ];

    const out = GradeCountingService.evaluateAll({ now, founders, explorers, interactions, taps, huddles: [] });
    // Only bi-1..bi-5 pass review rules -> at most 5 signatures (bi-dup and bi-6th excluded)!
    assert.strictEqual(out.byExplorer.get('B2-EXP')?.countedSignatures, 5, 'Duplicate text & 6th/day review Signatures must not count');
  });

  // B3 & B4: loadAndEvaluateFromDb fails loudly on errors AND pages > 1,000 rows cleanly
  await check('B3/B4: GradeCountingService aborts on query/auth error and fetchAllPages loads 1,550+ rows across pages', async () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../services/GradeCountingService.ts'), 'utf8');
    assert.ok(!src.includes('// ignore'), 'GradeCountingService must not swallow getUserById or query errors');
    assert.ok(src.includes('.range('), 'GradeCountingService must paginate with .range() past 1000-row cap');

    const { fetchAllPages } = require('../services/GradeCountingService');
    const items = Array.from({ length: 1550 }, (_, idx) => ({ id: idx }));
    let calls = 0;
    const loaded = await fetchAllPages(async (from: number, to: number) => {
      calls++;
      return { data: items.slice(from, to + 1), error: null };
    }, 'test_1550', 1000);
    assert.strictEqual(loaded.length, 1550);
    assert.strictEqual(calls, 2);

    await assert.rejects(
      () =>
        fetchAllPages(async (from: number) => {
          if (from === 0) return { data: null, error: { message: 'Injected DB read error' } };
          return { data: [], error: null };
        }, 'err_probe'),
      /Injected DB read error/
    );
  });

  // B5: Free Huddle then Paid Huddle with same founder -> total = 1, paid = 1
  await check('B5: Earlier free Huddle + later paid Huddle with same founder yields total=1, paid=1', () => {
    const out = GradeCountingService.evaluateAll({
      now,
      founders: [
        {
          founderId: 'FP-1',
          accountCreatedAt: oldDate,
          sparksCount: 1,
          phoneVerifiedAt: oldDate,
          linkedinCheckedAt: oldDate,
          status: 'APPROVED',
        },
      ],
      explorers: [
        { explorerId: 'E-CONV', userId: 'u-conv' },
        { explorerId: 'E-S1', userId: 'u-s1' },
        { explorerId: 'E-S2', userId: 'u-s2' },
      ],
      interactions: [
        { id: 'c1', explorerId: 'E-CONV', founderId: 'FP-1', content: 'Review one for conversion', rating: 5, createdAt: '2026-12-01T10:00:00+05:30' },
        { id: 'c2', explorerId: 'E-S1', founderId: 'FP-1', content: 'Review two seed', rating: 5, createdAt: '2026-12-01T10:01:00+05:30' },
        { id: 'c3', explorerId: 'E-S2', founderId: 'FP-1', content: 'Review three seed', rating: 5, createdAt: '2026-12-01T10:02:00+05:30' },
      ],
      taps: [
        { id: 'tc1', interactionId: 'c1', founderId: 'FP-1', explorerId: 'E-CONV', changeNote: 'Changed pricing model.', createdAt: '2026-12-01T11:00:00+05:30' },
        { id: 'tc2', interactionId: 'c2', founderId: 'FP-1', explorerId: 'E-S1', changeNote: 'Changed GTM funnel.', createdAt: '2026-12-01T11:01:00+05:30' },
        { id: 'tc3', interactionId: 'c3', founderId: 'FP-1', explorerId: 'E-S2', changeNote: 'Changed landing copy.', createdAt: '2026-12-01T11:02:00+05:30' },
      ],
      huddles: [
        { id: 'h-free', explorerId: 'E-CONV', founderId: 'FP-1', state: 'COMPLETED', isFree: true, createdAt: '2026-12-02T10:00:00+05:30' },
        { id: 'h-paid', explorerId: 'E-CONV', founderId: 'FP-1', state: 'COMPLETED', isFree: false, payerHash: 'a'.repeat(64), createdAt: '2026-12-05T10:00:00+05:30' } as any,
      ],
    });
    const stats = out.byExplorer.get('E-CONV')!;
    assert.strictEqual(stats.countedHuddles, 1, 'Total Huddles from same founder must stay 1');
    assert.strictEqual(stats.countedPaidHuddles, 1, 'Paid Huddle after free Huddle from same founder must count as paid=1');
  });

  // B6, B7, B8: Keyed HMAC for payer/phone, no raw UPI ID in DB/API, getOrderPayments ignores masked UPI, IDENTITY_HASH_SECRET required
  await check('B6/B7/B8: IDENTITY_HASH_SECRET required (no fallbacks), .env.example has key only, payer uses HMAC + getOrderPayments rejects masked upi_id', async () => {
    const ftsSrc = fs.readFileSync(path.resolve(__dirname, '../services/FounderTrustService.ts'), 'utf8');
    assert.ok(!ftsSrc.includes('SUPABASE_SERVICE_ROLE_KEY'), 'Must not fall back to SUPABASE_SERVICE_ROLE_KEY');
    assert.ok(!ftsSrc.includes('neesh-phone-hash'), 'Must not contain hardcoded hash fallback secret');

    const envExample = fs.readFileSync(path.resolve(__dirname, '../../.env.example'), 'utf8');
    const idLine = envExample.split(/\r?\n/).find((l) => l.startsWith('IDENTITY_HASH_SECRET='));
    assert.strictEqual(idLine, 'IDENTITY_HASH_SECRET=', '.env.example must declare IDENTITY_HASH_SECRET= without a hardcoded value');

    // Missing IDENTITY_HASH_SECRET must throw
    const savedSecret = process.env.IDENTITY_HASH_SECRET;
    delete process.env.IDENTITY_HASH_SECRET;
    try {
      const { IdentityHashService } = require('../services/IdentityHashService');
      assert.throws(() => IdentityHashService.hashPhone('9876543210'), /IDENTITY_HASH_SECRET/i);
    } finally {
      process.env.IDENTITY_HASH_SECRET = savedSecret;
    }

    // getOrderPayments exists and ignores masked VPA
    assert.strictEqual(typeof (CashfreeService as any).getOrderPayments, 'function', 'CashfreeService.getOrderPayments must exist');
    assert.strictEqual(CashfreeService.extractPayerIdentifier({ payment_method: { upi: { upi_id: 'XXXXXXX6024@okicici' } } }), null);
    assert.strictEqual(CashfreeService.extractPayerIdentifier({ payment_method: { upi: { upi_id: 'rohit@okicici' } } }), 'upi:rohit@okicici');
  });

  // B9: Founder approval requires real phone + LinkedIn URL + duplicate warning
  await check('B9: FounderTrustService requires real phone + LinkedIn URL and warns Admin on duplicates', async () => {
    await assert.rejects(
      () => FounderTrustService.recordManualCheck('f-b9', 'admin-1', { phoneChecked: true, phoneNote: 'Called founder' }),
      /phone/i,
      'Must reject phone check without actual phone number'
    );
    await assert.rejects(
      () => FounderTrustService.recordManualCheck('f-b9', 'admin-1', { linkedinChecked: true, linkedinNote: 'Checked profile' }),
      /linkedin/i,
      'Must reject LinkedIn check without actual LinkedIn URL'
    );
    const ftSrc = fs.readFileSync(path.resolve(__dirname, '../services/FounderTrustService.ts'), 'utf8');
    assert.ok(ftSrc.includes('verified_phone_hash') && ftSrc.includes('verified_linkedin_url'), 'FounderTrustService must require hashes/URLs for approval and duplicate detection');
  });

  if (ORIGINAL_IDENTITY_SECRET === undefined) delete process.env.IDENTITY_HASH_SECRET;
  else process.env.IDENTITY_HASH_SECRET = ORIGINAL_IDENTITY_SECRET;

  const failed = results.filter((r) => !r.pass);
  console.log(`\nSTAGE2_B_SUMMARY: ${results.length - failed.length}/${results.length} passed (${failed.length} failed)`);
  if (failed.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
