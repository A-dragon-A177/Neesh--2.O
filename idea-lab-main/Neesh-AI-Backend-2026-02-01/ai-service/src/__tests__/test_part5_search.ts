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
  return { userId: created.user.id, token: signInData.session.access_token, client, email };
}

async function startServer(envVars: Record<string, string>): Promise<{ proc: ChildProcess; baseUrl: string }> {
  const port = 5097;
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
    IDENTITY_HASH_SECRET: 'part5_search_secret_12345',
    DISABLE_EXTERNAL_AI: 'true',
  });

  const runId = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const createdUserIds: string[] = [];
  const createdProjectIds: string[] = [];
  const createdSparkIds: string[] = [];

  try {
    const founder1 = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `p5_f1_${runId}@example.com`, 'Priya Kirana');
    const founderBanned = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `p5_fb_${runId}@example.com`, 'Banned Founder');
    const visitor = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `p5_v1_${runId}@example.com`, 'Visitor Alex');
    createdUserIds.push(founder1.userId, founderBanned.userId, visitor.userId);

    // Ban founderBanned via explorer_profiles.is_banned
    const { error: banEpErr } = await adminDb.from('explorer_profiles').insert({
      user_id: founderBanned.userId,
      username: `banned_${runId}`,
      display_name: 'Banned Founder',
      pioneer_grade: 'NEW',
      is_banned: true,
    });
    assert.ok(!banEpErr, `Ban setup failed: ${banEpErr?.message}`);

    const { data: domainRow } = await adminDb.from('domains').select('id, name, slug').limit(1).maybeSingle();
    const domId = domainRow!.id;
    const domName = domainRow!.name;

    // 1. Published Spotlight (StockSense)
    const { data: pubProj } = await adminDb
      .from('projects')
      .insert({
        owner_id: founder1.userId,
        title: `StockSense Kirana ${runId}`,
        slug: `stocksense-${runId}`,
        one_line_summary: 'Tools that help small shops manage stock and supplier reorders',
        description: 'Barcode stock tracking and low-inventory alerts for kirana stores',
        industry: domName,
        status: 'published',
      })
      .select()
      .single();
    createdProjectIds.push(pubProj!.id);

    // Upload KB document (default opt-out kb_searchable_in_search = false)
    await httpJson(`${baseUrl}/api/documents/project/${pubProj!.id}/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder1.token}` },
      body: JSON.stringify({
        title: 'Private Supplier Terms',
        text: 'SECRET_KB_PHRASE_X99: Exclusive wholesale mandi discount terms for StockSense.',
      }),
    });

    // 2. Draft project containing secret phrase (must NEVER appear)
    const { data: draftProj } = await adminDb
      .from('projects')
      .insert({
        owner_id: founder1.userId,
        title: `Draft Hidden Stock ${runId}`,
        slug: `draft-hidden-${runId}`,
        one_line_summary: 'DRAFT_SECRET_STOCK manage stock invisibly',
        status: 'draft',
      })
      .select()
      .single();
    createdProjectIds.push(draftProj!.id);

    // 3. Banned founder published project (must NEVER appear)
    const { data: bannedProj } = await adminDb
      .from('projects')
      .insert({
        owner_id: founderBanned.userId,
        title: `Banned Shop Stock ${runId}`,
        slug: `banned-shop-${runId}`,
        one_line_summary: 'Banned startup that helps manage stock',
        status: 'published',
      })
      .select()
      .single();
    createdProjectIds.push(bannedProj!.id);

    // 4. Open Spark matching search
    const { data: openSpark, error: sparkErr } = await adminDb
      .from('sparks')
      .insert({
        founder_id: founder1.userId,
        domain_id: domId,
        startup_name: `ShopLedger Spark ${runId}`,
        one_sentence_pitch: 'Daily voice ledger tool that helps small shops manage stock and supplier credit easily.',
        problem_solving: 'Kirana owners lose track of shelf stock expiry dates and fast-moving SKU inventory.',
        current_traction: 'Pilot with 5 kirana shops tracking daily inventory',
        biggest_unknown: 'Offline sync reliability on low-end Android phones',
        state: 'SPARK',
        spark_type: 'problem',
      })
      .select()
      .single();
    assert.ok(openSpark, `Spark insert failed: ${sparkErr?.message}`);
    createdSparkIds.push(openSpark.id);

    // Private note inside audience_members (must NEVER appear in search)
    await adminDb.from('audience_members').insert({
      project_id: pubProj!.id,
      email: visitor.email,
      name: 'Visitor Alex',
      founder_note: 'PRIVATE_FOUNDER_NOTE_Z44 manage stock VIP lead',
      feedback_text: 'Interesting demo',
    });

    // Trigger page indexing
    await httpJson(`${baseUrl}/api/projects/${pubProj!.id}/blog`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder1.token}` },
      body: JSON.stringify({
        heading: `StockSense Kirana ${runId}`,
        introduction: 'Real-time barcode stock alerts for small retail shops.',
        content: 'Owners track expiry dates and reorder sugar and pulses before stockouts.',
      }),
    });

    // Check 1 (Items 24, 25, 26, 29): Logged-out search finds Spotlight + Spark, excludes drafts/banned/leads/opt-out KB, gives whyMatched + cited AI answer
    await check('Items 24-26, 29: Logged-out search finds published Spotlight & open Spark, excludes drafts/banned/leads & respects filters', async () => {
      const res = await httpJson(
        `${baseUrl}/api/public/search?q=${encodeURIComponent('tools that help small shops manage stock')}`
      );
      assert.strictEqual(res.status, 200, `Search failed: ${res.status} ${JSON.stringify(res.body)}`);
      const results = res.body?.results || [];
      assert.ok(results.some((r: any) => r.id === pubProj!.id), 'Published Spotlight must match');
      assert.ok(results.some((r: any) => r.id === openSpark!.id), 'Open Spark must match');
      assert.strictEqual(results.some((r: any) => r.id === draftProj!.id), false, 'Drafts must NEVER appear in search');
      assert.strictEqual(results.some((r: any) => r.id === bannedProj!.id), false, 'Banned founders must NEVER appear in search');
      for (const item of results) {
        assert.ok(item.whyMatched && String(item.whyMatched).trim().length > 5, 'Every result needs a 1-line whyMatched reason');
        assert.ok(item.url, 'Every result needs a link url');
      }
      assert.ok(res.body.aiAnswer && Array.isArray(res.body.citations) && res.body.citations.length >= 1, 'Search must include cited AI answer');

      // Ensure private lead notes & opt-out KB NEVER leak
      const secretRes = await httpJson(`${baseUrl}/api/public/search?q=PRIVATE_FOUNDER_NOTE_Z44`);
      assert.strictEqual((secretRes.body?.results || []).length, 0, 'Private founder notes must NEVER appear in search');

      const kbOffRes = await httpJson(`${baseUrl}/api/public/search?q=SECRET_KB_PHRASE_X99`);
      assert.strictEqual((kbOffRes.body?.results || []).length, 0, 'KB must NOT be searched while kb_searchable_in_search=false');

      // Opt KB in -> now searchable!
      const optRes = await httpJson(`${baseUrl}/api/projects/${pubProj!.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder1.token}` },
        body: JSON.stringify({ kbSearchableInSearch: true }),
      });
      assert.strictEqual(optRes.status, 200);
      const kbOnRes = await httpJson(`${baseUrl}/api/public/search?q=SECRET_KB_PHRASE_X99`);
      assert.ok((kbOnRes.body?.results || []).some((r: any) => r.id === pubProj!.id), 'KB must be searchable once founder opts in');

      // Filter by type=sparks
      const sparksOnly = await httpJson(`${baseUrl}/api/public/search?q=manage%20stock&type=sparks`);
      assert.ok((sparksOnly.body?.results || []).every((r: any) => r.entityType === 'SPARK'), 'type=sparks must filter only Sparks');
      // Filter by domain
      const domRes = await httpJson(`${baseUrl}/api/public/search?q=manage%20stock&domain=${encodeURIComponent(domName)}`);
      assert.ok((domRes.body?.results || []).length >= 1, 'domain filter should match matching domain');
    });

    // Check 2 (Item 27): Weak match CTA + Post as Spark suggestion
    await check('Item 27: Weak match sets weakMatch=true and offers Post this as a Spark', async () => {
      const res = await httpJson(`${baseUrl}/api/public/search?q=cryogenic%20quantum%20banana%20teleporter`);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.weakMatch, true, 'Unknown query should set weakMatch=true');
      assert.ok(String(res.body.postSparkCta || '').includes('Post this as a Spark'), 'Should return Post this as a Spark CTA');
    });

    // Check 3 (Item 28): Cache repeated searches + RLS on search cache table
    await check('Item 28: Repeated identical search hits cache and search tables lock anon/visitor via RLS', async () => {
      const q = encodeURIComponent(`stocksense kirana ${runId}`);
      const first = await httpJson(`${baseUrl}/api/public/search?q=${q}`);
      assert.strictEqual(first.status, 200);
      const second = await httpJson(`${baseUrl}/api/public/search?q=${q}`);
      assert.strictEqual(second.status, 200);
      assert.strictEqual(second.body.cached, true, 'Second identical search must return cached: true');

      const { error: visCacheErr, data: visCacheRows } = await visitor.client.from('search_ai_daily_usage').select('*');
      assert.ok(visCacheErr || !visCacheRows || visCacheRows.length === 0, 'Visitor must not access search_ai_daily_usage via RLS');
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
    console.log(`\nPART 5 SUMMARY: ${passed}/${passed + failed} passed`);
    if (failed > 0) process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
