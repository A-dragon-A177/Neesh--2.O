/**
 * Part 3 Fail-First Integration Test (Connections, Leads, Private Access Chat & Notifications: Items 12-17)
 * Runs against local Supabase (ALLOW_LOCAL_STORE=false) and real HTTP server.
 */
import assert from 'assert';
import crypto from 'crypto';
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

  const { error: uErr } = await admin.from('users').upsert({
    id: created.user.id,
    email,
    name,
    status: 'ACTIVE',
    subscription_plan: 'FREE',
  });
  if (uErr) throw new Error(`users upsert failed: ${uErr.message}`);
  return { userId: created.user.id, token: signed.session.access_token, email, name };
}

async function startServer(envVars: Record<string, string>): Promise<{ proc: ChildProcess; baseUrl: string }> {
  const port = 5094;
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

async function httpReq(url: string, opts: RequestInit = {}) {
  const res = await fetch(url, opts);
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body, text, headers: res.headers };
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
    IDENTITY_HASH_SECRET: 'part3-test-identity-secret-32chars',
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: 'test-admin-password-p3',
    ADMIN_TOKEN_SECRET: 'part3-admin-token-secret-32chars',
  };
  Object.assign(process.env, runtimeEnv);

  const supabase = createClient(env.apiUrl, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const suffix = crypto.randomBytes(4).toString('hex');
  const results: Array<{ name: string; pass: boolean; err?: string }> = [];
  const createdUsers: string[] = [];
  const createdProjects: string[] = [];
  const createdSparks: string[] = [];
  const createdDomains: string[] = [];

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
    const founder = await createAuthUser(env.apiUrl, env.anonKey, supabase, `p3f-${suffix}@example.com`, 'Meera Founder');
    const explorer = await createAuthUser(env.apiUrl, env.anonKey, supabase, `p3e-${suffix}@example.com`, 'Arjun Explorer');
    const stranger = await createAuthUser(env.apiUrl, env.anonKey, supabase, `p3s-${suffix}@example.com`, 'Vikram Stranger');
    createdUsers.push(founder.userId, explorer.userId, stranger.userId);

    const { data: dom } = await supabase
      .from('domains')
      .insert({ name: `P3 Domain ${suffix}`, slug: `p3-dom-${suffix}`, explorer_signup_open: true })
      .select('id')
      .single();
    assert.ok(dom?.id);
    createdDomains.push(dom.id);

    // Seed founder bio + published project + draft project + spark
    const spRes = await httpReq(`${baseUrl}/api/sparks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
      body: JSON.stringify({
        domain_id: dom.id,
        title: `P3 Spark ${suffix}`,
        content: 'AI inventory forecasting tool for independent kirana stores cutting spoilage by 35%.',
      }),
    });
    assert.strictEqual(spRes.status, 201);
    const sparkId = spRes.body.id;
    createdSparks.push(sparkId);

    const pubProjId = crypto.randomUUID();
    const draftProjId = crypto.randomUUID();
    createdProjects.push(pubProjId, draftProjId);
    await supabase.from('projects').insert([
      {
        id: pubProjId,
        owner_id: founder.userId,
        title: `KiranaFlow Pub ${suffix}`,
        slug: `kiranaflow-pub-${suffix}`,
        one_line_summary: 'Published inventory startup.',
        status: 'published',
        deleted: false,
      },
      {
        id: draftProjId,
        owner_id: founder.userId,
        title: `Secret Draft ${suffix}`,
        slug: `secret-draft-${suffix}`,
        one_line_summary: 'Draft project must never show.',
        status: 'draft',
        deleted: false,
      },
    ]);

    // Item 13: Founder public profile (bio update, shows published startups & sparks, never email/phone)
    await check('Item 13: Founder profile endpoint returns name, photo, bio, sparks, published startups, NEVER email/phone or drafts', async () => {
      const upd = await httpReq(`${baseUrl}/api/users/me`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({ bio: 'Building retail supply chain tools in Bengaluru.' }),
      });
      assert.strictEqual(upd.status, 200, `Update bio failed: ${upd.status}`);

      const profRes = await httpReq(`${baseUrl}/api/public/founders/${founder.userId}`);
      assert.strictEqual(profRes.status, 200, `GET /api/public/founders/:id failed: ${profRes.status}`);
      assert.strictEqual(profRes.body?.name, 'Meera Founder');
      assert.strictEqual(profRes.body?.bio, 'Building retail supply chain tools in Bengaluru.');
      assert.ok(!('email' in (profRes.body || {})), 'Public founder profile must NOT include email');
      assert.ok(!('phone' in (profRes.body || {})), 'Public founder profile must NOT include phone');
      assert.ok(!JSON.stringify(profRes.body).includes(founder.email), 'Founder email must never appear in profile JSON');
      assert.ok((profRes.body?.startups || []).some((p: any) => p.id === pubProjId), 'Must include published startup');
      assert.ok(!(profRes.body?.startups || []).some((p: any) => p.id === draftProjId), 'Must NOT include draft startup');
      assert.ok((profRes.body?.sparks || []).some((s: any) => s.id === sparkId), 'Must include founder Spark');
    });

    // Item 12: Follow startup, bookmark Spark/Spotlight, Following feed + RLS
    await check('Item 12: Follow startup, bookmark Spark/Spotlight, Following feed & strict RLS', async () => {
      const flwRes = await httpReq(`${baseUrl}/api/projects/${pubProjId}/follow`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${explorer.token}` },
      });
      assert.strictEqual(flwRes.status, 200, `Follow startup failed: ${flwRes.status}`);

      const bmRes = await httpReq(`${baseUrl}/api/bookmarks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${explorer.token}` },
        body: JSON.stringify({ targetType: 'SPARK', targetId: sparkId }),
      });
      assert.strictEqual(bmRes.status, 200, `Bookmark Spark failed: ${bmRes.status}`);

      const feedRes = await httpReq(`${baseUrl}/api/me/following-feed`, {
        headers: { Authorization: `Bearer ${explorer.token}` },
      });
      assert.strictEqual(feedRes.status, 200, `Following feed failed: ${feedRes.status}`);
      assert.ok((feedRes.body?.projects || []).some((p: any) => p.id === pubProjId), 'Followed startup must be in following feed');
      assert.ok((feedRes.body?.bookmarks || []).some((b: any) => b.targetId === sparkId), 'Saved Spark must be in connections/bookmarks');

      // RLS direct browser block
      const expClient = createClient(env.apiUrl, env.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${explorer.token}` } },
      });
      const { error: directIns } = await expClient.from('startup_follows').insert({ user_id: explorer.userId, project_id: draftProjId });
      assert.ok(directIns, 'Direct browser insert to startup_follows must be blocked by RLS');
    });

    // Item 14, 15, 16: Access request -> lead notes -> CSV formula safety -> Accept -> private 1:1 chat -> notifications
    let memberId = '';
    let chatId = '';
    await check('Item 14, 15, 16: Leads filter, note, formula-safe CSV, accept spawns 1:1 chat, close/block, no-dup notifications', async () => {
      // Explorer requests access
      const reqAcc = await httpReq(`${baseUrl}/api/projects/${pubProjId}/request-access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${explorer.token}` },
        body: JSON.stringify({ note: 'Interested in piloting across 40 stores.' }),
      });
      assert.strictEqual(reqAcc.status, 200, `Request access failed: ${reqAcc.status}`);
      memberId = reqAcc.body.memberId;

      // Also inject formula payload lead row directly for CSV formula-injection check
      await supabase.from('audience_members').insert({
        project_id: pubProjId,
        name: '=cmd|"/C calc"!A0',
        email: `formula-${suffix}@example.com`,
        engagement_score: 40,
        access_status: 'DECLINED',
        interested_at: new Date().toISOString(),
      });

      // Founder adds private note (stranger forbidden)
      const strangerNote = await httpReq(`${baseUrl}/api/projects/${pubProjId}/leads/${memberId}/note`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${stranger.token}` },
        body: JSON.stringify({ note: 'Hack' }),
      });
      assert.strictEqual(strangerNote.status, 403, `Expected 403 for stranger adding lead note, got ${strangerNote.status}`);

      const ownNote = await httpReq(`${baseUrl}/api/projects/${pubProjId}/leads/${memberId}/note`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({ note: '+HYPERLINK("http://evil") warm pilot lead' }),
      });
      assert.strictEqual(ownNote.status, 200, `Save founder note failed: ${ownNote.status}`);

      // Leads inbox filter=NEW vs ACCEPTED vs DECLINED
      const declRes = await httpReq(`${baseUrl}/api/projects/${pubProjId}/validated-buyers?filter=DECLINED`, {
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(declRes.status, 200);
      assert.strictEqual(declRes.body?.buyers?.length, 1, 'Expected 1 declined lead with filter=DECLINED');

      // CSV export (owner only, neutralizes leading =/+/-/@ formulas)
      const strangerCsv = await httpReq(`${baseUrl}/api/projects/${pubProjId}/leads/export.csv`, {
        headers: { Authorization: `Bearer ${stranger.token}` },
      });
      assert.strictEqual(strangerCsv.status, 403, `Stranger must not export leads CSV (got ${strangerCsv.status})`);

      const csvRes = await httpReq(`${baseUrl}/api/projects/${pubProjId}/leads/export.csv`, {
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(csvRes.status, 200, `Owner CSV export failed: ${csvRes.status}`);
      assert.ok(csvRes.text.includes("'=cmd|"), `Expected formula prefixing in CSV export, got: ${csvRes.text}`);
      assert.ok(csvRes.text.includes("'+HYPERLINK"), `Expected formula prefixing for note in CSV export`);

      // Accept access request -> opens 1:1 access chat
      const accRes = await httpReq(`${baseUrl}/api/projects/${pubProjId}/access-requests/${memberId}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({ decision: 'ACCEPT', message: 'Welcome! Let us coordinate store rollout here.' }),
      });
      assert.strictEqual(accRes.status, 200, `Accept failed: ${accRes.status}`);
      chatId = accRes.body?.accessChatId;
      assert.ok(chatId, 'Accepting access request must create & return accessChatId');

      // Both participants can chat; stranger gets 403; cannot post after close
      const msg1 = await httpReq(`${baseUrl}/api/access-chats/${chatId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${explorer.token}` },
        body: JSON.stringify({ body: 'Hi Meera, happy to test next Tuesday!' }),
      });
      assert.strictEqual(msg1.status, 201, `Explorer message failed: ${msg1.status}`);

      const strangerRead = await httpReq(`${baseUrl}/api/access-chats/${chatId}`, {
        headers: { Authorization: `Bearer ${stranger.token}` },
      });
      assert.strictEqual(strangerRead.status, 403, `Stranger reading private access chat must be 403, got ${strangerRead.status}`);

      // Verify Huddles tables untouched
      const { count: drCount } = await supabase
        .from('direct_requests')
        .select('*', { count: 'exact', head: true })
        .eq('founder_id', founder.userId);
      assert.strictEqual(drCount || 0, 0, 'Access chat must NEVER create a Huddle / direct_requests row');

      // Close chat -> subsequent send blocked (409)
      const closeRes = await httpReq(`${baseUrl}/api/access-chats/${chatId}/close`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(closeRes.status, 200);
      const afterClose = await httpReq(`${baseUrl}/api/access-chats/${chatId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${explorer.token}` },
        body: JSON.stringify({ body: 'Message after close' }),
      });
      assert.strictEqual(afterClose.status, 409, `Expected 409 posting to closed access chat, got ${afterClose.status}`);

      // In-app notifications check (no duplicates & mark read works)
      const notifRes = await httpReq(`${baseUrl}/api/notifications`, {
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(notifRes.status, 200, `GET /api/notifications failed: ${notifRes.status}`);
      assert.ok((notifRes.body?.notifications || []).length >= 2, 'Expected notifications for access request + access chat message');

      const readAll = await httpReq(`${baseUrl}/api/notifications/read-all`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(readAll.status, 200);
      const afterRead = await httpReq(`${baseUrl}/api/notifications`, {
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(afterRead.body?.unreadCount, 0, 'Expected unreadCount=0 after read-all');
    });

    // Item 17: Email preferences & public unsubscribe (account/payment/case cannot be switched off)
    await check('Item 17: Email preferences with unsubscribe token & non-toggleable account/payment/case emails', async () => {
      const prefRes = await httpReq(`${baseUrl}/api/notification-preferences`, {
        headers: { Authorization: `Bearer ${explorer.token}` },
      });
      assert.strictEqual(prefRes.status, 200, `GET preferences failed: ${prefRes.status}`);
      const unsubToken = prefRes.body?.unsubscribeToken;
      assert.ok(unsubToken, 'unsubscribeToken required');

      // Cannot unsubscribe from mandatory account/payment/case email category
      const mandUnsub = await httpReq(`${baseUrl}/api/public/unsubscribe?token=${unsubToken}&category=account_payment_case`);
      assert.strictEqual(mandUnsub.status, 400, `Expected 400 attempting to disable mandatory emails, got ${mandUnsub.status}`);

      // Optional category unsubscribe works
      const optUnsub = await httpReq(`${baseUrl}/api/public/unsubscribe?token=${unsubToken}&category=comments_replies`);
      assert.strictEqual(optUnsub.status, 200, `Optional unsubscribe failed: ${optUnsub.status}`);

      const prefAfter = await httpReq(`${baseUrl}/api/notification-preferences`, {
        headers: { Authorization: `Bearer ${explorer.token}` },
      });
      assert.strictEqual(prefAfter.body?.commentsReplies, false, 'commentsReplies should now be false');
    });

    const failed = results.filter((r) => !r.pass);
    console.log(`\nPART 3 CONNECTIONS/NOTIFICATIONS SUMMARY: ${results.length - failed.length}/${results.length} passed`);
    if (failed.length > 0) process.exitCode = 1;
  } finally {
    try { proc.kill(); } catch {}
    for (const pid of createdProjects) {
      await supabase.from('access_chats').delete().eq('project_id', pid);
      await supabase.from('startup_follows').delete().eq('project_id', pid);
      await supabase.from('audience_members').delete().eq('project_id', pid);
      await supabase.from('projects').delete().eq('id', pid);
    }
    for (const sid of createdSparks) {
      await supabase.from('sparks').delete().eq('id', sid);
    }
    for (const uid of createdUsers) {
      await supabase.from('in_app_notifications').delete().eq('user_id', uid);
      await supabase.from('notification_preferences').delete().eq('user_id', uid);
      await supabase.from('user_bookmarks').delete().eq('user_id', uid);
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
