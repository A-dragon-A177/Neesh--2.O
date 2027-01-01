const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync, spawn } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const BACKEND_ROOT = path.join(REPO_ROOT, 'Neesh-AI-Backend-2026-02-01', 'ai-service');

function isLocalUrl(url) {
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(String(url || '').trim());
}

function getLocalSupabaseEnv() {
  let out;
  try {
    out = execSync('npx --no-install supabase status -o env', {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    console.error('REFUSED: Local Supabase is not running. Start it with "npx supabase start" first.');
    process.exit(1);
  }

  const vars = {};
  for (const line of out.split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim().replace(/^"(.*)"$/, '$1');
      vars[k] = v;
    }
  }

  const apiUrl = vars.API_URL || '';
  if (!isLocalUrl(apiUrl)) {
    console.error(`REFUSED: Supabase URL "${apiUrl}" is not local (127.0.0.1 / localhost).`);
    process.exit(1);
  }
  if (!vars.ANON_KEY || !vars.SERVICE_ROLE_KEY) {
    console.error('REFUSED: Missing ANON_KEY or SERVICE_ROLE_KEY from local supabase status.');
    process.exit(1);
  }

  return {
    apiUrl,
    anonKey: vars.ANON_KEY,
    serviceRoleKey: vars.SERVICE_ROLE_KEY,
    jwtSecret: vars.JWT_SECRET || '',
  };
}

// Real email and phone alerts stay off here, unless ai-service/.env names the only people who may get email.
// Test accounts have made-up addresses, and mail to those would hurt the sending domain.
function getRealAlerts() {
  const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
  const saved = require(path.join(BACKEND_ROOT, 'node_modules', 'dotenv')).parse(read(path.join(BACKEND_ROOT, '.env')));
  const onlyTo = (saved.NOTIFY_ONLY_TO || '').trim();
  const alerts = {
    NOTIFY_ONLY_TO: onlyTo,
    RESEND_API_KEY: onlyTo ? saved.RESEND_API_KEY || '' : '',
    FIREBASE_SERVICE_ACCOUNT: read(path.join(BACKEND_ROOT, 'firebase-key.json')),
  };
  console.log(`[dev:local] Real email: ${alerts.RESEND_API_KEY ? 'ON, only to the addresses you listed' : 'off'}. Phone alerts: ${alerts.FIREBASE_SERVICE_ACCOUNT ? 'ON' : 'off'}.`);
  return alerts;
}

const sb = getLocalSupabaseEnv();
const backendPort = '5000';
const backendUrl = `http://localhost:${backendPort}`;

const backendEnv = {
  ...process.env,
  NODE_ENV: 'development',
  PORT: backendPort,
  SUPABASE_URL: sb.apiUrl,
  SUPABASE_ANON_KEY: sb.anonKey,
  SUPABASE_SERVICE_ROLE_KEY: sb.serviceRoleKey,
  SUPABASE_JWT_SECRET: sb.jwtSecret,
  ALLOW_LOCAL_STORE: 'false',
  HUDDLES_ENABLED: 'true',
  PAID_HUDDLES_ENABLED: 'false',
  VIDEO_CALLS_ENABLED: 'true',
  CASHFREE_MOCK: 'true',
  EARLY_ACCESS_ENABLED: 'false',
  DISABLE_EXTERNAL_AI: 'true',
  OPENAI_API_KEY: 'dummy-openai-key',
  GEMINI_API_KEY: 'dummy-gemini-key',
  ...getRealAlerts(),
  FRONTEND_URL: 'http://localhost:7000',
  IDENTITY_HASH_SECRET: crypto.randomBytes(24).toString('hex'),
  ADMIN_TOKEN_SECRET: crypto.randomBytes(24).toString('hex'),
};

const frontendEnv = {
  ...process.env,
  VITE_SUPABASE_URL: sb.apiUrl,
  VITE_SUPABASE_PUBLISHABLE_KEY: sb.anonKey,
  VITE_BACKEND_URL: backendUrl,
  VITE_API_URL: backendUrl,
  VITE_HUDDLES_ENABLED: 'true',
  VITE_PAID_HUDDLES_ENABLED: 'false',
};

if (!isLocalUrl(backendEnv.SUPABASE_URL) || !isLocalUrl(frontendEnv.VITE_SUPABASE_URL)) {
  console.error('REFUSED: Both backend and frontend must target local Supabase (127.0.0.1 / localhost).');
  process.exit(1);
}

console.log(`[dev:local] Starting backend (${backendUrl}) -> local Supabase (${sb.apiUrl}) [keys hidden]`);
console.log(`[dev:local] Starting frontend (http://localhost:7000) -> local Supabase (${sb.apiUrl}) [keys hidden]`);

const isWin = process.platform === 'win32';
const backendProc = spawn(
  isWin ? 'npm.cmd' : 'npm',
  ['run', 'dev'],
  { cwd: BACKEND_ROOT, env: backendEnv, stdio: 'inherit', shell: isWin }
);

const frontendProc = spawn(
  isWin ? 'npm.cmd' : 'npm',
  ['run', 'dev'],
  { cwd: REPO_ROOT, env: frontendEnv, stdio: 'inherit', shell: isWin }
);

function shutdown() {
  try { backendProc.kill(); } catch {}
  try { frontendProc.kill(); } catch {}
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
backendProc.on('exit', (code) => {
  if (code !== null && code !== 0) {
    console.error(`[dev:local] Backend exited with code ${code}`);
    shutdown();
  }
});
frontendProc.on('exit', (code) => {
  if (code !== null && code !== 0) {
    console.error(`[dev:local] Frontend exited with code ${code}`);
    shutdown();
  }
});
