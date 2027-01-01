BEGIN;

-- Track the 45-day Cashfree Deferred Settlement hold expiry window on paid Huddles (T7/T9).
ALTER TABLE direct_requests
  ADD COLUMN IF NOT EXISTS hold_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS hold_expiry_alerted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_dr_huddle_hold_expires
  ON direct_requests (kind, state, hold_expires_at)
  WHERE kind = 'HUDDLE' AND is_free = false AND hold_expires_at IS NOT NULL;

COMMIT;
