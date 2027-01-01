import './testEnv';
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { Request, Response } from 'express';
import { supabase } from '../config/supabase';
import { ExplorerController } from '../controllers/ExplorerController';
import { SparkController } from '../controllers/SparkController';
import { ExplorerService } from '../services/ExplorerService';
import { ExplorerCardService } from '../services/ExplorerCardService';

const SRC_ROOT = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.resolve(__dirname, '../../../../supabase/migrations');
const FRONTEND_ONBOARDING = path.resolve(__dirname, '../../../../src/pages/onboarding/ExplorerOnboarding.tsx');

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

  // Test 1: Canonical ladder config exists with exact Stage 1..5 definitions
  await check('Ladder config (ai/constants/gradeRules.ts)', () => {
    const gradeRulesPath = path.join(SRC_ROOT, 'constants', 'gradeRules.ts');
    assert.ok(fs.existsSync(gradeRulesPath), 'constants/gradeRules.ts must exist');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const rules = require('../constants/gradeRules');
    assert.strictEqual(rules.GRADE_LADDER.NEW.founders, 0);
    assert.strictEqual(rules.GRADE_LADDER.NEW.maxPricePaise, 0n);
    assert.strictEqual(rules.GRADE_LADDER.SCOUT.founders, 5);
    assert.strictEqual(rules.GRADE_LADDER.SCOUT.huddles, 2);
    assert.strictEqual(rules.GRADE_LADDER.SCOUT.minRating, 3.8);
    assert.strictEqual(rules.GRADE_LADDER.SCOUT.days, 14);
    assert.strictEqual(rules.GRADE_LADDER.SCOUT.streak, 7);
    assert.strictEqual(rules.GRADE_LADDER.SCOUT.maxPricePaise, 0n);
    assert.strictEqual(rules.GRADE_LADDER.SEED.founders, 16);
    assert.strictEqual(rules.GRADE_LADDER.SEED.maxPricePaise, 39900n);
    assert.strictEqual(rules.GRADE_LADDER.RISING.founders, 36);
    assert.strictEqual(rules.GRADE_LADDER.RISING.maxPricePaise, 79900n);
    assert.strictEqual(rules.GRADE_LADDER.PRO.founders, 65);
    assert.strictEqual(rules.GRADE_LADDER.PRO.paidHuddles, 8);
    assert.strictEqual(rules.GRADE_LADDER.PRO.maxPricePaise, 199900n);
    assert.strictEqual(rules.SENIOR_LANE_RULES.founders, 5);
    assert.strictEqual(rules.SENIOR_LANE_RULES.rating, 4.0);
    assert.strictEqual(rules.SENIOR_LANE_RULES.maxPricePaise, 39900n);
    delete process.env.PRO_GRADE_ENABLED;
    delete process.env.SENIOR_LANE_ENABLED;
    assert.strictEqual(rules.isProGradeEnabled(), false, 'PRO flag defaults false');
    assert.strictEqual(rules.isSeniorLaneEnabled(), true, 'SENIOR_LANE flag defaults ON');
  });

  // Test 2 (Item 2): Auth required & never trust req.body?.userId or hardcoded fallback UUID
  await check('Item 2: No body.userId spoof or hardcoded UUID fallback -> 401', async () => {
    const ctrlText = fs.readFileSync(path.join(SRC_ROOT, 'controllers', 'ExplorerController.ts'), 'utf8');
    assert.ok(!ctrlText.includes('req.body?.userId'), 'ExplorerController must not read req.body?.userId');
    assert.ok(!ctrlText.includes('req.query.userId'), 'ExplorerController must not read req.query.userId');
    assert.ok(!ctrlText.includes('00000000-0000-0000-0000-000000000003'), 'Hardcoded fallback UUID must be removed');

    const res1 = mockRes();
    await ExplorerController.enrollExplorer(
      { body: { userId: 'spoof-id', domainSlug: 'saas' } } as unknown as Request,
      res1.res
    );
    assert.strictEqual(res1.out.statusCode, 401, 'enrollExplorer without req.user must return 401');

    const res2 = mockRes();
    await ExplorerController.verifyLinkedIn(
      { body: { userId: 'spoof-id', domainSlug: 'saas', username: 'test' } } as unknown as Request,
      res2.res
    );
    assert.strictEqual(res2.out.statusCode, 401, 'verifyLinkedIn without req.user must return 401');

    const res3 = mockRes();
    await ExplorerController.verifyLinkedInUrl(
      { body: { userId: 'spoof-id', linkedinUrl: 'https://linkedin.com/in/test' } } as unknown as Request,
      res3.res
    );
    assert.strictEqual(res3.out.statusCode, 401, 'verifyLinkedInUrl without req.user must return 401');
  });

  // Test 3 (Items 1 & 3): Everyone starts at NEW, re-enroll keeps grade, Founding stays NEW, linkedin_verified=false, no fake fallbacks
  await check('Items 1 & 3: Start at NEW, Founding keeps NEW, re-enroll preserves grade, linkedin_verified=false', async () => {
    let savedPayload: any = null;
    let existingProfile: any = null;
    let foundCount = 0;
    let foundingUpdates: any = null;
    let dbShouldFail = false;
    const fullProfile = {
      roleTitle: 'Head of Product',
      roleCompany: 'Acme',
      bio: 'Ten years building and selling software products to small companies.',
    };

    const origFrom = supabase.from.bind(supabase);
    (supabase as any).from = (table: string) => {
      if (table === 'domains') {
        return {
          select: () => ({
            in: () => ({
              limit: () => ({
                maybeSingle: async () => ({
                  data: { id: 'dom-1', name: 'SaaS', slug: 'saas' },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'founding_explorer_registrations') {
        return {
          select: (_c: any, opts?: any) => {
            if (opts?.head) return Promise.resolve({ count: foundCount, error: null });
            return {
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            };
          },
          insert: async () => ({ error: null }),
        };
      }
      if (table === 'explorer_profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: existingProfile, error: null }),
            }),
            ilike: () => ({ limit: async () => ({ data: [], error: null }) }),
          }),
          upsert: (payload: any) => {
            savedPayload = payload;
            return {
              select: () => ({
                single: async () =>
                  dbShouldFail
                    ? { data: null, error: { message: 'DB unavailable' } }
                    : {
                        data: {
                          id: 'exp-new-1',
                          user_id: payload.user_id,
                          username: payload.username,
                          pioneer_grade: payload.pioneer_grade,
                          display_name: payload.display_name,
                        },
                        error: null,
                      },
              }),
            };
          },
          insert: (payload: any) => {
            savedPayload = payload;
            return {
              select: () => ({
                single: async () =>
                  dbShouldFail
                    ? { data: null, error: { message: 'DB unavailable' } }
                    : { data: { id: 'exp-new-1', ...payload }, error: null },
              }),
            };
          },
          update: (patch: any) => {
            if ('is_founding_explorer' in patch) foundingUpdates = patch;
            else savedPayload = { ...existingProfile, ...patch };
            return {
              eq: () => ({
                select: () => ({
                  single: async () => ({ data: { id: 'exp-new-1', ...existingProfile, ...patch }, error: null }),
                }),
                then: (cb: any) => cb({ error: null }),
              }),
            };
          },
        };
      }
      if (table === 'abuse_cases' || table === 'banned_identifier_hashes') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                in: () => ({ limit: async () => ({ data: [], error: null }) }),
                neq: () => ({ limit: async () => ({ data: [], error: null }) }),
              }),
            }),
          }),
        };
      }
      return origFrom(table);
    };

    try {
      // Case A: Claiming 10 years & startAsRising -> still NEW, linkedin_verified=false
      const resA = mockRes();
      await ExplorerController.enrollExplorer(
        {
          user: { id: 'user-10yr', email: 'a@x.com' },
          body: {
            domainSlug: 'saas',
            username: 'senior_claim',
            displayName: 'Senior Claim',
            linkedinUrl: 'https://linkedin.com/in/senior-claim',
            ...fullProfile,
            yearsInDomain: 10,
            startAsRising: true,
          },
        } as unknown as Request,
        resA.res
      );
      assert.strictEqual(resA.out.statusCode, 201);
      assert.strictEqual(savedPayload.pioneer_grade, 'NEW', '10 years experience must start at NEW');
      assert.strictEqual(savedPayload.linkedin_verified, false, 'Must NOT set linkedin_verified=true from pasted URL');
      assert.strictEqual(resA.out.body.pioneerGrade, 'NEW', 'Founding enrollment must keep pioneerGrade at NEW');
      if (foundingUpdates) {
        assert.ok(!('pioneer_grade' in foundingUpdates) || foundingUpdates.pioneer_grade === 'NEW', 'Founding enrollment must not bump NEW to SEED');
      }

      // Case B: Enrolling again with existing SEED grade -> preserves SEED
      existingProfile = {
        id: 'exp-seed-1',
        user_id: 'user-seed',
        username: 'seed_user',
        pioneer_grade: 'SEED',
        linkedin_verified: true,
      };
      const resB = mockRes();
      await ExplorerController.enrollExplorer(
        {
          user: { id: 'user-seed', email: 's@x.com' },
          body: {
            domainSlug: 'saas',
            username: 'seed_user',
            displayName: 'Seed User',
            linkedinUrl: 'https://linkedin.com/in/seed-user',
            ...fullProfile,
            yearsInDomain: 10,
          },
        } as unknown as Request,
        resB.res
      );
      assert.strictEqual(resB.out.body.pioneerGrade, 'SEED', 'Re-enrolling must preserve existing SEED grade');

      // Case C: verifyLinkedIn ignores 10y roles -> NEW & linkedin_verified=false
      existingProfile = null;
      savedPayload = null;
      const resC = mockRes();
      await ExplorerController.verifyLinkedIn(
        {
          user: { id: 'user-li', email: 'l@x.com' },
          body: {
            domainSlug: 'saas',
            username: 'li_user',
            displayName: 'LI User',
            roles: [{ title: 'VP', company: 'X', startDate: '2012-01-01', endDate: null }],
            linkedinProfileUrl: 'https://linkedin.com/in/li-user',
          },
        } as unknown as Request,
        resC.res
      );
      assert.strictEqual(resC.out.statusCode, 200);
      assert.strictEqual(resC.out.body.grade, 'NEW', 'verifyLinkedIn with 10y roles must start at NEW');
      assert.strictEqual(savedPayload.linkedin_verified, false, 'verifyLinkedIn must not mark linkedin_verified=true');

      // Case D: DB failure returns 500, NEVER fake SEED or Founding status
      dbShouldFail = true;
      const resD = mockRes();
      await ExplorerController.enrollExplorer(
        {
          user: { id: 'user-fail', email: 'f@x.com' },
          body: { domainSlug: 'saas', username: 'fail_user', displayName: 'Fail User', linkedinUrl: 'https://linkedin.com/in/fail-user', ...fullProfile },
        } as unknown as Request,
        resD.res
      );
      assert.ok(resD.out.statusCode >= 500, `DB failure must return 5xx, got ${resD.out.statusCode}`);
      assert.strictEqual(resD.out.body?.isFoundingExplorer, undefined, 'Error response must not claim Founding status');
    } finally {
      (supabase as any).from = origFrom;
    }

    // Check ExplorerOnboarding.tsx removed yearsInDomain / startAsRising / PRO preview / fallback SEED
    const obText = fs.readFileSync(FRONTEND_ONBOARDING, 'utf8');
    assert.ok(!obText.includes('yearsInDomain'), 'ExplorerOnboarding.tsx must remove yearsInDomain');
    assert.ok(!obText.includes('startAsRising'), 'ExplorerOnboarding.tsx must remove startAsRising');
    assert.ok(!obText.includes("foundingPosition: 14"), 'ExplorerOnboarding.tsx must remove hardcoded founding fallback');
  });

  // Test 4 (Item 4): Local stores disabled unless NODE_ENV in (test|development) AND ALLOW_LOCAL_STORE=true
  await check('Item 4: ALLOW_LOCAL_STORE gates LocalV19Store and LocalHuddleStore; no PRO/MASTER demo explorers', async () => {
    const origNodeEnv = process.env.NODE_ENV;
    const origAllow = process.env.ALLOW_LOCAL_STORE;
    const origFrom = supabase.from.bind(supabase);
    (supabase as any).from = () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: null,
            error: { code: 'PGRST205', message: "Could not find the table 'public.explorer_profiles' in the schema cache" },
          }),
        }),
        order: () => ({
          limit: async () => ({
            data: null,
            error: { code: 'PGRST205', message: "Could not find the table 'public.sparks' in the schema cache" },
          }),
        }),
      }),
    });

    try {
      delete process.env.ALLOW_LOCAL_STORE;
      process.env.NODE_ENV = 'development';

      let cardErr: any = null;
      try {
        await ExplorerCardService.getHuddleCard('exp-test-002');
      } catch (e) {
        cardErr = e;
      }
      assert.ok(cardErr !== null, 'Without ALLOW_LOCAL_STORE=true, missing table must error instead of returning demo Explorer');

      const sparkRes = mockRes();
      await SparkController.listSparks({ query: {} } as unknown as Request, sparkRes.res);
      const demoSparks = (sparkRes.out.body?.sparks || []).filter((s: any) => s.id === 'spk-001');
      assert.strictEqual(demoSparks.length, 0, 'With ALLOW_LOCAL_STORE unset, no demo spk-001 may appear');
      assert.ok(sparkRes.out.statusCode >= 500 || (sparkRes.out.body?.sparks || []).length === 0);

      const localHuddleText = fs.readFileSync(path.join(SRC_ROOT, 'services', 'LocalHuddleStore.ts'), 'utf8');
      assert.ok(!localHuddleText.includes("'PRO'") && !localHuddleText.includes("'MASTER'") && !localHuddleText.includes("'ELITE'"),
        'LocalHuddleStore must not seed PRO/MASTER/ELITE demo Explorers');
    } finally {
      (supabase as any).from = origFrom;
      process.env.NODE_ENV = origNodeEnv;
      if (origAllow === undefined) delete process.env.ALLOW_LOCAL_STORE;
      else process.env.ALLOW_LOCAL_STORE = origAllow;
    }
  });

  // Test 5 (Item 5): Remove phantom columns and i.created_at age proxy
  await check('Item 5: Remove phantom columns and founder_account_created_at: i.created_at', () => {
    const ctrlText = fs.readFileSync(path.join(SRC_ROOT, 'controllers', 'ExplorerController.ts'), 'utf8');
    const jobText = fs.readFileSync(path.join(SRC_ROOT, 'jobs', 'PioneerGradeEvaluationJob.ts'), 'utf8');
    const svcText = fs.readFileSync(path.join(SRC_ROOT, 'services', 'PioneerGradeService.ts'), 'utf8');
    assert.ok(!ctrlText.includes('senior_fast_track_completed'), 'ExplorerController must remove senior_fast_track_completed');
    assert.ok(!ctrlText.includes('master_founder_interactions_count'), 'ExplorerController must remove master_founder_interactions_count');
    assert.ok(!svcText.includes('seniorFastTrackCompleted'), 'PioneerGradeService must remove seniorFastTrackCompleted');
    assert.ok(!svcText.includes('masterFounderInteractionsCount'), 'PioneerGradeService must remove masterFounderInteractionsCount');
    assert.ok(!jobText.includes('founder_account_created_at: i.created_at'), 'PioneerGradeEvaluationJob must stop using i.created_at as founder age');
  });

  // Test 6 (Item 6): Migration sets NEW default & records history
  await check('Item 6: Stage 1 SQL migration exists for NEW grade default & history backfill', () => {
    const files = fs.readdirSync(MIGRATIONS_DIR).sort();
    const match = files.find((f) => f.includes('new_grade'));
    assert.ok(match, 'Migration for NEW grade default must exist');
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, match!), 'utf8');
    assert.ok(sql.includes("DEFAULT 'NEW'"), 'Migration must set pioneer_grade DEFAULT NEW');
    assert.ok(sql.includes('pioneer_grade_history'), 'Migration must log old grades into pioneer_grade_history');
    assert.ok(sql.includes("SET pioneer_grade = 'NEW'") || sql.includes("pioneer_grade = 'NEW'"), 'Migration must reset existing Explorers to NEW');
  });

  const failed = results.filter((r) => !r.pass);
  console.log(`\nSTAGE1_SUMMARY: ${results.length - failed.length}/${results.length} passed (${failed.length} failed)`);
  if (failed.length > 0) process.exit(1);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
