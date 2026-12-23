export const HUDDLE_DURATIONS = [30, 60, 1440, 2880, 4320] as const;
export const HUDDLE_MIN_PAID_PAISE = 19900n;
export const HUDDLE_MAX_PAISE = 1000000n;
export const EXPLORER_COMMISSION_PERCENT = 2n;
export const FOUNDER_FEE_PERCENT = 3n;
export const MAX_TOTAL_PERCENT = 5n;
export const GST_PERCENT = 18n;
export const MAX_OFFER_ROUNDS = 3;
export const OFFER_TTL_HOURS = 24;
export const PAY_WINDOW_HOURS = 24;
export const SHORT_HUDDLE_MIN_LEAD_HOURS = 2;
export const SHORT_HUDDLE_MAX_AHEAD_DAYS = 14;
export const NOTE_UNLOCK_MIN_MESSAGES = 5;
export const NOTE_SUBMIT_GRACE_HOURS = 24;
export const NOTE_AUTO_ACCEPT_HOURS = 48;
export const FREE_HUDDLES_COUNTED_PER_MONTH = 5;
export const FOUNDER_MIN_ACCOUNT_AGE_DAYS = 14;
export const MAX_OPEN_NEGOTIATIONS_PER_FOUNDER = 3;

const parsedHoldDays = Number(process.env.HUDDLE_HOLD_DAYS || 45);
export const HUDDLE_HOLD_DAYS =
  Number.isInteger(parsedHoldDays) && parsedHoldDays > 0 ? parsedHoldDays : 45;
export const HUDDLE_HOLD_ALERT_DAYS_BEFORE = 15;
export const HUDDLE_HOLD_AUTO_REFUND_DAYS_BEFORE = 5;

if (EXPLORER_COMMISSION_PERCENT + FOUNDER_FEE_PERCENT > MAX_TOTAL_PERCENT) {
  throw new Error('Huddle commission exceeds 5% cap');
}
