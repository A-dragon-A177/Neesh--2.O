import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { execSync, spawn, ChildProcess } from 'child_process';
import { createClient } from '@supabase/supabase-js';

const REPO_ROOT = path.resolve(__dirname, '../../../../');
const BACKEND_ROOT = path.resolve(__dirname, '../../');

function getLocalSupabaseEnv(): { apiUrl: string; serviceRoleKey: string; anonKey: string; dbUrl: string } {
  const out = execSync('npx --no-install supabase status -o env', {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const vars: Record<string, string> = {};
  for (const line of out.split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim().replace(/^"(.*)"$/, '$1');
      vars[k] = v;
    }
  }
  const apiUrl = vars.API_URL || 'http://127.0.0.1:54321';
  const serviceRoleKey = vars.SERVICE_ROLE_KEY || '';
  const anonKey = vars.ANON_KEY || '';
  const dbUrl = vars.DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
  if (!serviceRoleKey || !anonKey) {
    throw new Error('Local Supabase keys not found. Ensure `supabase start` is running.');
  }
  return { apiUrl, serviceRoleKey, anonKey, dbUrl };
}

async function createAuthUser(
  apiUrl: string,
  anonKey: string,
  admin: any,
  email: string,
  password: string,
  fullName: string
) {
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name: fullName, full_name: fullName },
  });
  if (createErr || !created?.user) {
    throw new Error(`Failed createUser ${email}: ${createErr?.message}`);
  }
  const client = createClient(apiUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: signed, error: signErr } = await client.auth.signInWithPassword({ email, password });
  if (signErr || !signed.session) {
    throw new Error(`Failed signInWithPassword ${email}: ${signErr?.message}`);
  }
  await admin.from('users').upsert({
    id: created.user.id,
    email,
    name: fullName,
    status: 'ACTIVE',
    subscription_plan: 'FREE',
  });
  return { userId: created.user.id, token: signed.session.access_token, email, fullName };
}

