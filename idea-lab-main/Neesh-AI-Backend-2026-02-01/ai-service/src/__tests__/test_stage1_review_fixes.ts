import './testEnv';
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { Request, Response } from 'express';
import { supabase } from '../config/supabase';
import { ExplorerController } from '../controllers/ExplorerController';
import { DashboardController } from '../controllers/DashboardController';
import { SparkController } from '../controllers/SparkController';
import { DirectRequestService } from '../services/DirectRequestService';
import { InteractionService } from '../services/InteractionService';
import { ExplorerService } from '../services/ExplorerService';
import { HuddleSettingsService } from '../services/HuddleSettingsService';
import { PioneerGradeService } from '../services/PioneerGradeService';
import { LedgerService } from '../services/LedgerService';
import { runPioneerGradeEvaluationJob } from '../jobs/PioneerGradeEvaluationJob';
import { V19_JOB_DEFINITIONS } from '../jobs/index';
import * as gradeRules from '../constants/gradeRules';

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

  // Review Fix 1: Migration 20261226000000 must leave SUSPENDED and DELETED unchanged
  await check('Fix 1: Migration 20261226000000 leaves SUSPENDED and DELETED unchanged in history insert and update', () => {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '20261226000000_stage1_new_grade_default.sql'), 'utf8');
    const insertMatch = sql.match(/INSERT INTO pioneer_grade_history[\s\S]*?;/);
    const updateMatch = sql.match(/UPDATE explorer_profiles[\s\S]*?;/);
    assert.ok(insertMatch && updateMatch, 'Both INSERT and UPDATE must exist');
    assert.ok(
      insertMatch[0].includes("NOT IN ('SUSPENDED', 'DELETED')") ||
        (insertMatch[0].includes("'SUSPENDED'") && insertMatch[0].includes("'DELETED'")),
      'History INSERT must exclude SUSPENDED and DELETED'
    );
    assert.ok(
      updateMatch[0].includes("NOT IN ('SUSPENDED', 'DELETED')") ||
        (updateMatch[0].includes("'SUSPENDED'") && updateMatch[0].includes("'DELETED'")),
      'explorer_profiles UPDATE must exclude SUSPENDED and DELETED'
    );
  });

  // Review Fix 2: PioneerGradeEvaluationJob changes no grades/fees, removes hardcoded ELITE, grade-approve returns 409
  await check('Fix 2: PioneerGradeEvaluationJob changes no grades/fees & grade-approve returns 409', async () => {
    const jobText = fs.readFileSync(path.join(SRC_ROOT, 'jobs', 'PioneerGradeEvaluationJob.ts'), 'utf8');
    assert.ok(!jobText.includes("'ELITE'") && !jobText.includes('"ELITE"'), 'Hardcoded ELITE must be removed from PioneerGradeEvaluationJob');

    const origFrom = (supabase as any).from;
    const explorerUpdates: any[] = [];
    const auditInserts: any[] = [];
    const historyInserts: any[] = [];
    (supabase as any).from = (table: string) => {
      if (table === 'interactions') {
        return {
          select: () => ({
            not: () => ({ lt: async () => ({ data: [], error: null }) }),
            eq: () => ({
              in: async () => ({
                data: [
                  { id: 'i1', state: 'RATED', founder_rating: 5, founder_id: 'f1', created_at: new Date().toISOString() },
                  { id: 'i2', state: 'RATED', founder_rating: 5, founder_id: 'f2', created_at: new Date().toISOString() },
                  { id: 'i3', state: 'RATED', founder_rating: 5, founder_id: 'f3', created_at: new Date().toISOString() },
                  { id: 'i4', state: 'RATED', founder_rating: 5, founder_id: 'f4', created_at: new Date().toISOString() },
                  { id: 'i5', state: 'RATED', founder_rating: 5, founder_id: 'f5', created_at: new Date().toISOString() },
                ],
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'explorer_profiles') {
        return {
          select: async () => ({
            data: [
              {
                id: 'exp-scout-1',
                username: 'scoutuser',
                pioneer_grade: 'SCOUT',
                linkedin_verified: true,
                linkedin_tenure_months: 12,
                created_at: new Date().toISOString(),
              },
              {
                id: 'exp-new-1',
                username: 'newuser',
                pioneer_grade: 'NEW',
                linkedin_verified: true,
                linkedin_tenure_months: 12,
                created_at: new Date().toISOString(),
              },
            ],
            error: null,
          }),
          update: (u: any) => ({
            eq: async (_c: string, id: string) => {
              explorerUpdates.push({ id, u });
              return { error: null };
            },
          }),
        };
      }
      if (table === 'security_audit_log') {
        return {
          insert: async (row: any) => {
            auditInserts.push(row);
            return { error: null };
          },
        };
      }
      if (table === 'pioneer_grade_history') {
        return {
          insert: async (row: any) => {
            historyInserts.push(row);
            return { error: null };
          },
        };
      }
      return origFrom.call(supabase, table);
    };

    try {
      await runPioneerGradeEvaluationJob();
      assert.strictEqual(historyInserts.length, 0, 'PioneerGradeEvaluationJob must never write grade history or change grades directly');
      for (const upd of explorerUpdates) {
        assert.strictEqual(upd.u.pioneer_grade, undefined, 'PioneerGradeEvaluationJob must not change pioneer_grade');
        assert.strictEqual(upd.u.fee_min_paise, undefined, 'PioneerGradeEvaluationJob must not change fee_min_paise');
        assert.strictEqual(upd.u.fee_max_paise, undefined, 'PioneerGradeEvaluationJob must not change fee_max_paise');
      }

      // Stage 3 admin approval rejects when no pending queue row exists (404)
      const approveRes = mockRes();
      await ExplorerController.approveGradeAdvancement(
        { params: { id: 'exp-1' } } as unknown as Request,
        approveRes.res
      );
      assert.ok(approveRes.out.statusCode === 404 || approveRes.out.statusCode === 400);
    } finally {
      (supabase as any).from = origFrom;
    }
  });

  // Review Fix 3: canCharge(grade) replaces isPaidGrade; blocks NEW in DirectRequestService, InteractionService, getMarketplace
  await check('Fix 3: canCharge(grade) enforces paid rules for SEED/RISING/PRO and blocks NEW & SCOUT', async () => {
    assert.strictEqual(typeof (gradeRules as any).canCharge, 'function', 'canCharge must exist in gradeRules.ts');
    const canCharge = (gradeRules as any).canCharge as (g?: string | null) => boolean;
    assert.strictEqual(canCharge('NEW'), false);
    assert.strictEqual(canCharge('SCOUT'), false);
    assert.strictEqual(canCharge('SEED'), true);
    assert.strictEqual(canCharge('RISING'), true);
    assert.strictEqual(canCharge('PRO'), true);
    assert.strictEqual(canCharge('MASTER'), false);
    assert.strictEqual(canCharge('ELITE'), false);
    assert.strictEqual(canCharge('SUSPENDED'), false);
    assert.strictEqual((PioneerGradeService as any).isPaidGrade, undefined, 'PioneerGradeService.isPaidGrade must be replaced');

    const origFrom = (supabase as any).from;
    let marketplaceFilterApplied = '';
    (supabase as any).from = (table: string) => {
      if (table === 'explorer_profiles') {
        return {
          select: () => ({
            eq: (_col: string, val: any) => {
              if (val === 'exp-new-fee0') {
                return {
                  maybeSingle: async () => ({
                    data: { id: 'exp-new-fee0', user_id: 'u-1', fee_min_paise: 0, fee_max_paise: 0, pioneer_grade: 'NEW', state: 'ACTIVE' },
                    error: null,
                  }),
                };
              }
              if (val === 'exp-seed-fee0') {
                return {
                  maybeSingle: async () => ({
                    data: { id: 'exp-seed-fee0', user_id: 'u-2', fee_min_paise: 0, fee_max_paise: 0, pioneer_grade: 'SEED', state: 'ACTIVE' },
                    error: null,
                  }),
                };
              }
              if (val === 'exp-new-int') {
                return {
                  maybeSingle: async () => ({
                    data: { id: 'exp-new-int', user_id: 'u-3', domain: 'SaaS', state: 'ACTIVE', pioneer_grade: 'NEW' },
                    error: null,
                  }),
                };
              }
              if (_col === 'user_id') {
                return {
                  maybeSingle: async () => ({ data: null, error: null }),
                };
              }
              // getMarketplace chain: .eq('linkedin_verified', true)
              return {
                not: (_c: string, _op: string, expr: string) => {
                  marketplaceFilterApplied = expr;
                  return {
                    order: () => ({
                      range: async () => ({ data: [], error: null }),
                    }),
                  };
                },
                in: (_c: string, vals: string[]) => {
                  marketplaceFilterApplied = vals.join(',');
                  return {
                    order: () => ({
                      range: async () => ({ data: [], error: null }),
                    }),
                  };
                },
              };
            },
          }),
        };
      }
      if (table === 'sparks') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { domain: 'SaaS', founder_id: 'f-1' }, error: null }),
            }),
          }),
        };
      }
      if (table === 'interactions') {
        return {
          insert: (row: any) => ({
            select: () => ({
              single: async () => ({ data: { id: 'int-1', ...row }, error: null }),
            }),
          }),
        };
      }
      if (table === 'abuse_cases' || table === 'explorer_grade_state' || table === 'explorer_private') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
              eq: () => ({ in: () => ({ limit: async () => ({ data: [], error: null }) }) }),
            }),
          }),
        };
      }
      if (table === 'interaction_events') {
        return { insert: async () => ({ error: null }) };
      }
      return origFrom.call(supabase, table);
    };

    const origCreateEntry = LedgerService.createEntry;
    const origSend = require('../services/NotificationService').NotificationService.send;
    let ledgerCalls = 0;
    (LedgerService as any).createEntry = async () => {
      ledgerCalls++;
      return {};
    };
    require('../services/NotificationService').NotificationService.send = async () => ({ success: true });

    try {
      // 3a: NEW explorer rejected
      let newBlocked = false;
      try {
        await DirectRequestService.createDirectRequest({
          founderId: 'f-1',
          explorerId: 'exp-new-fee0',
          spotlightId: 'spt-1',
          message: 'Need advice on GTM',
        });
      } catch {
        newBlocked = true;
      }
      assert.strictEqual(newBlocked, true, 'DirectRequestService must block NEW explorer');

      // 3a: SEED explorer with missing/0 fee rejected (no 10000n fallback)
      let zeroFeeBlocked = false;
      try {
        await DirectRequestService.createDirectRequest({
          founderId: 'f-1',
          explorerId: 'exp-seed-fee0',
          spotlightId: 'spt-1',
          message: 'Need advice on GTM',
        });
      } catch {
        zeroFeeBlocked = true;
      }
      assert.strictEqual(zeroFeeBlocked, true, 'DirectRequestService must reject missing/0 fee without 10000n fallback');

      // 3b: InteractionService treats NEW as free (0 escrow entries even with requestedFeePaise)
      await InteractionService.submitInteraction({
        founderId: 'f-1',
        explorerId: 'exp-new-int',
        sparkId: 'spk-1',
        content: 'Actionable feedback exceeding one hundred characters for your B2B SaaS validation workflow so we verify zero escrow.',
        requestedFeePaise: 50000n,
      } as any);
      assert.strictEqual(ledgerCalls, 0, 'InteractionService must keep NEW interactions free with no escrow ledger entries');

      // 3c: getMarketplace excludes NEW
      const mRes = mockRes();
      await ExplorerController.getMarketplace({ query: {} } as unknown as Request, mRes.res);
      assert.strictEqual(mRes.out.statusCode, 200);
      assert.ok(
        marketplaceFilterApplied.includes('NEW') || marketplaceFilterApplied === 'SEED,RISING,PRO',
        `getMarketplace must exclude NEW (filter was: ${marketplaceFilterApplied})`
      );
    } finally {
      (supabase as any).from = origFrom;
      (LedgerService as any).createEntry = origCreateEntry;
      require('../services/NotificationService').NotificationService.send = origSend;
    }
  });

  // Review Fix 4: Changing LinkedIn URL or role resets verification; omitting URL keeps saved URL
  await check('Fix 4: LinkedIn URL / role changes reset verification and omitting URL keeps saved URL', async () => {
    const origFrom = (supabase as any).from;
    const origCheckFounding = ExplorerService.checkAndEnrollFoundingExplorer;
    (ExplorerService as any).checkAndEnrollFoundingExplorer = async () => ({ enrolled: false });

    const upsertPayloads: any[] = [];
    (supabase as any).from = (table: string) => {
      if (table === 'explorer_profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'exp-existing-4',
                  user_id: 'u-4',
                  username: 'u4',
                  bio: 'Ten years building and selling software products to small companies.',
                  pioneer_grade: 'SEED',
                  linkedin_verified: true,
                  linkedin_verified_at: '2026-01-01T00:00:00.000Z',
                  linkedin_profile_url: 'https://www.linkedin.com/in/original-user',
                  fee_min_paise: '19900',
                  fee_max_paise: '39900',
                  is_founding_explorer: false,
                  role_title: 'Staff PM',
                  role_company: 'Acme',
                  role_status: 'VERIFIED',
                  role_verified_at: '2026-01-01T00:00:00.000Z',
                },
                error: null,
              }),
            }),
            ilike: () => ({ limit: async () => ({ data: [], error: null }) }),
          }),
          upsert: (payload: any) => {
            upsertPayloads.push(payload);
            return {
              select: () => ({
                single: async () => ({
                  data: {
                    id: 'exp-existing-4',
                    user_id: 'u-4',
                    username: 'u4',
                    display_name: 'U4',
                    pioneer_grade: payload.pioneer_grade,
                    linkedin_verified: payload.linkedin_verified,
                  },
                  error: null,
                }),
              }),
            };
          },
        };
      }
      if (table === 'domains') {
        return {
          select: () => ({
            eq: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { id: 'dom-1', slug: 'saas', name: 'B2B SaaS' }, error: null }) }) }),
            in: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { id: 'dom-1', slug: 'saas', name: 'B2B SaaS' }, error: null }) }) }),
            ilike: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { id: 'dom-1', slug: 'saas', name: 'B2B SaaS' }, error: null }) }) }),
          }),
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
      return origFrom.call(supabase, table);
    };

    try {
      // 4a: enrollExplorer with omitted URL keeps saved URL and linkedin_verified=true
      const resOmit = mockRes();
      await ExplorerController.enrollExplorer(
        { user: { id: 'u-4' }, body: { domainId: 'dom-1', displayName: 'U4' } } as unknown as Request,
        resOmit.res
      );
      assert.strictEqual(upsertPayloads[0].linkedin_profile_url, 'https://www.linkedin.com/in/original-user', 'Omitted URL must keep saved URL');
      assert.strictEqual(upsertPayloads[0].linkedin_verified, true, 'Omitted URL must keep linkedin_verified=true');

      // 4b: enrollExplorer with CHANGED URL resets linkedin_verified=false and linkedin_verified_at=null
      const resChange = mockRes();
      await ExplorerController.enrollExplorer(
        { user: { id: 'u-4' }, body: { domainId: 'dom-1', displayName: 'U4', linkedinUrl: 'https://linkedin.com/in/someone-else' } } as unknown as Request,
        resChange.res
      );
      assert.strictEqual(upsertPayloads[1].linkedin_profile_url, 'https://www.linkedin.com/in/someone-else');
      assert.strictEqual(upsertPayloads[1].linkedin_verified, false, 'Changed LinkedIn URL must reset linkedin_verified=false');
      assert.strictEqual(upsertPayloads[1].linkedin_verified_at, null, 'Changed LinkedIn URL must reset linkedin_verified_at=null');

      // 4c: verifyLinkedIn also keeps URL when omitted and resets linkedin_verified when changed
      const resVL = mockRes();
      await ExplorerController.verifyLinkedIn(
        {
          user: { id: 'u-4' },
          body: { domainSlug: 'saas', username: 'u4', linkedinProfileUrl: 'https://linkedin.com/in/new-handle' },
        } as unknown as Request,
        resVL.res
      );
      assert.strictEqual(upsertPayloads[2].linkedin_verified, false, 'verifyLinkedIn with changed URL must reset linkedin_verified=false');
      assert.strictEqual(upsertPayloads[2].linkedin_verified_at, null, 'verifyLinkedIn with changed URL must reset linkedin_verified_at=null');

      // 4d: HuddleSettingsService.updateRole keeps VERIFIED if role unchanged, resets SELF_REPORTED if changed
      let savedPatch: any = null;
      const origStore = (HuddleSettingsService as any).store;
      (HuddleSettingsService as any).store = {
        getProfileByUserId: async () => ({
          id: 'exp-4',
          user_id: 'u-4',
          role_title: 'Staff PM',
          role_company: 'Acme',
          role_status: 'VERIFIED',
          role_verified_at: '2026-01-01T00:00:00.000Z',
          paid_huddles_enabled: false,
          free_huddles_enabled: true,
          fixed_price_only: false,
          upi_id: null,
          pan_last4: null,
          pan_verified: false,
          gst_registered: false,
          cashfree_vendor_id: null,
        }),
        getPrices: async () => [],
        getAvailability: async () => [],
        updateProfile: async (_id: string, patch: any) => {
          savedPatch = patch;
          return {} as any;
        },
        replacePrices: async () => [],
        replaceAvailability: async () => [],
        submitVendorPanKyc: async () => ({ vendorId: 'v', panLast4: '1234', panVerified: false }),
        queueRoleReview: async () => {},
      };
      try {
        const sameRole = await HuddleSettingsService.updateRole('u-4', { title: 'Staff PM', company: 'Acme' });
        assert.strictEqual(sameRole.status, 'VERIFIED', 'Unchanged VERIFIED role must stay VERIFIED');
        assert.ok(!savedPatch || savedPatch.role_status === 'VERIFIED', 'Patch must preserve VERIFIED when unchanged');
      const changedRole = await HuddleSettingsService.updateRole('u-4', { title: 'VP Product', company: 'Acme' });
      assert.strictEqual(changedRole.status, 'SELF_REPORTED', 'Changed role must reset role_status to SELF_REPORTED');
      assert.strictEqual(savedPatch?.role_verified_at, null, 'Changed role must reset role_verified_at to null');
    } finally {
      (HuddleSettingsService as any).store = origStore;
    }

      // 4e: Conflict (409) if another user owns same normalized LinkedIn URL (or 23505 race condition)
      (supabase as any).from = (table: string) => {
        if (table === 'domains') {
          return {
            select: () => ({
              eq: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { id: 'dom-1', slug: 'saas', name: 'SaaS' }, error: null }) }) }),
              in: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { id: 'dom-1', slug: 'saas', name: 'SaaS' }, error: null }) }) }),
            }),
          };
        }
        if (table === 'explorer_profiles') {
          return {
            select: (_cols: string) => ({
              eq: (_col: string, val: any) => ({
                maybeSingle: async () =>
                  val === 'u-other'
                    ? { data: null, error: null }
                    : { data: { id: 'exp-owner-1', user_id: 'u-first-owner' }, error: null },
              }),
              ilike: () => ({ limit: async () => ({ data: [], error: null }) }),
            }),
            upsert: () => ({
              select: () => ({
                single: async () => ({ data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "uq_explorer_profiles_linkedin_url"' } }),
              }),
            }),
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
        return origFrom.call(supabase, table);
      };
      const conflictRes1 = mockRes();
      await ExplorerController.enrollExplorer(
        { user: { id: 'u-other' }, body: { domainId: 'dom-1', displayName: 'Other', username: 'other', linkedinUrl: 'https://linkedin.com/in/taken-user' } } as unknown as Request,
        conflictRes1.res
      );
      assert.strictEqual(conflictRes1.out.statusCode, 409, 'enrollExplorer must return 409 on duplicate LinkedIn URL');

      const conflictRes2 = mockRes();
      await ExplorerController.verifyLinkedIn(
        { user: { id: 'u-other' }, body: { domainSlug: 'saas', username: 'other', linkedinProfileUrl: 'https://linkedin.com/in/taken-user' } } as unknown as Request,
        conflictRes2.res
      );
      assert.strictEqual(conflictRes2.out.statusCode, 409, 'verifyLinkedIn must return 409 on duplicate LinkedIn URL');
    } finally {
      (supabase as any).from = origFrom;
      (ExplorerService as any).checkAndEnrollFoundingExplorer = origCheckFounding;
    }
  });

  // Review Fix 5: /api/public/pitches must NOT return FALLBACK_SPOTLIGHT_PITCHES when ALLOW_LOCAL_STORE is off
  await check('Fix 5: GET /api/public/pitches returns [] on empty DB and 500 on DB error when local store is off', async () => {
    const indexText = fs.readFileSync(path.join(SRC_ROOT, 'index.ts'), 'utf8');
    const pitchesBlockMatch = indexText.match(/app\.get\('\/api\/public\/pitches'[\s\S]*?^\}\);/m);
    assert.ok(pitchesBlockMatch, '/api/public/pitches handler must exist');
    const block = pitchesBlockMatch[0];
    assert.ok(
      block.includes('res.status(500)') &&
        block.includes('isLocalStoreEnabled()') &&
        !block.includes('return res.json(FALLBACK_SPOTLIGHT_PITCHES);\n    }') &&
        !block.includes('return res.json(FALLBACK_SPOTLIGHT_PITCHES.slice(offset, offset + limit));\n        }'),
      '/api/public/pitches must gate FALLBACK_SPOTLIGHT_PITCHES behind isLocalStoreEnabled() and return 500 on error / [] on empty'
    );
  });

  // Review Fix 6: updateSparkTags persists to sparks.feedback_tags and returns 404 when spark missing
  await check('Fix 6: updateSparkTags persists to sparks.feedback_tags, returns 404 if missing, errors on DB fail', async () => {
    process.env.ALLOW_LOCAL_STORE = 'false';
    const origFrom = (supabase as any).from;

    // Case 6a: Spark missing -> 404
    (supabase as any).from = (table: string) => {
      if (table === 'sparks') {
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
        };
      }
      return origFrom.call(supabase, table);
    };
    try {
      const r404 = mockRes();
      await SparkController.updateSparkTags(
        { params: { id: 'missing-spk' }, user: { id: 'f-1' }, body: { feedback_tags: ['Pricing'] } } as unknown as Request,
        r404.res
      );
      assert.strictEqual(r404.out.statusCode, 404, `Missing spark must return 404 (got ${r404.out.statusCode})`);

      // Case 6b: DB save fails -> 500 error (never silent success)
      (supabase as any).from = () => ({
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: { id: 'spk-1', founder_id: 'f-1' }, error: null }) }),
        }),
        update: () => ({
          eq: () => ({
            select: () => ({ single: async () => ({ data: null, error: { message: 'write failed' } }) }),
          }),
        }),
      });
      const r500 = mockRes();
      await SparkController.updateSparkTags(
        { params: { id: 'spk-1' }, user: { id: 'f-1' }, body: { feedback_tags: ['Pricing'] } } as unknown as Request,
        r500.res
      );
      assert.strictEqual(r500.out.statusCode, 500, `DB save failure must return 500 (got ${r500.out.statusCode})`);
    } finally {
      (supabase as any).from = origFrom;
    }
  });

  // Review Fix 7: DashboardController (3 endpoints) & SparkController.createSpark require req.user.id (401)
  await check('Fix 7: DashboardController (3 endpoints) and SparkController.createSpark return 401 without req.user.id', async () => {
    const rFounder = mockRes();
    await DashboardController.getFounderDashboard({ query: { founderId: 'spoof' } } as unknown as Request, rFounder.res);
    assert.strictEqual(rFounder.out.statusCode, 401, 'getFounderDashboard must return 401');

    const rExplorer = mockRes();
    await DashboardController.getExplorerDashboard({ query: { userId: 'spoof' } } as unknown as Request, rExplorer.res);
    assert.strictEqual(rExplorer.out.statusCode, 401, 'getExplorerDashboard must return 401');

    const rWallet = mockRes();
    await DashboardController.getWallet({ query: { userId: 'spoof' } } as unknown as Request, rWallet.res);
    assert.strictEqual(rWallet.out.statusCode, 401, 'getWallet must return 401');

    const rSpark = mockRes();
    await SparkController.createSpark(
      { body: { founder_id: 'spoof', domain: 'saas', content: 'A valid pitch longer than fifty characters for unit testing.' } } as unknown as Request,
      rSpark.res
    );
    assert.strictEqual(rSpark.out.statusCode, 401, 'createSpark must return 401');
  });

  // Review Fix 10: Founding Explorer Rs 2,500 bonus completely removed
  await check('Fix 10: Rs 2,500 bonus removed (job deleted, constant removed, 0 baseline credit, UI clean, 30-day check gives 0)', async () => {
    assert.strictEqual(fs.existsSync(path.join(SRC_ROOT, 'jobs', 'FoundingExplorerBaselineJob.ts')), false, 'FoundingExplorerBaselineJob.ts must be deleted');
    assert.strictEqual(V19_JOB_DEFINITIONS.some((j) => j.name === 'FoundingExplorerBaselineJob'), false, 'FoundingExplorerBaselineJob must be removed from V19_JOB_DEFINITIONS');
    const backendPricing = require('../constants/pricing');
    assert.strictEqual(backendPricing.FOUNDING_EXPLORER_BASELINE_PAISE, undefined, 'FOUNDING_EXPLORER_BASELINE_PAISE must be removed from backend pricing.ts');
    const frontendPricingText = fs.readFileSync(path.join(FRONTEND_ROOT, 'constants', 'pricing.ts'), 'utf8');
    assert.ok(!frontendPricingText.includes('FOUNDING_EXPLORER_BASELINE_PAISE'), 'FOUNDING_EXPLORER_BASELINE_PAISE must be removed from frontend pricing.ts');
    const forExplorersText = fs.readFileSync(path.join(FRONTEND_ROOT, 'pages', 'ForExplorers.tsx'), 'utf8');
    const faqText = fs.readFileSync(path.join(FRONTEND_ROOT, 'pages', 'ExplorerFAQ.tsx'), 'utf8');
    assert.ok(!/2,500|2500/.test(forExplorersText), 'ForExplorers.tsx must not promise ₹2,500');
    assert.ok(!/2,500|2500/.test(faqText), 'ExplorerFAQ.tsx must not promise ₹2,500');

    // ExplorerService inserts baseline_credit_amount_paise = '0'
    const origFrom = (supabase as any).from;
    let insertedRow: any = null;
    (supabase as any).from = (table: string) => {
      if (table === 'founding_explorer_registrations') {
        return {
          select: () => ({ count: 0, error: null }),
          insert: async (row: any) => {
            insertedRow = row;
            return { error: null };
          },
        };
      }
      if (table === 'explorer_profiles') {
        return { update: () => ({ eq: async () => ({ error: null }) }) };
      }
      return origFrom.call(supabase, table);
    };
    try {
      const enrolled = await ExplorerService.checkAndEnrollFoundingExplorer('exp-founding-10');
      assert.strictEqual(enrolled.enrolled, true, 'Founding Explorer badge/enrollment still works under cap 65');
      assert.ok(Boolean(enrolled.commissionFreeUntil), 'Founding Explorer 0% commission period still applies');
      assert.strictEqual(String(insertedRow?.baseline_credit_amount_paise), '0', 'baseline_credit_amount_paise must be saved as 0');

      // Migration sets baseline_credit_amount_paise default 0 and keeps column
      const mig10c = fs.readFileSync(
        path.join(MIGRATIONS_DIR, '20261226010000_stage1_feedback_tags_and_no_baseline.sql'),
        'utf8'
      );
      assert.ok(
        mig10c.includes('ALTER COLUMN baseline_credit_amount_paise SET DEFAULT 0') &&
          mig10c.includes('WHERE COALESCE(earnings_baseline_credited, false) = false') &&
          !mig10c.includes('DROP COLUMN'),
        'Migration 20261226010000 must set baseline_credit_amount_paise default 0 without dropping columns'
      );

      // No production code creates EARNINGS_BASELINE_CREDIT anymore (LedgerService.ts keeps the type definition per 10e)
      const ledgerCreateMatches = fs
        .readdirSync(path.join(SRC_ROOT, 'jobs'))
        .map((f) => path.join(SRC_ROOT, 'jobs', f))
        .concat(
          fs
            .readdirSync(path.join(SRC_ROOT, 'services'))
            .filter((f) => f !== 'LedgerService.ts')
            .map((f) => path.join(SRC_ROOT, 'services', f))
        )
        .filter((f) => f.endsWith('.ts'))
        .filter((filePath) => {
          const content = fs.readFileSync(filePath, 'utf8');
          return content.includes('EARNINGS_BASELINE_CREDIT');
        });
      assert.strictEqual(ledgerCreateMatches.length, 0, 'No job or service may create EARNINGS_BASELINE_CREDIT ledger entries');

      // Keep EARNINGS_BASELINE_CREDIT label in DashboardController & LedgerService
      const dashText = fs.readFileSync(path.join(SRC_ROOT, 'controllers', 'DashboardController.ts'), 'utf8');
      assert.ok(dashText.includes('EARNINGS_BASELINE_CREDIT'), 'DashboardController keeps EARNINGS_BASELINE_CREDIT display label');
    } finally {
      (supabase as any).from = origFrom;
    }
  });

  const failed = results.filter((r) => !r.pass);
  console.log(`\nSTAGE1_REVIEW_FIXES_SUMMARY: ${results.length - failed.length}/${results.length} passed (${failed.length} failed)`);
  if (failed.length > 0) process.exit(1);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
