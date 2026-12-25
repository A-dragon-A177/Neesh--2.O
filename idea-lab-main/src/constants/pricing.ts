/**
 * NEESH V19 CANONICAL PRICING & FINANCIAL CONSTANTS (FRONTEND)
 * Reference: NEESH_V19_MASTER_PRD.md (Section AW Rule 3, Section W.3, Section W.5, Section O.1, Section O.3)
 */

// Sprint Pricing ($1 per day in cents: $1 = 100 cents)
export const SPRINT_DAY_PRICE_PAISE: bigint = 100n;
export const SPRINT_DAY_PRICE_CENTS: bigint = 100n;

// Recommended Sprint purchase duration options
// Note: NEW and SCOUT grades cannot participate in Sprint Guarantee evaluations
export const ALLOWED_SPRINT_DAYS: readonly number[] = [1, 3, 7, 14, 30] as const;

// Founding Explorer Constants
export const FOUNDING_EXPLORER_MAX_CAP: number = 65;
export const FOUNDING_EXPLORER_COMMISSION_FREE_DAYS: number = 90;
export const SCOUT_INTERACTION_FEE_PAISE: bigint = 0n;

// Canonical grade limits live in GRADE_LADDER

export interface CommissionTier {
  readonly minPaise: bigint;
  readonly maxPaise: bigint;
  readonly ratePercent: bigint;
}

export const COMMISSION_TIERS: readonly CommissionTier[] = [
  { minPaise: 0n, maxPaise: 100000n, ratePercent: 20n },
  { minPaise: 100001n, maxPaise: 300000n, ratePercent: 15n },
  { minPaise: 300001n, maxPaise: 600000n, ratePercent: 12n },
  { minPaise: 600001n, maxPaise: 1000000n, ratePercent: 10n },
] as const;
