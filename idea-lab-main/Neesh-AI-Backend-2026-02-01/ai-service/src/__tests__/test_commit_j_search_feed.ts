/**
 * Commit J Section B (Search, Chatbot & Feed: J7-J15) Fail-First Integration Test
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
  const { data: signInData } = await client.auth.signInWithPassword({ email, password });
  return { userId: created.user.id, token: signInData!.session!.access_token };
}

async function startServer(envVars: Record<string, string>): Promise<{ proc: ChildProcess; baseUrl: string }> {
  const port = 5102;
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
    DISABLE_EXTERNAL_AI: 'true',
    EARLY_ACCESS_ENABLED: 'false',
    IDENTITY_HASH_SECRET: 'commit_j_search_secret_123456',
  });

  const runId = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const createdUsers: string[] = [];
  const createdProjects: string[] = [];
  const createdSparks: string[] = [];

  try {
    const founder = await createUserAndLogin(sbEnv.apiUrl, sbEnv.anonKey, adminDb, `cj_sf_${runId}@example.com`, 'Search Founder');
    createdUsers.push(founder.userId);

    const { data: domRow } = await adminDb.from('domains').select('id, name').limit(1).maybeSingle();
    const { data: spark } = await adminDb
      .from('sparks')
      .insert({
        founder_id: founder.userId,
        domain_id: domRow!.id,
        startup_name: `InvoiceFlow ${runId}`,
        one_sentence_pitch: 'Automated GST billing software for Indian freelancers and agencies.',
        problem_solving: 'Freelancers waste hours reconciling GST invoices manually.',
        current_traction: '12 beta users',
        biggest_unknown: 'Pricing tier conversion',
        state: 'SPARK',
        spark_type: 'idea',
      })
      .select()
      .single();
    createdSparks.push(spark!.id);

    const { data: proj, error: projErr } = await adminDb
      .from('projects')
      .insert({
        owner_id: founder.userId,
        title: `InvoiceFlow ${runId}`,
        slug: `invoiceflow-${runId}`,
        one_line_summary: 'Automated GST billing software for Indian freelancers and agencies.',
        industry: 'FinTech',
        status: 'published',
        deleted: false,
      })
      .select()
      .single();
    if (projErr || !proj) throw new Error(`project insert failed: ${projErr?.message}`);
    createdProjects.push(proj.id);

    await adminDb.from('spotlights').insert({
      spark_id: spark!.id,
      project_id: proj.id,
      founder_id: founder.userId,
      domain_id: domRow!.id,
      status: 'LIVE',
    });

    // J7 & J8: No deterministicEmbedding used in SearchService; DISABLE_EXTERNAL_AI guards OpenAI
    await check('J7, J8 & J12: SearchService drops deterministicEmbedding; DISABLE_EXTERNAL_AI guards OpenAI; AI_CHAT_DAILY_LIMIT exists', async () => {
      const searchSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src/services/SearchService.ts'), 'utf-8');
      assert.strictEqual(searchSrc.includes('deterministicEmbedding'), false, 'SearchService must not use deterministicEmbedding');
      assert.ok(!/GoogleGenerativeAI|openai|API_KEY|fetch\(/i.test(searchSrc), 'Search must reach AI only through AiService');
      // This server runs with AI off, so every search check in this file also proves that search still works without it.
      const off = await httpJson(`${baseUrl}/api/public/search?q=${encodeURIComponent('how do freelancers handle GST billing')}`);
      assert.ok(off.status === 200 && off.body.results.length > 0 && off.body.aiNext === false, 'Search must work with AI off');
      const written = await httpJson(`${baseUrl}/api/public/search/answer?q=${encodeURIComponent('how do freelancers handle GST billing')}`);
      assert.deepStrictEqual(written.body, { answer: null, extra: [], limitReached: false });

      const ragSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src/services/SpotlightRagService.ts'), 'utf-8');
      assert.ok(!/fetch\(|_API_KEY|GoogleGenerativeAI/.test(ragSrc), 'The chatbot must reach AI only through AiService');
      const aiSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src/services/AiService.ts'), 'utf-8');
      assert.ok(
        /DISABLE_EXTERNAL_AI === 'true'\) return null/.test(aiSrc),
        'OpenAI calls must respect DISABLE_EXTERNAL_AI'
      );

      const modelsSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src/config/aiModels.ts'), 'utf-8');
      assert.ok(modelsSrc.includes('AI_CHAT_DAILY_LIMIT'), 'aiModels must define AI_CHAT_DAILY_LIMIT');
    });

    // J9: Single common word ("software for dogs") must NOT return billing tool
    await check('J9: Single common word ("software for dogs") returns weakMatch + Post this as a Spark', async () => {
      const res = await httpJson(`${baseUrl}/api/public/search?q=${encodeURIComponent('software for dogs')}`);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.weakMatch, true, `Expected weakMatch=true, got results=${JSON.stringify(res.body.results)}`);
      assert.strictEqual(res.body.postSparkCta, 'Post this as a Spark');
    });

    // J11: Deduplicate Spark + Spotlight of the same startup
    await check('J11: Only one result per startup when both Spark and Spotlight match', async () => {
      const res = await httpJson(`${baseUrl}/api/public/search?q=${encodeURIComponent(`InvoiceFlow ${runId} GST billing`)}`);
      assert.strictEqual(res.status, 200);
      const matches = (res.body.results || []).filter((r: any) => String(r.title).includes(runId));
      assert.strictEqual(matches.length, 1, `Expected 1 deduplicated result, got ${matches.length}`);
    });

    // J10: Cached search re-checks visibility when unpublished
    await check('J10: Cached search immediately drops unpublished Spotlight', async () => {
      const q = `InvoiceFlow ${runId} GST billing`;
      const first = await httpJson(`${baseUrl}/api/public/search?q=${encodeURIComponent(q)}`);
      assert.strictEqual(first.status, 200);

      // Unpublish Spotlight AND close Spark
      await adminDb.from('projects').update({ status: 'draft' }).eq('id', proj!.id);
      await adminDb.from('sparks').update({ state: 'CLOSED' }).eq('id', spark!.id);

      const second = await httpJson(`${baseUrl}/api/public/search?q=${encodeURIComponent(q)}`);
      const stillVisible = (second.body.results || []).some((r: any) => r.id === proj!.id || r.id === spark!.id);
      assert.strictEqual(stillVisible, false, 'Unpublished/closed content must disappear even on cached search');

      // Restore for cleanup
      await adminDb.from('projects').update({ status: 'published' }).eq('id', proj!.id);
      await adminDb.from('sparks').update({ state: 'SPARK' }).eq('id', spark!.id);
    });

    // J13: Founder visitor questions inbox + reply + add to KB
    await check('J13: Founder can list and reply to visitor questions with optional addToKb', async () => {
      const { data: qRow, error: qErr } = await adminDb
        .from('spotlight_visitor_questions')
        .insert({
          project_id: proj!.id,
          visitor_name: 'Curious Buyer',
          question: 'Do you support GSTR-2B reconciliation?',
          status: 'OPEN',
        })
        .select()
        .single();
      if (qErr || !qRow) throw new Error(`visitor question insert failed: ${qErr?.message}`);

      const listRes = await httpJson(`${baseUrl}/api/projects/${proj!.id}/visitor-questions`, {
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(listRes.status, 200, `List visitor questions failed: ${listRes.status}`);
      assert.ok((listRes.body.questions || []).some((q: any) => q.id === qRow!.id));

      const replyRes = await httpJson(`${baseUrl}/api/projects/${proj!.id}/visitor-questions/${qRow!.id}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({ answer: 'Yes, automated GSTR-2B reconciliation is included on Pro.', addToKb: true }),
      });
      assert.strictEqual(replyRes.status, 200, `Reply failed: ${replyRes.status}`);
      assert.strictEqual(replyRes.body.addedToKb, true);
    });

    // J14: EARLY_ACCESS_ENABLED defaults to OFF so unauthenticated sees brand new Spark
    await check('J14: EARLY_ACCESS_ENABLED=false exposes brand new Spark publicly', async () => {
      const res = await httpJson(`${baseUrl}/api/sparks`);
      assert.strictEqual(res.status, 200);
      assert.ok((res.body.sparks || []).some((s: any) => s.id === spark!.id), 'Brand new Spark must be visible when EARLY_ACCESS_ENABLED=false');
    });

    // J15: Reels, Spotlight, and Spark pages hydrate Follow/Save state from /api/me/connections
    await check('J15: PitchFeed, BlogPreview, and SparkPage hydrate Follow/Save state on mount', async () => {
      const pf = fs.readFileSync(path.join(REPO_ROOT, 'src/pages/PitchFeed.tsx'), 'utf-8');
      const bp = fs.readFileSync(path.join(REPO_ROOT, 'src/pages/BlogPreview.tsx'), 'utf-8');
      const sp = fs.readFileSync(path.join(REPO_ROOT, 'src/pages/SparkPage.tsx'), 'utf-8');
      assert.ok(pf.includes('/api/me/connections'), 'PitchFeed must hydrate /api/me/connections');
      assert.ok(bp.includes('/api/me/connections'), 'BlogPreview must hydrate /api/me/connections');
      assert.ok(sp.includes('/api/me/connections'), 'SparkPage must hydrate /api/me/connections');
    });
  } finally {
    for (const sid of createdSparks) await adminDb.from('sparks').delete().eq('id', sid);
    for (const pid of createdProjects) await adminDb.from('projects').delete().eq('id', pid);
    for (const uid of createdUsers) {
      await adminDb.from('users').delete().eq('id', uid);
      try {
        await adminDb.auth.admin.deleteUser(uid);
      } catch {}
    }
    proc.kill('SIGKILL');
    console.log(`\nCOMMIT J SEARCH/FEED SUMMARY: ${passed}/${passed + failed} passed`);
    if (failed > 0) process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
