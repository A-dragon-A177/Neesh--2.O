import assert from 'assert';
import {
  EXPLORER_COMMISSION_PERCENT,
  FOUNDER_FEE_PERCENT,
  MAX_TOTAL_PERCENT,
} from '../constants/huddlePricing';
import {
  founderFee,
  gstOn,
  founderTotal,
  explorerCommission,
  explorerGross,
  tds194O,
  tcs,
} from '../services/HuddleMoney';

let passed = 0;
function check(name: string, actual: unknown, expected: unknown) {
  assert.strictEqual(actual, expected, `${name}: expected ${String(expected)}, got ${String(actual)}`);
  passed++;
  console.log(`[PASS] ${name}: ${String(actual)}`);
}

// 1. 5% total commission cap assertion
assert.ok(
  EXPLORER_COMMISSION_PERCENT + FOUNDER_FEE_PERCENT <= MAX_TOTAL_PERCENT,
  'Total commission must not exceed 5%'
);
passed++;
console.log(
  `[PASS] 5% cap: ${EXPLORER_COMMISSION_PERCENT + FOUNDER_FEE_PERCENT}% <= ${MAX_TOTAL_PERCENT}%`
);

// 2. PRD §9 worked examples (P = ₹499 = 49,900 paise)
check('founderFee(49900n)', founderFee(49900n), 1497n);
check('gstOn(founderFee(49900n))', gstOn(founderFee(49900n)), 269n);
check('founderTotal(49900n)', founderTotal(49900n), 51666n);
check('explorerCommission(49900n)', explorerCommission(49900n), 998n);
check('explorerGross(49900n)', explorerGross(49900n), 48902n);

// 3. PRD §9 worked example (P = ₹999 = 99,900 paise)
check('founderFee(99900n)', founderFee(99900n), 2997n);
check('gstOn(founderFee(99900n))', gstOn(founderFee(99900n)), 539n);
check('founderTotal(99900n)', founderTotal(99900n), 103436n);
check('explorerCommission(99900n)', explorerCommission(99900n), 1998n);
check('explorerGross(99900n)', explorerGross(99900n), 97902n);

// 4. Free Huddle (0 paise) returns all zeros
check('founderFee(0n)', founderFee(0n), 0n);
check('gstOn(0n)', gstOn(0n), 0n);
check('founderTotal(0n)', founderTotal(0n), 0n);
check('explorerCommission(0n)', explorerCommission(0n), 0n);
check('explorerGross(0n)', explorerGross(0n), 0n);
check(
  'tds194O(0n)',
  tds194O({ grossPaise: 0n, fyGrossBeforePaise: 0n, panOrAadhaar: false, residentIndividual: true }),
  0n
);
check('tcs(0n)', tcs({ gstRegistered: true, grossPaise: 0n }), 0n);

// 5. TDS 194-O (PRD FR-9.2)
check(
  'tds194O exempt (resident individual with PAN, <= ₹5L FY)',
  tds194O({ grossPaise: 48902n, fyGrossBeforePaise: 0n, panOrAadhaar: true, residentIndividual: true }),
  0n
);
check(
  'tds194O taxable 0.1% (resident individual with PAN crossing ₹5L FY)',
  tds194O({ grossPaise: 100000n, fyGrossBeforePaise: 49950000n, panOrAadhaar: true, residentIndividual: true }),
  100n
);
check(
  'tds194O taxable 0.1% (non-individual with PAN)',
  tds194O({ grossPaise: 49900n, fyGrossBeforePaise: 0n, panOrAadhaar: true, residentIndividual: false }),
  50n
);
check(
  'tds194O 5% (no PAN or Aadhaar)',
  tds194O({ grossPaise: 49900n, fyGrossBeforePaise: 0n, panOrAadhaar: false, residentIndividual: true }),
  2495n
);

// 6. GST TCS (PRD FR-9.3)
check('tcs(unregistered)', tcs({ gstRegistered: false, grossPaise: 48902n }), 0n);
check('tcs(registered 0.5%)', tcs({ gstRegistered: true, grossPaise: 48902n }), 245n);

console.log(`\nALL_HUDDLE_MONEY_TESTS_PASSED (${passed} assertions)`);
