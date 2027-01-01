const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

// D: Safety guard — refuse to run against anything except localhost, 127.0.0.1, or a dummy URL
const rawSupabaseUrl = String(process.env.SUPABASE_URL || '').trim();
if (rawSupabaseUrl) {
  const isSafe =
    /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(rawSupabaseUrl) ||
    /dummy|example\.invalid|test\.local/i.test(rawSupabaseUrl);
  if (!isSafe) {
    console.error(`REFUSED: SUPABASE_URL="${rawSupabaseUrl}" is not local or dummy. Never run test:all against hosted/prod DB.`);
    process.exit(1);
  }
}

const baseEnv = {
  ...process.env,
  NODE_ENV: 'test',
  DISABLE_EXTERNAL_AI: 'true',
  OPENAI_API_KEY: 'dummy-openai-key',
  GEMINI_API_KEY: 'dummy-gemini-key',
  RESEND_API_KEY: '',
  IDENTITY_HASH_SECRET: process.env.IDENTITY_HASH_SECRET || crypto.randomBytes(24).toString('hex'),
};

const testsDir = path.resolve(__dirname, '../src/__tests__');
const files = fs
  .readdirSync(testsDir)
  .filter((f) => (f.endsWith('.ts') || f.endsWith('.js')) && f.startsWith('test_'))
  .sort();

let passed = 0;
let failed = 0;

for (const file of files) {
  const fullPath = path.join(testsDir, file);
  const res = spawnSync(process.execPath, ['-r', 'ts-node/register/transpile-only', fullPath], {
    cwd: path.resolve(__dirname, '..'),
    env: baseEnv,
    stdio: 'pipe',
    encoding: 'utf8',
    timeout: 180000,
  });

  const ok = res.status === 0;
  if (ok) {
    passed++;
    console.log(`[PASS] ${file}`);
  } else {
    failed++;
    console.log(`[FAIL] ${file} (exit ${res.status})`);
    const tail = `${res.stdout || ''}\n${res.stderr || ''}`
      .trim()
      .split(/\r?\n/)
      .slice(-12)
      .join('\n');
    if (tail) console.log(tail.split('\n').map((l) => `   ${l}`).join('\n'));
  }
}

console.log(`\nTEST:ALL SUMMARY: ${passed}/${files.length} passed (${failed} failed)`);
if (failed > 0) process.exit(1);
