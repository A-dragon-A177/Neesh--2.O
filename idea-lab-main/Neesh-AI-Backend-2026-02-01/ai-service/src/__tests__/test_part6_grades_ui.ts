import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { execSync, spawn, ChildProcess } from 'child_process';
import { createClient } from '@supabase/supabase-js';

const BACKEND_ROOT = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(BACKEND_ROOT, '../..');

function getLocalSupabaseEnv() {
  const out = execSync('npx --no-install supabase status -o env', {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const vars: Record<string, string> = {};
  for (const line of out.split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx > 0) {
      vars[line.slice(0, idx).trim()] = line.slice(idx + 1).trim().replace(/^"(.*)"$/, '$1');
    }
  }
  return {
    apiUrl: vars.API_URL || 'http://127.0.0.1:54321',
    serviceRoleKey: vars.SERVICE_ROLE_KEY || '',
    anonKey: vars.ANON_KEY || '',
  };
}

async function createUserAndLogin(apiUrl: string, anonKey: string, adminDb: any, email: string, name: string) {
  const password = 'TestPassword123!';
  const { data: created, error } = await adminDb.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (error || !created?.user) throw new Error(`createUser failed: ${error?.message}`);
  await adminDb.from('users').upsert(
    { id: created.user.id, email, name, status: 'ACTIVE', subscription_plan: 'FREE' },
    { onConflict: 'id' }
  );
  const client = createClient(apiUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: signInData, error: signErr } = await client.auth.signInWithPassword({ email, password });
  if (signErr || !signInData?.session) throw new Error(`signIn failed: ${signErr?.message}`);
  return { userId: created.user.id, token: signInData.session.access_token, email };
}

async function startServer(envVars: Record<string, string>): Promise<{ proc: ChildProcess; baseUrl: string }> {
  const port = 5098;
  const proc = spawn(process.execPath, ['-r', 'ts-node/register', 'src/index.ts'], {
    cwd: BACKEND_ROOT,
    env: { ...process.env, ...envVars, PORT: String(port) },
    stdio: 'ignore',
    shell: false,
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error(`Server exited early (${proc.exitCode})`);
    try {
      const r = await fetch(`${baseUrl}/api/public/health`);
      if (r.ok) return { proc, baseUrl };
    } catch {}
    await new Promise((r) => setTimeout(r, 350));
  }
  proc.kill('SIGKILL');
  throw new Error('Server timeout');
}

async function httpJson(url: string, opts: RequestInit = {}) {
  const res = await fetch(url, opts);
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

let passed = 0;
let failed = 0;

async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`[PASS] ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`[FAIL] ${name}: ${err?.message || err}`);
    failed++;
  }
}

async function main() {
  const sbEnv = getLocalSupabaseEnv();
  const adminDb = createClient(sbEnv.apiUrl, sbEnv.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { proc, baseUrl } = await startServer({
    SUPABASE_URL: sbEnv.apiUrl,
    SUPABASE_SERVICE_ROLE_KEY: sbEnv.serviceRoleKey,
    SUPABASE_ANON_KEY: sbEnv.anonKey,
    ALLOW_LOCAL_STORE: 'false',
    HUDDLES_ENABLED: 'true',
    EARLY_ACCESS_ENABLED: 'true',
    IDENTITY_HASH_SECRET: 'part6_grades_secret_12345',
  });

  const runId = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const createdUserIds: string[] = [];
  const createdSparkIds: string[] = [];

  try {
    const newExp = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `p6_new_${runId}@example.com`, 'New Explorer');
    const scoutExp = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `p6_scout_${runId}@example.com`, 'Scout Explorer');
    const founder = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `p6_fnd_${runId}@example.com`, 'Spark Founder');
    createdUserIds.push(newExp.userId, scoutExp.userId, founder.userId);

    await adminDb.from('explorer_profiles').insert([
      { user_id: newExp.userId, username: `new_${runId}`, display_name: 'New Explorer', pioneer_grade: 'NEW', pioneer_points: 0 },
      { user_id: scoutExp.userId, username: `scout_${runId}`, display_name: 'Scout Explorer', pioneer_grade: 'SCOUT', pioneer_points: 50 },
    ]);

    const { data: domRow } = await adminDb.from('domains').select('id').limit(1).maybeSingle();
    const { data: freshSpark } = await adminDb
      .from('sparks')
      .insert({
        founder_id: founder.userId,
        domain_id: domRow!.id,
        startup_name: `Early Access Spark ${runId}`,
        one_sentence_pitch: 'Brand new startup spark created minutes ago for early SCOUT review.',
        problem_solving: 'Testing early access window for SCOUT and above Explorers.',
        current_traction: 'Idea validation stage',
        biggest_unknown: 'First customer channel',
        state: 'SPARK',
        spark_type: 'idea',
      })
      .select()
      .single();
    createdSparkIds.push(freshSpark!.id);

    // Item 30 & 31: NEW Explorer with 0 activity must NOT show 100% Complete, must return gradeProgress & warningBanner
    await check('Item 30-31: NEW Explorer 0 activity has 0% progress (NOT 100%), nextMissingLine, metrics & warningBanner shape', async () => {
      const res = await httpJson(`${baseUrl}/api/dashboard/explorer`, {
        headers: { Authorization: `Bearer ${newExp.token}` },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.pioneerGrade, 'NEW');
      assert.ok(res.body.gradeProgressPercent < 100, `NEW Explorer 0 activity must NOT show 100% Complete, got ${res.body.gradeProgressPercent}`);
      assert.strictEqual(res.body.gradeProgressPercent, 0, `Expected 0% for brand-new Explorer, got ${res.body.gradeProgressPercent}`);
      assert.ok(res.body.gradeProgress?.nextMissingLine, 'gradeProgress.nextMissingLine must be present');
      assert.ok(res.body.gradeProgress?.metrics, 'gradeProgress.metrics must be present');
      assert.strictEqual(typeof res.body.gradeProgress?.metrics?.missesLeft, 'number', 'missesLeft must be returned');
      assert.strictEqual(typeof res.body.gradeProgress?.underReview, 'boolean', 'underReview must be boolean');
      assert.strictEqual(res.body.warningBanner?.active, false, 'No active warning expected initially');
    });

    // Item 32: Canonical grades config endpoint & no stale hardcoded prices in ForExplorers/PricingPage
    await check('Item 32: ForExplorers & PricingPage use canonical GRADE_LADDER numbers, not stale Rs 100-500 / 3 free interactions', async () => {
      const forExp = fs.readFileSync(path.resolve(REPO_ROOT, 'src/pages/ForExplorers.tsx'), 'utf-8');
      const pricing = fs.readFileSync(path.resolve(REPO_ROOT, 'src/pages/PricingPage.tsx'), 'utf-8');
      assert.strictEqual(forExp.includes('3 free interactions'), false, 'ForExplorers must not contain stale "3 free interactions"');
      assert.strictEqual(forExp.includes('₹100–₹500'), false, 'ForExplorers must not contain stale ₹100–₹500 range');
      assert.strictEqual(pricing.includes('₹100–₹500'), false, 'PricingPage must not contain stale ₹100–₹500 range');
    });

    // Item 33: 12h early Sparks access for SCOUT+ & FounderRatingReminderJob registered
    // Seed 20 active SCOUT Explorers so J14's 20-Scout threshold is satisfied
    await check('Item 33: SCOUT sees brand-new Spark immediately; NEW Explorer waits 12h; FounderRatingReminderJob registered', async () => {
      const { data: domRow } = await adminDb.from('domains').select('id').limit(1).maybeSingle();
      const extraScoutIds: string[] = [];
      for (let i = 0; i < 20; i++) {
        const { data: u } = await adminDb.auth.admin.createUser({
          email: `p6_sc_${i}_${runId}@example.com`,
          password: 'TestPassword123!',
          email_confirm: true,
        });
        if (u?.user?.id) {
          extraScoutIds.push(u.user.id);
          createdUserIds.push(u.user.id);
          await adminDb.from('users').upsert(
            { id: u.user.id, email: `p6_sc_${i}_${runId}@example.com`, name: `Scout ${i}`, status: 'ACTIVE' },
            { onConflict: 'id' }
          );
          await adminDb.from('explorer_profiles').insert({
            user_id: u.user.id,
            domain_id: domRow!.id,
            username: `p6_sc_${i}_${runId}`,
            display_name: `Scout ${i}`,
            pioneer_grade: 'SCOUT',
            is_banned: false,
          });
        }
      }

      const scoutFeed = await httpJson(`${baseUrl}/api/sparks?limit=50`, {
        headers: { Authorization: `Bearer ${scoutExp.token}` },
      });
      assert.strictEqual(scoutFeed.status, 200);
      assert.ok(
        (scoutFeed.body.sparks || []).some((s: any) => s.id === freshSpark!.id),
        'SCOUT Explorer must see brand-new Spark immediately'
      );

      const newFeed = await httpJson(`${baseUrl}/api/sparks?limit=50`, {
        headers: { Authorization: `Bearer ${newExp.token}` },
      });
      assert.strictEqual(newFeed.status, 200);
      assert.strictEqual(
        (newFeed.body.sparks || []).some((s: any) => s.id === freshSpark!.id),
        false,
        'NEW Explorer (<SCOUT) must NOT see a Spark less than 12 hours old'
      );

      const founderFeed = await httpJson(`${baseUrl}/api/sparks?limit=50`, {
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.ok(
        (founderFeed.body.sparks || []).some((s: any) => s.id === freshSpark!.id),
        'Founder must always see their own Spark immediately'
      );

      const jobsIdx = fs.readFileSync(path.resolve(__dirname, '../jobs/index.ts'), 'utf-8');
      assert.ok(jobsIdx.includes('FounderRatingReminderJob'), 'FounderRatingReminderJob must be registered in jobs/index.ts');
    });
  } finally {
    for (const sid of createdSparkIds) await adminDb.from('sparks').delete().eq('id', sid);
    for (const uid of createdUserIds) {
      await adminDb.from('explorer_profiles').delete().eq('user_id', uid);
      await adminDb.from('users').delete().eq('id', uid);
      try {
        await adminDb.auth.admin.deleteUser(uid);
      } catch {}
    }
    proc.kill('SIGKILL');
    console.log(`\nPART 6 SUMMARY: ${passed}/${passed + failed} passed`);
    if (failed > 0) process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
