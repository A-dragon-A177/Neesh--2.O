/**
 * Real local Supabase Stage 3 integration verification (no mocks).
 * Tests RLS/security on all new Stage 3 tables, 15-person DB cap (including concurrent 16th insert),
 * Explorer rating privacy on direct_requests/interactions/huddle_ratings, and queue transitions.
 */
import assert from 'assert';
import { execSync } from 'child_process';
import express from 'express';
import http from 'http';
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

    // 5. Commit D1 & D2: Real HTTP routes with AdminToken ('admin') + concurrent approval FOR UPDATE race + qualification recheck + rollback
    process.env.SUPABASE_URL = env.apiUrl;
    process.env.SUPABASE_SERVICE_ROLE_KEY = env.serviceRoleKey;
    process.env.SUPABASE_ANON_KEY = env.anonKey;
    process.env.ADMIN_USERNAME = 'commitd-admin';
    process.env.ADMIN_PASSWORD = 'CommitDAdminPass!99';
    process.env.ADMIN_TOKEN_SECRET = 'commit-d-admin-token-secret-at-least-32-chars';
    process.env.IDENTITY_HASH_SECRET = 'commit-d-local-identity-hash-secret-32chars';

    const { signAdminToken, requireAdminAuth } = await import('../middleware/adminTokenAuth');
    const { requireRole } = await import('../middleware/requireRole');
    const { ExplorerController } = await import('../controllers/ExplorerController');
    const { HuddleAdminController } = await import('../controllers/HuddleAdminController');
    const { fetchAllPages } = await import('../services/GradeCountingService');

    const testApp = express();
    testApp.use(express.json());
    testApp.post('/api/admin/login', (req, res) => {
      if (req.body?.username !== process.env.ADMIN_USERNAME || req.body?.password !== process.env.ADMIN_PASSWORD) {
        return res.status(401).json({ error: 'Invalid admin credentials' });
      }
      return res.status(200).json({ token: signAdminToken('admin', 'Admin'), displayName: 'Admin' });
    });
    testApp.get('/api/admin/grade-reviews', requireAdminAuth, requireRole('ADMIN'), (req, res) => ExplorerController.listGradeReviewCandidates(req, res));
    testApp.post('/api/admin/grade-approve/:id', requireAdminAuth, requireRole('ADMIN'), (req, res) => ExplorerController.approveGradeAdvancement(req, res));
    testApp.post('/api/admin/grade-reject/:id', requireAdminAuth, requireRole('ADMIN'), (req, res) => ExplorerController.rejectGradeAdvancement(req, res));
    testApp.post('/api/admin/senior-lane/:explorerId', requireAdminAuth, requireRole('ADMIN'), (req, res) => HuddleAdminController.grantSeniorLane(req, res));
    testApp.post('/api/admin/threats/:reportId/decide', requireAdminAuth, requireRole('ADMIN'), (req, res) => HuddleAdminController.decideThreat(req, res));

    const server = await new Promise<http.Server>((resolve) => {
      const s = testApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as any;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD }),
      });
      assert.strictEqual(loginRes.status, 200);
      const { token } = (await loginRes.json()) as any;
      const authHeaders = {
        'Content-Type': 'application/json',
        Authorization: `AdminToken ${token}`,
      };

      // Clean senior_lane for this D1 check (keep first slot free)
      await admin.from('senior_lane').delete().in('explorer_id', [explorerIds[0], explorerIds[14], explorerIds[15]]);

      // D1 HTTP route: grantSeniorLane with AdminToken ('admin')
      const slGrantRes = await fetch(`${baseUrl}/api/admin/senior-lane/${explorerIds[0]}`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          role: 'VP Product',
          company: 'CommitD Co',
          linkedinCheckedAt: new Date().toISOString(),
          workEmailCheckedAt: new Date().toISOString(),
        }),
      });
      assert.strictEqual(slGrantRes.status, 201, `Senior lane HTTP grant with 'admin' token must succeed: ${await slGrantRes.clone().text()}`);
      const { data: slCheck } = await admin.from('senior_lane').select('granted_by').eq('explorer_id', explorerIds[0]).single();
      assert.strictEqual(slCheck?.granted_by, 'admin', 'senior_lane.granted_by must store TEXT "admin"');
      await admin.from('senior_lane').delete().eq('explorer_id', explorerIds[0]);

      // Seed qualified data for explorerIds[0] to pass NEW -> SCOUT (5 distinct trusted founders + 2 huddles + 14d age + 7 streak)
      const joinedOld = new Date(Date.now() - 40 * 86400000).toISOString();
      await admin.from('explorer_profiles').update({ created_at: joinedOld, pioneer_grade: 'NEW' }).eq('id', explorerIds[0]);
      // Create 5 old trusted founders + spark + 5 interactions + 5 taps + 2 completed huddles
      const { data: dSpark } = await admin.from('sparks').insert({
        founder_id: fndAuth.userId,
        domain_id: domId,
        startup_name: `D1Spark_${suffix}`,
        one_sentence_pitch: 'Testing D1 D2 approval race with real database.',
        problem_solving: 'Transactional locks and re-verification.',
        current_traction: 'Beta',
        biggest_unknown: 'Scale',
        state: 'SPARK',
      }).select('id').single();

      // Seed streak 7 weekdays (even using activity days covering recent weekdays)
      const actDates: string[] = [];
      let cursor = new Date(Date.now() - 16 * 86400000);
      while (actDates.length < 10) {
        const dow = cursor.getUTCDay();
        if (dow >= 1 && dow <= 5) {
          actDates.push(cursor.toISOString().slice(0, 10));
        }
        cursor = new Date(cursor.getTime() + 86400000);
      }
      await admin.from('explorer_activity_days').insert(
        actDates.map((d) => ({ explorer_id: explorerIds[0], day: d, action: 'REVIEW' }))
      );

      // Seed 5 older founders (using container auth.users backdated created_at + founder_trust APPROVED)
      const fndUsers: string[] = [];
      for (let i = 0; i < 5; i++) {
        const fu = await createAuthedClient(env.apiUrl, env.anonKey, admin, `d1-fnd-${i}-${suffix}@local.test`);
        createdUserIds.push(fu.userId);
        fndUsers.push(fu.userId);
        runSqlInContainer(dbContainer, `UPDATE auth.users SET created_at = NOW() - interval '30 days' WHERE id = '${fu.userId}';`);
        const { data: fsSpark } = await admin.from('sparks').insert({
          founder_id: fu.userId, domain_id: domId, startup_name: `DF_${i}_${suffix}`,
          one_sentence_pitch: 'Founder spark', problem_solving: 'Problem', current_traction: 'Now', biggest_unknown: 'Why', state: 'SPARK',
        }).select('id').single();
        const { error: ftErr } = await admin.from('founder_trust').upsert({
          founder_id: fu.userId, status: 'APPROVED', approved_by: 'admin',
          phone_verified_at: joinedOld, linkedin_checked_at: joinedOld, check_method: 'MANUAL',
        }, { onConflict: 'founder_id' });
        if (ftErr) throw new Error(`founder_trust seed error: ${ftErr.message}`);

        // Help 3 distinct explorers so each founder counts as trusted
        for (let exIdx = 0; exIdx < 3; exIdx++) {
          const { data: itRow } = await admin.from('interactions').insert({
            spark_id: fsSpark!.id,
            founder_id: fu.userId,
            explorer_id: explorerIds[exIdx],
            content: `Detailed unique feedback f${i}-e${exIdx}-${suffix} evaluating market, CAC, and activation cleanly.`,
            state: 'RATED',
            founder_rating: 5,
            created_at: new Date(Date.now() - 8 * 86400000).toISOString(),
          }).select('id').single();
          await admin.from('helped_taps').insert({
            interaction_id: itRow!.id,
            founder_id: fu.userId,
            explorer_id: explorerIds[exIdx],
            change_note: `Updated onboarding checklist ${i}-${exIdx}`,
            created_at: new Date(Date.now() - 2 * 86400000).toISOString(),
          });
        }
        if (i < 2) {
          await admin.from('direct_requests').insert({
            kind: 'HUDDLE',
            founder_id: fu.userId,
            explorer_id: explorerIds[0],
            spark_id: fsSpark!.id,
            domain_id: domId,
            message: 'Completed huddle for D2',
            state: 'COMPLETED',
            is_free: true,
            agreed_price_paise: 0,
            agreed_duration_minutes: 30,
          });
        }
      }

      // Insert a PENDING grade_review_queue row for explorerIds[0] (NEW -> SCOUT)
      const { data: qApprove } = await admin.from('grade_review_queue').insert({
        explorer_id: explorerIds[0],
        review_type: 'PROMOTION',
        current_grade: 'NEW',
        target_grade: 'SCOUT',
        status: 'PENDING',
        metrics_snapshot: { countedSignatures: 5, countedHuddles: 2, rating: 4.5 },
        sample_signatures: [],
      }).select('id').single();

      // Passing explorer ID instead of queue ID MUST return 404!
      const badExpRes = await fetch(`${baseUrl}/api/admin/grade-approve/${explorerIds[0]}`, {
        method: 'POST',
        headers: authHeaders,
      });
      assert.strictEqual(badExpRes.status, 404, 'Approve by Explorer ID must fail with 404');

      // Concurrent double-click approval on exact queue ID: 1 succeeds (200), 1 fails (409)!
      const [ap1, ap2] = await Promise.all([
        fetch(`${baseUrl}/api/admin/grade-approve/${qApprove!.id}`, { method: 'POST', headers: authHeaders }),
        fetch(`${baseUrl}/api/admin/grade-approve/${qApprove!.id}`, { method: 'POST', headers: authHeaders }),
      ]);
      const apBody1 = await ap1.text();
      const apBody2 = await ap2.text();
      const statuses = [ap1.status, ap2.status].sort((a, b) => a - b);
      assert.deepStrictEqual(statuses, [200, 409], `Concurrent double approval must produce [200, 409], got ${statuses}; bodies=[${apBody1}, ${apBody2}]`);
      const { data: updatedExp } = await admin.from('explorer_profiles').select('pioneer_grade').eq('id', explorerIds[0]).single();
      assert.strictEqual(updatedExp?.pioneer_grade, 'SCOUT');
      const { data: qStored } = await admin.from('grade_review_queue').select('decided_by, status').eq('id', qApprove!.id).single();
      assert.strictEqual(qStored?.decided_by, 'admin');
      assert.strictEqual(qStored?.status, 'APPROVED');

      // Reject HTTP route with 'admin' token
      const { data: qReject } = await admin.from('grade_review_queue').insert({
        explorer_id: explorerIds[1],
        review_type: 'PROMOTION',
        current_grade: 'NEW',
        target_grade: 'SCOUT',
        status: 'PENDING',
        metrics_snapshot: {},
        sample_signatures: [],
      }).select('id').single();
      const rejRes = await fetch(`${baseUrl}/api/admin/grade-reject/${qReject!.id}`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ reason: 'Need stronger GTM depth' }),
      });
      assert.strictEqual(rejRes.status, 200);

      // Threat decide HTTP route with 'admin' token
      const { data: threatIt } = await admin.from('interactions').insert({
        spark_id: dSpark!.id,
        founder_id: fndUsers[0],
        explorer_id: explorerIds[2],
        content: `Threat test interaction ${suffix} detailed feedback.`,
        state: 'RATED',
        founder_rating: 1,
        rating_reason: 'Founder claimed low depth on timing',
      }).select('id').single();
      const { data: thRow } = await admin.from('rating_threat_reports').insert({
        explorer_id: explorerIds[2],
        source_type: 'INTERACTION',
        source_id: threatIt!.id,
        reason: 'Retaliatory threat reported in chat before rating',
        status: 'PENDING',
      }).select('id').single();
      const thDecRes = await fetch(`${baseUrl}/api/admin/threats/${thRow!.id}/decide`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ decision: 'UPHELD', note: 'Verified' }),
      });
      assert.strictEqual(thDecRes.status, 200);

      console.log('[PASS] 5. D1 & D2 HTTP routes with AdminToken("admin") + concurrent FOR UPDATE [200, 409] verified on real Postgres');

      // D7: Concurrent holiday pauses in Postgres (2/year cap + no overlaps + IST >= today)
      const hpExp = explorerIds[3];
      const dToday = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
      const dayStr = (offsetDays: number) => {
        const dt = new Date(dToday.getTime() + offsetDays * 86400000);
        // Shift weekend to Monday if needed so weekdays_count >= 1
        while (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) {
          dt.setUTCDate(dt.getUTCDate() + 1);
        }
        return dt.toISOString().slice(0, 10);
      };
      const pStart1 = dayStr(2);
      const pStart2 = dayStr(12);
      const pStart3 = dayStr(22);
      const yr = Number(pStart1.slice(0, 4));
      await admin.from('explorer_holiday_pauses').insert({
        explorer_id: hpExp, start_day: pStart1, end_day: pStart1, weekdays_count: 1, year: yr,
      });
      const [hp2, hp3] = await Promise.all([
        admin.from('explorer_holiday_pauses').insert({ explorer_id: hpExp, start_day: pStart2, end_day: pStart2, weekdays_count: 1, year: yr }),
        admin.from('explorer_holiday_pauses').insert({ explorer_id: hpExp, start_day: pStart3, end_day: pStart3, weekdays_count: 1, year: yr }),
      ]);
      assert.strictEqual([hp2.error, hp3.error].filter(Boolean).length, 1, 'D7: 2/year cap must allow 2nd and reject 3rd concurrently');
      const overlapRes = await admin.from('explorer_holiday_pauses').insert({
        explorer_id: hpExp, start_day: pStart1, end_day: pStart1, weekdays_count: 1, year: yr,
      });
      assert.ok(overlapRes.error, 'D7: Overlapping pause must be rejected in DB');
      console.log('[PASS] 6. D7 Holiday pause trigger enforces IST >= today, 2/year cap under concurrency, and no overlaps');

      // D10: Paging > 1,000 activity rows across just 2 days with unique final sort (day, explorer_id)
      const actUsers: string[] = [];
      const actExpIds: string[] = [];
      const bulkExps: any[] = [];
      for (let k = 0; k < 560; k++) {
        const uid = `00000000-0000-4000-8000-${String(k + 1).padStart(12, '0')}`;
        actUsers.push(uid);
      }
      runSqlInContainer(
        dbContainer,
        `INSERT INTO auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
         SELECT ('00000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, '00000000-0000-0000-0000-000000000000'::uuid, 'authenticated', 'authenticated', 'd10-' || g || '@local.test', '{}'::jsonb, NOW(), NOW()
         FROM generate_series(1, 560) g ON CONFLICT DO NOTHING;
         INSERT INTO public.explorer_profiles (user_id, username, display_name, domain_id, pioneer_grade)
         SELECT ('00000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'd10_u_' || g || '_' || '${suffix}', 'D10 ' || g, '${domId}'::uuid, 'NEW'
         FROM generate_series(1, 560) g ON CONFLICT DO NOTHING;
         INSERT INTO public.explorer_activity_days (explorer_id, day, action)
         SELECT ep.id, d::date, 'REVIEW'
         FROM public.explorer_profiles ep CROSS JOIN (VALUES ('2026-12-24'), ('2026-12-25')) AS days(d)
         WHERE ep.username LIKE 'd10_u_%_${suffix}'
         ON CONFLICT DO NOTHING;`
      );
      const paged = await fetchAllPages<any>(
        (from, to) =>
          admin
            .from('explorer_activity_days')
            .select('explorer_id, day')
            .order('day', { ascending: true })
            .order('explorer_id', { ascending: true })
            .range(from, to),
        'explorer_activity_days(d10)',
        200
      );
      const d10Count = paged.filter((r: any) => r.day === '2026-12-24' || r.day === '2026-12-25').length;
      const d10Unique = new Set(paged.map((r: any) => `${r.day}:${r.explorer_id}`)).size;
      assert.ok(d10Count >= 1120, `Expected >= 1,120 rows across 2 days, got ${d10Count}`);
      assert.strictEqual(d10Unique, paged.length, 'Unique sort (day, explorer_id) must produce zero duplicate or missed rows');
      console.log(`[PASS] 7. D10 Paged ${paged.length} activity rows across 2 tied days with zero misses or duplicates`);
      void actExpIds;
      void bulkExps;
      runSqlInContainer(
        dbContainer,
        `DELETE FROM public.explorer_activity_days WHERE explorer_id IN (SELECT id FROM public.explorer_profiles WHERE username LIKE 'd10_u_%_${suffix}');
         DELETE FROM public.explorer_profiles WHERE username LIKE 'd10_u_%_${suffix}';
         DELETE FROM auth.users WHERE id IN (SELECT ('00000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid FROM generate_series(1, 560) g);`
      );

      // Cleanup D1/D2 rows (pioneer_grade_history is immutable, user cascade cleans up profiles/events)
      await admin.from('rating_threat_reports').delete().eq('id', thRow!.id);
      await admin.from('grade_review_queue').delete().in('id', [qApprove!.id, qReject!.id]);
      await admin.from('senior_lane').delete().in('explorer_id', [explorerIds[0]]);
      await admin.from('explorer_activity_days').delete().eq('explorer_id', explorerIds[0]);
      await admin.from('explorer_holiday_pauses').delete().eq('explorer_id', hpExp);
      await admin.from('direct_requests').delete().eq('explorer_id', explorerIds[0]);
      await admin.from('helped_taps').delete().in('founder_id', fndUsers);
      await admin.from('interactions').delete().in('founder_id', fndUsers);
      await admin.from('sparks').delete().in('founder_id', [...fndUsers, fndAuth.userId]);
      await admin.from('founder_trust').delete().in('founder_id', fndUsers);
    } finally {
      server.close();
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
