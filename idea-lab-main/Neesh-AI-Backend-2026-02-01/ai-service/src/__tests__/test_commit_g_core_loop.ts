/**
 * FAIL-FIRST & VERIFICATION SUITE FOR COMMIT G: THE CORE LOOP (G1 - G6)
 * Runs against REAL local Supabase + real HTTP server (ALLOW_LOCAL_STORE=false).
 */

import assert from 'assert';
import { execSync, spawn, ChildProcess } from 'child_process';
import crypto from 'crypto';
import path from 'path';
import { createClient } from '@supabase/supabase-js';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const BACKEND_ROOT = path.resolve(__dirname, '../..');

function getLocalSupabaseEnv() {
  const raw = execSync('npx --no-install supabase status -o env', {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const map: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
    if (m) map[m[1]] = m[2];
  }
  return {
    apiUrl: map.API_URL || 'http://127.0.0.1:54321',
    anonKey: map.ANON_KEY || map.PUBLISHABLE_KEY || '',
    serviceRoleKey: map.SERVICE_ROLE_KEY || map.SECRET_KEY || '',
  };
}

async function createSignedInUser(
  apiUrl: string,
  anonKey: string,
  admin: any,
  email: string,
  password: string,
  role: 'FOUNDER' | 'EXPLORER',
  fullName: string
) {
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { role, full_name: fullName, name: fullName },
    app_metadata: { role },
  });
  if (error || !created?.user) {
    throw new Error(`Failed creating test user ${email}: ${error?.message}`);
  }
  const client = createClient(apiUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: signed, error: signErr } = await client.auth.signInWithPassword({ email, password });
  if (signErr || !signed.session) {
    throw new Error(`Failed sign-in ${email}: ${signErr?.message}`);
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
  const port = 5098;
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
      // retry until up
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
    IDENTITY_HASH_SECRET: 'commit-g-local-identity-hash-secret-32c',
  };

  Object.assign(process.env, runtimeEnv);

  const { supabase } = await import('../config/supabase');
  const { InteractionService } = await import('../services/InteractionService');
  const { runSpotlightPromotionJob } = await import('../jobs/SpotlightPromotionJob');
  const { runSparkIgnitionJob } = await import('../jobs/SparkIgnitionJob');
  const { DailyQuestionService } = await import('../services/DailyQuestionService');
  const { ExplorerService } = await import('../services/ExplorerService');

  const suffix = crypto.randomBytes(4).toString('hex');
  const results: Array<{ name: string; pass: boolean; err?: string }> = [];
  const createdUserIds: string[] = [];
  let createdDomainId: string | null = null;
  let createdSparkId: string | null = null;
  let createdJobSparkId: string | null = null;
  let createdSpotlightId: string | null = null;
  let createdProjectId: string | null = null;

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
    const domainSlug = `commitg-${suffix}`;
    const { data: domainRow, error: domErr } = await supabase
      .from('domains')
      .insert({
        name: `CommitG Domain ${suffix}`,
        slug: domainSlug,
        explorer_signup_open: true,
        active_sprint_founder_count: 5,
      })
      .select()
      .single();
    if (domErr || !domainRow) throw new Error(`Domain seed failed: ${domErr?.message}`);
    createdDomainId = domainRow.id;

    const founder = await createSignedInUser(
      env.apiUrl,
      env.anonKey,
      supabase,
      `founder-g-${suffix}@example.com`,
      'Password123!',
      'FOUNDER',
      'Aarav FounderReal'
    );
    createdUserIds.push(founder.userId);

    const explorers: Array<{ userId: string; token: string; email: string; explorerId: string }> = [];
    for (let i = 0; i < 6; i++) {
      const u = await createSignedInUser(
        env.apiUrl,
        env.anonKey,
        supabase,
        `explorer-g-${i}-${suffix}@example.com`,
        'Password123!',
        'EXPLORER',
        `Explorer Person ${i}`
      );
      createdUserIds.push(u.userId);
      const { data: ep, error: epErr } = await supabase
        .from('explorer_profiles')
        .insert({
          user_id: u.userId,
          username: `exp_g_${i}_${suffix}`,
          display_name: `Explorer Person ${i}`,
          domain_id: createdDomainId,
          pioneer_grade: i === 0 ? 'RISING' : 'NEW',
          is_banned: false,
          linkedin_profile_url: `https://linkedin.com/in/exp-g-${i}-${suffix}`,
          linkedin_verified: true,
        })
        .select('id')
        .single();
      if (epErr || !ep) throw new Error(`Explorer profile seed failed: ${epErr?.message}`);
      explorers.push({ ...u, explorerId: ep.id });
    }

    const sparkRes = await httpJson(`${baseUrl}/api/sparks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${founder.token}`,
      },
      body: JSON.stringify({
        title: `CommitG Startup ${suffix}`,
        startup_name: `CommitG Startup ${suffix}`,
        domain_id: createdDomainId,
        content: `CommitG hypothesis pitch for automated startup treasury routing across Asian SMEs ${suffix}.`,
        one_sentence_pitch: `CommitG hypothesis pitch for automated startup treasury routing across Asian SMEs ${suffix}.`,
        biggest_unknown: 'Will mid-market CFOs switch payment rails within 14 days?',
        current_traction: '4 design partners signed',
      }),
    });
    assert.strictEqual(
      sparkRes.status,
      201,
      `Spark creation expected 201, got ${sparkRes.status}: ${JSON.stringify(sparkRes.body)}`
    );
    createdSparkId = sparkRes.body.id;

    const { data: oldSpark } = await supabase
      .from('sparks')
      .insert({
        founder_id: founder.userId,
        domain_id: createdDomainId,
        startup_name: `Older Ignition Spark ${suffix}`,
        one_sentence_pitch: `Older hypothesis for ignition testing across domain ${suffix}.`,
        problem_solving: `Older problem statement ${suffix}`,
        biggest_unknown: 'Distribution channel conversion?',
        state: 'SPARK',
        created_at: new Date(Date.now() - 80 * 3600 * 1000).toISOString(),
      })
      .select()
      .single();
    createdJobSparkId = oldSpark?.id || null;

    await check(
      'G1: Shared SPARK state in ExplorerService preview, SparkIgnitionJob, DailyQuestionService, SpotlightPromotionJob',
      async () => {
        const preview = await ExplorerService.getPreviewFeed(domainSlug);
        assert.ok(preview.length >= 1, `Expected preview sparks for 'SPARK' state in domain, got ${preview.length}`);

        const dayKey = new Date().toISOString().slice(0, 10);
        await supabase.from('daily_questions').delete().eq('day', dayKey);
        const dq = await DailyQuestionService.getTodayQuestion(explorers[0].explorerId, new Date());
        assert.ok(dq?.question?.sparkId, 'Expected DailyQuestionService to pick a SPARK');

        const ignition = await runSparkIgnitionJob();
        assert.ok(
          ignition.evaluated >= 1,
          `Expected SparkIgnitionJob to evaluate SPARK rows, got ${ignition.evaluated}`
        );
      }
    );

    await check(
      'G2: 5 distinct non-founder Explorer RATED interactions promote SPARK -> SPOTLIGHT_ELIGIBLE (not duplicate Explorer or founder)',
      async () => {
        assert.ok(createdSparkId, 'createdSparkId required');
        for (let i = 0; i < 4; i++) {
          const sub = await InteractionService.submitInteraction({
            founderId: founder.userId,
            explorerId: explorers[i].explorerId,
            sparkId: createdSparkId,
            content: `Actionable domain review #${i} explaining enterprise treasury distribution blockers and pricing flexibility.`,
          });
          await InteractionService.rateInteraction(sub.id, founder.userId, 5);
        }

        const dupSub = await InteractionService.submitInteraction({
          founderId: founder.userId,
          explorerId: explorers[0].explorerId,
          sparkId: createdSparkId,
          content: `Follow-up comment from explorer 0 to confirm same explorer is only counted once toward 5 Explorers.`,
        });
        await InteractionService.rateInteraction(dupSub.id, founder.userId, 5);

        const { data: beforeFifth } = await supabase.from('sparks').select('state').eq('id', createdSparkId).single();
        assert.strictEqual(beforeFifth?.state, 'SPARK', 'Must remain SPARK until 5 distinct Explorers complete interactions');

        const fifthSub = await InteractionService.submitInteraction({
          founderId: founder.userId,
          explorerId: explorers[4].explorerId,
          sparkId: createdSparkId,
          content: `Fifth distinct Explorer detailed domain assessment covering compliance, FX spreads, and buyer activation.`,
        });
        await InteractionService.rateInteraction(fifthSub.id, founder.userId, 5);

        const { data: afterFifth } = await supabase
          .from('sparks')
          .select('state, interaction_count')
          .eq('id', createdSparkId)
          .single();
        assert.strictEqual(
          afterFifth?.state,
          'SPOTLIGHT_ELIGIBLE',
          `Expected SPOTLIGHT_ELIGIBLE after 5th distinct Explorer, got ${afterFifth?.state}`
        );

        if (createdJobSparkId) {
          for (let i = 0; i < 5; i++) {
            await supabase.from('interactions').insert({
              spark_id: createdJobSparkId,
              explorer_id: explorers[i].explorerId,
              founder_id: founder.userId,
              content: `Completed review ${i} for promotion job verification with detailed product market feedback here.`,
              state: 'RATED',
              founder_rating: 5,
              completed_at: new Date().toISOString(),
            });
          }
          const jobRes = await runSpotlightPromotionJob();
          const { data: promotedJobSpark } = await supabase
            .from('sparks')
            .select('state')
            .eq('id', createdJobSparkId)
            .single();
          assert.strictEqual(
            promotedJobSpark?.state,
            'SPOTLIGHT_ELIGIBLE',
            `SpotlightPromotionJob must promote SPARK -> SPOTLIGHT_ELIGIBLE (res=${JSON.stringify(jobRes)})`
          );
        }
      }
    );

    await check(
      'G3: POST /api/sparks/:id/spotlight is owner-only (403 stranger), creates 1 Spotlight+Project+Blog idempotently',
      async () => {
        const nonOwner = await httpJson(`${baseUrl}/api/sparks/${createdSparkId}/spotlight`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${explorers[0].token}` },
        });
        assert.strictEqual(nonOwner.status, 403, `Expected 403 for non-owner, got ${nonOwner.status}`);

        const first = await httpJson(`${baseUrl}/api/sparks/${createdSparkId}/spotlight`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${founder.token}` },
        });
        assert.ok(
          first.status === 200 || first.status === 201,
          `Expected 200/201, got ${first.status}: ${JSON.stringify(first.body)}`
        );
        assert.ok(
          first.body?.projectId && first.body?.spotlight?.id,
          `Missing projectId or spotlight: ${JSON.stringify(first.body)}`
        );
        createdProjectId = first.body.projectId;
        createdSpotlightId = first.body.spotlight.id;

        const second = await httpJson(`${baseUrl}/api/sparks/${createdSparkId}/spotlight`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${founder.token}` },
        });
        assert.strictEqual(second.status, 200, `Second click should return 200 idempotently, got ${second.status}`);
        assert.strictEqual(second.body.projectId, createdProjectId, 'Second click must return the exact same projectId');
        assert.strictEqual(
          second.body.spotlight.id,
          createdSpotlightId,
          'Second click must return the exact same spotlight id'
        );

        const { count: spotCount } = await supabase
          .from('spotlights')
          .select('*', { count: 'exact', head: true })
          .eq('spark_id', createdSparkId);
        assert.strictEqual(spotCount, 1, 'Exactly one spotlight row must exist for the spark');

        const { data: spState } = await supabase.from('sparks').select('state').eq('id', createdSparkId).single();
        assert.strictEqual(spState?.state, 'SPOTLIGHT', 'Spark state must transition to SPOTLIGHT');
      }
    );

    await check(
      'G4: Project pitch video enforces <= 30s, reels return real founder name and no duplicate startup',
      async () => {
        assert.ok(createdProjectId, 'createdProjectId required');

        const tooLong = await httpJson(`${baseUrl}/api/projects/${createdProjectId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${founder.token}`,
          },
          body: JSON.stringify({
            elevatorPitchUrl: `http://127.0.0.1:54321/storage/v1/object/public/blog-media/${founder.userId}/pitches/pitch.mp4`,
            elevatorPitchDuration: 35,
          }),
        });
        assert.strictEqual(tooLong.status, 400, `Expected 400 for 35s pitch video, got ${tooLong.status}`);

        const okVid = await httpJson(`${baseUrl}/api/projects/${createdProjectId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${founder.token}`,
          },
          body: JSON.stringify({
            elevatorPitchUrl: `http://127.0.0.1:54321/storage/v1/object/public/blog-media/${founder.userId}/pitches/pitch-25s.mp4`,
            elevatorPitchDuration: 25,
          }),
        });
        assert.strictEqual(
          okVid.status,
          200,
          `Expected 200 for 25s pitch video, got ${okVid.status}: ${JSON.stringify(okVid.body)}`
        );

        // H1: Saving video keeps Spotlight as draft until explicitly published
        assert.strictEqual(okVid.body?.status, 'draft', 'Saving pitch video must not auto-publish draft');
        const pubRes = await httpJson(`${baseUrl}/api/projects/${createdProjectId}/publish`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${founder.token}` },
        });
        assert.strictEqual(pubRes.status, 200, `Publish failed: ${pubRes.status} ${JSON.stringify(pubRes.body)}`);

        const feed = await httpJson(`${baseUrl}/api/public/pitches?limit=100`);
        assert.strictEqual(feed.status, 200, `Expected 200 from /api/public/pitches, got ${feed.status}`);
        const matching = (feed.body || []).filter(
          (p: any) =>
            p.projectId === createdProjectId ||
            p.projectId === createdSparkId ||
            String(p.title || '').includes(`CommitG Startup ${suffix}`)
        );
        assert.strictEqual(
          matching.length,
          1,
          `Expected startup to appear ONCE in reels, found ${matching.length}: ${JSON.stringify(matching)}`
        );
        assert.strictEqual(
          matching[0].authorName,
          'Aarav FounderReal',
          `Expected real founder name, got ${matching[0].authorName}`
        );
        assert.strictEqual(
          matching[0].elevatorPitchUrl,
          `http://127.0.0.1:54321/storage/v1/object/public/blog-media/${founder.userId}/pitches/pitch-25s.mp4`,
          'Reel must expose published elevatorPitchUrl'
        );
      }
    );

    await check(
      'G5: Reel interest requires sign-in (401 visitor), saves once per user to audience_members, visible in inbox',
      async () => {
        assert.ok(createdProjectId, 'createdProjectId required');

        const visitorRes = await httpJson(`${baseUrl}/api/public/projects/${createdProjectId}/interest`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Anon', email: 'anon@example.com' }),
        });
        assert.strictEqual(visitorRes.status, 401, `Visitor without auth must get 401, got ${visitorRes.status}`);

        const exp = explorers[0];
        const int1 = await httpJson(`${baseUrl}/api/public/projects/${createdProjectId}/interest`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${exp.token}`,
          },
          body: JSON.stringify({ tagLabel: 'Early Adopter' }),
        });
        assert.strictEqual(int1.status, 200, `Authenticated interest failed: ${int1.status} ${JSON.stringify(int1.body)}`);
        assert.strictEqual(int1.body.count, 1, `Expected interest count 1, got ${int1.body.count}`);

        const int2 = await httpJson(`${baseUrl}/api/public/projects/${createdProjectId}/interest`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${exp.token}`,
          },
          body: JSON.stringify({ tagLabel: 'Pilot Partner' }),
        });
        assert.strictEqual(int2.status, 200, 'Second interest failed');
        assert.strictEqual(int2.body.count, 1, 'Interest count must stay 1 per person');
        assert.strictEqual(int2.body.alreadySubmitted, true, 'Must flag alreadySubmitted on repeat');

        const inbox = await httpJson(`${baseUrl}/api/projects/${createdProjectId}/validated-buyers`, {
          headers: { Authorization: `Bearer ${founder.token}` },
        });
        assert.strictEqual(inbox.status, 200, `Validated buyers endpoint failed: ${inbox.status}`);
        const lead = (inbox.body?.buyers || []).find((b: any) => b.email === exp.email);
        assert.ok(lead, 'Interested Explorer must appear in founder audience inbox');
      }
    );

    await check('G6: Explorer can request access and founder can accept/decline', async () => {
      assert.ok(createdProjectId, 'createdProjectId required');
      const exp2 = explorers[1];

      const reqRes = await httpJson(`${baseUrl}/api/projects/${createdProjectId}/request-access`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${exp2.token}`,
        },
        body: JSON.stringify({ note: 'Would love early access to test treasury automation.' }),
      });
      assert.strictEqual(reqRes.status, 200, `Request access failed: ${reqRes.status} ${JSON.stringify(reqRes.body)}`);
      assert.strictEqual(reqRes.body.accessStatus, 'REQUESTED');
      const memberId = reqRes.body.memberId;

      const nonOwnerDecide = await httpJson(
        `${baseUrl}/api/projects/${createdProjectId}/access-requests/${memberId}/decide`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${explorers[2].token}`,
          },
          body: JSON.stringify({ decision: 'ACCEPT' }),
        }
      );
      assert.strictEqual(nonOwnerDecide.status, 403, `Non-owner decide must return 403, got ${nonOwnerDecide.status}`);

      const acceptRes = await httpJson(
        `${baseUrl}/api/projects/${createdProjectId}/access-requests/${memberId}/decide`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${founder.token}`,
          },
          body: JSON.stringify({
            decision: 'ACCEPT',
            message: 'Welcome to early access! Here is your invite.',
            link: 'https://neesh.ai/welcome',
          }),
        }
      );
      assert.strictEqual(
        acceptRes.status,
        200,
        `Founder accept failed: ${acceptRes.status} ${JSON.stringify(acceptRes.body)}`
      );
      assert.strictEqual(acceptRes.body.accessStatus, 'ACCEPTED');

      const statusRes = await httpJson(`${baseUrl}/api/projects/${createdProjectId}/access-status`, {
        headers: { Authorization: `Bearer ${exp2.token}` },
      });
      assert.strictEqual(statusRes.status, 200);
      assert.strictEqual(statusRes.body.accessStatus, 'ACCEPTED');

      const exp3 = explorers[2];
      const req3 = await httpJson(`${baseUrl}/api/projects/${createdProjectId}/request-access`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${exp3.token}`,
        },
        body: JSON.stringify({ note: 'Curious about API access' }),
      });
      assert.strictEqual(req3.status, 200);
      const dec3 = await httpJson(
        `${baseUrl}/api/projects/${createdProjectId}/access-requests/${req3.body.memberId}/decide`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${founder.token}`,
          },
          body: JSON.stringify({ decision: 'DECLINE' }),
        }
      );
      assert.strictEqual(dec3.status, 200);
      assert.strictEqual(dec3.body.accessStatus, 'DECLINED');
    });
  } finally {
    try {
      proc.kill();
    } catch {}
    if (createdProjectId) {
      await supabase.from('audience_members').delete().eq('project_id', createdProjectId);
      await supabase.from('blogs').delete().eq('project_id', createdProjectId);
    }
    if (createdSpotlightId) {
      await supabase.from('spotlights').delete().eq('id', createdSpotlightId);
    }
    const sparkIds = [createdSparkId, createdJobSparkId].filter(Boolean) as string[];
    if (sparkIds.length > 0) {
      await supabase.from('spark_ignition_invites').delete().in('spark_id', sparkIds);
      await supabase.from('daily_questions').delete().in('spark_id', sparkIds);
      const { data: ints } = await supabase.from('interactions').select('id').in('spark_id', sparkIds);
      const intIds = (ints || []).map((i: any) => i.id);
      if (intIds.length > 0) {
        await supabase.from('interaction_events').delete().in('interaction_id', intIds);
        await supabase.from('interactions').delete().in('id', intIds);
      }
      await supabase.from('spotlights').delete().in('spark_id', sparkIds);
      await supabase.from('sparks').delete().in('id', sparkIds);
    }
    if (createdProjectId) {
      await supabase.from('projects').delete().eq('id', createdProjectId);
    }
    if (createdUserIds.length > 0) {
      await supabase.from('explorer_activity_days').delete().in('explorer_id', createdUserIds);
      await supabase.from('explorer_profiles').delete().in('user_id', createdUserIds);
      await supabase.from('users').delete().in('id', createdUserIds);
      for (const uid of createdUserIds) {
        await supabase.auth.admin.deleteUser(uid);
      }
    }
    if (createdDomainId) {
      await supabase.from('domains').delete().eq('id', createdDomainId);
    }
  }

  const failed = results.filter((r) => !r.pass);
  console.log(`\nCOMMIT_G_CORE_LOOP_SUMMARY: ${results.length - failed.length}/${results.length} passed (${failed.length} failed)`);
  if (failed.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
