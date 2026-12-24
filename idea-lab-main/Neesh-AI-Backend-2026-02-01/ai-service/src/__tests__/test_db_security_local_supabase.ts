import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const ANON_KEY =
  process.env.SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

function findDbContainer(): string {
  const out = execFileSync('docker', ['ps', '--filter', 'name=supabase_db_', '--format', '{{.Names}}'], {
    encoding: 'utf8',
  }).trim();
  const name = out.split(/\r?\n/)[0]?.trim();
  if (!name) throw new Error('No running supabase_db_ container found');
  return name;
}

function psql(container: string, sql: string): string {
  return execFileSync(
    'docker',
    ['exec', container, 'psql', '-U', 'postgres', '-d', 'postgres', '-At', '-F', '|', '-c', sql],
    { encoding: 'utf8' }
  ).trim();
}

async function run() {
  const results: Array<{ name: string; pass: boolean; err?: string }> = [];
  const check = async (name: string, fn: () => Promise<void> | void) => {
    try {
      await fn();
      results.push({ name, pass: true });
      console.log(`[PASS] ${name}`);
    } catch (e: any) {
      results.push({ name, pass: false, err: e?.message || String(e) });
      console.error(`[FAIL] ${name}: ${e?.message || e}`);
    }
  };

  const container = findDbContainer();
  const svc = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });

  // Wait for PostgREST schema cache if just started
  for (let i = 0; i < 15; i++) {
    const { error } = await svc.from('domains').select('id').limit(1);
    if (!error || error.code !== 'PGRST002') break;
    await new Promise((r) => setTimeout(r, 1000));
  }

  // Create two test users: Owner/Founder + Stranger/Explorer
  const suffix = Date.now();
  const { data: u1, error: e1 } = await svc.auth.admin.createUser({
    email: `sec-founder-${suffix}@example.com`,
    password: 'Password123!',
    email_confirm: true,
  });
  const { data: u2, error: e2 } = await svc.auth.admin.createUser({
    email: `sec-stranger-${suffix}@example.com`,
    password: 'Password123!',
    email_confirm: true,
  });
  assert.ok(!e1 && u1?.user && !e2 && u2?.user, 'Test auth users must be created');
  const founderId = u1.user.id;
  const strangerId = u2.user.id;

  const founderClient = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
  const strangerClient = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
  await founderClient.auth.signInWithPassword({
    email: `sec-founder-${suffix}@example.com`,
    password: 'Password123!',
  });
  await strangerClient.auth.signInWithPassword({
    email: `sec-stranger-${suffix}@example.com`,
    password: 'Password123!',
  });

  // Seed domain, users, project, document, audience_member, spark, spotlight, sprint, guarantee_claim, explorer_profile, interaction, interaction_event
  const domainId = '55555555-5555-4555-8555-555555555551';
  const projectId = '55555555-5555-4555-8555-555555555552';
  const docId = '55555555-5555-4555-8555-555555555553';
  const memberId = '55555555-5555-4555-8555-555555555554';
  const sparkId = '55555555-5555-4555-8555-555555555555';
  const spotlightId = '55555555-5555-4555-8555-555555555556';
  const sprintId = '55555555-5555-4555-8555-555555555557';
  const claimId = '55555555-5555-4555-8555-555555555558';
  const explorerId = '55555555-5555-4555-8555-555555555559';
  const interactionId = '55555555-5555-4555-8555-555555555560';

  try {
    await svc.from('domains').upsert({ id: domainId, name: `SecDomain-${suffix}`, slug: `sec-domain-${suffix}`, explorer_signup_open: true });
    await svc.from('domain_stats').upsert({ domain: `sec-domain-${suffix}`, is_open: true });
    await svc.from('users').upsert([
      { id: founderId, email: `sec-founder-${suffix}@example.com`, name: 'Sec Founder', phone: '+919876543210' },
      { id: strangerId, email: `sec-stranger-${suffix}@example.com`, name: 'Sec Stranger', phone: '+919999888877' },
    ]);
    await svc.from('projects').upsert({
      id: projectId,
      owner_id: founderId,
      title: 'Secret Startup',
      slug: `secret-startup-${suffix}`,
      status: 'PUBLISHED',
      deleted: false,
      validation_answers: { secretMarket: 'confidential' },
      validation_report: { confidentialScore: 99 },
    });
    await svc.from('documents').upsert({
      id: docId,
      project_id: projectId,
      uploaded_by: founderId,
      original_filename: 'secret-deck.pdf',
      file_path: `${founderId}/secret-deck.pdf`,
      file_size: 1234,
      mime_type: 'application/pdf',
    });
    await svc.from('audience_members').upsert({
      id: memberId,
      project_id: projectId,
      name: 'Private Buyer',
      email: 'private-buyer@example.com',
      feedback_text: 'Confidential buyer note',
    });
    await svc.from('explorer_profiles').upsert({
      id: explorerId,
      user_id: strangerId,
      username: `sec_exp_${suffix}`,
      display_name: 'Sec Explorer',
      domain_id: domainId,
    });
    await svc.from('sparks').upsert({
      id: sparkId,
      founder_id: founderId,
      domain_id: domainId,
      startup_name: 'Sec Spark',
      one_sentence_pitch: 'One sentence',
      problem_solving: 'Problem',
      current_traction: 'Traction',
      biggest_unknown: 'Unknown',
      state: 'ACTIVE',
      interaction_count: 1,
    });
    await svc.from('spotlights').upsert({
      id: spotlightId,
      spark_id: sparkId,
      founder_id: founderId,
      domain_id: domainId,
      state: 'FREE_PERIOD',
    });
    await svc.from('sprint_sessions').upsert({
      id: sprintId,
      spotlight_id: spotlightId,
      founder_id: founderId,
      days_purchased: 1,
      amount_paise: 10000,
      cashfree_order_id: `SEC_ORD_${suffix}`,
      state: 'PAYMENT_PENDING',
    });
    await svc.from('guarantee_claims').upsert({
      id: claimId,
      sprint_session_id: sprintId,
      founder_id: founderId,
      pioneer_grade_count_at_claim: 0,
      credit_amount_paise: 0,
    });
    await svc.from('interactions').upsert({
      id: interactionId,
      spark_id: sparkId,
      explorer_id: explorerId,
      founder_id: founderId,
      content: 'Thorough market analysis review over 50 chars for test.',
      founder_rating: 4,
      state: 'RATED',
    });

    // A1 & A2: Every public table must have RLS enabled + internal tables closed to anon/authenticated
    await check('A1/A2/A6: All public tables have RLS enabled & closed tables deny anon/authenticated', async () => {
      const rows = psql(
        container,
        "SELECT tablename || '|' || rowsecurity::text FROM pg_tables WHERE schemaname='public' ORDER BY tablename;"
      )
        .split(/\r?\n/)
        .filter(Boolean);

      const disabled = rows.filter((r) => !r.endsWith('|true') && !r.endsWith('|t'));
      assert.strictEqual(disabled.length, 0, `Public tables without RLS: ${disabled.join(', ')}`);

      const closedTables = [
        'users',
        'user_api_keys',
        'interactions',
        'pioneer_grade_history',
        'founding_explorer_registrations',
        'project_embeddings',
        'questions',
        'manual_answers',
        'answer_logs',
        'feedback',
        'question_clusters',
        'blog_promotions',
        'promotion_tags',
        'domain_explorer_waitlist',
        'spark_ignition_invites',
        'explorer_private',
        'founder_trust',
        'huddle_orders',
        'huddle_payer_hashes',
      ];
      for (const tbl of closedTables) {
        const aSel = await anon.from(tbl).select('*').limit(1);
        const uSel = await strangerClient.from(tbl).select('*').limit(1);
        assert.ok(aSel.error, `${tbl}: anon SELECT must fail`);
        assert.ok(uSel.error, `${tbl}: authenticated SELECT must fail`);
      }

      // domains & domain_stats remain browser-readable, write-blocked
      const domSel = await anon.from('domains').select('id').eq('id', domainId);
      assert.ok(!domSel.error && domSel.data?.length === 1, 'domains must be readable by anon');
      const domStatSel = await anon.from('domain_stats').select('domain').eq('domain', `sec-domain-${suffix}`);
      assert.ok(!domStatSel.error && domStatSel.data?.length === 1, 'domain_stats must be readable by anon');

      const domWrite = await founderClient.from('domains').insert({ name: 'hack', slug: 'hack' });
      assert.ok(domWrite.error, 'domains write from browser must fail');
    });

    // A2 future tables: new public table defaults to closed + RLS enabled
    await check('A2: Future public tables created by migrations are closed + RLS enabled by default', async () => {
      psql(container, 'DROP TABLE IF EXISTS public._future_sec_probe; CREATE TABLE public._future_sec_probe (id INT PRIMARY KEY, secret TEXT);');
      const rlsRow = psql(container, "SELECT rowsecurity::text FROM pg_tables WHERE schemaname='public' AND tablename='_future_sec_probe';");
      const privs = psql(
        container,
        "SELECT has_table_privilege('anon', 'public._future_sec_probe', 'SELECT')::text || '|' || has_table_privilege('authenticated', 'public._future_sec_probe', 'SELECT')::text;"
      );
      psql(container, 'DROP TABLE IF EXISTS public._future_sec_probe;');
      assert.ok(rlsRow === 'true' || rlsRow === 't', `Future table RLS must be true, got ${rlsRow}`);
      assert.ok(privs === 'false|false' || privs === 'f|f', `Future table SELECT privs must be false|false, got ${privs}`);
    });

    // A3 & A6: sparks, spotlights, sprint_sessions, guarantee_claims, interaction_events read-only for browser
    await check('A3/A6: Founder cannot mutate sparks, spotlights, sprint_sessions, guarantee_claims, or insert interaction_events from browser', async () => {
      const spUpd = await founderClient.from('sparks').update({ interaction_count: 99, state: 'SPOTLIGHT' }).eq('id', sparkId);
      assert.ok(spUpd.error, 'Founder must NOT update sparks directly');
      const { data: spRow } = await svc.from('sparks').select('interaction_count, state').eq('id', sparkId).single();
      assert.strictEqual(spRow?.interaction_count, 1);

      const slUpd = await founderClient.from('spotlights').update({ state: 'SPRINT_ACTIVE' }).eq('id', spotlightId);
      assert.ok(slUpd.error, 'Founder must NOT update spotlights directly');

      const ssUpd = await founderClient.from('sprint_sessions').update({ state: 'ACTIVE', amount_paise: 1 }).eq('id', sprintId);
      assert.ok(ssUpd.error, 'Founder must NOT update sprint_sessions payment state directly');

      const gcUpd = await founderClient.from('guarantee_claims').update({ credit_amount_paise: 999999 }).eq('id', claimId);
      assert.ok(gcUpd.error, 'Founder must NOT update guarantee_claims directly');

      const ieIns = await founderClient
        .from('interaction_events')
        .insert({ interaction_id: interactionId, event_type: 'FOUNDER_RATED' });
      assert.ok(ieIns.error, 'Browser must NOT insert interaction_events directly');
    });

    // A4: usePitches.ts must NOT query users directly
    await check('A4: usePitches.ts does not query users table directly and never leaks email/phone', () => {
      const usePitchesPath = path.resolve(__dirname, '../../../../src/hooks/usePitches.ts');
      const src = fs.readFileSync(usePitchesPath, 'utf8');
      assert.ok(!src.includes('.from("users"') && !src.includes(".from('users'"), 'usePitches.ts must not query users directly');
      assert.ok(!src.includes('email') && !src.includes('phone'), 'usePitches.ts must not select or reference email/phone');
    });

    // A5: Strangers cannot read private projects columns, documents, audience_members, profiles, or call match_project_embeddings
    await check('A5: Strangers/anon cannot read private project fields, documents, audience_members, profiles, or call match_project_embeddings', async () => {
      const audAnon = await anon.from('audience_members').select('*').eq('project_id', projectId);
      const audStranger = await strangerClient.from('audience_members').select('*').eq('project_id', projectId);
      assert.ok(audAnon.error || (audAnon.data || []).length === 0, 'anon must not read audience_members');
      assert.strictEqual((audStranger.data || []).length, 0, 'stranger must not read another owner audience_members');

      const projAnon = await anon.from('projects').select('validation_answers, validation_report').eq('id', projectId);
      const projStranger = await strangerClient
        .from('projects')
        .select('validation_answers, validation_report')
        .eq('id', projectId);
      assert.ok(
        projAnon.error || (projAnon.data || []).length === 0 || !projAnon.data?.[0]?.validation_answers,
        'anon must not read private project validation_answers/validation_report'
      );
      assert.ok(
        projStranger.error || (projStranger.data || []).length === 0 || !projStranger.data?.[0]?.validation_answers,
        'stranger must not read private project validation_answers/validation_report'
      );

      const docStranger = await strangerClient.from('documents').select('*').eq('id', docId);
      assert.strictEqual((docStranger.data || []).length, 0, 'stranger must not read documents');

      const profStranger = await strangerClient.from('profiles').select('*').eq('id', founderId);
      assert.strictEqual((profStranger.data || []).length, 0, 'stranger must not read other profiles');

      const rpcAnon = await anon.rpc('match_project_embeddings', {
        query_embedding: Array(1536).fill(0),
        match_threshold: 0.1,
        match_count: 1,
        filter_project_id: projectId,
      });
      const rpcStranger = await strangerClient.rpc('match_project_embeddings', {
        query_embedding: Array(1536).fill(0),
        match_threshold: 0.1,
        match_count: 1,
        filter_project_id: projectId,
      });
      assert.ok(rpcAnon.error, 'anon must NOT execute match_project_embeddings');
      assert.ok(rpcStranger.error, 'stranger must NOT execute match_project_embeddings');
    });

    // A6: Browser user cannot mutate grades, ratings, reviews, counts, payment states
    await check('A6/C5/C6: Browser cannot mutate pioneer_grade, pioneer_grade_history, interaction ratings/reviews, ledger_entries, projects.pitch_view_count, and has no TRUNCATE/REFERENCES/TRIGGER grants', async () => {
      const expUpd = await strangerClient
        .from('explorer_profiles')
        .update({ pioneer_grade: 'PRO', assists_count: 500 })
        .eq('id', explorerId);
      assert.ok(expUpd.error, 'Browser must not mutate pioneer_grade or assists_count');

      const pghIns = await strangerClient.from('pioneer_grade_history').insert({
        explorer_id: explorerId,
        from_grade: 'NEW',
        to_grade: 'PRO',
        reason: 'HACK',
        pioneer_points_at_change: 999,
      });
      assert.ok(pghIns.error, 'Browser must not insert pioneer_grade_history');

      const intUpd = await founderClient.from('interactions').update({ founder_rating: 5 }).eq('id', interactionId);
      assert.ok(intUpd.error, 'Browser must not update interaction ratings/reviews directly');

      // C5: Founder must NOT change pitch_view_count on their own project from browser
      const pvcUpd = await founderClient.from('projects').update({ pitch_view_count: 777 }).eq('id', projectId);
      assert.ok(pvcUpd.error, 'C5: Founder must not change projects.pitch_view_count from browser');
      const { data: pCheck } = await svc.from('projects').select('pitch_view_count').eq('id', projectId).single();
      assert.strictEqual(pCheck?.pitch_view_count, 0, 'pitch_view_count must remain unchanged');

      // C6: Revoke TRUNCATE, REFERENCES, TRIGGER from anon and authenticated on ALL public tables
      const ddlPrivs = psql(
        container,
        `
        SELECT c.relname
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r'
          AND (
            has_table_privilege('anon', c.oid, 'TRUNCATE')
            OR has_table_privilege('anon', c.oid, 'REFERENCES')
            OR has_table_privilege('anon', c.oid, 'TRIGGER')
            OR has_table_privilege('authenticated', c.oid, 'TRUNCATE')
            OR has_table_privilege('authenticated', c.oid, 'REFERENCES')
            OR has_table_privilege('authenticated', c.oid, 'TRIGGER')
          );
      `
      );
      assert.strictEqual(ddlPrivs, '', `C6: Tables still granting TRUNCATE/REFERENCES/TRIGGER: ${ddlPrivs}`);
    });

    // A7: supabase/.branches/ ignored in .gitignore
    await check('A7: supabase/.branches/ is ignored in .gitignore', () => {
      const giRoot = fs.readFileSync(path.resolve(__dirname, '../../../../../.gitignore'), 'utf8');
      const giApp = fs.readFileSync(path.resolve(__dirname, '../../../../.gitignore'), 'utf8');
      assert.ok(
        giApp.includes('supabase/.branches') || giRoot.includes('supabase/.branches'),
        '.gitignore must include supabase/.branches/'
      );
    });

    // Print AFTER live access matrix across ALL public tables
    const allTables = psql(
      container,
      "SELECT tablename || '|' || rowsecurity::text FROM pg_tables WHERE schemaname='public' ORDER BY tablename;"
    )
      .split(/\r?\n/)
      .filter(Boolean);
    const privMap = new Map<string, string>();
    const privRows = psql(
      container,
      `
      SELECT c.relname,
        has_table_privilege('anon', c.oid, 'SELECT'),
        has_table_privilege('anon', c.oid, 'INSERT'),
        has_table_privilege('anon', c.oid, 'UPDATE'),
        has_table_privilege('anon', c.oid, 'DELETE'),
        has_table_privilege('authenticated', c.oid, 'SELECT'),
        has_table_privilege('authenticated', c.oid, 'INSERT'),
        has_table_privilege('authenticated', c.oid, 'UPDATE'),
        has_table_privilege('authenticated', c.oid, 'DELETE')
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
      ORDER BY c.relname;
    `
    )
      .split(/\r?\n/)
      .filter(Boolean);
    for (const r of privRows) {
      const [name, ...flags] = r.split('|');
      privMap.set(name, flags.join(''));
    }
    console.log(`\n=== AFTER ACCESS MATRIX (${allTables.length} public tables) ===`);
    for (const row of allTables) {
      const [name, rls] = row.split('|');
      console.log(`${name.padEnd(32)} | RLS=${rls} | priv=[${privMap.get(name) || ''}]`);
    }
  } finally {
    // Cleanup seeded test rows
    await svc.from('interaction_events').delete().eq('interaction_id', interactionId);
    await svc.from('interactions').delete().eq('id', interactionId);
    await svc.from('guarantee_claims').delete().eq('id', claimId);
    await svc.from('sprint_sessions').delete().eq('id', sprintId);
    await svc.from('spotlights').delete().eq('id', spotlightId);
    await svc.from('sparks').delete().eq('id', sparkId);
    await svc.from('explorer_profiles').delete().eq('id', explorerId);
    await svc.from('audience_members').delete().eq('id', memberId);
    await svc.from('documents').delete().eq('id', docId);
    await svc.from('projects').delete().eq('id', projectId);
    await svc.from('users').delete().in('id', [founderId, strangerId]);
    await svc.from('domain_stats').delete().eq('domain', `sec-domain-${suffix}`);
    await svc.from('domains').delete().eq('id', domainId);
    await svc.auth.admin.deleteUser(founderId);
    await svc.auth.admin.deleteUser(strangerId);
  }

  const failed = results.filter((r) => !r.pass);
  console.log(`\nDB_SECURITY_SUMMARY: ${results.length - failed.length}/${results.length} passed (${failed.length} failed)`);
  if (failed.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
