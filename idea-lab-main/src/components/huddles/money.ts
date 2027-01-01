export const HUDDLE_DURATIONS = [30, 60, 1440, 2880, 4320] as const;
export const HUDDLE_MIN_PAID_PAISE = 19900n;
export const HUDDLE_MAX_PAISE = 1000000n;

const FOUNDER_FEE_PERCENT = 3n;
const EXPLORER_COMMISSION_PERCENT = 2n;
const GST_PERCENT = 18n;

export function founderFee(pricePaise: bigint): bigint {
  if (pricePaise <= 0n) return 0n;
  return (pricePaise * FOUNDER_FEE_PERCENT) / 100n;
}

export function gstOn(amountPaise: bigint): bigint {
  if (amountPaise <= 0n) return 0n;
  return (amountPaise * GST_PERCENT + 50n) / 100n;
}

export function founderTotal(pricePaise: bigint): bigint {
  if (pricePaise <= 0n) return 0n;
  const fee = founderFee(pricePaise);
  return pricePaise + fee + gstOn(fee);
}

export function explorerCommission(pricePaise: bigint): bigint {
  if (pricePaise <= 0n) return 0n;
  return (pricePaise * EXPLORER_COMMISSION_PERCENT) / 100n;
}

export function explorerGross(pricePaise: bigint): bigint {
  if (pricePaise <= 0n) return 0n;
  return pricePaise - explorerCommission(pricePaise);
}

/**
 * PRD §12: Show all amounts in ₹ with paise only on the pay screen.
 */
export function formatRupees(
  paise: number | bigint | string | null | undefined,
  withPaise = false
): string {
  const num = Number(paise ?? 0);
  if (!Number.isFinite(num) || num <= 0) return '₹0';
  const rupees = num / 100;
  if (withPaise) {
    return `₹${rupees.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `₹${Math.round(rupees).toLocaleString('en-IN')}`;
}

export function formatDurationLabel(minutes: number): string {
  if (minutes === 30) return '30 min';
  if (minutes === 60) return '1 hr';
  if (minutes === 1440) return '1 day';
  if (minutes === 2880) return '2 days';
  if (minutes === 4320) return '3 days';
  return `${minutes} min`;
}
