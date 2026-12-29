-- Phones that get notifications from the Android app.
-- Safe to run multiple times.

BEGIN;

CREATE TABLE IF NOT EXISTS public.push_devices (
  token TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('android')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_push_devices_user ON public.push_devices (user_id);

-- Only the server reads or writes this table.
ALTER TABLE public.push_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.push_devices FROM anon, authenticated;

COMMIT;
