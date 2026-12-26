/**
 * Part 2 Fail-First Integration Test (Sparks as Real Discussions: Items 7-11)
 * Runs against local Supabase (ALLOW_LOCAL_STORE=false) and real HTTP server.
 */
import assert from 'assert';
import crypto from 'crypto';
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

async function createAuthUser(apiUrl: string, anonKey: string, admin: any, email: string, name: string) {
  const password = 'Password123!';
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (error || !created?.user) throw new Error(`createUser failed: ${error?.message}`);

  const anon = createClient(apiUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: signed, error: signErr } = await anon.auth.signInWithPassword({ email, password });
  if (signErr || !signed?.session) throw new Error(`signIn failed: ${signErr?.message}`);

  await admin.from('users').upsert({
    id: created.user.id,
    email,
    name,
    role: 'FOUNDER',
    status: 'ACTIVE',
    subscription_plan: 'FREE',
  });
  return { userId: created.user.id, token: signed.session.access_token, email, name };
}

async function startServer(envVars: Record<string, string>): Promise<{ proc: ChildProcess; baseUrl: string }> {
  const port = 5095;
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

async function run() {
  const env = getLocalSupabaseEnv();
  const runtimeEnv: Record<string, string> = {
    SUPABASE_URL: env.apiUrl,
    SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
    SUPABASE_ANON_KEY: env.anonKey,
    ALLOW_LOCAL_STORE: 'false',
    HUDDLES_ENABLED: 'true',
    NODE_ENV: 'test',
    IDENTITY_HASH_SECRET: 'part2-test-identity-secret-32chars',
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: 'test-admin-password-p2',
    ADMIN_TOKEN_SECRET: 'part2-admin-token-secret-32chars',
  };
  Object.assign(process.env, runtimeEnv);

  const supabase = createClient(env.apiUrl, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const suffix = crypto.randomBytes(4).toString('hex');
  const results: Array<{ name: string; pass: boolean; err?: string }> = [];
  const createdUsers: string[] = [];
  const createdSparks: string[] = [];
  const createdDomains: string[] = [];
  const createdExplorers: string[] = [];

  const check = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
      console.log(`[PASS] ${name}`);
      results.push({ name, pass: true });
    } catch (e: any) {
      console.error(`[FAIL] ${name}: ${e?.message || e}`);
      results.push({ name, pass: false, err: e?.message || String(e) });
    }
  };

  const { proc, baseUrl } = await startServer(runtimeEnv);

  try {
    const founder = await createAuthUser(env.apiUrl, env.anonKey, supabase, `p2f-${suffix}@example.com`, 'Priya Founder');
    const commenter = await createAuthUser(env.apiUrl, env.anonKey, supabase, `p2c-${suffix}@example.com`, 'Rohan Commenter');
    const bannedUser = await createAuthUser(env.apiUrl, env.anonKey, supabase, `p2b-${suffix}@example.com`, 'Banned User');
    createdUsers.push(founder.userId, commenter.userId, bannedUser.userId);

    const expUsers: Array<{ userId: string; token: string; expId: string }> = [];
    for (let i = 0; i < 4; i++) {
      const u = await createAuthUser(env.apiUrl, env.anonKey, supabase, `p2e${i}-${suffix}@example.com`, `Explorer ${i}`);
      createdUsers.push(u.userId);
      const { data: ep, error: epErr } = await supabase
        .from('explorer_profiles')
        .insert({
          user_id: u.userId,
          username: `p2exp_${i}_${suffix}`,
          display_name: `Explorer ${i}`,
          pioneer_grade: 'SCOUT',
          is_banned: false,
          linkedin_profile_url: `https://linkedin.com/in/p2exp-${i}-${suffix}`,
          linkedin_verified: true,
        })
        .select('id')
        .single();
      if (epErr || !ep) throw new Error(`Failed to seed explorer: ${epErr?.message}`);
      createdExplorers.push(ep.id);
      expUsers.push({ userId: u.userId, token: u.token, expId: ep.id });
    }

    await supabase.from('explorer_profiles').insert({
      user_id: bannedUser.userId,
      username: `p2ban_${suffix}`,
      display_name: 'Banned User',
      pioneer_grade: 'NEW',
      linkedin_profile_url: `https://linkedin.com/in/p2ban-${suffix}`,
      is_banned: true,
    });

    const d1Slug = `part2-domain-a-${suffix}`;
    const d2Slug = `part2-domain-b-${suffix}`;
    const { data: dom1 } = await supabase
      .from('domains')
      .insert({ name: `Domain A ${suffix}`, slug: d1Slug, explorer_signup_open: true })
      .select('id')
      .single();
    const { data: dom2 } = await supabase
      .from('domains')
      .insert({ name: `Domain B ${suffix}`, slug: d2Slug, explorer_signup_open: true })
      .select('id')
      .single();
    assert.ok(dom1?.id && dom2?.id, 'Domains must be created');
    createdDomains.push(dom1.id, dom2.id);

    // Assign commenter/exp0 domain to dom1
    await supabase.from('explorer_profiles').update({ domain_id: dom1.id }).eq('id', expUsers[0].expId);

    // Item 9: Spark types (idea, problem, discussion) + rejection of invalid type
    let sparkProblemId = '';
    let sparkIdeaId = '';
    let sparkDiscussionId = '';
    await check('Item 9: Spark supports spark_type idea/problem/discussion and rejects invalid type', async () => {
      const badType = await httpJson(`${baseUrl}/api/sparks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({
          domain_id: dom1.id,
          title: `Bad Type ${suffix}`,
          content: 'A comprehensive test startup description exceeding fifty characters cleanly.',
          spark_type: 'rant',
        }),
      });
      assert.strictEqual(badType.status, 400, `Expected 400 on invalid spark_type, got ${badType.status}`);

      const res1 = await httpJson(`${baseUrl}/api/sparks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({
          domain_id: dom1.id,
          title: `Problem Spark ${suffix}`,
          content: 'SME finance teams waste 12 hours weekly reconciling GST vendor invoices across WhatsApp.',
          spark_type: 'problem',
        }),
      });
      assert.strictEqual(res1.status, 201, `Create problem spark failed: ${res1.status} ${JSON.stringify(res1.body)}`);
      assert.strictEqual(res1.body?.spark_type, 'problem', 'Response must include spark_type=problem');
      sparkProblemId = res1.body.id;
      createdSparks.push(sparkProblemId);

      const res2 = await httpJson(`${baseUrl}/api/sparks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({
          domain_id: dom2.id,
          title: `Discussion Spark ${suffix}`,
          content: 'Should India-first DevTools startups price in USD or INR when selling to seed-stage teams?',
          spark_type: 'discussion',
        }),
      });
      assert.strictEqual(res2.status, 201);
      assert.strictEqual(res2.body?.spark_type, 'discussion');
      sparkDiscussionId = res2.body.id;
      createdSparks.push(sparkDiscussionId);

      const res3 = await httpJson(`${baseUrl}/api/sparks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({
          domain_id: dom1.id,
          title: `Idea Spark ${suffix}`,
          content: 'Automated GST reconciliation co-pilot connecting Tally and bank feeds with one click.',
        }),
      });
      assert.strictEqual(res3.status, 201);
      assert.strictEqual(res3.body?.spark_type, 'idea', 'Default spark_type must be idea');
      sparkIdeaId = res3.body.id;
      createdSparks.push(sparkIdeaId);
    });

    // Item 7 & RLS: Comments, 1-level replies, edit/delete owner-only, banned block, spam rate limit
    let parentCommentId = '';
    let replyCommentId = '';
    await check('Item 7 & RLS: Comments + 1-level replies + author edit/delete + ban/spam blocks + direct table locks', async () => {
      assert.ok(sparkProblemId, 'sparkProblemId required');

      // Visitor cannot comment (401)
      const anonPost = await httpJson(`${baseUrl}/api/sparks/${sparkProblemId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: 'Anonymous comment attempt here.' }),
      });
      assert.strictEqual(anonPost.status, 401, `Expected 401 for visitor comment, got ${anonPost.status}`);

      // Banned user cannot comment (403)
      const banPost = await httpJson(`${baseUrl}/api/sparks/${sparkProblemId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bannedUser.token}` },
        body: JSON.stringify({ body: 'Banned user comment attempt here.' }),
      });
      assert.strictEqual(banPost.status, 403, `Expected 403 for banned user, got ${banPost.status}`);

      // Valid signed-in user creates top-level comment
      const cRes = await httpJson(`${baseUrl}/api/sparks/${sparkProblemId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${commenter.token}` },
        body: JSON.stringify({ body: 'Every CA office I know hits this exact GST mismatch monthly.' }),
      });
      assert.strictEqual(cRes.status, 201, `Create comment failed: ${cRes.status} ${JSON.stringify(cRes.body)}`);
      parentCommentId = cRes.body?.comment?.id || cRes.body?.id;
      assert.ok(parentCommentId, 'Comment id missing');
      assert.ok(!cRes.body?.comment?.email && !cRes.body?.email, 'Comment must never leak author email');

      // 1-level reply succeeds
      const rRes = await httpJson(`${baseUrl}/api/sparks/${sparkProblemId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({ body: 'Agreed! How do those CA offices handle vendor follow-ups today?', parentId: parentCommentId }),
      });
      assert.strictEqual(rRes.status, 201, `1-level reply failed: ${rRes.status} ${JSON.stringify(rRes.body)}`);
      replyCommentId = rRes.body?.comment?.id || rRes.body?.id;

      // 2-level nested reply rejected (400 or 409)
      const deepRes = await httpJson(`${baseUrl}/api/sparks/${sparkProblemId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${commenter.token}` },
        body: JSON.stringify({ body: 'Trying to reply two levels deep here.', parentId: replyCommentId }),
      });
      assert.ok(deepRes.status === 400 || deepRes.status === 409, `Expected 400/409 for >1-level reply, got ${deepRes.status}`);

      // Another user cannot edit or delete parentCommentId (403)
      const strangerEdit = await httpJson(`${baseUrl}/api/sparks/${sparkProblemId}/comments/${parentCommentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({ body: 'Hijacked comment text' }),
      });
      assert.strictEqual(strangerEdit.status, 403, `Expected 403 editing stranger comment, got ${strangerEdit.status}`);

      const strangerDel = await httpJson(`${baseUrl}/api/sparks/${sparkProblemId}/comments/${parentCommentId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(strangerDel.status, 403, `Expected 403 deleting stranger comment, got ${strangerDel.status}`);

      // Author can edit
      const ownEdit = await httpJson(`${baseUrl}/api/sparks/${sparkProblemId}/comments/${parentCommentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${commenter.token}` },
        body: JSON.stringify({ body: 'Every CA office I know hits this exact GST mismatch weekly.' }),
      });
      assert.strictEqual(ownEdit.status, 200, `Author edit failed: ${ownEdit.status}`);

      // RLS test on spark_comments as anon, stranger, and author directly via Supabase REST
      const anonClient = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error: anonInsErr } = await anonClient.from('spark_comments').insert({ spark_id: sparkProblemId, author_id: commenter.userId, body: 'bypass' });
      assert.ok(anonInsErr, 'Anon must NOT directly INSERT spark_comments');

      const commenterClient = createClient(env.apiUrl, env.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${commenter.token}` } },
      });
      const { error: userInsErr } = await commenterClient.from('spark_comments').insert({ spark_id: sparkProblemId, author_id: commenter.userId, body: 'bypass' });
      assert.ok(userInsErr, 'Authenticated user must NOT bypass backend INSERT on spark_comments');
      const { error: userUpdErr } = await commenterClient.from('spark_comments').update({ body: 'tampered' }).eq('id', parentCommentId);
      assert.ok(userUpdErr, 'Authenticated user must NOT bypass backend UPDATE on spark_comments');

      // Author can delete their reply
      const ownDel = await httpJson(`${baseUrl}/api/sparks/${sparkProblemId}/comments/${replyCommentId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(ownDel.status, 200, `Author delete failed: ${ownDel.status}`);

      // Anti-spam rapid posting check
      let hit429 = false;
      for (let i = 0; i < 12; i++) {
        const spRes = await httpJson(`${baseUrl}/api/sparks/${sparkProblemId}/comments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${commenter.token}` },
          body: JSON.stringify({ body: `Rapid comment burst #${i} testing anti-spam rate limiter.` }),
        });
        if (spRes.status === 429) {
          hit429 = true;
          break;
        }
      }
      assert.ok(hit429, 'Expected 429 rate limit on rapid comment burst');
    });

    // Item 8 & Item 11: Comments never count toward 5 responses / Signatures / grades; rated progress accurate
    await check('Item 8 & 11: Comments never advance Spark or Signatures; ratedCount shows exact X of 5 Explorers rated', async () => {
      const { data: sparkBefore } = await supabase.from('sparks').select('interaction_count, state').eq('id', sparkProblemId).single();
      assert.strictEqual(sparkBefore?.interaction_count, 0, 'Comments must NOT increment interaction_count');
      assert.strictEqual(sparkBefore?.state, 'SPARK', 'Comments must NOT change Spark state');

      // Submit 4 Explorer reviews, but only rate 3 of them
      for (let i = 0; i < 4; i++) {
        const sub = await httpJson(`${baseUrl}/api/interactions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${expUsers[i].token}` },
          body: JSON.stringify({
            sparkId: sparkProblemId,
            founderId: founder.userId,
            content: `Deep domain analysis #${i}: pricing tiers should match GST compliance filing cadences in India.`,
          }),
        });
        assert.strictEqual(sub.status, 201, `Interaction submit #${i} failed: ${sub.status} ${JSON.stringify(sub.body)}`);
        if (i < 3) {
          const rateRes = await httpJson(`${baseUrl}/api/interactions/${sub.body.interaction.id}/rate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
            body: JSON.stringify({ rating: 5 }),
          });
          assert.strictEqual(rateRes.status, 200, `Rate #${i} failed: ${rateRes.status}`);
        }
      }

      const detail = await httpJson(`${baseUrl}/api/sparks/${sparkProblemId}`, {
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(detail.status, 200);
      assert.strictEqual(detail.body?.ratedCount, 3, `Expected ratedCount=3 of 5 rated Explorers, got ${detail.body?.ratedCount}`);
      assert.strictEqual(detail.body?.ratedTarget, 5, 'Expected ratedTarget=5');
      assert.strictEqual(detail.body?.spark_type, 'problem', 'Expected spark_type=problem on GET /api/sparks/:id');
    });

    // Item 10: Tabs (New, Active, My domain) + pagination (limit/offset/hasMore)
    await check('Item 10: Sparks feed tabs (new, active, my_domain) and pagination (limit, offset, hasMore)', async () => {
      const authHeaders = { Authorization: `Bearer ${founder.token}` };
      const p1 = await httpJson(`${baseUrl}/api/sparks?tab=new&limit=2&offset=0`, { headers: authHeaders });
      assert.strictEqual(p1.status, 200);
      assert.strictEqual(p1.body?.sparks?.length, 2, 'Expected 2 sparks on page 1');
      assert.strictEqual(p1.body?.hasMore, true, 'Expected hasMore=true');

      const p2 = await httpJson(`${baseUrl}/api/sparks?tab=new&limit=2&offset=2`, { headers: authHeaders });
      assert.strictEqual(p2.status, 200);
      const ids1 = new Set((p1.body?.sparks || []).map((s: any) => s.id));
      for (const s of p2.body?.sparks || []) {
        assert.ok(!ids1.has(s.id), 'Page 2 must not overlap Page 1');
      }

      const activeTab = await httpJson(`${baseUrl}/api/sparks?tab=active&limit=10`, { headers: authHeaders });
      assert.strictEqual(activeTab.status, 200);
      const activeIds = (activeTab.body?.sparks || []).map((s: any) => s.id);
      assert.strictEqual(activeIds[0], sparkProblemId, 'Spark with discussions + reviews should rank first on Active tab');

      const myDom = await httpJson(`${baseUrl}/api/sparks?tab=my_domain&limit=20`, {
        headers: { Authorization: `Bearer ${expUsers[0].token}` },
      });
      assert.strictEqual(myDom.status, 200);
      const myIds = new Set((myDom.body?.sparks || []).map((s: any) => s.id));
      assert.ok(myIds.has(sparkProblemId), 'My domain must include user domain Spark');
      assert.ok(!myIds.has(sparkDiscussionId), 'My domain must exclude other domain Spark');
    });

    const failed = results.filter((r) => !r.pass);
    console.log(`\nPART 2 SPARKS SUMMARY: ${results.length - failed.length}/${results.length} passed`);
    if (failed.length > 0) process.exitCode = 1;
  } finally {
    try { proc.kill(); } catch {}
    for (const sid of createdSparks) {
      await supabase.from('spark_comments').delete().eq('spark_id', sid);
      await supabase.from('interactions').delete().eq('spark_id', sid);
      await supabase.from('spotlights').delete().eq('spark_id', sid);
      await supabase.from('sparks').delete().eq('id', sid);
    }
    for (const eid of createdExplorers) {
      await supabase.from('explorer_profiles').delete().eq('id', eid);
    }
    for (const uid of createdUsers) {
      await supabase.from('explorer_profiles').delete().eq('user_id', uid);
      await supabase.from('users').delete().eq('id', uid);
      await supabase.auth.admin.deleteUser(uid).catch(() => {});
    }
    for (const did of createdDomains) {
      await supabase.from('domains').delete().eq('id', did);
    }
  }
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