async function startHttpServer(envVars: Record<string, string>): Promise<{ proc: ChildProcess; baseUrl: string }> {
  const port = 5097;
  const proc = spawn(process.execPath, ['-r', 'ts-node/register', 'src/index.ts'], {
    cwd: BACKEND_ROOT,
    env: {
      ...process.env,
      ...envVars,
      PORT: String(port),
    },
    stdio: 'ignore',
    shell: false,
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Backend server exited early (${proc.exitCode})`);
    }
    try {
      const res = await fetch(`${baseUrl}/api/public/health`);
      if (res.ok) return { proc, baseUrl };
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  proc.kill('SIGKILL');
  throw new Error('Backend server failed to start within 90s');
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
    IDENTITY_HASH_SECRET: 'commit-h-local-identity-hash-secret-32c',
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: 'test-admin-password-h',
    ADMIN_TOKEN_SECRET: 'commit-h-admin-token-secret-32c',
  };
  Object.assign(process.env, runtimeEnv);

  const { supabase } = await import('../config/supabase');
  const { AbuseCaseService } = await import('../services/AbuseCaseService');
  const { NotificationService } = await import('../services/NotificationService');
  const { AudienceController } = await import('../controllers/AudienceController');

  const suffix = crypto.randomBytes(4).toString('hex');
  const results: Array<{ name: string; pass: boolean; err?: string }> = [];
  const createdUserIds: string[] = [];
  const createdProjectIds: string[] = [];
  const createdSparkIds: string[] = [];
  const createdCaseIds: string[] = [];
  let createdDomainId: string | null = null;
  let videoServer: http.Server | null = null;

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

  const { proc, baseUrl } = await startHttpServer(runtimeEnv);

  try {
    const adminRes = await httpJson(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'admin',
        password: 'test-admin-password-h',
      }),
    });
    const adminToken = adminRes.body?.token;
    if (!adminToken) throw new Error(`Admin login failed: ${adminRes.status} ${JSON.stringify(adminRes.body)}`);

    const { data: domainRow, error: domErr } = await supabase
      .from('domains')
      .insert({
        name: `CommitH Domain ${suffix}`,
        slug: `commith-domain-${suffix}`,
      })
      .select('id, name, slug')
      .single();
    if (domErr || !domainRow) throw new Error(`Domain insert failed: ${domErr?.message}`);
    createdDomainId = domainRow.id;

    const founder = await createAuthUser(
      env.apiUrl,
      env.anonKey,
      supabase,
      `commith-founder-${suffix}@test.neesh.local`,
      'Pass!12345',
      'Kiran FounderH'
    );
    createdUserIds.push(founder.userId);

    const exp1 = await createAuthUser(
      env.apiUrl,
      env.anonKey,
      supabase,
      `commith-exp1-${suffix}@test.neesh.local`,
      'Pass!12345',
      'Meera DisplayReal'
    );
    createdUserIds.push(exp1.userId);

    const exp2 = await createAuthUser(
      env.apiUrl,
      env.anonKey,
      supabase,
      `commith-exp2-${suffix}@test.neesh.local`,
      'Pass!12345',
      'Rohan Bystander'
    );
    createdUserIds.push(exp2.userId);

    await supabase.from('explorer_profiles').insert({
      user_id: exp1.userId,
      domain_id: createdDomainId,
      username: `meera_real_${suffix}`,
      display_name: 'Meera DisplayReal',
      pioneer_grade: 'SCOUT',
      linkedin_profile_url: `https://linkedin.com/in/meera-${suffix}`,
      linkedin_verified: true,
    });
    await supabase.from('explorer_profiles').insert({
      user_id: exp2.userId,
      domain_id: createdDomainId,
      username: `rohan_real_${suffix}`,
      display_name: 'Rohan Bystander',
      pioneer_grade: 'NEW',
      linkedin_profile_url: `https://linkedin.com/in/rohan-${suffix}`,
      linkedin_verified: true,
    });

    // Create a draft Spotlight project directly via API / DB
    const draftProjId = crypto.randomUUID();
    const draftSlug = `commith-draft-${suffix}`;
    createdProjectIds.push(draftProjId);
    const { error: dpErr } = await supabase.from('projects').insert({
      id: draftProjId,
      owner_id: founder.userId,
      title: `CommitH Spotlight ${suffix}`,
      slug: draftSlug,
      one_line_summary: 'Draft summary',
      introduction: 'Draft intro',
      description: 'Draft description',
      industry: domainRow.name,
      status: 'draft',
      onboarding_completed: true,
    });
    if (dpErr) throw new Error(`Draft project insert failed: ${dpErr.message}`);

    await supabase.from('blogs').insert({
      id: crypto.randomUUID(),
      project_id: draftProjId,
      heading: `CommitH Spotlight ${suffix}`,
      introduction: 'Intro for Spotlight',
      content: '## Problem\nRaw heading test\n\n## Solution\nClean layout',
    });

    // H1: Drafts hidden from public endpoints, owner can preview, saving video keeps draft, Publish/Unpublish works
    await check('H1: Draft project hidden from public reels, blog, project, chat, comments, interest & access (404)', async () => {
      const pitches = await httpJson(`${baseUrl}/api/public/pitches?limit=100`);
      assert.strictEqual(pitches.status, 200);
      assert.ok(
        !(pitches.body || []).some((p: any) => p.projectId === draftProjId),
        'Draft project must NOT appear in /api/public/pitches'
      );

      const pubById = await httpJson(`${baseUrl}/api/public/projects/id/${draftProjId}`);
      assert.strictEqual(pubById.status, 404, `Draft public project by id must be 404, got ${pubById.status}`);

      const pubBySlug = await httpJson(`${baseUrl}/api/public/projects/${draftSlug}`);
      assert.strictEqual(pubBySlug.status, 404, `Draft public project by slug must be 404, got ${pubBySlug.status}`);

      const pubBlog = await httpJson(`${baseUrl}/api/public/projects/${draftProjId}/blog`);
      assert.strictEqual(pubBlog.status, 404, `Draft public blog must be 404, got ${pubBlog.status}`);

      const pubChat = await httpJson(`${baseUrl}/api/public/projects/${draftProjId}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Tell me more' }),
      });
      assert.strictEqual(pubChat.status, 404, `Draft public chat must be 404, got ${pubChat.status}`);

      const pubComments = await httpJson(`${baseUrl}/api/public/projects/${draftProjId}/comments`);
      assert.strictEqual(pubComments.status, 404, `Draft public comments must be 404, got ${pubComments.status}`);

      const pubInterest = await httpJson(`${baseUrl}/api/public/projects/${draftProjId}/interest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${exp1.token}` },
        body: JSON.stringify({ tagLabel: 'Interested' }),
      });
      assert.strictEqual(pubInterest.status, 404, `Draft public interest must be 404, got ${pubInterest.status}`);

      const pubAccess = await httpJson(`${baseUrl}/api/projects/${draftProjId}/request-access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${exp1.token}` },
        body: JSON.stringify({ note: 'Access draft' }),
      });
      assert.strictEqual(pubAccess.status, 404, `Draft request-access must be 404, got ${pubAccess.status}`);

      // Owner can still preview authenticated endpoints
      const ownerBlog = await httpJson(`${baseUrl}/api/projects/${draftProjId}/blog`, {
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(ownerBlog.status, 200, `Owner draft blog preview failed: ${ownerBlog.status}`);

      // Saving a video must NOT auto-publish the draft
      const saveVid = await httpJson(`${baseUrl}/api/projects/${draftProjId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({
          elevatorPitchUrl: `http://127.0.0.1:54321/storage/v1/object/public/blog-media/${founder.userId}/pitches/nonexistent-h4.mp4`,
          elevatorPitchDuration: 15,
        }),
      });
      assert.strictEqual(saveVid.status, 200, `Expected 200 saving valid duration metadata, got ${saveVid.status} ${JSON.stringify(saveVid.body)}`);
      assert.strictEqual(saveVid.body?.status, 'draft', 'Saving video must keep draft status');

      const stillHidden = await httpJson(`${baseUrl}/api/public/projects/id/${draftProjId}`);
      assert.strictEqual(stillHidden.status, 404, 'Draft with video must still be 404 publicly');

      // Publish makes it visible; Unpublish hides it again
      const nonOwnerPub = await httpJson(`${baseUrl}/api/projects/${draftProjId}/publish`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${exp1.token}` },
      });
      assert.strictEqual(nonOwnerPub.status, 403);

      const pubRes = await httpJson(`${baseUrl}/api/projects/${draftProjId}/publish`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(pubRes.status, 200, `Publish failed: ${pubRes.status} ${JSON.stringify(pubRes.body)}`);
      assert.strictEqual(pubRes.body?.status, 'published');

      const nowPublic = await httpJson(`${baseUrl}/api/public/projects/id/${draftProjId}`);
      assert.strictEqual(nowPublic.status, 200, 'Published project must be 200 publicly');

      const unpubRes = await httpJson(`${baseUrl}/api/projects/${draftProjId}/unpublish`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(unpubRes.status, 200);
      assert.strictEqual(unpubRes.body?.status, 'draft');

      // Re-publish for subsequent H5/H6/H7/H8 checks
      await httpJson(`${baseUrl}/api/projects/${draftProjId}/publish`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${founder.token}` },
      });
    });

    // H3 + Part 1 Item 4: Lock/unlock/timer-status routes removed & expired timer_deadline never hides or locks a Spotlight
    await check('H3: Expired timer_deadline never locks a Spotlight and timer-status route is removed (404)', async () => {
      await supabase
        .from('projects')
        .update({ timer_deadline: new Date(Date.now() - 3600_000).toISOString(), status: 'published' })
        .eq('id', draftProjId);

      const timerRes = await httpJson(`${baseUrl}/api/projects/${draftProjId}/timer-status`, {
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(timerRes.status, 404, `timer-status must be 404 after Part 1 Item 4, got ${timerRes.status}`);

      const stillPub = await httpJson(`${baseUrl}/api/public/projects/id/${draftProjId}`);
      assert.strictEqual(stillPub.status, 200, `Published project with past timer_deadline must remain visible, got ${stillPub.status}`);

      const { data: rowAfter } = await supabase.from('projects').select('status').eq('id', draftProjId).single();
      assert.strictEqual(rowAfter?.status, 'published', 'DB status must remain published, not LOCKED');
    });

    // H4: Video remove works (duration 0 / ""), missing duration rejected, real ffprobe > 30s rejected
    await check('H4: Video removal succeeds, missing duration fails, ffprobe > 30s fails', async () => {
      // Remove video (sends duration 0 + empty URL like ElevatorPitchTab handleRemove)
      const rmRes = await httpJson(`${baseUrl}/api/projects/${draftProjId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({
          elevator_pitch_url: '',
          elevator_pitch_thumbnail: '',
          elevator_pitch_duration: 0,
        }),
      });
      assert.strictEqual(rmRes.status, 200, `Removing video failed with ${rmRes.status}: ${JSON.stringify(rmRes.body)}`);
      assert.strictEqual(rmRes.body?.elevator_pitch_url, null);
      assert.strictEqual(rmRes.body?.elevator_pitch_duration, null);

      // New video without duration -> 400
      const noDur = await httpJson(`${baseUrl}/api/projects/${draftProjId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({
          elevatorPitchUrl: `http://127.0.0.1:54321/storage/v1/object/public/blog-media/${founder.userId}/pitches/no-dur.mp4`,
        }),
      });
      assert.strictEqual(noDur.status, 400, `New video without duration must return 400, got ${noDur.status}`);

      // Synthesize a 35s MP4 locally with ffmpeg and upload to founder's own Supabase blog-media folder to test ffprobe check
      const tmpVid = path.join(BACKEND_ROOT, `__tmp_test_35s_${suffix}.mp4`);
      const storageObjectPath = `${founder.userId}/pitches/${draftProjId}/long-pitch-${suffix}.mp4`;
      try {
        execSync(
          `ffmpeg -y -f lavfi -i color=c=black:s=160x160:d=35 -c:v libx264 -t 35 -pix_fmt yuv420p "${tmpVid}"`,
          { stdio: 'ignore' }
        );
        const buf = fs.readFileSync(tmpVid);
        const upRes = await supabase.storage.from('blog-media').upload(storageObjectPath, buf, {
          contentType: 'video/mp4',
          upsert: true,
        });
        assert.ok(!upRes.error, `Failed to upload 35s MP4 to local Supabase storage: ${upRes.error?.message}`);
        const longUrl = `${env.apiUrl}/storage/v1/object/public/blog-media/${storageObjectPath}`;

        // Even if client claims 15s, server ffprobe sees 35s -> 400
        const probeReject = await httpJson(`${baseUrl}/api/projects/${draftProjId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
          body: JSON.stringify({ elevatorPitchUrl: longUrl, elevatorPitchDuration: 15 }),
        });
        assert.strictEqual(
          probeReject.status,
          400,
          `Server ffprobe must reject real 35s video even if client passed 15s, got ${probeReject.status}`
        );
      } finally {
        if (fs.existsSync(tmpVid)) fs.unlinkSync(tmpVid);
        await supabase.storage.from('blog-media').remove([storageObjectPath]).catch(() => {});
      }
    });

    // H5: check-interest ignores ?email= and only answers for signed-in user
    await check('H5: check-interest ignores ?email= query param and returns empty for anon', async () => {
      const intRes = await httpJson(`${baseUrl}/api/public/projects/${draftProjId}/interest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${exp1.token}` },
        body: JSON.stringify({ tagLabel: 'Early Adopter' }),
      });
      assert.strictEqual(intRes.status, 200);

      // Logged out with victim email param -> must NOT leak exp1's interest!
      const anonSpy = await httpJson(
        `${baseUrl}/api/public/projects/${draftProjId}/check-interest?email=${encodeURIComponent(exp1.email)}`
      );
      assert.strictEqual(anonSpy.status, 200);
      assert.strictEqual(anonSpy.body?.alreadySubmitted, false, 'Logged-out check-interest with ?email= leaked interest!');
      assert.strictEqual(anonSpy.body?.interested, false);

      // exp2 querying with exp1's email param -> must return exp2's own empty state, not exp1's!
      const otherSpy = await httpJson(
        `${baseUrl}/api/public/projects/${draftProjId}/check-interest?email=${encodeURIComponent(exp1.email)}`,
        { headers: { Authorization: `Bearer ${exp2.token}` } }
      );
      assert.strictEqual(otherSpy.status, 200);
      assert.strictEqual(otherSpy.body?.alreadySubmitted, false, 'Other signed-in user must not see exp1 interest via ?email=');

      // exp1 signed in sees their own state
      const selfCheck = await httpJson(`${baseUrl}/api/public/projects/${draftProjId}/check-interest`, {
        headers: { Authorization: `Bearer ${exp1.token}` },
      });
      assert.strictEqual(selfCheck.status, 200);
      assert.strictEqual(selfCheck.body?.alreadySubmitted, true);
    });

    // H6 & H7: Access request idempotency, decline lock, decide NONE block, accept private message+link, safe email, H8 real name
    await check('H6, H7, H8: Access idempotency, decline lock, private accept message+link, safe email & Explorer display name', async () => {
      // Owner cannot accept/decline a member who never requested access (access_status = 'NONE')
      const { data: memberInterestOnly } = await supabase
        .from('audience_members')
        .select('id, access_status')
        .eq('project_id', draftProjId)
        .eq('requester_user_id', exp1.userId)
        .single();
      assert.strictEqual(memberInterestOnly?.access_status, 'NONE');

      const decideNone = await httpJson(
        `${baseUrl}/api/projects/${draftProjId}/access-requests/${memberInterestOnly!.id}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
          body: JSON.stringify({ decision: 'ACCEPT', message: 'Should fail on NONE' }),
        }
      );
      assert.strictEqual(decideNone.status, 409, `Deciding NONE access row must return 409, got ${decideNone.status}`);

      // Test H6 repeat REQUESTED sends NO email using in-process AudienceController + NotificationService.testMockSender
      const sentEmails: Array<{ type: string; to?: string; subject: string; html: string }> = [];
      NotificationService.setTestMockSender(async (p: any) => {
        const built = NotificationService.buildEmailPayload(p.type, p.data);
        sentEmails.push({ type: p.type, to: p.recipientEmail, subject: built.subject, html: built.html });
        return { success: true, id: `test-${sentEmails.length}` };
      });
      const ctrl: any = new AudienceController();
      const callCtrl = (method: string, userId: string, email: string, name: string, params: any, body: any = {}) =>
        new Promise<{ status: number; body: any }>((resolve) => {
          const mockRes: any = {
            statusCode: 200,
            status(c: number) {
              this.statusCode = c;
              return this;
            },
            json(b: any) {
              resolve({ status: this.statusCode, body: b });
              return this;
            },
          };
          const mockReq: any = {
            params,
            body,
            query: {},
            headers: {},
            user: { id: userId, email, name },
          };
          (ctrl[method] as any)(mockReq, mockRes);
        });

      const reqFirst = await callCtrl('requestAccess', exp1.userId, exp1.email, exp1.fullName, { id: draftProjId }, { note: 'First req' });
      assert.strictEqual(reqFirst.status, 200);
      assert.strictEqual(reqFirst.body.accessStatus, 'REQUESTED');
      assert.strictEqual(sentEmails.filter((e) => e.type === 'ACCESS_REQUEST_RECEIVED').length, 1);

      // Repeat request while REQUESTED -> unchanged, NO second email!
      const reqRepeat = await callCtrl('requestAccess', exp1.userId, exp1.email, exp1.fullName, { id: draftProjId }, { note: 'Ping again' });
      assert.strictEqual(reqRepeat.status, 200);
      assert.strictEqual(reqRepeat.body.accessStatus, 'REQUESTED');
      assert.strictEqual(reqRepeat.body.alreadyRequested, true);
      assert.strictEqual(
        sentEmails.filter((e) => e.type === 'ACCESS_REQUEST_RECEIVED').length,
        1,
        'Repeat REQUESTED must send NO additional email'
      );

      // Accept validation (H7): missing message -> 400; > 500 chars -> 400; non-https link -> 400
      const noMsg = await httpJson(
        `${baseUrl}/api/projects/${draftProjId}/access-requests/${reqFirst.body.memberId}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
          body: JSON.stringify({ decision: 'ACCEPT' }),
        }
      );
      assert.strictEqual(noMsg.status, 400, `ACCEPT without message must fail 400, got ${noMsg.status}`);

      const badLink = await httpJson(
        `${baseUrl}/api/projects/${draftProjId}/access-requests/${reqFirst.body.memberId}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
          body: JSON.stringify({ decision: 'ACCEPT', message: 'Welcome!', link: 'http://insecure.example.com' }),
        }
      );
      assert.strictEqual(badLink.status, 400, `ACCEPT with non-https link must fail 400, got ${badLink.status}`);

      const secretMessage = `Private onboarding code SECRET-${suffix}`;
      const secretLink = `https://cal.neesh.test/invite/${suffix}`;
      const okAccept = await callCtrl(
        'decideAccessRequest',
        founder.userId,
        founder.email,
        founder.fullName,
        { id: draftProjId, memberId: reqFirst.body.memberId },
        { decision: 'ACCEPT', message: secretMessage, link: secretLink }
      );
      assert.strictEqual(okAccept.status, 200, `Valid accept failed: ${JSON.stringify(okAccept.body)}`);
      assert.strictEqual(okAccept.body.accessStatus, 'ACCEPTED');

      // Email must NOT contain private message or link (H7)
      const decidedEmail = sentEmails.find((e) => e.type === 'ACCESS_REQUEST_DECIDED');
      assert.ok(decidedEmail, 'Decision email should be sent');
      assert.ok(!decidedEmail!.html.includes(secretMessage), 'Decision email leaked private message!');
      assert.ok(!decidedEmail!.html.includes(secretLink), 'Decision email leaked private link!');

      // Accepted Explorer sees private message + link on Spotlight check-interest / access-status & Explorer dashboard
      const exp1Access = await httpJson(`${baseUrl}/api/projects/${draftProjId}/access-status`, {
        headers: { Authorization: `Bearer ${exp1.token}` },
      });
      assert.strictEqual(exp1Access.status, 200);
      assert.strictEqual(exp1Access.body.accessStatus, 'ACCEPTED');
      assert.strictEqual(exp1Access.body.accessMessage, secretMessage);
      assert.strictEqual(exp1Access.body.accessLink, secretLink);

      const exp1Dash = await httpJson(`${baseUrl}/api/dashboard/explorer`, {
        headers: { Authorization: `Bearer ${exp1.token}` },
      });
      assert.strictEqual(exp1Dash.status, 200);
      const grant = (exp1Dash.body?.acceptedAccessGrants || []).find((g: any) => g.projectId === draftProjId);
      assert.ok(grant, 'Explorer dashboard must list acceptedAccessGrants');
      assert.strictEqual(grant.accessMessage, secretMessage);
      assert.strictEqual(grant.accessLink, secretLink);

      // exp2 & anon must NEVER see secretMessage / secretLink
      const exp2Access = await httpJson(`${baseUrl}/api/projects/${draftProjId}/access-status`, {
        headers: { Authorization: `Bearer ${exp2.token}` },
      });
      assert.strictEqual(exp2Access.body.accessMessage || null, null);
      assert.strictEqual(exp2Access.body.accessLink || null, null);

      const exp2Check = await httpJson(`${baseUrl}/api/public/projects/${draftProjId}/check-interest`, {
        headers: { Authorization: `Bearer ${exp2.token}` },
      });
      assert.strictEqual(exp2Check.body.accessMessage || null, null);
      assert.strictEqual(exp2Check.body.accessLink || null, null);

      // exp2 declined request stays declined if exp2 retries (H6)
      const exp2Req = await callCtrl('requestAccess', exp2.userId, exp2.email, exp2.fullName, { id: draftProjId }, { note: 'Req 2' });
      assert.strictEqual(exp2Req.status, 200);
      const exp2Dec = await httpJson(
        `${baseUrl}/api/projects/${draftProjId}/access-requests/${exp2Req.body.memberId}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
          body: JSON.stringify({ decision: 'DECLINE' }),
        }
      );
      assert.strictEqual(exp2Dec.status, 200);
      assert.strictEqual(exp2Dec.body.accessStatus, 'DECLINED');

      const exp2Retry = await httpJson(`${baseUrl}/api/projects/${draftProjId}/request-access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${exp2.token}` },
        body: JSON.stringify({ note: 'Retry after decline' }),
      });
      assert.strictEqual(exp2Retry.status, 409, `Retry after DECLINED must return 409, got ${exp2Retry.status}`);
      assert.strictEqual(exp2Retry.body?.accessStatus, 'DECLINED');

      // H8: Leads show display_name & profile username link, not email prefix
      const inbox = await httpJson(`${baseUrl}/api/projects/${draftProjId}/validated-buyers`, {
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(inbox.status, 200);
      const exp1Buyer = (inbox.body?.buyers || []).find((b: any) => b.email === exp1.email);
      assert.ok(exp1Buyer, 'exp1 should appear in validated-buyers');
      assert.strictEqual(exp1Buyer.name, 'Meera DisplayReal');
      assert.strictEqual(exp1Buyer.explorerUsername, `meera_real_${suffix}`);
      assert.strictEqual(exp1Buyer.accessMessage, secretMessage);
      assert.strictEqual(exp1Buyer.accessLink, secretLink);
    });

    // H9: Ban hides founder Sparks, Spotlights & reels, blocks editing/publishing, and reversal restores visibility
    await check('H9: Step 3 ban hides founder Sparks, reels & Spotlights everywhere public, blocks edits, reversal restores', async () => {
      const spRes = await httpJson(`${baseUrl}/api/sparks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({
          title: `BannedFounder Spark ${suffix}`,
          content: 'Problem statement for banned founder visibility verification test that exceeds fifty chars',
          domain_id: domainRow.id,
        }),
      });
      assert.strictEqual(spRes.status, 201, `Spark creation failed: ${spRes.status} ${JSON.stringify(spRes.body)}`);
      const fSparkId = spRes.body.id;
      createdSparkIds.push(fSparkId);

      // Ban founder via real Admin Abuse Case Step 3
      const openBan = await httpJson(`${baseUrl}/api/admin/abuse-cases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `AdminToken ${adminToken}` },
        body: JSON.stringify({
          userId: founder.userId,
          subjectRole: 'FOUNDER',
          type: 'PAYMENT_FRAUD',
          applyNow: true,
          evidence: { summary: 'Commit H H9 ban visibility test case' },
        }),
      });
      assert.strictEqual(openBan.status, 201, `Admin openAndApply failed: ${openBan.status} ${JSON.stringify(openBan.body)}`);
      const banCaseId = openBan.body?.caseRow?.id;
      assert.ok(banCaseId, 'banCaseId missing from openAndApply response');
      createdCaseIds.push(banCaseId);

      // Public Spark & Spotlight & Reels hidden
      const spList = await httpJson(`${baseUrl}/api/sparks`);
      assert.ok(!(spList.body?.sparks || []).some((s: any) => s.id === fSparkId), 'Banned founder Spark hidden from /api/sparks');

      const spDetailAnon = await httpJson(`${baseUrl}/api/sparks/${fSparkId}`);
      assert.strictEqual(spDetailAnon.status, 404, `Banned founder /api/sparks/:id must return 404 for anon, got ${spDetailAnon.status}`);

      const pitches = await httpJson(`${baseUrl}/api/public/pitches?limit=100`);
      assert.ok(!(pitches.body || []).some((p: any) => p.projectId === draftProjId || p.sparkId === fSparkId), 'Banned founder hidden from /api/public/pitches');

      const pubProj = await httpJson(`${baseUrl}/api/public/projects/id/${draftProjId}`);
      assert.strictEqual(pubProj.status, 404, 'Banned founder Spotlight hidden on public project endpoint');

      const pubBlog = await httpJson(`${baseUrl}/api/public/projects/${draftProjId}/blog`);
      assert.strictEqual(pubBlog.status, 404, 'Banned founder blog hidden publicly');

      // Banned founder cannot publish/unpublish/edit
      const tryEdit = await httpJson(`${baseUrl}/api/projects/${draftProjId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${founder.token}` },
        body: JSON.stringify({ title: 'Banned Edit Attempt' }),
      });
      assert.strictEqual(tryEdit.status, 403, `Banned founder PUT project must be 403, got ${tryEdit.status}`);

      const tryUnpub = await httpJson(`${baseUrl}/api/projects/${draftProjId}/unpublish`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${founder.token}` },
      });
      assert.strictEqual(tryUnpub.status, 403, `Banned founder unpublish must be 403, got ${tryUnpub.status}`);

      // Reverse ban -> visible again!
      const revBan = await httpJson(`${baseUrl}/api/admin/abuse-cases/${banCaseId}/appeal-decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `AdminToken ${adminToken}` },
        body: JSON.stringify({ decision: 'REVERSE', note: 'H9 reversal check' }),
      });
      assert.strictEqual(revBan.status, 200);

      const spListAfter = await httpJson(`${baseUrl}/api/sparks`);
      assert.ok((spListAfter.body?.sparks || []).some((s: any) => s.id === fSparkId), 'Reversed ban restores Spark in feed');

      const pubProjAfter = await httpJson(`${baseUrl}/api/public/projects/id/${draftProjId}`);
      assert.strictEqual(pubProjAfter.status, 200, 'Reversed ban restores public Spotlight');
    });

    // H10: Step 2+3 ban-only reversal keeps Step 2 penalty & unbans; founder 2-case oldest-first reversal restores founder_trust
    await check('H10a: Step 2 + Step 3 ban -> reverse ONLY ban unbans user (NEW, not SUSPENDED) & keeps Step 2 original pause end date', async () => {
      const target = await createAuthUser(
        env.apiUrl,
        env.anonKey,
        supabase,
        `commith-h10a-${suffix}@test.neesh.local`,
        'Pass!12345',
        'H10a Explorer'
      );
      createdUserIds.push(target.userId);
      const { error: h10InsErr } = await supabase.from('explorer_profiles').insert({
        user_id: target.userId,
        domain_id: createdDomainId,
        username: `h10a_${suffix}`,
        display_name: 'H10a Explorer',
        pioneer_grade: 'RISING',
        fee_min_paise: 20000,
        fee_max_paise: 79900,
        paid_huddles_enabled: true,
        linkedin_profile_url: `https://linkedin.com/in/h10a-${suffix}`,
        linkedin_verified: true,
      });
      if (h10InsErr) throw new Error(`H10a explorer insert failed: ${h10InsErr.message}`);

      const c2Res = await AbuseCaseService.openAndApply({
        userId: target.userId,
        subjectRole: 'EXPLORER',
        type: 'BOUGHT_SIGNATURES',
        applyNow: true,
        adminId: 'admin',
        note: 'Step 2 suspension',
      });
      createdCaseIds.push(c2Res.caseRow.id);

      // Backdate Step 2 pause on explorer_grade_state to verify original end date is preserved
      const originalPauseEnd = new Date(Date.now() + 60 * 86400_000).toISOString();
      const { data: epRow } = await supabase
        .from('explorer_profiles')
        .select('id')
        .eq('user_id', target.userId)
        .single();
      if (epRow) {
        await supabase
          .from('explorer_grade_state')
          .update({ penalty_paid_paused_until: originalPauseEnd })
          .eq('explorer_id', epRow.id);
      }

      const c3Res = await AbuseCaseService.openAndApply({
        userId: target.userId,
        subjectRole: 'EXPLORER',
        type: 'PAYMENT_FRAUD',
        applyNow: true,
        adminId: 'admin',
        note: 'Step 3 ban',
      });
      createdCaseIds.push(c3Res.caseRow.id);

      // Reverse ONLY Step 3 ban
      await AbuseCaseService.decideAppeal(c3Res.caseRow.id, 'admin', {
        decision: 'REVERSE',
        note: 'Ban overturned on appeal',
      });

      const { data: prof, error: profErr } = await supabase
        .from('explorer_profiles')
        .select('id, is_banned, banned_at, pioneer_grade, paid_huddles_enabled, fee_max_paise')
        .eq('user_id', target.userId)
        .single();
      if (profErr) throw new Error(`Profile fetch error: ${profErr.message}`);

      assert.strictEqual(prof?.is_banned, false, 'Reversing Step 3 ban must set is_banned = false');
      assert.strictEqual(prof?.banned_at, null, 'Reversing Step 3 ban must clear banned_at');
      assert.strictEqual(prof?.pioneer_grade, 'NEW', `Expected NEW while Step 2 still active, got ${prof?.pioneer_grade}`);
      assert.strictEqual(prof?.paid_huddles_enabled, false, 'Step 2 keeps paid_huddles_enabled = false');
      const { data: gs } = await supabase
        .from('explorer_grade_state')
        .select('penalty_paid_paused_until')
        .eq('explorer_id', prof!.id)
        .maybeSingle();
      const effectivePause = gs?.penalty_paid_paused_until;
      assert.ok(effectivePause, 'Step 2 paid pause must still be present');
      const diffMs = Math.abs(new Date(effectivePause).getTime() - new Date(originalPauseEnd).getTime());
      assert.ok(diffMs < 5000, `Step 2 original end date must not be overwritten (diff=${diffMs}ms)`);
    });

    await check('H10b: Founder with two Step >= 2 cases reversed oldest-first restores original APPROVED founder_trust', async () => {
      const ftUser = await createAuthUser(
        env.apiUrl,
        env.anonKey,
        supabase,
        `commith-h10b-${suffix}@test.neesh.local`,
        'Pass!12345',
        'H10b Founder'
      );
      createdUserIds.push(ftUser.userId);

      await supabase.from('founder_trust').insert({
        founder_id: ftUser.userId,
        status: 'APPROVED',
        check_method: 'MANUAL',
        approved_by: 'admin',
        approved_at: new Date().toISOString(),
      });

      const fc1Res = await AbuseCaseService.openAndApply({
        userId: ftUser.userId,
        subjectRole: 'FOUNDER',
        type: 'BOUGHT_SIGNATURES',
        applyNow: true,
        adminId: 'admin',
        note: 'Founder case 1',
      });
      createdCaseIds.push(fc1Res.caseRow.id);

      const { data: fc2Row, error: fc2Err } = await supabase
        .from('abuse_cases')
        .insert({
          user_id: ftUser.userId,
          subject_role: 'FOUNDER',
          type: 'PROVEN_THREAT',
          step: 2,
          status: 'OPEN',
          evidence: { note: 'Founder case 2' },
        })
        .select('*')
        .single();
      if (fc2Err || !fc2Row) throw new Error(`Failed insert fc2: ${fc2Err?.message}`);
      createdCaseIds.push(fc2Row.id);
      await AbuseCaseService.decideCase(fc2Row.id, 'admin', 'Founder case 2');

      // Reverse oldest FIRST (fc1), then fc2
      await AbuseCaseService.decideAppeal(fc1Res.caseRow.id, 'admin', {
        decision: 'REVERSE',
        note: 'Case 1 reversed first',
      });
      const { data: ftMid } = await supabase
        .from('founder_trust')
        .select('status')
        .eq('founder_id', ftUser.userId)
        .single();
      assert.strictEqual(ftMid?.status, 'REVOKED', 'Must stay REVOKED while Case 2 is still active');

      await AbuseCaseService.decideAppeal(fc2Row.id, 'admin', {
        decision: 'REVERSE',
        note: 'Case 2 reversed second',
      });
      const { data: ftAfter } = await supabase
        .from('founder_trust')
        .select('status')
        .eq('founder_id', ftUser.userId)
        .single();
      assert.strictEqual(
        ftAfter?.status,
        'APPROVED',
        `Expected APPROVED after reversing fc1 then fc2, got ${ftAfter?.status}`
      );
    });

    // H11: Read-only duplicate SQL check file exists
    await check('H11: supabase/checks/check_duplicate_audience_members.sql exists and selects duplicates', () => {
      const sqlPath = path.join(REPO_ROOT, 'supabase/checks/check_duplicate_audience_members.sql');
      assert.ok(fs.existsSync(sqlPath), `Missing ${sqlPath}`);
      const sql = fs.readFileSync(sqlPath, 'utf8');
      assert.ok(/SELECT/i.test(sql) && /audience_members/i.test(sql) && /HAVING\s+COUNT\(\*\)\s*>\s*1/i.test(sql));
      assert.ok(!/\b(DELETE|UPDATE|INSERT|DROP|ALTER|TRUNCATE)\b/i.test(sql), 'Must be read-only SQL');
    });

    const failed = results.filter((r) => !r.pass);
    console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed`);
    if (failed.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    try {
      proc.kill();
    } catch {}
    try {
      (videoServer as http.Server | null)?.close();
    } catch {}
    for (const cid of createdCaseIds) {
      await supabase.from('banned_identifier_hashes').delete().eq('source_case_id', cid);
      await supabase.from('abuse_case_events').delete().eq('case_id', cid);
      await supabase.from('abuse_cases').delete().eq('id', cid);
    }
    for (const pid of createdProjectIds) {
      await supabase.from('audience_members').delete().eq('project_id', pid);
      await supabase.from('spotlights').delete().eq('project_id', pid);
      await supabase.from('blogs').delete().eq('project_id', pid);
      await supabase.from('projects').delete().eq('id', pid);
    }
    for (const sid of createdSparkIds) {
      await supabase.from('sparks').delete().eq('id', sid);
    }
    for (const uid of createdUserIds) {
      await supabase.from('banned_identifier_hashes').delete().eq('source_user_id', uid);
      await supabase.from('founder_trust').delete().eq('founder_id', uid);
      await supabase.from('explorer_profiles').delete().eq('user_id', uid);
      await supabase.from('users').delete().eq('id', uid);
      await supabase.auth.admin.deleteUser(uid).catch(() => {});
    }
    if (createdDomainId) {
      await supabase.from('domains').delete().eq('id', createdDomainId);
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
