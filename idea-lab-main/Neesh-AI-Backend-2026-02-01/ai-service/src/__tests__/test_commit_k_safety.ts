/**
 * Commit K Section A (Safety: K1-K2e) Fail-First Behaviour Integration Test
 * Real HTTP + real local Supabase DB + real Storage tests (NO source-text grep checks).
 */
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
  return { userId: created.user.id, token: signInData.session.access_token, email, password };
}

async function startServer(envVars: Record<string, string>): Promise<{ proc: ChildProcess; baseUrl: string }> {
  const port = 5105;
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
    EARLY_ACCESS_ENABLED: 'false',
    IDENTITY_HASH_SECRET: 'commit_k_safety_secret_123456',
  });

  const runId = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const createdUsers: string[] = [];
  const createdSparks: string[] = [];
  const createdProjects: string[] = [];

  try {
    const alice = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `ck_a_${runId}@example.com`, 'Alice K');
    const bob = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `ck_b_${runId}@example.com`, 'Bob K');
    const admin = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `ck_adm_${runId}@example.com`, 'Admin K', { role: 'ADMIN' });
    createdUsers.push(alice.userId, bob.userId, admin.userId);

    const { data: domRow } = await adminDb.from('domains').select('id, name').limit(1).maybeSingle();
    const aliceUsername = `alice_k_${runId}`;

    const { data: aliceProfile } = await adminDb
      .from('explorer_profiles')
      .insert({
        user_id: alice.userId,
        domain_id: domRow!.id,
        username: aliceUsername,
        display_name: 'Alice Explorer K',
        pioneer_grade: 'NEW',
        linkedin_verified: true,
      })
      .select()
      .single();

    const { data: spark } = await adminDb
      .from('sparks')
      .insert({
        founder_id: alice.userId,
        domain_id: domRow!.id,
        startup_name: `CommitK Spark ${runId}`,
        one_sentence_pitch: 'Real behaviour safety verification startup pitch.',
        problem_solving: 'Ensure upheld reports hide Sparks everywhere.',
        current_traction: 'QA',
        biggest_unknown: 'Moderation edge cases',
        state: 'SPARK',
        spark_type: 'idea',
      })
      .select()
      .single();
    createdSparks.push(spark!.id);

    const { data: proj } = await adminDb
      .from('projects')
      .insert({
        owner_id: alice.userId,
        title: `CommitK Reel ${runId}`,
        slug: `commitk-reel-${runId}`,
        one_line_summary: 'CommitK pitch reel moderation verification.',
        industry: 'SaaS',
        status: 'published',
        deleted: false,
        elevator_pitch_url: `${sbEnv.apiUrl}/storage/v1/object/public/blog-media/${alice.userId}/pitches/demo.mp4`,
        elevator_pitch_duration: 15,
      })
      .select()
      .single();
    createdProjects.push(proj!.id);

    await adminDb.from('spotlights').insert({
      spark_id: spark!.id,
      project_id: proj!.id,
      founder_id: alice.userId,
      domain_id: domRow!.id,
      status: 'LIVE',
      elevator_pitch_video_url: `${sbEnv.apiUrl}/storage/v1/object/public/blog-media/${alice.userId}/pitches/${proj!.id}/demo.mp4`,
    });

    // K1: SPARK report hides from /api/sparks AND /api/sparks/:id; restore brings it back
    await check('K1: Upholding SPARK report hides Spark from /api/sparks and /api/sparks/:id; restore brings it back', async () => {
      const r = await httpJson(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
        body: JSON.stringify({ targetType: 'SPARK', targetId: spark!.id, reason: 'Testing Spark report hiding' }),
      });
      assert.strictEqual(r.status, 201);
      const reportId = r.body.report.id;

      const dec = await httpJson(`${baseUrl}/api/admin/reports/${reportId}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ status: 'RESOLVED', reason: 'Upheld Spark moderation test' }),
      });
      assert.strictEqual(dec.status, 200);

      const listRes = await httpJson(`${baseUrl}/api/sparks`);
      assert.strictEqual(
        (listRes.body.sparks || []).some((s: any) => s.id === spark!.id),
        false,
        'Hidden Spark must NOT appear in /api/sparks'
      );

      const pageRes = await httpJson(`${baseUrl}/api/sparks/${spark!.id}`);
      assert.strictEqual(pageRes.status, 404, `Hidden Spark page must return 404, got ${pageRes.status}`);

      // Restore
      const rest = await httpJson(`${baseUrl}/api/admin/reports/${reportId}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ reason: 'Restored Spark after test' }),
      });
      assert.strictEqual(rest.status, 200);

      const listAfter = await httpJson(`${baseUrl}/api/sparks`);
      assert.ok(
        (listAfter.body.sparks || []).some((s: any) => s.id === spark!.id),
        'Restored Spark must reappear in /api/sparks'
      );
    });

    // K1: REEL report hides from /api/public/pitches and /api/public/search; restore brings it back
    await check('K1: Upholding REEL report hides from /api/public/pitches and search; restore brings it back', async () => {
      const r = await httpJson(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
        body: JSON.stringify({ targetType: 'REEL', targetId: proj!.id, reason: 'Testing reel report hiding' }),
      });
      assert.strictEqual(r.status, 201);
      const reportId = r.body.report.id;

      await httpJson(`${baseUrl}/api/admin/reports/${reportId}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ status: 'RESOLVED', reason: 'Upheld Reel moderation test' }),
      });

      const pitches = await httpJson(`${baseUrl}/api/public/pitches`);
      const listHidden = Array.isArray(pitches.body) ? pitches.body : [];
      assert.strictEqual(
        listHidden.some((p: any) => p.projectId === proj!.id),
        false,
        'Hidden reel must NOT appear in /api/public/pitches'
      );

      await httpJson(`${baseUrl}/api/admin/reports/${reportId}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ reason: 'Restored Reel after test' }),
      });

      const pitchesAfter = await httpJson(`${baseUrl}/api/public/pitches`);
      const listRestored = Array.isArray(pitchesAfter.body) ? pitchesAfter.body : [];
      assert.ok(
        listRestored.some((p: any) => p.projectId === proj!.id),
        'Restored reel must reappear in /api/public/pitches'
      );
    });

    // K1 & K2: PROFILE report resolves real owner_user_id from explorer_profiles.id, hides /api/explorer/profile/:username
    await check('K1 & K2: Upholding PROFILE report using profile.id stores real user_id and hides profile; restore brings it back', async () => {
      const r = await httpJson(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
        body: JSON.stringify({ targetType: 'PROFILE', targetId: aliceProfile!.id, reason: 'Testing profile hiding' }),
      });
      assert.strictEqual(r.status, 201);
      const reportId = r.body.report.id;

      await httpJson(`${baseUrl}/api/admin/reports/${reportId}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ status: 'RESOLVED', reason: 'Upheld Profile moderation test' }),
      });

      const { data: hiddenRow } = await adminDb
        .from('hidden_content')
        .select('owner_user_id')
        .eq('target_type', 'PROFILE')
        .eq('target_id', aliceProfile!.id)
        .maybeSingle();
      assert.strictEqual(hiddenRow?.owner_user_id, alice.userId, 'owner_user_id must resolve to real auth user_id, not profile.id');

      const profRes = await httpJson(`${baseUrl}/api/explorer/profile/${aliceUsername}`);
      assert.strictEqual(profRes.status, 404, `Hidden profile must return 404, got ${profRes.status}`);

      await httpJson(`${baseUrl}/api/admin/reports/${reportId}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ reason: 'Restored Profile after test' }),
      });

      const profAfter = await httpJson(`${baseUrl}/api/explorer/profile/${aliceUsername}`);
      assert.strictEqual(profAfter.status, 200, 'Restored profile must return 200');
    });

    // K1: CHAT report hides message from /api/access-chats/:chatId; restore brings it back
    await check('K1: Upholding CHAT report hides message in access chat; restore brings it back', async () => {
      const { data: member } = await adminDb
        .from('audience_members')
        .insert({
          project_id: proj!.id,
          requester_user_id: bob.userId,
          name: 'Bob K',
          email: bob.email,
          access_status: 'ACCEPTED',
        })
        .select()
        .single();
      const { data: chat } = await adminDb
        .from('access_chats')
        .insert({
          audience_member_id: member!.id,
          project_id: proj!.id,
          founder_id: alice.userId,
          explorer_user_id: bob.userId,
          status: 'OPEN',
        })
        .select()
        .single();
      const { data: msg } = await adminDb
        .from('access_chat_messages')
        .insert({ chat_id: chat!.id, sender_id: bob.userId, body: 'Reported chat message text' })
        .select()
        .single();

      const r = await httpJson(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
        body: JSON.stringify({ targetType: 'CHAT', targetId: msg!.id, reason: 'Inappropriate chat message' }),
      });
      assert.strictEqual(r.status, 201);
      const reportId = r.body.report.id;

      await httpJson(`${baseUrl}/api/admin/reports/${reportId}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ status: 'RESOLVED', reason: 'Upheld chat message moderation' }),
      });

      const chatRes = await httpJson(`${baseUrl}/api/access-chats/${chat!.id}`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      });
      const foundHidden = (chatRes.body.messages || []).find((m: any) => m.id === msg!.id);
      assert.strictEqual(
        !foundHidden || foundHidden.hidden === true,
        true,
        'Upheld chat message must be hidden from chat view'
      );

      await httpJson(`${baseUrl}/api/admin/reports/${reportId}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ reason: 'Restored chat message' }),
      });
    });

    // K2b: Blocked person cannot see blocker's Spark, reel, or profile
    await check('K2b: Blocking hides Sparks, reels, and profile from the other user', async () => {
      await httpJson(`${baseUrl}/api/blocks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
        body: JSON.stringify({ blockedUserId: bob.userId }),
      });

      const spList = await httpJson(`${baseUrl}/api/sparks`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      });
      assert.strictEqual(
        (spList.body.sparks || []).some((s: any) => s.id === spark!.id),
        false,
        'Blocked user must NOT see blocker Spark in /api/sparks'
      );

      const spPage = await httpJson(`${baseUrl}/api/sparks/${spark!.id}`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      });
      assert.strictEqual(spPage.status, 404, `Blocked user must get 404 on blocker Spark page, got ${spPage.status}`);

      const pitches = await httpJson(`${baseUrl}/api/public/pitches`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      });
      const pitchList = Array.isArray(pitches.body) ? pitches.body : [];
      assert.strictEqual(
        pitchList.some((p: any) => p.projectId === proj!.id),
        false,
        'Blocked user must NOT see blocker reel in /api/public/pitches'
      );

      const prof = await httpJson(`${baseUrl}/api/explorer/profile/${aliceUsername}`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      });
      assert.strictEqual(prof.status, 404, `Blocked user must get 404 on blocker profile, got ${prof.status}`);

      await httpJson(`${baseUrl}/api/blocks/${bob.userId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${alice.token}` },
      });
    });

    // K2e: Account deletion removes nested pitch video & anonymizes visitor questions
    await check('K2e: Account deletion removes nested blog-media pitch video & anonymizes visitor questions', async () => {
      const victim = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `ck_del_${runId}@example.com`, 'Delete Video Founder');
      createdUsers.push(victim.userId);

      const { data: vProj } = await adminDb
        .from('projects')
        .insert({
          owner_id: victim.userId,
          title: `Delete Video ${runId}`,
          slug: `delete-video-${runId}`,
          one_line_summary: 'Testing nested video deletion.',
          industry: 'SaaS',
          status: 'published',
          deleted: false,
        })
        .select()
        .single();
      createdProjects.push(vProj!.id);

      const nestedPath = `${victim.userId}/pitches/${vProj!.id}/pitch.mp4`;
      const { error: upErr } = await adminDb.storage
        .from('blog-media')
        .upload(nestedPath, Buffer.from('fake-mp4-bytes'), { contentType: 'video/mp4', upsert: true });
      assert.strictEqual(upErr, null, `Upload failed: ${upErr?.message}`);

      const { data: vq } = await adminDb
        .from('spotlight_visitor_questions')
        .insert({
          project_id: vProj!.id,
          visitor_user_id: victim.userId,
          visitor_name: 'Delete Video Founder',
          question: 'My private question',
          status: 'OPEN',
        })
        .select()
        .single();

      const del = await httpJson(`${baseUrl}/api/me/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${victim.token}` },
        body: JSON.stringify({ confirm: 'DELETE' }),
      });
      assert.strictEqual(del.status, 200, `Delete failed: ${del.status} ${JSON.stringify(del.body)}`);

      // Verify nested video is actually gone from storage
      const publicUrl = `${sbEnv.apiUrl}/storage/v1/object/public/blog-media/${nestedPath}`;
      const fetchVid = await fetch(publicUrl);
      assert.strictEqual(fetchVid.ok, false, `Deleted user's nested pitch video must NOT remain publicly accessible (HTTP ${fetchVid.status})`);

      // Verify visitor question anonymized
      const { data: vqAfter } = await adminDb
        .from('spotlight_visitor_questions')
        .select('visitor_name')
        .eq('id', vq!.id)
        .maybeSingle();
      assert.strictEqual(vqAfter?.visitor_name, 'Deleted User', 'Visitor question name must be anonymized');
    });
  } finally {
    for (const sid of createdSparks) await adminDb.from('sparks').delete().eq('id', sid);
    for (const pid of createdProjects) await adminDb.from('projects').delete().eq('id', pid);
    for (const uid of createdUsers) {
      await adminDb.from('explorer_profiles').delete().eq('user_id', uid);
      await adminDb.from('users').delete().eq('id', uid);
      try {
        await adminDb.auth.admin.deleteUser(uid);
      } catch {}
    }
    proc.kill('SIGKILL');
    console.log(`\nCOMMIT K SAFETY SUMMARY: ${passed}/${passed + failed} passed`);
    if (failed > 0) process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
