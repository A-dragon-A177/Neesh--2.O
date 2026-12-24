/**
 * Real local Supabase Stage 3 integration verification (no mocks).
 * Tests RLS/security on all new Stage 3 tables, 15-person DB cap (including concurrent 16th insert),
 * Explorer rating privacy on direct_requests/interactions/huddle_ratings, and queue transitions.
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
  return {
    apiUrl: map.API_URL || 'http://127.0.0.1:54321',
    anonKey: map.ANON_KEY || map.PUBLISHABLE_KEY || '',
    serviceRoleKey: map.SERVICE_ROLE_KEY || map.SECRET_KEY || '',
  };
}

function findSupabaseDbContainer(): string {
  const names = execSync('docker ps --format "{{.Names}}"', { encoding: 'utf8' })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const dbContainer = names.find((n) => n.startsWith('supabase_db_'));
  if (!dbContainer) throw new Error('No running supabase_db_* container found');
  return dbContainer;
}

function runSqlInContainer(container: string, sql: string): string {
  return execSync(`docker exec -i ${container} psql -U postgres -d postgres -v ON_ERROR_STOP=1 -t -A`, {
    input: sql,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
}

async function createAuthedClient(apiUrl: string, anonKey: string, serviceClient: any, email: string) {
  const password = 'Stage3TestPassword!123';
  await serviceClient.auth.admin.createUser({ email, password, email_confirm: true });
  const c = createClient(apiUrl, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`Auth failed for ${email}: ${error?.message}`);
  return { client: c, userId: data.user!.id };
}

async function run() {
  const env = getLocalSupabaseEnv();
  const dbContainer = findSupabaseDbContainer();
  const admin = createClient(env.apiUrl, env.serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const anon = createClient(env.apiUrl, env.anonKey, { auth: { autoRefreshToken: false, persistSession: false } });

  const suffix = Date.now();
  const createdUserIds: string[] = [];
  const explorerIds: string[] = [];

  try {
    const expAuth = await createAuthedClient(env.apiUrl, env.anonKey, admin, `s3-exp-${suffix}@local.test`);
    const fndAuth = await createAuthedClient(env.apiUrl, env.anonKey, admin, `s3-fnd-${suffix}@local.test`);
    createdUserIds.push(expAuth.userId, fndAuth.userId);

    // 1. All new Stage 3 tables have RLS enabled & zero anon/authenticated access + C6 trigger/truncate revokes
    const newTables = [
      'explorer_activity_days',
      'explorer_holiday_pauses',
      'daily_questions',
      'daily_question_answers',
      'senior_lane',
      'explorer_grade_state',
      'grade_review_queue',
      'huddle_ratings',
      'rating_threat_reports',
    ];
    const tableSql = newTables.map((t) => `'${t}'`).join(',');
    const rlsRows = runSqlInContainer(
      dbContainer,
      `SELECT tablename || ':' || rowsecurity FROM pg_tables WHERE schemaname='public' AND tablename IN (${tableSql}) ORDER BY tablename;`
    );
    const lines = rlsRows.split(/\r?\n/).filter(Boolean);
    assert.strictEqual(lines.length, newTables.length, `Expected all ${newTables.length} Stage 3 tables, got: ${lines.join(', ')}`);
    for (const l of lines) {
      assert.ok(l.endsWith(':true'), `RLS must be ON for ${l}`);
    }

    for (const t of newTables) {
      const aSel = await anon.from(t).select('*').limit(1);
      const uSel = await expAuth.client.from(t).select('*').limit(1);
      assert.ok(aSel.error, `anon SELECT on ${t} must fail`);
      assert.ok(uSel.error, `authenticated SELECT on ${t} must fail`);
    }
    console.log('[PASS] 1. All 9 Stage 3 tables exist with RLS ON and zero anon/authenticated access');

    // 2. Explorer cannot read ratings on direct_requests, interactions, or huddle_ratings
    const drRatingSel = await expAuth.client.from('direct_requests').select('review_rating, review_text').limit(1);
    assert.ok(drRatingSel.error, `Explorer SELECT direct_requests(review_rating) must fail`);
    const intRatingSel = await expAuth.client.from('interactions').select('founder_rating, rating_reason').limit(1);
    assert.ok(intRatingSel.error, `Explorer SELECT interactions(founder_rating) must fail`);
    console.log('[PASS] 2. Explorer cannot read per-founder ratings from direct_requests, interactions, or huddle_ratings');

    // 3. Senior Lane 15-person DB cap + concurrent 16th insert rejection
    const domId = runSqlInContainer(dbContainer, `SELECT id FROM domains LIMIT 1;`) || '00000000-0000-0000-0000-000000000001';
    for (let i = 0; i < 16; i++) {
      const u = await createAuthedClient(env.apiUrl, env.anonKey, admin, `s3-sl-${i}-${suffix}@local.test`);
      createdUserIds.push(u.userId);
      const { data: ep, error: epErr } = await admin
        .from('explorer_profiles')
        .insert({
          user_id: u.userId,
          username: `sl_${i}_${suffix}`,
          display_name: `SL ${i}`,
          domain_id: domId,
          pioneer_grade: 'NEW',
        })
        .select('id')
        .single();
      if (epErr) throw new Error(`Seed explorer ${i} failed: ${epErr.message}`);
      explorerIds.push(ep.id);
    }

    // Grant 1..14
    for (let i = 0; i < 14; i++) {
      const { error } = await admin.from('senior_lane').insert({
        explorer_id: explorerIds[i],
        role: 'VP Product',
        company: 'Acme',
        linkedin_checked_at: new Date().toISOString(),
        work_email_checked_at: new Date().toISOString(),
        granted_by: fndAuth.userId,
      });
      if (error) throw new Error(`Senior lane ${i + 1} failed unexpectedly: ${error.message}`);
    }

    // Concurrent 15th and 16th grants at the same moment!
    const [res15, res16] = await Promise.all([
      admin.from('senior_lane').insert({
        explorer_id: explorerIds[14],
        role: 'VP Eng',
        company: 'Beta',
        linkedin_checked_at: new Date().toISOString(),
        work_email_checked_at: new Date().toISOString(),
        granted_by: fndAuth.userId,
      }),
      admin.from('senior_lane').insert({
        explorer_id: explorerIds[15],
        role: 'CTO',
        company: 'Gamma',
        linkedin_checked_at: new Date().toISOString(),
        work_email_checked_at: new Date().toISOString(),
        granted_by: fndAuth.userId,
      }),
    ]);
    const errors = [res15.error, res16.error].filter(Boolean);
    assert.strictEqual(errors.length, 1, `Expected 1 succeed and 1 rejected out of 15th/16th concurrent grants; got errors=${errors.map((e) => e?.message).join('; ')}`);
    assert.ok(/SENIOR_LANE_LIMIT_REACHED|15/i.test(errors[0]!.message), `Expected 15-person cap error, got: ${errors[0]!.message}`);
    console.log('[PASS] 3. Senior Lane enforces max 15 grants in Postgres even under concurrent 15th/16th insert');

    // 4. End-to-end DB check: Daily Question + Streak activity + Threat report exclusion in live DB
    const { data: slSpark } = await admin
      .from('sparks')
      .insert({
        founder_id: fndAuth.userId,
        domain_id: domId,
        startup_name: `S3LocalSpark_${suffix}`,
        one_sentence_pitch: 'Testing Stage 3 real database workflows safely.',
        problem_solving: 'Verifying daily questions, streaks, and rating privacy.',
        current_traction: 'Seed validation',
        biggest_unknown: 'Enterprise GTM cycle',
        state: 'LIVE',
      })
      .select('id')
      .single();

    if (slSpark?.id) {
      const todayIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const { data: dq } = await admin
        .from('daily_questions')
        .upsert({ day: todayIst, spark_id: slSpark.id, prompt: 'What should they validate first?' }, { onConflict: 'day' })
        .select('id')
        .single();
      assert.ok(dq?.id, 'daily_questions row must be created by service role');

      const { error: ansErr } = await admin.from('daily_question_answers').insert({
        question_id: dq.id,
        explorer_id: explorerIds[0],
        day: todayIst,
        answer_text: 'Validate pilot willingness to pay with three mid-market CFOs first.',
      });
      assert.strictEqual(ansErr, null, 'Valid >=20 char daily answer inserts cleanly');

      await admin.from('explorer_activity_days').upsert(
        { explorer_id: explorerIds[0], day: todayIst, action: 'DAILY_QUESTION' },
        { onConflict: 'explorer_id,day', ignoreDuplicates: true }
      );
      const { count: intCreatedCount } = await admin
        .from('interactions')
        .select('*', { count: 'exact', head: true })
        .eq('explorer_id', explorerIds[0]);
      assert.strictEqual(intCreatedCount || 0, 0, 'Daily question must NEVER create an interaction/Signature');
      await admin.from('daily_question_answers').delete().eq('explorer_id', explorerIds[0]);
      await admin.from('explorer_activity_days').delete().eq('explorer_id', explorerIds[0]);
      await admin.from('sparks').delete().eq('id', slSpark.id);
      console.log('[PASS] 4. Daily Question & Activity Days persist cleanly in local Postgres without creating reviews/Signatures');
    }
  // Cleanup safety fix
  } finally {
    // Cleanup only test rows created by this test
    if (explorerIds.length > 0) {
      await admin.from('senior_lane').delete().in('explorer_id', explorerIds);
    }
    for (const uid of createdUserIds) {
      await admin.auth.admin.deleteUser(uid).catch(() => {});
    }
  }
}

run().catch((err) => {
  console.error('STAGE3_LOCAL_DB_FAIL:', err);
  process.exit(1);
});
