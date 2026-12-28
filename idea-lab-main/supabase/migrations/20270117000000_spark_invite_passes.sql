-- Spark 48h Free Window + Paid Invite Passes ($1 = 24h & 10 personal Explorer invites)
-- Safe to run multiple times.

BEGIN;

CREATE TABLE IF NOT EXISTS public.spark_invite_passes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  spark_id UUID NOT NULL REFERENCES public.sparks(id) ON DELETE CASCADE,
  founder_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount_dollars INT NOT NULL CHECK (amount_dollars >= 1 AND amount_dollars <= 30),
  hours_granted INT NOT NULL CHECK (hours_granted = amount_dollars * 24),
  invites_limit INT NOT NULL CHECK (invites_limit = amount_dollars * 10),
  invites_used INT NOT NULL DEFAULT 0 CHECK (invites_used >= 0),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('PENDING', 'ACTIVE', 'EXPIRED', 'EXHAUSTED')),
  payment_ref VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (invites_used <= invites_limit)
);

CREATE INDEX IF NOT EXISTS idx_spark_invite_passes_spark_status
  ON public.spark_invite_passes (spark_id, status, expires_at DESC);

-- RLS enabled, backend service_role only (consistent with Commit A security policy)
ALTER TABLE public.spark_invite_passes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.spark_invite_passes FROM anon, authenticated;

-- Extend spark_ignition_invites to track manual founder invites under an invite pass
ALTER TABLE public.spark_ignition_invites
  ADD COLUMN IF NOT EXISTS pass_id UUID REFERENCES public.spark_invite_passes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS invite_source VARCHAR(24) NOT NULL DEFAULT 'AUTO',
  ADD COLUMN IF NOT EXISTS personal_message TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'spark_ignition_invites_source_check'
      AND conrelid = 'public.spark_ignition_invites'::regclass
  ) THEN
    ALTER TABLE public.spark_ignition_invites
      ADD CONSTRAINT spark_ignition_invites_source_check
      CHECK (invite_source IN ('AUTO', 'FOUNDER_MANUAL'));
  END IF;
END $$;

COMMIT;
