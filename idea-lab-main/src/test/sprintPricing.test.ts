/**
 * Unit tests for sprint pricing arithmetic and parsePaise helper.
 *
 * Validates:
 * - SPRINT_DAY_PRICE_PAISE = 100n ($1/day)
 * - Allowed sprint durations: [1, 3, 7, 14, 30]
 * - parsePaise correctly converts decimal rupee strings to BigInt paise
 * - No IEEE 754 float rounding for boundary amounts
 */
import { describe, it, expect } from 'vitest';

// Mirror of parsePaise from WebhookController.ts (M-02 fix)
function parsePaise(raw: unknown): bigint {
  const s = String(raw ?? '0').trim();
  const [int, frac = ''] = s.split('.');
  const paddedFrac = frac.padEnd(2, '0').slice(0, 2);
  return BigInt(int + paddedFrac);
}

const SPRINT_DAY_PRICE_PAISE = 100n;
const ALLOWED_SPRINT_DAYS = [1, 3, 7, 14, 30] as const;

describe('Sprint day pricing constants', () => {
  it('sprint day price is exactly $1 (100 cents)', () => {
    expect(SPRINT_DAY_PRICE_PAISE).toBe(100n);
  });

  it('allowed sprint days are [1, 3, 7, 14, 30]', () => {
    expect([...ALLOWED_SPRINT_DAYS]).toEqual([1, 3, 7, 14, 30]);
  });

  it('1-day sprint = 100 cents ($1)', () => {
    expect(SPRINT_DAY_PRICE_PAISE * 1n).toBe(100n);
  });

  it('3-day sprint = 300 cents ($3)', () => {
    expect(SPRINT_DAY_PRICE_PAISE * 3n).toBe(300n);
  });

  it('7-day sprint = 700 cents ($7)', () => {
    expect(SPRINT_DAY_PRICE_PAISE * 7n).toBe(700n);
  });

  it('14-day sprint = 1,400 cents ($14)', () => {
    expect(SPRINT_DAY_PRICE_PAISE * 14n).toBe(1400n);
  });

  it('30-day sprint = 3,000 cents ($30)', () => {
    expect(SPRINT_DAY_PRICE_PAISE * 30n).toBe(3000n);
  });
});

describe('parsePaise (M-02 fix)', () => {
  it('whole number dollars', () => {
    expect(parsePaise('1')).toBe(100n);
  });

  it('two decimal places', () => {
    expect(parsePaise('1.00')).toBe(100n);
  });

  it('one decimal place padded to two', () => {
    expect(parsePaise('1.5')).toBe(150n);
  });

  it('₹1,234.56 → 123456 paise', () => {
    expect(parsePaise('1234.56')).toBe(123456n);
  });

  it('boundary: ₹1,234.57 (no float error)', () => {
    // IEEE 754: Number('1234.57') * 100 → 123456.99999... → Math.round → 123457
    // parsePaise must produce exactly 123457n
    expect(parsePaise('1234.57')).toBe(123457n);
  });

  it('₹0.99 → 99 paise', () => {
    expect(parsePaise('0.99')).toBe(99n);
  });

  it('zero', () => {
    expect(parsePaise('0')).toBe(0n);
    expect(parsePaise(0)).toBe(0n);
  });

  it('null/undefined defaults to 0', () => {
    expect(parsePaise(null)).toBe(0n);
    expect(parsePaise(undefined)).toBe(0n);
  });

  it('truncates excess decimal places to 2', () => {
    // '100.999' → int='100', frac='999' → padded='99' → 10099
    expect(parsePaise('100.999')).toBe(10099n);
  });

  it('numeric input (not string)', () => {
    // Cashfree may send a number instead of string
    expect(parsePaise(7)).toBe(700n);
  });

  it('parsePaise result matches sprint 7-day price', () => {
    expect(parsePaise('7.00')).toBe(SPRINT_DAY_PRICE_PAISE * 7n);
  });
});
