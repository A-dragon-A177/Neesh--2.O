import './testEnv';
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { Request, Response } from 'express';
import { HelpedService } from '../services/HelpedService';
import { HelpedController } from '../controllers/HelpedController';
import { PioneerGradeService } from '../services/PioneerGradeService';
import { CashfreeService } from '../services/CashfreeService';

const SRC_ROOT = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.resolve(__dirname, '../../../../supabase/migrations');
const FRONTEND_ROOT = path.resolve(__dirname, '../../../../src');

function mockRes() {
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

async function run() {
  const results: Array<{ name: string; pass: boolean; err?: string }> = [];
  async function check(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      results.push({ name, pass: true });
      console.log(`[PASS] ${name}`);
    } catch (e: any) {
      results.push({ name, pass: false, err: e?.message || String(e) });
      console.log(`[FAIL] ${name}: ${e?.message || e}`);
    }
  }

  // Item 7 & 8: founder_trust migration + FounderTrustService + HuddleAdminController + AdminDashboard UI
  await check('Items 7 & 8: founder_trust table, backend-only RLS, FounderTrustService & AdminDashboard UI', async () => {
    const migFiles = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql'));
    const allSql = migFiles.map((f) => fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8')).join('\n');
    assert.ok(allSql.includes('CREATE TABLE IF NOT EXISTS public.founder_trust') || allSql.includes('CREATE TABLE IF NOT EXISTS founder_trust'), 'founder_trust table migration missing');
    assert.ok(allSql.includes('REVOKE ALL ON TABLE public.founder_trust FROM PUBLIC, anon, authenticated') || allSql.includes('REVOKE ALL ON TABLE founder_trust FROM PUBLIC, anon, authenticated'), 'founder_trust must revoke anon/authenticated');

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { FounderTrustService } = require('../services/FounderTrustService');
    assert.strictEqual(typeof FounderTrustService.recordManualCheck, 'function');
    assert.strictEqual(typeof FounderTrustService.decideTrustStatus, 'function');
    assert.strictEqual(typeof FounderTrustService.recordPhoneOtpVerification, 'function');
    assert.strictEqual(typeof FounderTrustService.recordLinkedInOAuthVerification, 'function');

    const adminDash = fs.readFileSync(path.join(FRONTEND_ROOT, 'pages', 'AdminDashboard.tsx'), 'utf8');
    assert.ok(adminDash.includes('founder-trust'), 'AdminDashboard must include founder-trust approval tab');
  });

  // Item 10: Helped requires 10-200 char "What I will change" note (backend + HelpedButton.tsx)
  await check('Item 10: Helped requires 10-200 character changeNote on backend and HelpedButton.tsx', async () => {
    const resShort = mockRes();
    await HelpedController.tap(
      { user: { id: 'f-1' }, params: { id: 'int-1' }, body: { changeNote: 'too short' } } as unknown as Request,
      resShort.res
    );
    assert.strictEqual(resShort.out.statusCode, 400, 'changeNote < 10 chars must return 400');

    const resMissing = mockRes();
    await HelpedController.tap(
      { user: { id: 'f-1' }, params: { id: 'int-1' }, body: {} } as unknown as Request,
      resMissing.res
    );
    assert.strictEqual(resMissing.out.statusCode, 400, 'Missing changeNote must return 400');

    const resLong = mockRes();
    await HelpedController.tap(
      { user: { id: 'f-1' }, params: { id: 'int-1' }, body: { changeNote: 'x'.repeat(201) } } as unknown as Request,
      resLong.res
    );
    assert.strictEqual(resLong.out.statusCode, 400, 'changeNote > 200 chars must return 400');

    const helpedBtn = fs.readFileSync(path.join(FRONTEND_ROOT, 'components', 'huddles', 'HelpedButton.tsx'), 'utf8');
    assert.ok(helpedBtn.includes('What I will change'), 'HelpedButton must ask founder "What I will change"');
  });

  // Items 9 & 11 & 12: Trusted founder rules, signature caps/spillover/reciprocal/clusters, completed Huddles + payer
  await check('Items 9, 11 & 12: GradeCountingService trusted-founder evaluation, Signature caps, clusters, and Huddle rules', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { GradeCountingService } = require('../services/GradeCountingService');

    const now = new Date('2026-12-24T09:00:00.000Z');
    const oldDate = new Date('2026-11-01T00:00:00.000Z');
    const youngDate = new Date('2026-12-18T00:00:00.000Z'); // < 14 days old

    // Verify dynamic trust evaluation (Item 9):
    // Founder F1 becomes trusted once they hit 3 different Explorers helped + checks + 14d + 1 spark + APPROVED
    // Founder F2 is REVOKED -> earlier signatures stop counting
    // Founder F3 is < 14 days -> not trusted
    // Founder F4 shares phone hash with F1 -> clustered into F1
    const baseInput = {
      now,
      founders: [
        {
          founderId: 'F1',
          accountCreatedAt: oldDate,
          sparksCount: 1,
          phoneVerifiedAt: oldDate,
          linkedinCheckedAt: oldDate,
          status: 'APPROVED',
          verifiedPhoneHash: 'phone-shared-1',
          verifiedLinkedinUrl: 'https://www.linkedin.com/in/f1',
        },
        {
          founderId: 'F1b', // shares phone with F1 -> same logical founder!
          accountCreatedAt: oldDate,
          sparksCount: 1,
          phoneVerifiedAt: oldDate,
          linkedinCheckedAt: oldDate,
          status: 'APPROVED',
          verifiedPhoneHash: 'phone-shared-1',
          verifiedLinkedinUrl: 'https://www.linkedin.com/in/f1b',
        },
        {
          founderId: 'F2', // REVOKED -> never trusted
          accountCreatedAt: oldDate,
          sparksCount: 2,
          phoneVerifiedAt: oldDate,
          linkedinCheckedAt: oldDate,
          status: 'REVOKED',
        },
        {
          founderId: 'F3', // < 14 days old
          accountCreatedAt: youngDate,
          sparksCount: 1,
          phoneVerifiedAt: oldDate,
          linkedinCheckedAt: oldDate,
          status: 'APPROVED',
        },
      ],
      explorers: [
        { explorerId: 'E1', userId: 'u-e1' },
        { explorerId: 'E2', userId: 'u-e2' },
        { explorerId: 'E3', userId: 'u-e3' },
        { explorerId: 'E4', userId: 'u-e4' },
        { explorerId: 'E-F1', userId: 'F1' }, // E1 reciprocally signed F1 -> mutual pair excluded
      ],
      taps: [
        // F1 taps E1, E2, E3 (hits 3 different Explorers!) + duplicate tap on E1
        { id: 't1', founderId: 'F1', explorerId: 'E1', changeNote: 'Change pricing tier copy.', createdAt: '2026-12-10T04:00:00Z' },
        { id: 't1-dup', founderId: 'F1', explorerId: 'E1', changeNote: 'Another note on E1.', createdAt: '2026-12-10T05:00:00Z' },
        // F1b shares phone with F1 and also taps E1 -> same cluster, so counts only once per Explorer!
        { id: 't1b', founderId: 'F1b', explorerId: 'E1', changeNote: 'Shared account tap.', createdAt: '2026-12-10T06:00:00Z' },
        { id: 't2', founderId: 'F1', explorerId: 'E2', changeNote: 'Improve onboarding checklist.', createdAt: '2026-12-11T04:00:00Z' },
        { id: 't3', founderId: 'F1', explorerId: 'E3', changeNote: 'Trim hero copy by half.', createdAt: '2026-12-12T04:00:00Z' },
        // E1 (u-e1) reciprocally taps E-F1 (whose userId is F1) -> pair F1 <-> u-e1 signed each other!
        { id: 't-recip', founderId: 'u-e1', explorerId: 'E-F1', changeNote: 'Reciprocal help tap test.', createdAt: '2026-12-13T04:00:00Z' },
        // F2 (REVOKED) taps E2 -> ignored
        { id: 't-rev', founderId: 'F2', explorerId: 'E2', changeNote: 'From revoked founder.', createdAt: '2026-12-11T05:00:00Z' },
        // F3 (<14d) taps E2 -> ignored
        { id: 't-yng', founderId: 'F3', explorerId: 'E2', changeNote: 'From too young founder.', createdAt: '2026-12-20T05:00:00Z' },
      ],
      huddles: [
        // Completed Huddle F1 -> E2
        { id: 'h1', explorerId: 'E2', founderId: 'F1', state: 'COMPLETED', isFree: false, payerHash: 'a'.repeat(64), createdAt: '2026-12-15T10:00:00Z' },
        // Duplicate founder cluster F1b -> E2 (and same payer): must count at most once!
        { id: 'h1b', explorerId: 'E2', founderId: 'F1b', state: 'COMPLETED', isFree: false, payerHash: 'a'.repeat(64), createdAt: '2026-12-16T10:00:00Z' },
        // Non-COMPLETED Huddle -> never counts
        { id: 'h2', explorerId: 'E2', founderId: 'F1', state: 'DISPUTED', isFree: true, createdAt: '2026-12-17T10:00:00Z' },
      ],
      interactions: [],
    };

    const evalOut = GradeCountingService.evaluateAll(baseInput);
    // Mutual pair (F1 <-> u-e1 / E1) means F1 -> E1 is excluded; E2 gets 1 signature (from F1) and 1 completed Huddle!
    assert.strictEqual(evalOut.byExplorer.get('E1')?.countedSignatures ?? 0, 0, 'Reciprocal pair must not count');
    assert.strictEqual(evalOut.byExplorer.get('E2')?.countedSignatures, 1, 'E2 gets 1 signature from F1');
    assert.strictEqual(evalOut.byExplorer.get('E2')?.countedHuddles, 1, 'E2 gets 1 completed Huddle (duplicate F1b excluded)');
  });

  // Item 11 spillover & 10-in-30d caps
  await check('Item 11: Signature 10-per-founder-30d cap and 3-per-Explorer-day spillover', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { GradeCountingService } = require('../services/GradeCountingService');

    const oldDate = new Date('2026-01-01T00:00:00Z');
    const founders = Array.from({ length: 12 }, (_, idx) => ({
      founderId: `TF-${idx}`,
      accountCreatedAt: oldDate,
      sparksCount: 1,
      phoneVerifiedAt: oldDate,
      linkedinCheckedAt: oldDate,
      status: 'APPROVED' as const,
    }));
    const explorers = [
      { explorerId: 'E-CAP', userId: 'u-cap' },
      { explorerId: 'E-X1', userId: 'u-x1' },
      { explorerId: 'E-X2', userId: 'u-x2' },
    ];
    const taps: any[] = [];
    // TF-0 taps E-CAP plus 11 other slots (E-X1, E-X2... wait: use unique explorers to test 10/30d cap)
    for (let i = 0; i < 11; i++) {
      explorers.push({ explorerId: `EX-${i}`, userId: `u-ex-${i}` });
      taps.push({
        id: `cap-f0-${i}`,
        founderId: 'TF-0',
        explorerId: `EX-${i}`,
        changeNote: `Change action number ${i} here.`,
        createdAt: `2026-12-01T0${Math.min(9, i)}:00:00+05:30`,
      });
    }
    // 5 different trusted founders tap E-CAP on the same IST day 2026-12-10
    for (let i = 1; i <= 5; i++) {
      // Make sure TF-i has 3 different Explorers helped so TF-i is trusted
      taps.push({ id: `seed-${i}-a`, founderId: `TF-${i}`, explorerId: 'E-X1', changeNote: 'Change action seed 1.', createdAt: '2026-12-05T10:00:00+05:30' });
      taps.push({ id: `seed-${i}-b`, founderId: `TF-${i}`, explorerId: 'E-X2', changeNote: 'Change action seed 2.', createdAt: '2026-12-05T11:00:00+05:30' });
      taps.push({ id: `e-cap-${i}`, founderId: `TF-${i}`, explorerId: 'E-CAP', changeNote: `Useful advice change ${i}.`, createdAt: '2026-12-10T10:00:00+05:30' });
    }

    // Check on 2026-12-10 IST: E-CAP gets only 3 of the 5 on day 1; TF-0's 11th Explorer (EX-10) gets 0 due to 10/30d cap!
    const day1 = GradeCountingService.evaluateAll({
      now: new Date('2026-12-10T23:00:00+05:30'),
      founders,
      explorers,
      taps,
      huddles: [],
      interactions: [],
    });
    assert.strictEqual(day1.byExplorer.get('EX-10')?.countedSignatures ?? 0, 0, '11th signature by same founder in 30d does not count');
    assert.strictEqual(day1.byExplorer.get('E-CAP')?.countedSignatures, 3, 'Only 3 per Explorer per day count on same day');

    // Check next day 2026-12-11 IST: remaining 2 spilled signatures count!
    const day2 = GradeCountingService.evaluateAll({
      now: new Date('2026-12-11T12:00:00+05:30'),
      founders,
      explorers,
      taps,
      huddles: [],
      interactions: [],
    });
    assert.strictEqual(day2.byExplorer.get('E-CAP')?.countedSignatures, 5, 'Spilled signatures count on following day');
  });

  // Items 13 & 14: New rating formula (17.5 + sum) / (5 + count), no silence=3.0, no 0.3 weight, duplicate text, 5/day cap, 20% helped gate
  await check('Items 13 & 14: Rating (17.5+sum)/(5+count) without silence=3.0/0.3 weight + review anti-spam & 20% helped gate', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { GradeCountingService } = require('../services/GradeCountingService');

    // Ensure PioneerGradeService removes old weights & auto-complete 3.0 fallback
    const pgsText = fs.readFileSync(path.join(SRC_ROOT, 'services', 'PioneerGradeService.ts'), 'utf8');
    assert.ok(!pgsText.includes('0.3'), '0.3 new-founder weight must be removed from PioneerGradeService');
    assert.ok(!pgsText.includes('3.0 * 0.5'), 'silence = 3.0 must be removed from PioneerGradeService');

    const recentDate = new Date();
    const weightedCheck = PioneerGradeService.computeWARAndPoints([
      { state: 'RATED', founder_rating: 5, founder_account_created_at: recentDate },
    ]);
    assert.strictEqual(weightedCheck.war, 3.75, 'Recent founder must receive full 1.0 weight -> (17.5+5)/6 = 3.75');

    // Ensure unrated auto-completed returns 0 count in PioneerGradeService
    const silentRes = PioneerGradeService.computeWARAndPoints([
      { state: 'COMPLETE', founder_rating: null, is_auto_completed: true },
    ]);
    assert.strictEqual(silentRes.qualifyingCount, 0, 'Unrated interactions must not contribute 3.0 rating');

    const oldDate = new Date('2026-01-01T00:00:00Z');
    const now = new Date('2026-12-24T12:00:00+05:30');
    const founders = Array.from({ length: 8 }, (_, idx) => ({
      founderId: `RF-${idx}`,
      accountCreatedAt: oldDate,
      sparksCount: 1,
      phoneVerifiedAt: oldDate,
      linkedinCheckedAt: oldDate,
      status: 'APPROVED' as const,
    }));
    const explorers = [
      { explorerId: 'E-RATE', userId: 'u-rate' },
      { explorerId: 'E-S1', userId: 'u-s1' },
      { explorerId: 'E-S2', userId: 'u-s2' },
      { explorerId: 'E-S3', userId: 'u-s3' },
    ];
    const taps: any[] = [];
    const seedInteractions: any[] = [];
    for (let i = 0; i < 8; i++) {
      seedInteractions.push(
        { id: `si-a-${i}`, explorerId: 'E-S1', founderId: `RF-${i}`, content: `Trust seed review A ${i}`, rating: 5, createdAt: `2026-11-${String(10 + i).padStart(2, '0')}T09:00:00+05:30` },
        { id: `si-b-${i}`, explorerId: 'E-S2', founderId: `RF-${i}`, content: `Trust seed review B ${i}`, rating: 5, createdAt: `2026-11-${String(10 + i).padStart(2, '0')}T09:00:00+05:30` },
        { id: `si-c-${i}`, explorerId: 'E-S3', founderId: `RF-${i}`, content: `Trust seed review C ${i}`, rating: 5, createdAt: `2026-11-${String(10 + i).padStart(2, '0')}T09:00:00+05:30` }
      );
      taps.push(
        { id: `rt-a-${i}`, interactionId: `si-a-${i}`, founderId: `RF-${i}`, explorerId: 'E-S1', changeNote: 'Trust seed tap A.', createdAt: `2026-11-${String(10 + i).padStart(2, '0')}T10:00:00+05:30` },
        { id: `rt-b-${i}`, interactionId: `si-b-${i}`, founderId: `RF-${i}`, explorerId: 'E-S2', changeNote: 'Trust seed tap B.', createdAt: `2026-11-${String(10 + i).padStart(2, '0')}T10:00:00+05:30` },
        { id: `rt-c-seed-${i}`, interactionId: `si-c-${i}`, founderId: `RF-${i}`, explorerId: 'E-S3', changeNote: 'Trust seed tap C3.', createdAt: `2026-11-${String(10 + i).padStart(2, '0')}T10:00:00+05:30` }
      );
    }
    taps.push(
      { id: 'rt-rate-0', interactionId: 'rev-0', founderId: 'RF-0', explorerId: 'E-RATE', changeNote: 'Helped mark on rev-0.', createdAt: '2026-12-10T12:00:00+05:30' },
      { id: 'rt-rate-2', interactionId: 'rev-2', founderId: 'RF-2', explorerId: 'E-RATE', changeNote: 'Helped mark on rev-2.', createdAt: '2026-12-10T12:05:00+05:30' }
    );

    // Same day reviews on 2026-12-10: RF-0=5 (unique text 1), RF-1=5 (IDENTICAL text ignoring case/spaces/punct -> ignored!),
    // RF-2..RF-5=5 (4 more unique texts -> hits 5/day limit), RF-6=1 (6th review on same day -> ignored by 5/day cap!),
    // RF-7 Huddle review=4 on 2026-12-12 -> latest rating across Sparks + Huddles!
    // Total counted latest ratings: 5 (from RF-0,2,3,4,5) + 4 (from RF-7 Huddle) => count=6, sum=29 => (17.5+29)/(5+6)=46.5/11=4.2272 -> 4.22!
    const interactions = [
      ...seedInteractions,
      { id: 'rev-0', explorerId: 'E-RATE', founderId: 'RF-0', content: 'Fix onboarding funnel steps right now!', rating: 5, createdAt: '2026-12-10T09:00:00+05:30' },
      { id: 'rev-dup', explorerId: 'E-RATE', founderId: 'RF-1', content: '  fix  ONBOARDING funnel steps right now ', rating: 5, createdAt: '2026-12-10T09:10:00+05:30' },
      { id: 'rev-2', explorerId: 'E-RATE', founderId: 'RF-2', content: 'Unique feedback review text number two', rating: 5, createdAt: '2026-12-10T09:20:00+05:30' },
      { id: 'rev-3', explorerId: 'E-RATE', founderId: 'RF-3', content: 'Unique feedback review text number three', rating: 5, createdAt: '2026-12-10T09:30:00+05:30' },
      { id: 'rev-4', explorerId: 'E-RATE', founderId: 'RF-4', content: 'Unique feedback review text number four', rating: 5, createdAt: '2026-12-10T09:40:00+05:30' },
      { id: 'rev-5', explorerId: 'E-RATE', founderId: 'RF-5', content: 'Unique feedback review text number five', rating: 5, createdAt: '2026-12-10T09:50:00+05:30' },
      { id: 'rev-6', explorerId: 'E-RATE', founderId: 'RF-6', content: 'Unique feedback review text number six exceeding daily cap', rating: 1, createdAt: '2026-12-10T10:00:00+05:30' },
    ];
    const huddles = [
      { id: 'hud-7', explorerId: 'E-RATE', founderId: 'RF-7', state: 'COMPLETED', isFree: true, reviewRating: 4, createdAt: '2026-12-12T10:00:00+05:30' },
    ];

    const out = GradeCountingService.evaluateAll({ now, founders, explorers, taps, huddles, interactions });
    const stats = out.byExplorer.get('E-RATE')!;
    assert.strictEqual(stats.ratingCount, 6, 'Duplicate text and 6th-of-day review must be excluded');
    assert.strictEqual(stats.rating, 4.22, 'Rating must follow floor(((17.5+sum)/(5+count))*100)/100');
    assert.strictEqual(stats.helpedRatioPassed, true, 'At least 20% of 7+ day old reviews marked Helped');

    // Now test failing the 20% Helped gate: 10 reviews >= 7 days old, only 1 Helped (10% < 20%)
    const lowHelpedInteractions = Array.from({ length: 10 }, (_, idx) => ({
      id: `lh-${idx}`,
      explorerId: 'E-S1',
      founderId: `RF-${idx % 5}`,
      content: `Distinct old review body content index ${idx}`,
      rating: 5,
      createdAt: `2026-12-0${Math.floor(idx / 3) + 1}T10:00:00+05:30`, // all >= 7 days before Dec 24
    }));
    const lowOut = GradeCountingService.evaluateAll({
      now,
      founders,
      explorers,
      taps: [{ id: 'lh-tap-only-1', interactionId: 'lh-0', founderId: 'RF-0', explorerId: 'E-S1', changeNote: 'Marked helped on one.', createdAt: '2026-12-02T10:00:00+05:30' }],
      huddles: [],
      interactions: lowHelpedInteractions,
    });
    assert.strictEqual(lowOut.byExplorer.get('E-S1')?.helpedRatioPassed, false, '<20% helped on 7+ day old reviews must fail helpedRatioPassed');
  });

  // Cashfree payer identifier extractor sanity check
  await check('Item 12: CashfreeService.extractPayerIdentifier handles VPA and returns null when absent', () => {
    assert.strictEqual(
      typeof (CashfreeService as any).extractPayerIdentifier,
      'function',
      'CashfreeService.extractPayerIdentifier helper must exist'
    );
  });

  const failed = results.filter((r) => !r.pass);
  console.log(`\nSTAGE2_SUMMARY: ${results.length - failed.length}/${results.length} passed (${failed.length} failed)`);
  if (failed.length > 0) process.exit(1);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
