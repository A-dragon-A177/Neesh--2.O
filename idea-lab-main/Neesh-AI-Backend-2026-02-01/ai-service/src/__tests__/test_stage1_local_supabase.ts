/**
 * Real local Supabase Stage 1 migration verification (no mocks).
 * Requires Docker Desktop running and a started local Supabase instance (npx supabase start).
 * Executes SQL directly inside the local Supabase Postgres Docker container (no host psql.exe needed).
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const MIGRATIONS_DIR = path.join(REPO_ROOT, 'supabase', 'migrations');

function findSupabaseDbContainer(): string {
  const names = execSync('docker ps --format "{{.Names}}"', { encoding: 'utf8' })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const dbContainer = names.find((n) => n.startsWith('supabase_db_'));
  if (!dbContainer) {
    throw new Error('No running supabase_db_* container found. Run `npx supabase start` in idea-lab-main.');
  }
  return dbContainer;
}

function runSqlInContainer(container: string, sql: string): string {
  return execSync(`docker exec -i ${container} psql -U postgres -d postgres -v ON_ERROR_STOP=1 -t -A`, {
    input: sql,
    encoding: 'utf8',
  }).trim();
}

async function run() {
  execSync('docker info --format "{{.ServerVersion}}"', { stdio: 'pipe' });
  const container = findSupabaseDbContainer();

  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  assert.ok(files.includes('20261226000000_stage1_new_grade_default.sql'));
  assert.ok(files.includes('20261226010000_stage1_feedback_tags_and_no_baseline.sql'));

  const seedSql = `
    DO $$
    DECLARE
      dom_id UUID;
      u1 UUID := '10000000-0000-4000-8000-000000000001';
      u2 UUID := '10000000-0000-4000-8000-000000000002';
      u3 UUID := '10000000-0000-4000-8000-000000000003';
      u4 UUID := '10000000-0000-4000-8000-000000000004';
      u5 UUID := '10000000-0000-4000-8000-000000000005';
      u6 UUID := '10000000-0000-4000-8000-000000000006';
    BEGIN
      SELECT id INTO dom_id FROM domains LIMIT 1;
      INSERT INTO auth.users (id, email) VALUES
        (u1, 'new@test.local'), (u2, 'scout@test.local'), (u3, 'seed@test.local'),
        (u4, 'pro@test.local'), (u5, 'susp@test.local'), (u6, 'del@test.local')
      ON CONFLICT (id) DO NOTHING;

      DELETE FROM pioneer_grade_history WHERE explorer_id IN (
        SELECT id FROM explorer_profiles WHERE user_id IN (u1,u2,u3,u4,u5,u6)
      );
      DELETE FROM explorer_profiles WHERE user_id IN (u1,u2,u3,u4,u5,u6);

      INSERT INTO explorer_profiles (user_id, username, display_name, domain_id, pioneer_grade, fee_min_paise, fee_max_paise, paid_huddles_enabled)
      VALUES
        (u1, 'test_new', 'New', dom_id, 'NEW', 0, 0, false),
        (u2, 'test_scout', 'Scout', dom_id, 'SCOUT', 0, 0, false),
        (u3, 'test_seed', 'Seed', dom_id, 'SEED', 19900, 39900, true),
        (u4, 'test_pro', 'Pro', dom_id, 'PRO', 49900, 99900, true),
        (u5, 'test_susp', 'Suspended', dom_id, 'SUSPENDED', 19900, 39900, true),
        (u6, 'test_del', 'Deleted', dom_id, 'DELETED', 19900, 39900, false);
    END $$;
  `;
  runSqlInContainer(container, seedSql);

  const stage1Sql = fs.readFileSync(path.join(MIGRATIONS_DIR, '20261226000000_stage1_new_grade_default.sql'), 'utf8');
  runSqlInContainer(container, stage1Sql);

  const stage1bSql = fs.readFileSync(path.join(MIGRATIONS_DIR, '20261226010000_stage1_feedback_tags_and_no_baseline.sql'), 'utf8');
  runSqlInContainer(container, stage1bSql);

  const finalRows = runSqlInContainer(
    container,
    `SELECT username || '|' || pioneer_grade || '|' || fee_min_paise || '|' || fee_max_paise || '|' || paid_huddles_enabled
     FROM explorer_profiles
     WHERE username IN ('test_new','test_scout','test_seed','test_pro','test_susp','test_del')
     ORDER BY username;`
  ).split(/\r?\n/).filter(Boolean);

  assert.deepStrictEqual(finalRows, [
    'test_del|DELETED|19900|39900|f',
    'test_new|NEW|0|0|f',
    'test_pro|NEW|0|0|f',
    'test_scout|NEW|0|0|f',
    'test_seed|NEW|0|0|f',
    'test_susp|SUSPENDED|19900|39900|t',
  ]);

  const historyRows = runSqlInContainer(
    container,
    `SELECT ep.username || '|' || pgh.from_grade || '|' || pgh.to_grade || '|' || pgh.reason
     FROM pioneer_grade_history pgh
     JOIN explorer_profiles ep ON ep.id = pgh.explorer_id
     WHERE ep.username IN ('test_new','test_scout','test_seed','test_pro','test_susp','test_del')
     ORDER BY ep.username;`
  ).split(/\r?\n/).filter(Boolean);

  assert.deepStrictEqual(historyRows, [
    'test_pro|PRO|NEW|V3_STAGE1_NEW_DEFAULT',
    'test_scout|SCOUT|NEW|V3_STAGE1_NEW_DEFAULT',
    'test_seed|SEED|NEW|V3_STAGE1_NEW_DEFAULT',
  ]);

  console.log('LOCAL_SUPABASE_STAGE1_MIGRATION_PASSED (6/6 grades & history verified)');
}

run().catch((err) => {
  console.error('LOCAL_SUPABASE_STAGE1_MIGRATION_FAILED:', err?.message || err);
  process.exit(1);
});
