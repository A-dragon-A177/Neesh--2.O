/**
 * A shared Spark or Spotlight link must not give away the audience, emails, private answers or drafts.
 * Needs the local Supabase: npx ts-node src/__tests__/test_shared_links.ts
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
  const port = 5117;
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
  const env = getLocalSupabaseEnv();
  assert.ok(/127\.0\.0\.1|localhost/.test(env.apiUrl), 'This test only runs on the local database');
  const db = createClient(env.apiUrl, env.serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { proc, baseUrl } = await startServer({
    SUPABASE_URL: env.apiUrl, SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey, SUPABASE_ANON_KEY: env.anonKey,
    ALLOW_LOCAL_STORE: 'false', DISABLE_EXTERNAL_AI: 'true', EARLY_ACCESS_ENABLED: 'false', IDENTITY_HASH_SECRET: 'shared_links_secret_123456',
  });
  const run = `${Date.now()}`, users: string[] = [];
  let projectId = '', sparkId = '';
  const as = (token: string, method = 'GET', body?: unknown): RequestInit => ({ method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  try {
    const owner = await createUserAndLogin(env.apiUrl, env.anonKey, db, `sl_owner_${run}@example.com`, 'Link Owner');
    const other = await createUserAndLogin(env.apiUrl, env.anonKey, db, `sl_other_${run}@example.com`, 'Link Visitor');
    users.push(owner.userId, other.userId);
    const { data: domain } = await db.from('domains').select('id').limit(1).single();
    const { data: spark, error: e1 } = await db.from('sparks').insert({
      founder_id: owner.userId, domain_id: domain!.id, startup_name: `LinkTest ${run}`, one_sentence_pitch: 'A pitch for the link test.',
      problem_solving: 'A problem.', current_traction: 'None', biggest_unknown: 'Price', state: 'SPARK', spark_type: 'idea',
    }).select().single();
    const { data: project, error: e2 } = await db.from('projects').insert({
      owner_id: owner.userId, title: `LinkTest ${run}`, slug: `linktest-${run}`, one_line_summary: 'A summary.', industry: 'SaaS', status: 'draft', deleted: false,
      validation_answers: { secret: 'my private plan' },
    }).select().single();
    assert.ok(spark && project, e1?.message || e2?.message);
    projectId = project.id; sparkId = spark.id;
    await db.from('spotlights').insert({ spark_id: sparkId, project_id: projectId, founder_id: owner.userId, domain_id: domain!.id });

    await check('A visitor does not learn about an unpublished Spotlight, the founder does', async () => {
      assert.strictEqual((await httpJson(`${baseUrl}/api/sparks/${sparkId}`)).body.projectId, null);
      assert.strictEqual((await httpJson(`${baseUrl}/api/sparks/${sparkId}`, as(other.token))).body.projectId, null);
      assert.strictEqual((await httpJson(`${baseUrl}/api/sparks/${sparkId}`, as(owner.token))).body.projectId, projectId);
    });

    await db.from('projects').update({ status: 'published' }).eq('id', projectId);
    await check('The public page data has no private plan, report or numbers', async () => {
      const r = await httpJson(`${baseUrl}/api/public/projects/id/${projectId}`);
      assert.strictEqual(r.status, 200);
      assert.ok(!/my private plan|validation|audienceViewCount|sl_owner/i.test(JSON.stringify(r.body)), JSON.stringify(r.body).slice(0, 300));
    });

    const { data: member, error: e3 } = await db.from('audience_members').insert({
      project_id: projectId, name: `sl_guest_${run}@example.com`, email: `sl_guest_${run}@example.com`, feedback_text: 'Q: Your budget? A: 5000', feedback_source: 'Form',
    }).select().single();
    assert.ok(member, e3?.message);
    await check('Form answers and emails do not show as public comments', async () => {
      const before = await httpJson(`${baseUrl}/api/public/projects/${projectId}/comments`);
      assert.ok(before.status === 200 && !/budget|sl_guest/.test(JSON.stringify(before.body)), JSON.stringify(before.body));
    });
    await check('Only the founder can open an audience member', async () => {
      assert.strictEqual((await httpJson(`${baseUrl}/api/audience/${member.id}`, as(other.token))).status, 404);
      assert.strictEqual((await httpJson(`${baseUrl}/api/audience/${member.id}`, as(owner.token))).status, 200);
      assert.ok([401, 403].includes((await httpJson(`${baseUrl}/api/audience/${member.id}`)).status));
    });
    await check('Nobody else can answer an audience question', async () => {
      const { data: question, error } = await db.from('audience_questions').insert({ project_id: projectId, member_id: member.id, question: 'When?' }).select().single();
      assert.ok(question, error?.message);
      assert.strictEqual((await httpJson(`${baseUrl}/api/audience/questions/${question.id}/answer`, as(other.token, 'PUT', { answer: 'fake' }))).status, 404);
    });
    await check('The workspace itself stays closed to others', async () => {
      for (const p of ['', '/audience', '/analytics']) assert.ok((await httpJson(`${baseUrl}/api/projects/${projectId}${p}`, as(other.token))).status >= 400, p);
    });
  } finally {
    if (projectId) { await db.from('spotlights').delete().eq('project_id', projectId); await db.from('projects').delete().eq('id', projectId); }
    if (sparkId) await db.from('sparks').delete().eq('id', sparkId);
    for (const id of users) { await db.from('users').delete().eq('id', id); await db.auth.admin.deleteUser(id); }
    proc.kill('SIGKILL');
  }
  console.log(`Shared links: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
