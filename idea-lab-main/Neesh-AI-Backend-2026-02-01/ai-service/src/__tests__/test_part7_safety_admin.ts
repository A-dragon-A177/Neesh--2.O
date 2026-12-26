import assert from 'assert';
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

async function createUserAndLogin(apiUrl: string, anonKey: string, adminDb: any, email: string, name: string, appMeta: Record<string, any> = {}) {
  const password = 'TestPassword123!';
  const { data: created, error } = await adminDb.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name },
    app_metadata: appMeta,
  });
  if (error || !created?.user) throw new Error(`createUser failed: ${error?.message}`);
  await adminDb.from('users').upsert(
    { id: created.user.id, email, name, status: 'ACTIVE', subscription_plan: 'FREE' },
    { onConflict: 'id' }
  );
  const client = createClient(apiUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: signInData, error: signErr } = await client.auth.signInWithPassword({ email, password });
  if (signErr || !signInData?.session) throw new Error(`signIn failed: ${signErr?.message}`);
  return { userId: created.user.id, token: signInData.session.access_token, client, email };
}

async function startServer(envVars: Record<string, string>): Promise<{ proc: ChildProcess; baseUrl: string }> {
  const port = 5099;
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
    IDENTITY_HASH_SECRET: 'part7_safety_secret_12345',
  });

  const runId = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const createdUserIds: string[] = [];

  try {
    const userA = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `p7_a_${runId}@example.com`, 'Alice Safety');
    const userB = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `p7_b_${runId}@example.com`, 'Bob Target');
    const admin = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `p7_adm_${runId}@example.com`, 'Admin Ops', { role: 'ADMIN' });
    createdUserIds.push(userA.userId, userB.userId, admin.userId);

    // Item 36 & 38: Content report + block + admin decision + audit log + RLS
    await check('Item 36 & 38: Report content, block user, admin resolves report with reason & audit log, strict RLS', async () => {
      const repRes = await httpJson(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },
        body: JSON.stringify({
          targetType: 'PROFILE',
          targetId: userB.userId,
          reason: 'Spam solicitation messages in comments',
        }),
      });
      assert.strictEqual(repRes.status, 201, `Report create failed: ${repRes.status} ${JSON.stringify(repRes.body)}`);
      const reportId = repRes.body.report.id;

      // RLS check: stranger/userB cannot read content_reports directly
      const { error: rlsErr, data: rlsRows } = await userB.client.from('content_reports').select('*');
      assert.ok(rlsErr || !rlsRows || rlsRows.length === 0, 'User must not read content_reports directly via RLS');

      // Block userB
      const blkRes = await httpJson(`${baseUrl}/api/blocks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },
        body: JSON.stringify({ blockedUserId: userB.userId }),
      });
      assert.strictEqual(blkRes.status, 201, `Block failed: ${blkRes.status}`);

      const myBlocks = await httpJson(`${baseUrl}/api/blocks`, {
        headers: { Authorization: `Bearer ${userA.token}` },
      });
      assert.strictEqual(myBlocks.status, 200);
      assert.ok((myBlocks.body.blockedUserIds || []).includes(userB.userId), 'Blocked user ID must be listed');

      // Admin queue + decide requires reason
      const listRes = await httpJson(`${baseUrl}/api/admin/reports`, {
        headers: { Authorization: `Bearer ${admin.token}` },
      });
      assert.strictEqual(listRes.status, 200);
      assert.ok((listRes.body.reports || []).some((r: any) => r.id === reportId), 'Admin must see open report');

      const noReason = await httpJson(`${baseUrl}/api/admin/reports/${reportId}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ status: 'RESOLVED' }),
      });
      assert.strictEqual(noReason.status, 400, 'Admin report decision must require a reason');

      const decided = await httpJson(`${baseUrl}/api/admin/reports/${reportId}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ status: 'RESOLVED', reason: 'Verified spam and warned user.' }),
      });
      assert.strictEqual(decided.status, 200);

      // Audit log entry written
      const { data: logs } = await adminDb
        .from('security_audit_log')
        .select('*')
        .eq('event_type', 'ADMIN_REPORT_DECIDED')
        .order('created_at', { ascending: false })
        .limit(5);
      assert.ok((logs || []).length >= 1, 'Admin action must write to security_audit_log');
    });

    // Item 35: Unified admin queues endpoint for abuse cases, appeals, complaints, identity matches
    await check('Item 35: Admin safety queues list endpoints exist and return 200 for admin', async () => {
      const queues = await httpJson(`${baseUrl}/api/admin/safety-queues`, {
        headers: { Authorization: `Bearer ${admin.token}` },
      });
      assert.strictEqual(queues.status, 200, `safety-queues failed: ${queues.status}`);
      for (const k of ['abuseCases', 'appeals', 'complaints', 'payoutReviews', 'identityMatches', 'refundFailures', 'reports']) {
        assert.ok(Array.isArray(queues.body[k]), `Expected array for ${k}`);
      }
    });

    // Item 34: Banned user can still reach GET /api/cases
    await check('Item 34: Banned user can still log in and read /api/cases', async () => {
      await adminDb.from('explorer_profiles').insert({
        user_id: userB.userId,
        username: `ban_case_${runId}`,
        display_name: 'Bob Target',
        pioneer_grade: 'NEW',
        is_banned: true,
      });
      const casesRes = await httpJson(`${baseUrl}/api/cases`, {
        headers: { Authorization: `Bearer ${userB.token}` },
      });
      assert.strictEqual(casesRes.status, 200, `Banned user must reach /api/cases, got ${casesRes.status}`);
      assert.ok(Array.isArray(casesRes.body.cases));
    });

    // Item 37: Export my data & delete my account (hides profile/content, retains required ban/payment rows)
    await check('Item 37: User can export their JSON data and delete account (hiding content immediately)', async () => {
      const expRes = await httpJson(`${baseUrl}/api/me/export`, {
        headers: { Authorization: `Bearer ${userA.token}` },
      });
      assert.strictEqual(expRes.status, 200, `Export failed: ${expRes.status}`);
      assert.strictEqual(expRes.body.user?.id, userA.userId);
      assert.ok(expRes.body.exportedAt);

      const delRes = await httpJson(`${baseUrl}/api/me/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },
        body: JSON.stringify({ confirm: 'DELETE' }),
      });
      assert.strictEqual(delRes.status, 200, `Delete account failed: ${delRes.status}`);

      const { data: deletedUser } = await adminDb.from('users').select('deleted_at, name').eq('id', userA.userId).single();
      assert.ok(deletedUser?.deleted_at, 'users.deleted_at must be set immediately');

      const pubProf = await httpJson(`${baseUrl}/api/public/founders/${userA.userId}`);
      assert.strictEqual(pubProf.status, 404, 'Deleted user public profile must return 404 immediately');
    });
  } finally {
    for (const uid of createdUserIds) {
      await adminDb.from('explorer_profiles').delete().eq('user_id', uid);
      await adminDb.from('users').delete().eq('id', uid);
      try {
        await adminDb.auth.admin.deleteUser(uid);
      } catch {}
    }
    proc.kill('SIGKILL');
    console.log(`\nPART 7 SUMMARY: ${passed}/${passed + failed} passed`);
    if (failed > 0) process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
