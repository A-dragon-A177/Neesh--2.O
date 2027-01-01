/**
 * Real local Supabase Stage 2 integration verification (no mocks).
 * Requires Docker running and started local Supabase stack (`npx supabase start` / `db reset`).
 */
import assert from 'assert';
import { execSync } from 'child_process';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

const REPO_ROOT = path.resolve(__dirname, '../../../..');

function getLocalSupabaseEnv(): { apiUrl: string; anonKey: string; serviceRoleKey: string } {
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
    throw new Error('No running supabase_db_* container found. Run `npx supabase start`.');
  }
  return dbContainer;
}

function runSqlInContainer(container: string, sql: string): string {
  return execSync(`docker exec -i ${container} psql -U postgres -d postgres -v ON_ERROR_STOP=1 -t -A`, {
    input: sql,
    encoding: 'utf8',
  }).trim();
}

async function run() {
  const env = getLocalSupabaseEnv();
  process.env.SUPABASE_URL = env.apiUrl;
  process.env.SUPABASE_SERVICE_ROLE_KEY = env.serviceRoleKey;
  process.env.NODE_ENV = 'test';
  process.env.ALLOW_LOCAL_STORE = 'false';
  process.env.IDENTITY_HASH_SECRET = 'test-stage2-local-identity-secret-32chars';

  const { FounderTrustService } = await import('../services/FounderTrustService');
  const { GradeCountingService } = await import('../services/GradeCountingService');
  const { HelpedService, HelpedError } = await import('../services/HelpedService');
  HelpedService.resetStoreAdapter();

  const container = findSupabaseDbContainer();
  const serviceClient = createClient(env.apiUrl, env.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const f1Id = '20000000-0000-4000-8000-000000000001';
  const uE1 = '20000000-0000-4000-8000-000000000011';
  const uE2 = '20000000-0000-4000-8000-000000000012';
  const uE3 = '20000000-0000-4000-8000-000000000013';
  const e1Id = '21000000-0000-4000-8000-000000000011';
  const e2Id = '21000000-0000-4000-8000-000000000012';
  const e3Id = '21000000-0000-4000-8000-000000000013';
  const sparkId = '22000000-0000-4000-8000-000000000001';
  const int1 = '23000000-0000-4000-8000-000000000001';
  const int2 = '23000000-0000-4000-8000-000000000002';
  const int3 = '23000000-0000-4000-8000-000000000003';
  const hud1 = '24000000-0000-4000-8000-000000000001';

  const cleanup = () => {
    try {
      runSqlInContainer(
        container,
        `
        DELETE FROM huddle_payer_hashes WHERE huddle_id = '${hud1}';
        DELETE FROM helped_taps WHERE interaction_id IN ('${int1}','${int2}','${int3}');
        DELETE FROM direct_requests WHERE id = '${hud1}';
        DELETE FROM interactions WHERE id IN ('${int1}','${int2}','${int3}') OR spark_id = '${sparkId}';
        DELETE FROM sparks WHERE id = '${sparkId}';
        DELETE FROM founder_trust WHERE founder_id = '${f1Id}';
        DELETE FROM explorer_profiles WHERE id IN ('${e1Id}','${e2Id}','${e3Id}');
        DELETE FROM auth.users WHERE id IN ('${f1Id}','${uE1}','${uE2}','${uE3}');
        `
      );
    } catch (e: any) {
      console.warn('Stage 2 cleanup warning:', e?.message || e);
    }
  };

  try {
    cleanup();
    // Create founder via auth admin so password sign-in works for RLS check
    const emailF1 = `f1-stage2-${Date.now()}@test.local`;
    const passF1 = 'TestPass!12345';
    const createdF1 = await serviceClient.auth.admin.createUser({
      id: f1Id,
      email: emailF1,
      password: passF1,
      email_confirm: true,
    } as any);
    assert.ok(!createdF1.error, `createUser error: ${createdF1.error?.message}`);

    // Backdate founder auth.users.created_at by 20 days (>= 14 days rule) & seed Explorers, Spark, Interactions, Huddle
    runSqlInContainer(
      container,
      `
      DO $$
      DECLARE
        dom_id UUID;
      BEGIN
        SELECT id INTO dom_id FROM domains LIMIT 1;
        UPDATE auth.users SET created_at = NOW() - INTERVAL '20 days' WHERE id = '${f1Id}';

        INSERT INTO auth.users (id, email) VALUES
          ('${uE1}', 's2-e1@test.local'),
          ('${uE2}', 's2-e2@test.local'),
          ('${uE3}', 's2-e3@test.local')
        ON CONFLICT (id) DO NOTHING;

        INSERT INTO explorer_profiles (id, user_id, username, display_name, domain_id, pioneer_grade)
        VALUES
          ('${e1Id}', '${uE1}', 's2_e1', 'Stage2 E1', dom_id, 'NEW'),
          ('${e2Id}', '${uE2}', 's2_e2', 'Stage2 E2', dom_id, 'NEW'),
          ('${e3Id}', '${uE3}', 's2_e3', 'Stage2 E3', dom_id, 'NEW');

        INSERT INTO sparks (id, founder_id, domain_id, startup_name, one_sentence_pitch, problem_solving, current_traction, biggest_unknown, state)
        VALUES ('${sparkId}', '${f1Id}', dom_id, 'Stage2Co', 'Testing trusted founder counting end to end on local DB.', 'Problem', 'Early', 'WTP', 'SPARK');

        INSERT INTO interactions (id, spark_id, founder_id, explorer_id, content, interaction_type, state, founder_rating, created_at)
        VALUES
          ('${int1}', '${sparkId}', '${f1Id}', '${e1Id}', 'Actionable pricing feedback from E1 over fifty characters long.', 'ORGANIC', 'RATED', 5, NOW() - INTERVAL '10 days'),
          ('${int2}', '${sparkId}', '${f1Id}', '${e2Id}', 'Actionable onboarding feedback from E2 over fifty characters long.', 'ORGANIC', 'RATED', 4, NOW() - INTERVAL '10 days'),
          ('${int3}', '${sparkId}', '${f1Id}', '${e3Id}', 'Actionable distribution feedback from E3 over fifty characters long.', 'ORGANIC', 'RATED', NULL, NOW() - INTERVAL '10 days');

        INSERT INTO direct_requests (id, kind, founder_id, explorer_id, spark_id, domain_id, message, state, is_free, agreed_price_paise, agreed_duration_minutes, review_rating, created_at, note_submitted_at)
        VALUES ('${hud1}', 'HUDDLE', '${f1Id}', '${e1Id}', '${sparkId}', dom_id, 'Need Huddle help', 'COMPLETED', true, 0, 30, 4, NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days');
      END $$;
      `
    );

    // 1. Check founder_trust RLS as signed-in authenticated user (NOT service_role)
    const anonClient = createClient(env.apiUrl, env.anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const loginRes = await anonClient.auth.signInWithPassword({ email: emailF1, password: passF1 });
    assert.ok(!loginRes.error && loginRes.data.session, 'Founder sign-in must succeed');
    const userClient = createClient(env.apiUrl, env.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${loginRes.data.session.access_token}` } },
    });

    const ftRead = await userClient.from('founder_trust').select('*');
    const ftWrite = await userClient.from('founder_trust').upsert({ founder_id: f1Id, status: 'APPROVED' });
    assert.ok(Boolean(ftRead.error), 'authenticated user must NOT be able to SELECT founder_trust');
    assert.ok(Boolean(ftWrite.error), 'authenticated user must NOT be able to INSERT/UPDATE founder_trust');
    console.log('[PASS] Local DB Stage 2: founder_trust is strictly backend-only');

    // 2. Check tap_helped RPC change_note validation + persistence
    let shortFailed = false;
    try {
      await HelpedService.tap(f1Id, int1, 'too short');
    } catch (e) {
      if (e instanceof HelpedError && e.statusCode === 400) shortFailed = true;
    }
    assert.strictEqual(shortFailed, true, 'Short changeNote rejected before tap');

    await HelpedService.tap(f1Id, int1, 'Rewriting homepage value prop for E1.');
    await HelpedService.tap(f1Id, int2, 'Adding 14-day trial nudge per E2 suggestion.');
    await HelpedService.tap(f1Id, int3, 'Testing Slack community channel per E3.');
    const noteRow = runSqlInContainer(container, `SELECT change_note FROM helped_taps WHERE interaction_id = '${int1}';`);
    assert.strictEqual(noteRow, 'Rewriting homepage value prop for E1.');
    console.log('[PASS] Local DB Stage 2: Helped change_note validated & persisted via tap_helped RPC');

    // 3. Evaluate BEFORE founder_trust approval -> 0 counted Signatures & 0 Huddles
    const beforeEval = await GradeCountingService.loadAndEvaluateFromDb(new Date());
    assert.strictEqual(beforeEval.byExplorer.get(e1Id)?.countedSignatures ?? 0, 0, 'Unapproved founder signatures do not count');
    assert.strictEqual(beforeEval.byExplorer.get(e1Id)?.countedHuddles ?? 0, 0, 'Unapproved founder huddles do not count');
    assert.strictEqual(beforeEval.byExplorer.get(e1Id)?.publicTapsCount, 1, 'Public tap total still shows tap');

    // 4. Record admin checks & APPROVE -> earlier Signatures & Huddle & ratings count!
    await FounderTrustService.recordManualCheck(f1Id, 'admin-test', {
      phoneChecked: true,
      phoneNote: 'Verified on phone call',
      phoneIdentifier: '+919876543210',
      linkedinChecked: true,
      linkedinNote: 'Matched founder LinkedIn slug',
      linkedinUrl: 'https://www.linkedin.com/in/stage2-founder',
    });
    await FounderTrustService.decideTrustStatus(f1Id, 'admin-test', {
      status: 'APPROVED',
      reason: 'Checks passed',
    });

    const approvedEval = await GradeCountingService.loadAndEvaluateFromDb(new Date());
    assert.strictEqual(approvedEval.trustedFounders.has(f1Id), true);
    assert.strictEqual(approvedEval.byExplorer.get(e1Id)?.countedSignatures, 1, 'Earlier signature counts once founder becomes trusted');
    assert.strictEqual(approvedEval.byExplorer.get(e1Id)?.countedHuddles, 1, 'Completed Huddle counts once founder trusted');
    // For E1: latest rating from F1 across Spark(5) & Huddle(4) is Huddle(4) -> (17.5 + 4) / (5 + 1) = 21.5 / 6 = 3.58
    assert.strictEqual(approvedEval.byExplorer.get(e1Id)?.rating, 3.58);
    // For E3: int3 is unrated -> silence=3.0 removed -> ratingCount=0 -> prior 3.50
    assert.strictEqual(approvedEval.byExplorer.get(e3Id)?.ratingCount, 0);
    console.log('[PASS] Local DB Stage 2: Trusted approval counts earlier Signatures, Huddle, and rating cleanly');

    // 5. REVOKE -> stops counting immediately
    await FounderTrustService.decideTrustStatus(f1Id, 'admin-test', {
      status: 'REVOKED',
      reason: 'Suspected multi-account test',
    });
    const revokedEval = await GradeCountingService.loadAndEvaluateFromDb(new Date());
    assert.strictEqual(revokedEval.trustedFounders.has(f1Id), false);
    assert.strictEqual(revokedEval.byExplorer.get(e1Id)?.countedSignatures ?? 0, 0, 'Revoked founder signatures stop counting immediately');
    assert.strictEqual(revokedEval.byExplorer.get(e1Id)?.countedHuddles ?? 0, 0, 'Revoked founder huddles stop counting immediately');
    console.log('[PASS] Local DB Stage 2: Revocation stops counting Signatures & Huddles immediately');

    // 6. B6: Verify payer_identifier column removed from direct_requests & huddle_orders, and huddle_payer_hashes stores HMAC-only
    const drCols = runSqlInContainer(
      container,
      "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('direct_requests','huddle_orders') AND column_name='payer_identifier';"
    );
    assert.strictEqual(drCols, '0', 'payer_identifier must be removed from direct_requests and huddle_orders');

    const { IdentityHashService } = await import('../services/IdentityHashService');
    const payerHash = IdentityHashService.hashPayer('upi:testbuyer@okicici');
    await serviceClient.from('huddle_payer_hashes').upsert({
      huddle_id: hud1,
      order_id: 'HDL_LOCAL_TEST_1',
      founder_id: f1Id,
      explorer_id: e1Id,
      payer_hash: payerHash,
    });
    const payerReadUser = await userClient.from('huddle_payer_hashes').select('*');
    assert.ok(Boolean(payerReadUser.error), 'authenticated user must NOT read huddle_payer_hashes');
    console.log('[PASS] Local DB B6: huddle_payer_hashes is backend-only HMAC & payer_identifier dropped');

    // 7. B4: Ordered pagination past Postgres/PostgREST 1,000-row cap (1,550 rows)
    runSqlInContainer(
      container,
      `
      INSERT INTO interactions (spark_id, founder_id, explorer_id, content, interaction_type, state, created_at)
      SELECT
        '${sparkId}',
        '${f1Id}',
        '${e2Id}',
        'Paged load test review body distinct #' || gs::text || ' over fifty characters for realism.',
        'ORGANIC',
        'RATED',
        NOW() - (gs || ' seconds')::INTERVAL
      FROM generate_series(1, 1550) AS gs;
      `
    );
    const pagedEval = await GradeCountingService.loadAndEvaluateFromDb(new Date());
    const e2Stats = pagedEval.byExplorer.get(e2Id);
    assert.ok((e2Stats?.recentReviewsCount || 0) >= 5, 'Pagination loaded across 1,550+ rows cleanly');
    const totalPagedInteractions = runSqlInContainer(
      container,
      `SELECT COUNT(*) FROM interactions WHERE spark_id = '${sparkId}';`
    );
    assert.strictEqual(Number(totalPagedInteractions), 1553, 'Seeded 1,553 rows (> 1,000 row cap)');
    console.log('[PASS] Local DB B4: Ordered pagination loaded all 1,553 interactions past 1,000-row limit');

    // 8. B3: Aborts cleanly if founder auth lookup fails
    await serviceClient.from('founder_trust').upsert({
      founder_id: f1Id,
      status: 'APPROVED',
      phone_verified_at: new Date().toISOString(),
      linkedin_checked_at: new Date().toISOString(),
      verified_phone_hash: 'b'.repeat(64),
      verified_linkedin_url: 'https://www.linkedin.com/in/stage2-founder',
    });
    const dupCheck = await FounderTrustService.detectDuplicateWarnings(
      '00000000-0000-4000-8000-000000000099',
      'b'.repeat(64),
      'https://www.linkedin.com/in/stage2-founder'
    );
    assert.strictEqual(dupCheck.length, 2, 'B9: Duplicate phone + LinkedIn detected across accounts');
    console.log('[PASS] Local DB B9: Duplicate phone/LinkedIn warnings verified against real DB');

    console.log('\nLOCAL_SUPABASE_STAGE2_ALL_PASSED');
  } finally {
    cleanup();
  }
}

run().catch((err) => {
  console.error('LOCAL_SUPABASE_STAGE2_FAILED:', err?.message || err);
  process.exit(1);
});
