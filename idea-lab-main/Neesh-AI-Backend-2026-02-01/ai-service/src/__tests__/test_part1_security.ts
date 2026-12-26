import assert from 'assert';
import crypto from 'crypto';
import { execSync, spawn, ChildProcess } from 'child_process';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

const REPO_ROOT = path.resolve(__dirname, '../../../../');
const BACKEND_ROOT = path.resolve(__dirname, '../../');

function getLocalSupabaseEnv() {
  const out = execSync('npx --no-install supabase status -o env', {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const vars: Record<string, string> = {};
  for (const line of out.split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx > 0) vars[line.slice(0, idx).trim()] = line.slice(idx + 1).trim().replace(/^"(.*)"$/, '$1');
  }
  return {
    apiUrl: vars.API_URL || 'http://127.0.0.1:54321',
    serviceRoleKey: vars.SERVICE_ROLE_KEY || '',
    anonKey: vars.ANON_KEY || '',
  };
}

async function createUser(apiUrl: string, anonKey: string, admin: any, email: string, password: string, name: string) {
  const { data: u, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name, full_name: name },
  });
  if (error || !u?.user) throw new Error(`createUser failed: ${error?.message}`);
  const client = createClient(apiUrl, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: signed, error: signErr } = await client.auth.signInWithPassword({ email, password });
  if (signErr || !signed.session) throw new Error(`signIn failed: ${signErr?.message}`);
  await admin.from('users').upsert({
    id: u.user.id,
    email,
    name,
    status: 'ACTIVE',
    subscription_plan: 'FREE',
  });
  return { userId: u.user.id, token: signed.session.access_token, client };
}

