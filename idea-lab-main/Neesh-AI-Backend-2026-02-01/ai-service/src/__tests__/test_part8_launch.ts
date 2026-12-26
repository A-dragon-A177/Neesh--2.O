import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { isPaidHuddlesEnabled } from '../config/featureFlags';

const REPO_ROOT = path.resolve(__dirname, '../../../..');

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void) {
  try {
    fn();
    console.log(`[PASS] ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`[FAIL] ${name}: ${err?.message || err}`);
    failed++;
  }
}

check('Item 39: No invented 100k+, 20.9k+, or 10.5k+ metrics in landing showcase sections', () => {
  const signals = fs.readFileSync(path.join(REPO_ROOT, 'src/components/sections/AudienceSignalsSection.tsx'), 'utf-8');
  assert.strictEqual(signals.includes('20.9k+'), false);
  assert.strictEqual(signals.includes('10.5k+'), false);
  const showcasePath = path.join(REPO_ROOT, 'src/components/sections/PitchShowcaseSection.tsx');
  if (fs.existsSync(showcasePath)) {
    const showcase = fs.readFileSync(showcasePath, 'utf-8');
    assert.strictEqual(showcase.includes('100k+'), false);
  }
});

check('Item 41: PAID_HUDDLES_ENABLED defaults OFF and server enforces it', () => {
  const prev = process.env.PAID_HUDDLES_ENABLED;
  delete process.env.PAID_HUDDLES_ENABLED;
  assert.strictEqual(isPaidHuddlesEnabled(), false, 'PAID_HUDDLES_ENABLED must default to false');
  process.env.PAID_HUDDLES_ENABLED = 'false';
  assert.strictEqual(isPaidHuddlesEnabled(), false);
  if (prev === undefined) delete process.env.PAID_HUDDLES_ENABLED;
  else process.env.PAID_HUDDLES_ENABLED = prev;

  const offerSvc = fs.readFileSync(path.resolve(__dirname, '../services/HuddleOfferService.ts'), 'utf-8');
  assert.ok(offerSvc.includes('PAID_HUDDLES_DISABLED'), 'HuddleOfferService must enforce PAID_HUDDLES_DISABLED');
});

check('Item 42: Privacy, Terms, and Contact pages exist with lawyer-review draft notice and footer links', () => {
  for (const p of ['src/pages/PrivacyPolicyPage.tsx', 'src/pages/TermsPage.tsx', 'src/pages/ContactPage.tsx']) {
    const content = fs.readFileSync(path.join(REPO_ROOT, p), 'utf-8');
    assert.ok(content.includes('Draft: needs lawyer review'), `${p} must carry draft legal notice`);
  }
  const footer = fs.readFileSync(path.join(REPO_ROOT, 'src/components/sections/FooterSection.tsx'), 'utf-8');
  assert.ok(footer.includes('/privacy') && footer.includes('/terms') && footer.includes('/contact'));
});

check('Item 44: LAUNCH_CHECKLIST.md exists with env variable names only', () => {
  const checklist = fs.readFileSync(path.join(REPO_ROOT, 'LAUNCH_CHECKLIST.md'), 'utf-8');
  assert.ok(checklist.includes('PAID_HUDDLES_ENABLED'));
  assert.ok(checklist.includes('CASHFREE_DEFERRED_HOLD_CONFIRMED'));
  assert.ok(checklist.includes('check_duplicate_audience_members.sql'));
});

console.log(`\nPART 8 SUMMARY: ${passed}/${passed + failed} passed`);
if (failed > 0) process.exit(1);
