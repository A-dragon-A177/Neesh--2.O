/**
 * Commit K Section B (Search & Chatbot: K3, K4, K5, K6, K7, K8) Real Behaviour Test
 */
import assert from 'assert';
import path from 'path';
import { execSync } from 'child_process';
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

function makeBasisVector(index: number, dims = 1536): number[] {
  const v = new Array<number>(dims).fill(0);
  v[index] = 1;
  return v;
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
  process.env.SUPABASE_URL = sbEnv.apiUrl;
  process.env.SUPABASE_SERVICE_ROLE_KEY = sbEnv.serviceRoleKey;
  process.env.SUPABASE_ANON_KEY = sbEnv.anonKey;
  process.env.DISABLE_EXTERNAL_AI = 'true';

  const adminDb = createClient(sbEnv.apiUrl, sbEnv.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { searchService } = await import('../services/SearchService');
  const { randomUUID } = await import('crypto');

  const runId = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const { data: createdUser } = await adminDb.auth.admin.createUser({
    email: `ck_s_${runId}@example.com`,
    password: 'TestPassword123!',
    email_confirm: true,
  });
  const userId = createdUser!.user!.id;
  await adminDb.from('users').upsert(
    { id: userId, email: `ck_s_${runId}@example.com`, name: 'Search K Owner', status: 'ACTIVE' },
    { onConflict: 'id' }
  );

  const billingProjId = randomUUID();
  const billingDocId = randomUUID();
  const billingVec = makeBasisVector(0); // Axis 0 = invoicing/billing meaning
  const dogsVec = makeBasisVector(1); // Axis 1 = unrelated dogs meaning

  try {
    await adminDb.from('projects').insert({
      id: billingProjId,
      owner_id: userId,
      title: `LedgerZen ${runId}`,
      slug: `ledgerzen-${runId}`,
      one_line_summary: 'Automated GST ledger workflows for small studios.',
      industry: 'FinTech',
      status: 'published',
      deleted: false,
      kb_searchable_in_search: true,
    });

    await adminDb.from('documents').insert({
      id: billingDocId,
      project_id: billingProjId,
      document_group_id: randomUUID(),
      uploaded_by: userId,
      original_filename: 'pricing-faq.txt',
      storage_path: `inline/${billingProjId}/pricing-faq.txt`,
      content: 'Enterprise customers receive quarterly compliance audits and custom SLA guarantees.',
      mime_type: 'text/plain',
      version: 1,
      is_active: true,
      source_type: 'TEXT',
      index_status: 'READY',
      embedding_model: 'fake-model-v1',
      embedding_status: 'READY',
    });

    await adminDb.from('project_embeddings').insert({
      project_id: billingProjId,
      document_id: billingDocId,
      document_group_id: randomUUID(),
      document_version: 1,
      chunk_index: 0,
      chunk_text: 'Automated GST ledger workflows and compliance audits.',
      embedding: billingVec,
      embedding_model: 'fake-model-v1',
      is_active: true,
      source_type: 'SPOTLIGHT_PAGE',
      source_title: 'LedgerZen',
    });

    // K3: match_public_search_embeddings RPC works using chunk_text & matches same model only
    await check('K3 & K8: match_public_search_embeddings returns billing startup for same-meaning vector and rejects unrelated/different-model vectors', async () => {
      const { data: sameModel, error: err1 } = await adminDb.rpc('match_public_search_embeddings', {
        query_embedding: billingVec,
        query_model: 'fake-model-v1',
        match_threshold: 0.5,
        match_count: 10,
      });
      assert.strictEqual(err1, null, `RPC crashed: ${err1?.message}`);
      assert.ok(
        (sameModel || []).some((r: any) => r.entity_id === billingProjId),
        'Same-meaning vector with same model must match billing startup'
      );

      const { data: dogsMatch } = await adminDb.rpc('match_public_search_embeddings', {
        query_embedding: dogsVec,
        query_model: 'fake-model-v1',
        match_threshold: 0.5,
        match_count: 10,
      });
      assert.strictEqual(
        (dogsMatch || []).some((r: any) => r.entity_id === billingProjId),
        false,
        'Unrelated "software for dogs" vector must NOT match billing startup'
      );

      const { data: wrongModel } = await adminDb.rpc('match_public_search_embeddings', {
        query_embedding: billingVec,
        query_model: 'other-model-v2',
        match_threshold: 0.5,
        match_count: 10,
      });
      assert.strictEqual(
        (wrongModel || []).some((r: any) => r.entity_id === billingProjId),
        false,
        'Different embedding_model must NEVER be compared or returned'
      );
    });

    // K6: match_project_embeddings filters by query_model
    await check('K6: match_project_embeddings compares only matching embedding_model', async () => {
      const { data: hit, error: errHit } = await adminDb.rpc('match_project_embeddings', {
        query_embedding: billingVec,
        match_threshold: 0.5,
        match_count: 5,
        p_project_id: billingProjId,
        query_model: 'fake-model-v1',
      });
      assert.strictEqual(errHit, null, `match_project_embeddings failed: ${errHit?.message}`);
      assert.ok((hit || []).length >= 1, 'Expected match for same model');

      const { data: miss } = await adminDb.rpc('match_project_embeddings', {
        query_embedding: billingVec,
        match_threshold: 0.5,
        match_count: 5,
        p_project_id: billingProjId,
        query_model: 'different-model-v9',
      });
      assert.strictEqual((miss || []).length, 0, 'Different model must return 0 chatbot matches');
    });

    // K7: Opted-in Knowledge Base document appears in keyword search
    await check('K7: Searchable opted-in Knowledge Base appears in keyword search', async () => {
      await searchService.clearCache();
      const res = await searchService.search({ query: 'quarterly compliance audits SLA' });
      assert.ok(
        res.results.some((r) => r.id === billingProjId),
        `Opted-in KB document must surface project ${billingProjId}, got ${JSON.stringify(res.results)}`
      );
    });
  } finally {
    await adminDb.from('projects').delete().eq('id', billingProjId);
    await adminDb.from('users').delete().eq('id', userId);
    try {
      await adminDb.auth.admin.deleteUser(userId);
    } catch {}
    console.log(`\nCOMMIT K SEARCH SUMMARY: ${passed}/${passed + failed} passed`);
    if (failed > 0) process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