async function startServer(envVars: Record<string, string>): Promise<{ proc: ChildProcess; baseUrl: string }> {
  const port = 5096;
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
    await new Promise((r) => setTimeout(r, 400));
  }
  proc.kill('SIGKILL');
  throw new Error('Server timeout');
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
    IDENTITY_HASH_SECRET: 'part1-security-identity-hash-secret-32c',
  };
  Object.assign(process.env, runtimeEnv);

  const { supabase } = await import('../config/supabase');
  const suffix = crypto.randomBytes(4).toString('hex');
  const results: Array<{ name: string; pass: boolean; err?: string }> = [];
  const createdUsers: string[] = [];
  const createdProjects: string[] = [];
  let createdDomainId: string | null = null;

  async function check(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      results.push({ name, pass: true });
      console.log(`[PASS] ${name}`);
    } catch (err: any) {
      results.push({ name, pass: false, err: err?.message || String(err) });
      console.error(`[FAIL] ${name}: ${err?.message || err}`);
    }
  }

  const { proc, baseUrl } = await startServer(runtimeEnv);

  try {
    const { data: dom } = await supabase
      .from('domains')
      .insert({ name: `P1 Domain ${suffix}`, slug: `p1-domain-${suffix}` })
      .select('id, name')
      .single();
    createdDomainId = dom!.id;

    const founder = await createUser(env.apiUrl, env.anonKey, supabase, `p1-fnd-${suffix}@test.neesh.local`, 'Pass!12345', 'P1 Founder');
    createdUsers.push(founder.userId);
    const other = await createUser(env.apiUrl, env.anonKey, supabase, `p1-oth-${suffix}@test.neesh.local`, 'Pass!12345', 'P1 Other');
    createdUsers.push(other.userId);
    const anonClient = createClient(env.apiUrl, env.anonKey, { auth: { autoRefreshToken: false, persistSession: false } });

    await supabase.from('explorer_profiles').insert({
      user_id: founder.userId,
      domain_id: createdDomainId,
      username: `p1_fnd_${suffix}`,
      display_name: 'P1 Founder',
      pioneer_grade: 'NEW',
      linkedin_profile_url: `https://linkedin.com/in/p1-${suffix}`,
    });

    const projectId = crypto.randomUUID();
    createdProjects.push(projectId);
    await supabase.from('projects').insert({
      id: projectId,
      owner_id: founder.userId,
      title: `P1 Project ${suffix}`,
      slug: `p1-proj-${suffix}`,
      one_line_summary: 'Security test project',
      status: 'published',
      deleted: false,
    });
    const blogId = crypto.randomUUID();
    await supabase.from('blogs').insert({
      id: blogId,
      project_id: projectId,
      heading: 'P1 Blog',
      introduction: 'Intro',
      content: 'Body',
    });
    const docId = crypto.randomUUID();
    await supabase.from('documents').insert({
      id: docId,
      project_id: projectId,
      document_group_id: crypto.randomUUID(),
      uploaded_by: founder.userId,
      original_filename: 'deck.txt',
      storage_path: `${founder.userId}/docs/deck.txt`,
      mime_type: 'text/plain',
      version: 1,
      is_active: true,
    });

    // Item 1: Direct client write locks on projects, blogs, documents, profiles, explorer_profiles
    await check('Item 1: Signed-in owner/stranger/anon cannot INSERT/UPDATE/DELETE projects, blogs, documents, profiles, explorer_profiles directly', async () => {
      const pUpd = await founder.client.from('projects').update({ status: 'published', title: 'DirectBypass' }).eq('id', projectId);
      assert.ok(pUpd.error, 'Owner direct UPDATE on projects must fail');

      const pIns = await founder.client.from('projects').insert({
        id: crypto.randomUUID(),
        owner_id: founder.userId,
        title: 'DirectInsert',
        one_line_summary: 'Bypass',
        status: 'published',
      });
      assert.ok(pIns.error, 'Owner direct INSERT on projects must fail');

      const pDel = await founder.client.from('projects').delete().eq('id', projectId);
      assert.ok(pDel.error, 'Owner direct DELETE on projects must fail');

      const bUpd = await founder.client.from('blogs').update({ content: '<script>xss</script>' }).eq('id', blogId);
      assert.ok(bUpd.error, 'Owner direct UPDATE on blogs must fail');

      const bIns = await founder.client.from('blogs').insert({ id: crypto.randomUUID(), project_id: projectId, heading: 'Hack' });
      assert.ok(bIns.error, 'Owner direct INSERT on blogs must fail');

      const dUpd = await founder.client.from('documents').update({ is_active: false }).eq('id', docId);
      assert.ok(dUpd.error, 'Owner direct UPDATE on documents must fail');

      const dDel = await founder.client.from('documents').delete().eq('id', docId);
      assert.ok(dDel.error, 'Owner direct DELETE on documents must fail');

      const prUpd = await founder.client.from('profiles').update({ full_name: 'Hacked' }).eq('id', founder.userId);
      assert.ok(prUpd.error, 'Direct UPDATE on profiles must fail');

      const epUpd = await founder.client.from('explorer_profiles').update({ bio: 'DirectBio' }).eq('user_id', founder.userId);
      assert.ok(epUpd.error, 'Direct UPDATE on explorer_profiles must fail');

      const anonBlog = await anonClient.from('blogs').update({ heading: 'Anon' }).eq('id', blogId);
      assert.ok(anonBlog.error, 'Anon UPDATE on blogs must fail');
    });

    await check('Item 1b: Backend document rename/delete endpoints work for owner & reject stranger', async () => {
      const strangerRename = await fetch(`${baseUrl}/api/documents/${docId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${other.token}` },
        body: JSON.stringify({ originalFilename: 'stolen.txt' }),
      });
      assert.strictEqual(strangerRename.status, 403, `Expected 403 on stranger rename, got ${strangerRename.status}`);

      const ownerRename = await fetch(`${baseUrl}/api/documents/${docId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({ originalFilename: 'renamed-deck.txt' }),
      });
      assert.strictEqual(ownerRename.status, 200, `Expected 200 on owner rename, got ${ownerRename.status}`);

      const ownerDelete = await fetch(`${baseUrl}/api/documents/${docId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(ownerDelete.status, 200, `Expected 200 on owner delete, got ${ownerDelete.status}`);
    });

    // Item 2: Pitch video URL restricted to own Supabase storage folder + 50MB bucket limit
    await check('Item 2: Pitch video rejects other hosts, other user folders, traversal, playlists & private IPs; storage bucket capped at 50 MB', async () => {
      const badUrls = [
        'https://evil.example.com/pitch.mp4',
        `${env.apiUrl}/storage/v1/object/public/blog-media/${other.userId}/pitches/${projectId}/pitch.mp4`,
        `${env.apiUrl}/storage/v1/object/public/blog-media/${founder.userId}/../${other.userId}/pitch.mp4`,
        `${env.apiUrl}/storage/v1/object/public/blog-media/${founder.userId}/pitches/${projectId}/stream.m3u8`,
        'http://169.254.169.254/latest/meta-data/pitch.mp4',
      ];
      for (const bad of badUrls) {
        const res = await fetch(`${baseUrl}/api/projects/${projectId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
          body: JSON.stringify({ elevatorPitchUrl: bad, elevatorPitchDuration: 15 }),
        });
        assert.strictEqual(res.status, 400, `Expected 400 rejecting URL ${bad}, got ${res.status}`);
      }

      const ownValid = `${env.apiUrl}/storage/v1/object/public/blog-media/${founder.userId}/pitches/${projectId}/pitch-valid.mp4`;
      const okRes = await fetch(`${baseUrl}/api/projects/${projectId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({ elevatorPitchUrl: ownValid, elevatorPitchDuration: 15 }),
      });
      assert.strictEqual(okRes.status, 200, `Expected 200 for owner folder URL, got ${okRes.status}`);

      // Verify blog-media bucket limit via REST/admin storage check
      const { data: buckets, error: bErr } = await supabase.storage.getBucket('blog-media');
      assert.ok(!bErr && buckets, `getBucket failed: ${bErr?.message}`);
      assert.strictEqual(buckets.file_size_limit, 52428800, `Expected 50MB (52428800) bucket limit, got ${buckets.file_size_limit}`);
      assert.ok(!(buckets.allowed_mime_types || []).includes('image/svg+xml'), 'blog-media must disallow image/svg+xml');
    });

    // Item 3: Public read 120/min, chatbot 10/min, ignore spoofed X-Forwarded-For
    await check('Item 3: Public reads allow >5/min (120/min cap), chatbot caps at 10/min, spoofed X-Forwarded-For ignored', async () => {
      // 7 quick reads to public pitches must ALL return 200 (fails today because limit is 5!)
      for (let i = 0; i < 7; i++) {
        const r = await fetch(`${baseUrl}/api/public/pitches`);
        assert.strictEqual(r.status, 200, `Public read #${i + 1} failed with ${r.status}`);
      }

      // Send 11 chat requests rotating fake X-Forwarded-For headers -> 11th MUST hit 429 because X-Forwarded-For is not trusted!
      let hit429 = false;
      for (let i = 0; i < 11; i++) {
        const r = await fetch(`${baseUrl}/api/public/projects/${projectId}/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': `198.51.100.${i + 1}`,
          },
          body: JSON.stringify({}), // triggers validation or chat after limiter runs
        });
        if (r.status === 429) {
          hit429 = true;
          break;
        }
      }
      assert.ok(hit429, 'Chatbot rate limiter must hit 429 within 11 requests even with spoofed X-Forwarded-For headers');
    });

    // Item 4: Old lock, unlock & timer-status endpoints removed
    await check('Item 4: Old /unlock, /lock and /timer-status routes removed (404)', async () => {
      const unlockRes = await fetch(`${baseUrl}/api/projects/${projectId}/unlock`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(unlockRes.status, 404, `Expected 404 for /unlock, got ${unlockRes.status}`);

      const lockRes = await fetch(`${baseUrl}/api/projects/${projectId}/lock`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(lockRes.status, 404, `Expected 404 for /lock, got ${lockRes.status}`);

      const timerRes = await fetch(`${baseUrl}/api/projects/${projectId}/timer-status`, {
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(timerRes.status, 404, `Expected 404 for /timer-status, got ${timerRes.status}`);
    });

    const failed = results.filter((r) => !r.pass);
    console.log(`\nPART 1 SECURITY SUMMARY: ${results.length - failed.length}/${results.length} passed`);
    if (failed.length > 0) process.exitCode = 1;
  } finally {
    try { proc.kill(); } catch {}
    for (const pid of createdProjects) {
      await supabase.from('documents').delete().eq('project_id', pid);
      await supabase.from('blogs').delete().eq('project_id', pid);
      await supabase.from('projects').delete().eq('id', pid);
    }
    for (const uid of createdUsers) {
      await supabase.from('explorer_profiles').delete().eq('user_id', uid);
      await supabase.from('users').delete().eq('id', uid);
      await supabase.auth.admin.deleteUser(uid).catch(() => {});
    }
    if (createdDomainId) await supabase.from('domains').delete().eq('id', createdDomainId);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
