/**
 * Real local Supabase Stage 1 verification (no mocks).
 * Tests:
 *   - Item 2 & 3: Migration 20261226000000 + 20261226010000 against NEW, SCOUT, SEED, PRO, SUSPENDED, DELETED;
 *     text||boolean ('true'/'false'), auto-created domain if empty, clean cleanup, idempotent 2nd migration run.
 *   - Item 4: Unique linkedin_profile_url index abort check on existing duplicates (inside transaction rollback, deletes nothing),
 *     sequential & concurrent (Promise.all) dual-user enrollment -> one succeeds, one returns 409.
 *   - Item 6: Signed-in normal authenticated user (anon key + user JWT, NOT service_role) cannot mutate
 *     pioneer_grade, linkedin_verified, role_status, fee_min_paise, fee_max_paise, or paid_huddles_enabled.
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { createClient } from '@supabase/supabase-js';
import { Request, Response } from 'express';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const MIGRATIONS_DIR = path.join(REPO_ROOT, 'supabase', 'migrations');

function getLocalSupabaseEnv(): { apiUrl: string; anonKey: string; serviceRoleKey: string } {
  if (
    process.env.LOCAL_SUPABASE_URL &&
    process.env.LOCAL_SUPABASE_ANON_KEY &&
    process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY
  ) {
    return {
      apiUrl: process.env.LOCAL_SUPABASE_URL,
      anonKey: process.env.LOCAL_SUPABASE_ANON_KEY,
      serviceRoleKey: process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY,
    };
  }
  const raw = execSync('npx --no-install supabase status -o env', {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const map: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
    if (m) map[m[1]] = m[2];
  }
  const apiUrl = map.API_URL || 'http://127.0.0.1:54321';
  const anonKey = map.ANON_KEY || map.PUBLISHABLE_KEY || '';
  const serviceRoleKey = map.SERVICE_ROLE_KEY || map.SECRET_KEY || '';
  if (!anonKey || !serviceRoleKey) {
    throw new Error('Could not parse ANON_KEY / SERVICE_ROLE_KEY from `supabase status -o env`');
  }
  return { apiUrl, anonKey, serviceRoleKey };
}

function findSupabaseDbContainer(): string {
  const names = execSync('docker ps --format "{{.Names}}"', { encoding: 'utf8' })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const dbContainer = names.find((n) => n.startsWith('supabase_db_'));
  if (!dbContainer) {
    throw new Error('No running supabase_db_* container found. Run `npx supabase start` in idea-lab-main.');
  }
  return dbContainer;
}

function runSqlInContainer(container: string, sql: string): string {
  return execSync(`docker exec -i ${container} psql -U postgres -d postgres -v ON_ERROR_STOP=1 -t -A`, {
    input: sql,
    encoding: 'utf8',
  }).trim();
}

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
  const env = getLocalSupabaseEnv();
  // Wire ai-service's singleton supabase client to LOCAL Supabase BEFORE importing controllers
  process.env.SUPABASE_URL = env.apiUrl;
  process.env.SUPABASE_SERVICE_ROLE_KEY = env.serviceRoleKey;
  process.env.NODE_ENV = 'test';
  process.env.ALLOW_LOCAL_STORE = 'false';

  const { ExplorerController } = await import('../controllers/ExplorerController');
  const container = findSupabaseDbContainer();
  const serviceClient = createClient(env.apiUrl, env.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const testDomainId = '99999999-1111-4000-8000-000000000099';
  const testUserIds = [
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000004',
    '10000000-0000-4000-8000-000000000005',
    '10000000-0000-4000-8000-000000000006',
    '10000000-0000-4000-8000-000000000007',
    '10000000-0000-4000-8000-000000000008',
  ];

  let createdTempDomain = false;
  let signedInAuthUserId: string | null = null;

  const cleanup = () => {
    try {
      const cleanupSql = `
        DELETE FROM pioneer_grade_history WHERE explorer_id IN (
          SELECT id FROM explorer_profiles WHERE user_id IN (${testUserIds.map((u) => `'${u}'`).join(',')}${signedInAuthUserId ? `,'${signedInAuthUserId}'` : ''})
        );
        DELETE FROM founding_explorer_registrations WHERE explorer_id IN (
          SELECT id FROM explorer_profiles WHERE user_id IN (${testUserIds.map((u) => `'${u}'`).join(',')}${signedInAuthUserId ? `,'${signedInAuthUserId}'` : ''})
        );
        DELETE FROM explorer_profiles WHERE user_id IN (${testUserIds.map((u) => `'${u}'`).join(',')}${signedInAuthUserId ? `,'${signedInAuthUserId}'` : ''});
        DELETE FROM auth.users WHERE id IN (${testUserIds.map((u) => `'${u}'`).join(',')}${signedInAuthUserId ? `,'${signedInAuthUserId}'` : ''});
        ${createdTempDomain ? `DELETE FROM domains WHERE id = '${testDomainId}';` : ''}
      `;
      runSqlInContainer(container, cleanupSql);
    } catch (e: any) {
      console.warn('Cleanup warning:', e?.message || e);
    }
  };

  try {
    // ── PART A: Item 2 & 3 — Migration test against NEW, SCOUT, SEED, PRO, SUSPENDED, DELETED ──
    const domCount = Number(runSqlInContainer(container, 'SELECT COUNT(*) FROM domains;'));
    if (domCount === 0) {
      runSqlInContainer(
        container,
        `INSERT INTO domains (id, name, slug, tier, active_sprint_founder_count, explorer_signup_open)
         VALUES ('${testDomainId}', 'Temp Test Domain', 'temp-test-domain', 'basic', 5, true)
         ON CONFLICT (id) DO NOTHING;`
      );
      createdTempDomain = true;
    }

    const seedSql = `
      DO $$
      DECLARE
        dom_id UUID;
        u1 UUID := '10000000-0000-4000-8000-000000000001';
        u2 UUID := '10000000-0000-4000-8000-000000000002';
        u3 UUID := '10000000-0000-4000-8000-000000000003';
        u4 UUID := '10000000-0000-4000-8000-000000000004';
        u5 UUID := '10000000-0000-4000-8000-000000000005';
        u6 UUID := '10000000-0000-4000-8000-000000000006';
      BEGIN
        SELECT id INTO dom_id FROM domains LIMIT 1;
        INSERT INTO auth.users (id, email) VALUES
          (u1, 'new@test.local'), (u2, 'scout@test.local'), (u3, 'seed@test.local'),
          (u4, 'pro@test.local'), (u5, 'susp@test.local'), (u6, 'del@test.local')
        ON CONFLICT (id) DO NOTHING;

        DELETE FROM pioneer_grade_history WHERE explorer_id IN (
          SELECT id FROM explorer_profiles WHERE user_id IN (u1,u2,u3,u4,u5,u6)
        );
        DELETE FROM explorer_profiles WHERE user_id IN (u1,u2,u3,u4,u5,u6);

        INSERT INTO explorer_profiles (user_id, username, display_name, domain_id, pioneer_grade, fee_min_paise, fee_max_paise, paid_huddles_enabled)
        VALUES
          (u1, 'test_new', 'New', dom_id, 'NEW', 0, 0, false),
          (u2, 'test_scout', 'Scout', dom_id, 'SCOUT', 0, 0, false),
          (u3, 'test_seed', 'Seed', dom_id, 'SEED', 19900, 39900, true),
          (u4, 'test_pro', 'Pro', dom_id, 'PRO', 49900, 99900, true),
          (u5, 'test_susp', 'Suspended', dom_id, 'SUSPENDED', 19900, 39900, true),
          (u6, 'test_del', 'Deleted', dom_id, 'DELETED', 19900, 39900, false);
      END $$;
    `;
    runSqlInContainer(container, seedSql);

    const stage1Sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '20261226000000_stage1_new_grade_default.sql'), 'utf8');
    const stage1bSql = fs.readFileSync(path.join(MIGRATIONS_DIR, '20261226010000_stage1_feedback_tags_and_no_baseline.sql'), 'utf8');
    runSqlInContainer(container, stage1Sql);
    runSqlInContainer(container, stage1bSql);

    const finalRows = runSqlInContainer(
      container,
      `SELECT username || '|' || pioneer_grade || '|' || fee_min_paise || '|' || fee_max_paise || '|' || paid_huddles_enabled
       FROM explorer_profiles
       WHERE username IN ('test_new','test_scout','test_seed','test_pro','test_susp','test_del')
       ORDER BY username;`
    )
      .split(/\r?\n/)
      .filter(Boolean);

    assert.deepStrictEqual(finalRows, [
      'test_del|DELETED|19900|39900|false',
      'test_new|NEW|0|0|false',
      'test_pro|NEW|0|0|false',
      'test_scout|NEW|0|0|false',
      'test_seed|NEW|0|0|false',
      'test_susp|SUSPENDED|19900|39900|true',
    ]);

    const historyRows = runSqlInContainer(
      container,
      `SELECT ep.username || '|' || pgh.from_grade || '|' || pgh.to_grade || '|' || pgh.reason
       FROM pioneer_grade_history pgh
       JOIN explorer_profiles ep ON ep.id = pgh.explorer_id
       WHERE ep.username IN ('test_new','test_scout','test_seed','test_pro','test_susp','test_del')
       ORDER BY ep.username;`
    )
      .split(/\r?\n/)
      .filter(Boolean);

    assert.deepStrictEqual(historyRows, [
      'test_pro|PRO|NEW|V3_STAGE1_NEW_DEFAULT',
      'test_scout|SCOUT|NEW|V3_STAGE1_NEW_DEFAULT',
      'test_seed|SEED|NEW|V3_STAGE1_NEW_DEFAULT',
    ]);
    console.log('[PASS] Local DB Part A: NEW/SCOUT/SEED/PRO/SUSPENDED/DELETED final grades, fees & history verified');

    // Run both Stage 1 migrations a SECOND time to prove idempotency
    runSqlInContainer(container, stage1Sql);
    runSqlInContainer(container, stage1bSql);
    const historyCountAfterRepeat = Number(
      runSqlInContainer(
        container,
        `SELECT COUNT(*) FROM pioneer_grade_history pgh
         JOIN explorer_profiles ep ON ep.id = pgh.explorer_id
         WHERE ep.username IN ('test_new','test_scout','test_seed','test_pro','test_susp','test_del');`
      )
    );
    assert.strictEqual(historyCountAfterRepeat, 3, 'Re-running Stage 1 migrations must not duplicate history rows');
    console.log('[PASS] Local DB Part B: Re-running Stage 1 migrations is idempotent');

    // ── PART C: Item 4 — One LinkedIn profile per Explorer + duplicate abort + concurrent race ──
    const uniqMigSql = fs.readFileSync(path.join(MIGRATIONS_DIR, '20261226020000_unique_linkedin_profile_url.sql'), 'utf8');
    runSqlInContainer(container, uniqMigSql);

    // Check duplicate guard aborts cleanly without deleting anything (inside rolled-back transaction)
    const dupCheckSql = `
      BEGIN;
      DROP INDEX IF EXISTS uq_explorer_profiles_linkedin_url;
      DO $$
      DECLARE
        dom_id UUID;
      BEGIN
        SELECT id INTO dom_id FROM domains LIMIT 1;
        INSERT INTO auth.users (id, email) VALUES
          ('10000000-0000-4000-8000-000000000007', 'dup1@test.local'),
          ('10000000-0000-4000-8000-000000000008', 'dup2@test.local')
        ON CONFLICT (id) DO NOTHING;
        INSERT INTO explorer_profiles (user_id, username, display_name, domain_id, linkedin_profile_url)
        VALUES
          ('10000000-0000-4000-8000-000000000007', 'dup_u1', 'Dup1', dom_id, 'https://www.linkedin.com/in/dup-person'),
          ('10000000-0000-4000-8000-000000000008', 'dup_u2', 'Dup2', dom_id, 'https://www.linkedin.com/in/DUP-PERSON');
      END $$;
      ${uniqMigSql.replace(/BEGIN;|COMMIT;/g, '')}
      ROLLBACK;
    `;
    let dupAborted = false;
    try {
      runSqlInContainer(container, dupCheckSql);
    } catch (e: any) {
      const msg = String(e?.stderr || e?.message || '');
      if (msg.includes('duplicate linkedin_profile_url')) dupAborted = true;
    }
    assert.strictEqual(dupAborted, true, 'Unique LinkedIn migration must abort clearly if duplicates already exist');

    // Real concurrent enrollment via ExplorerController against local DB
    runSqlInContainer(
      container,
      `INSERT INTO auth.users (id, email) VALUES
        ('10000000-0000-4000-8000-000000000007', 'race1@test.local'),
        ('10000000-0000-4000-8000-000000000008', 'race2@test.local')
       ON CONFLICT (id) DO NOTHING;`
    );
    const domainSlugRow = runSqlInContainer(container, 'SELECT slug FROM domains LIMIT 1;');

    const resA = mockRes();
    const resB = mockRes();
    await Promise.all([
      ExplorerController.enrollExplorer(
        {
          user: { id: '10000000-0000-4000-8000-000000000007' },
          body: { domainSlug: domainSlugRow, username: 'race_user_a', linkedinUrl: 'https://linkedin.com/in/Concurrent-User' },
        } as unknown as Request,
        resA.res
      ),
      ExplorerController.enrollExplorer(
        {
          user: { id: '10000000-0000-4000-8000-000000000008' },
          body: { domainSlug: domainSlugRow, username: 'race_user_b', linkedinUrl: 'https://www.linkedin.com/in/concurrent-user/' },
        } as unknown as Request,
        resB.res
      ),
    ]);
    const codes = [resA.out.statusCode, resB.out.statusCode].sort((a, b) => a - b);
    assert.deepStrictEqual(codes, [201, 409], `Concurrent same-LinkedIn enroll must yield [201, 409], got ${codes}`);
    console.log('[PASS] Local DB Part C: Unique LinkedIn duplicate abort + concurrent enroll [201, 409] verified');

    // ── PART D: Item 6 — Normal signed-in user (anon + JWT, NOT service_role) cannot edit trust fields ──
    const userEmail = `normal-explorer-${Date.now()}@test.local`;
    const userPassword = 'TestPassword!123';
    const createdUserRes = await serviceClient.auth.admin.createUser({
      email: userEmail,
      password: userPassword,
      email_confirm: true,
    });
    assert.ok(!createdUserRes.error && createdUserRes.data.user, `Failed creating auth user: ${createdUserRes.error?.message}`);
    signedInAuthUserId = createdUserRes.data.user.id;

    const rEnroll = mockRes();
    await ExplorerController.enrollExplorer(
      {
        user: { id: signedInAuthUserId },
        body: {
          domainSlug: domainSlugRow,
          username: `norm_exp_${Date.now().toString().slice(-6)}`,
          linkedinUrl: `https://linkedin.com/in/norm-user-${Date.now()}`,
        },
      } as unknown as Request,
      rEnroll.res
    );
    assert.strictEqual(rEnroll.out.statusCode, 201);

    // Sign in as normal user with ANON key (no service_role!)
    const anonClient = createClient(env.apiUrl, env.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const signInRes = await anonClient.auth.signInWithPassword({ email: userEmail, password: userPassword });
    assert.ok(!signInRes.error && signInRes.data.session, `Normal sign-in failed: ${signInRes.error?.message}`);

    const authedClient = createClient(env.apiUrl, env.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${signInRes.data.session.access_token}` } },
    });

    const forbiddenMutations: Array<Record<string, any>> = [
      { pioneer_grade: 'PRO' },
      { linkedin_verified: true },
      { role_status: 'VERIFIED' },
      { fee_min_paise: 50000 },
      { fee_max_paise: 100000 },
      { paid_huddles_enabled: true },
    ];
    for (const patch of forbiddenMutations) {
      const updRes = await authedClient
        .from('explorer_profiles')
        .update(patch)
        .eq('user_id', signedInAuthUserId);
      assert.ok(Boolean(updRes.error), `Normal signed-in user MUST be blocked from updating ${Object.keys(patch).join(',')}`);
    }

    // Allowed safe update (bio) works for the same normal signed-in user
    const safeUpd = await authedClient
      .from('explorer_profiles')
      .update({ bio: 'Legit explorer bio' })
      .eq('user_id', signedInAuthUserId);
    // Commit L FIX 1: Direct browser UPDATEs on explorer_profiles are intentionally revoked (writes go through backend API)
    assert.ok(safeUpd.error, 'Direct browser UPDATE on explorer_profiles must be refused');
    const { error: apiBioErr } = await serviceClient
      .from('explorer_profiles')
      .update({ bio: 'Legit explorer bio' })
      .eq('user_id', signedInAuthUserId);
    assert.strictEqual(apiBioErr, null, `Backend service role should update bio: ${apiBioErr?.message}`);

    const { data: verifiedRow } = await serviceClient
      .from('explorer_profiles')
      .select('pioneer_grade, linkedin_verified, role_status, fee_min_paise, fee_max_paise, paid_huddles_enabled, bio')
      .eq('user_id', signedInAuthUserId)
      .single();
    assert.strictEqual(verifiedRow?.pioneer_grade, 'NEW');
    assert.strictEqual(verifiedRow?.linkedin_verified, false);
    assert.strictEqual(verifiedRow?.role_status, 'NONE');
    assert.strictEqual(Number(verifiedRow?.fee_min_paise), 0);
    assert.strictEqual(Number(verifiedRow?.fee_max_paise), 0);
    assert.strictEqual(verifiedRow?.paid_huddles_enabled, false);
    assert.strictEqual(verifiedRow?.bio, 'Legit explorer bio');
    console.log('[PASS] Local DB Part D: Normal signed-in user blocked on all trust/grade/fee/verified columns');

    console.log('\nLOCAL_SUPABASE_STAGE1_ALL_PASSED');
  } finally {
    cleanup();
  }
}

run().catch((err) => {
  console.error('LOCAL_SUPABASE_STAGE1_MIGRATION_FAILED:', err?.message || err);
  process.exit(1);
});
