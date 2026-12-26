import { Request, Response, NextFunction } from 'express';

/**
 * Returns true only when HUDDLES_ENABLED is explicitly set to 'true'.
 * Evaluated dynamically so tests and env reloads can toggle it safely.
 */
export function isHuddlesEnabled(): boolean {
  return process.env.HUDDLES_ENABLED === 'true';
}

/**
 * Item 41: Separate switch for Paid Huddles, defaulting strictly to OFF.
 * Free Huddles continue to work when PAID_HUDDLES_ENABLED is false/unset.
 */
export function isPaidHuddlesEnabled(): boolean {
  return process.env.PAID_HUDDLES_ENABLED === 'true';
}

/**
 * J14: 12-hour Scout early access switch. Defaults strictly to OFF.
 * Even when ON, applies only once 20 active Explorers are SCOUT or above.
 */
export function isEarlyAccessEnabled(): boolean {
  return process.env.EARLY_ACCESS_ENABLED === 'true';
}

export function isLocalStoreEnabled(): boolean {
  const nodeEnv = (process.env.NODE_ENV || '').toLowerCase();
  return (nodeEnv === 'test' || nodeEnv === 'development') && process.env.ALLOW_LOCAL_STORE === 'true';
}

export function isProductionEnvironment(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    (process.env.CASHFREE_ENV || '').toUpperCase() === 'PRODUCTION'
  );
}

export function isCashfreeMockEnabled(): boolean {
  return process.env.CASHFREE_MOCK === 'true';
}

export function isDeferredHoldConfirmed(): boolean {
  return process.env.CASHFREE_DEFERRED_HOLD_CONFIRMED === 'true';
}

export function assertHuddleIdentityStartupConfig(): void {
  if (isHuddlesEnabled()) {
    const raw = (process.env.IDENTITY_HASH_SECRET || '').trim();
    if (!raw || raw.length < 16 || /^your-|placeholder|generate-/i.test(raw)) {
      throw new Error(
        'FATAL: IDENTITY_HASH_SECRET (>= 16 chars) is required at startup when HUDDLES_ENABLED=true.'
      );
    }
  }
}

/**
 * Rule 2: The server must refuse to start if CASHFREE_MOCK=true in production.
 */
export function assertCashfreeStartupConfig(): void {
  if (isProductionEnvironment() && isCashfreeMockEnabled()) {
    throw new Error('FATAL: CASHFREE_MOCK=true is forbidden in production.');
  }
}

/**
 * Express middleware that returns 404 when the Huddles feature flag is off.
 */
export function requireHuddlesEnabled(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!isHuddlesEnabled()) {
    res.status(404).json({
      error: 'NotFound',
      message: 'Endpoint not available.',
    });
    return;
  }
  next();
}
