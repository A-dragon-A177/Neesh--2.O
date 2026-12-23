import {
  EXPLORER_COMMISSION_PERCENT,
  FOUNDER_FEE_PERCENT,
  GST_PERCENT,
  MAX_TOTAL_PERCENT,
} from '../constants/huddlePricing';

if (EXPLORER_COMMISSION_PERCENT + FOUNDER_FEE_PERCENT > MAX_TOTAL_PERCENT) {
  throw new Error('Huddle commission exceeds 5% cap');
}

// ₹5,00,000 in paise (PRD FR-9.2 TDS 194-O exemption threshold)
export const TDS_194O_EXEMPT_THRESHOLD_PAISE = 50000000n;

export interface Tds194OInput {
  grossPaise: bigint;
  fyGrossBeforePaise: bigint;
  panOrAadhaar: boolean;
  residentIndividual: boolean;
}

export interface TcsInput {
  gstRegistered: boolean;
  grossPaise: bigint;
}

/**
 * Founder platform fee: floor(P * 3 / 100).
 */
export function founderFee(pricePaise: bigint): bigint {
  if (pricePaise <= 0n) return 0n;
  return (pricePaise * FOUNDER_FEE_PERCENT) / 100n;
}

/**
 * 18% GST rounded half-up to the nearest paisa.
 */
export function gstOn(amountPaise: bigint): bigint {
  if (amountPaise <= 0n) return 0n;
  return (amountPaise * GST_PERCENT + 50n) / 100n;
}

/**
 * Total amount charged to the founder: P + founderFee(P) + gstOn(founderFee(P)).
 */
export function founderTotal(pricePaise: bigint): bigint {
  if (pricePaise <= 0n) return 0n;
  const fee = founderFee(pricePaise);
  return pricePaise + fee + gstOn(fee);
}

/**
 * Explorer commission: floor(P * 2 / 100).
 */
export function explorerCommission(pricePaise: bigint): bigint {
  if (pricePaise <= 0n) return 0n;
  return (pricePaise * EXPLORER_COMMISSION_PERCENT) / 100n;
}

/**
 * Gross amount credited to the Explorer before TDS/TCS: P - explorerCommission(P).
 */
export function explorerGross(pricePaise: bigint): bigint {
  if (pricePaise <= 0n) return 0n;
  return pricePaise - explorerCommission(pricePaise);
}

/**
 * TDS u/s 194-O (PRD FR-9.2):
 * - 0n if grossPaise <= 0n
 * - 5% (round half up) when no PAN or Aadhaar is on file
 * - 0n if residentIndividual && panOrAadhaar && cumulative FY gross <= ₹5,00,000
 * - Otherwise 0.1% (round half up)
 */
export function tds194O(input: Tds194OInput): bigint {
  const { grossPaise, fyGrossBeforePaise, panOrAadhaar, residentIndividual } = input;
  if (grossPaise <= 0n) return 0n;

  if (!panOrAadhaar) {
    return (grossPaise * 5n + 50n) / 100n;
  }

  if (
    residentIndividual &&
    fyGrossBeforePaise + grossPaise <= TDS_194O_EXEMPT_THRESHOLD_PAISE
  ) {
    return 0n;
  }

  return (grossPaise + 500n) / 1000n;
}

/**
 * GST TCS u/s 52 (PRD FR-9.3): 0.5% (round half up) for GST-registered Explorers; else 0n.
 */
export function tcs(input: TcsInput): bigint {
  const { gstRegistered, grossPaise } = input;
  if (!gstRegistered || grossPaise <= 0n) return 0n;
  return (grossPaise * 5n + 500n) / 1000n;
}
