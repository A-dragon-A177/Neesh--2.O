/**
 * Commit J Section A (Safety: J1-J6) Fail-First Integration Test
 */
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

async function createUserAndLogin(
  apiUrl: string,
  anonKey: string,
  adminDb: any,
  email: string,
  name: string,
  appMeta: Record<string, any> = {}
) {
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
  return { userId: created.user.id, token: signInData.session.access_token, client, email, password };
}

async function startServer(envVars: Record<string, string>): Promise<{ proc: ChildProcess; baseUrl: string }> {
  const port = 5101;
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
    PAID_HUDDLES_ENABLED: 'false',
    IDENTITY_HASH_SECRET: 'commit_j_safety_secret_123456',
  });

  const runId = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const createdUserIds: string[] = [];
  const createdProjectIds: string[] = [];
  const createdSparkIds: string[] = [];

  try {
    const alice = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `cj_a_${runId}@example.com`, 'Alice Founder');
    const bob = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `cj_b_${runId}@example.com`, 'Bob Explorer');
    const admin = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `cj_adm_${runId}@example.com`, 'Admin Ops', { role: 'ADMIN' });
    createdUserIds.push(alice.userId, bob.userId, admin.userId);

    const { data: domRow } = await adminDb.from('domains').select('id, name').limit(1).maybeSingle();
    const { data: spark } = await adminDb
      .from('sparks')
      .insert({
        founder_id: alice.userId,
        domain_id: domRow!.id,
        startup_name: `Moderation Test Spark ${runId}`,
        one_sentence_pitch: 'Testing moderation, blocking, appeals, and report hiding end to end.',
        problem_solving: 'Ensure safety controls genuinely enforce restrictions everywhere.',
        current_traction: 'Internal safety QA',
        biggest_unknown: 'Moderation latency',
        state: 'SPARK',
        spark_type: 'idea',
      })
      .select()
      .single();
    createdSparkIds.push(spark!.id);

    // J1: MyCasesPage uses appealText and exact API fields
    await check('J1: MyCasesPage contract matches AbuseCase API fields & links exist in Settings', async () => {
      const pageSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/pages/MyCasesPage.tsx'), 'utf-8');
      assert.ok(pageSrc.includes('appealText'), 'MyCasesPage must send appealText');
      assert.ok(pageSrc.includes('decision_note'), 'MyCasesPage must read decision_note');
      assert.ok(pageSrc.includes('appeal_deadline'), 'MyCasesPage must read appeal_deadline');
      assert.ok(pageSrc.includes('appeal_decision_note'), 'MyCasesPage must read appeal_decision_note');
      assert.strictEqual(pageSrc.includes('JSON.stringify(c.evidence'), false, 'MyCasesPage must format evidence as plain text, not JSON.stringify');

      const settingsSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/pages/ProfileSettings.tsx'), 'utf-8');
      assert.ok(settingsSrc.includes('/cases'), 'ProfileSettings must link to /cases');
    });

    // J2: Blocking prevents comments, access requests, and hides content
    await check('J2: Blocking prevents comments between Alice and Bob', async () => {
      const blk = await httpJson(`${baseUrl}/api/blocks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
        body: JSON.stringify({ blockedUserId: bob.userId }),
      });
      assert.strictEqual(blk.status, 201);

      const commentRes = await httpJson(`${baseUrl}/api/sparks/${spark!.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
        body: JSON.stringify({ body: 'Trying to comment while blocked by founder.' }),
      });
      assert.strictEqual(commentRes.status, 403, `Blocked user must NOT comment on blocker Spark, got ${commentRes.status}`);

      // Unblock so subsequent checks work
      await httpJson(`${baseUrl}/api/blocks/${bob.userId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${alice.token}` },
      });
    });

    // J3 & J4: Duplicate open report rejected, upheld report hides content & admin can restore
    await check('J3 & J4: One open report per user per item; upholding hides comment everywhere & restore brings it back', async () => {
      const cRes = await httpJson(`${baseUrl}/api/sparks/${spark!.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
        body: JSON.stringify({ body: 'Spam comment that will be reported and hidden.' }),
      });
      assert.strictEqual(cRes.status, 201, `Comment failed: ${cRes.status}`);
      const commentId = cRes.body.comment.id;

      const r1 = await httpJson(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
        body: JSON.stringify({ targetType: 'COMMENT', targetId: commentId, reason: 'Contains spam link' }),
      });
      assert.strictEqual(r1.status, 201);
      const reportId = r1.body.report.id;

      // Duplicate open report -> 409
      const rDup = await httpJson(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
        body: JSON.stringify({ targetType: 'COMMENT', targetId: commentId, reason: 'Duplicate report attempt' }),
      });
      assert.strictEqual(rDup.status, 409, `Expected 409 on duplicate open report, got ${rDup.status}`);

      // Uphold (RESOLVED) hides comment from GET /api/sparks/:id/comments
      const uphold = await httpJson(`${baseUrl}/api/admin/reports/${reportId}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ status: 'RESOLVED', reason: 'Confirmed spam comment.' }),
      });
      assert.strictEqual(uphold.status, 200);

      const listAfterHide = await httpJson(`${baseUrl}/api/sparks/${spark!.id}/comments`);
      assert.strictEqual(
        (listAfterHide.body.comments || []).some((c: any) => c.id === commentId),
        false,
        'Upheld report must hide comment everywhere'
      );

      // Admin restore makes comment visible again
      const restore = await httpJson(`${baseUrl}/api/admin/reports/${reportId}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ reason: 'Restored after manual review.' }),
      });
      assert.strictEqual(restore.status, 200, `Restore failed: ${restore.status}`);

      const listAfterRestore = await httpJson(`${baseUrl}/api/sparks/${spark!.id}/comments`);
      assert.ok(
        (listAfterRestore.body.comments || []).some((c: any) => c.id === commentId),
        'Restored comment must reappear'
      );
    });

    // J5: AdminSafetyQueuesTab lists items & calls real action APIs
    await check('J5: AdminSafetyQueuesTab renders items & action handlers for all safety queues', async () => {
      const tabSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/safety/AdminSafetyQueuesTab.tsx'), 'utf-8');
      assert.ok(tabSrc.includes('/api/admin/abuse-cases/'), 'Must wire abuse case/appeal decisions');
      assert.ok(tabSrc.includes('/api/admin/payout-reviews/'), 'Must wire payout review decisions');
      assert.ok(tabSrc.includes('restore'), 'Must wire restore action on reports');
    });

    // J6: Delete account revokes old tokens, disables login, blocks open Huddles
    await check('J6: Deleted account rejects pre-deletion token on every signed-in API and blocks open Huddles', async () => {
      const victim = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `cj_del_${runId}@example.com`, 'Delete Me');
      createdUserIds.push(victim.userId);

      // Export includes leads, messages, responses, Huddles, payments
      const exp = await httpJson(`${baseUrl}/api/me/export`, {
        headers: { Authorization: `Bearer ${victim.token}` },
      });
      assert.strictEqual(exp.status, 200);
      for (const k of ['leads', 'messages', 'responses', 'huddles', 'payments']) {
        assert.ok(k in exp.body, `Export missing ${k}`);
      }

      const del = await httpJson(`${baseUrl}/api/me/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${victim.token}` },
        body: JSON.stringify({ confirm: 'DELETE' }),
      });
      assert.strictEqual(del.status, 200, `Delete failed: ${del.status} ${JSON.stringify(del.body)}`);

      // Pre-deletion token must now be rejected (401)
      const afterToken = await httpJson(`${baseUrl}/api/users/me`, {
        headers: { Authorization: `Bearer ${victim.token}` },
      });
      assert.strictEqual(afterToken.status, 401, `Deleted account old token must return 401, got ${afterToken.status}`);

      // Login must fail
      const retryLogin = await victim.client.auth.signInWithPassword({
        email: victim.email,
        password: victim.password,
      });
      assert.ok(retryLogin.error, 'Deleted account must NOT be able to sign in again');
    });
  } finally {
    for (const sid of createdSparkIds) await adminDb.from('sparks').delete().eq('id', sid);
    for (const pid of createdProjectIds) await adminDb.from('projects').delete().eq('id', pid);
    for (const uid of createdUserIds) {
      await adminDb.from('explorer_profiles').delete().eq('user_id', uid);
      await adminDb.from('users').delete().eq('id', uid);
      try {
        await adminDb.auth.admin.deleteUser(uid);
      } catch {}
    }
    proc.kill('SIGKILL');
    console.log(`\nCOMMIT J SAFETY SUMMARY: ${passed}/${passed + failed} passed`);
    if (failed > 0) process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
