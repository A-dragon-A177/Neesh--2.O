const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const testsDir = path.resolve(__dirname, '../src/__tests__');
const files = fs
  .readdirSync(testsDir)
  .filter((f) => (f.endsWith('.ts') || f.endsWith('.js')) && f.startsWith('test_'))
  .sort();

let passed = 0;
let failed = 0;
const results = [];

for (const file of files) {
  const fullPath = path.join(testsDir, file);
  const args = ['-r', 'ts-node/register', fullPath];
  const res = spawnSync(process.execPath, args, {
    cwd: path.resolve(__dirname, '..'),
    stdio: 'pipe',
    encoding: 'utf8',
    timeout: 180000,
  });

  const ok = res.status === 0;
  if (ok) passed++;
  else failed++;
  results.push({ file, ok, status: res.status });
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${file}${ok ? '' : ` (exit ${res.status})`}`);
}

console.log(`\nTEST:ALL SUMMARY: ${passed}/${files.length} passed (${failed} failed)`);
if (failed > 0) process.exit(1);
