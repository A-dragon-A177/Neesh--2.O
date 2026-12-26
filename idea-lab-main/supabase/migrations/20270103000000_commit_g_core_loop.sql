BEGIN;

-- ============================================================================
-- COMMIT G: THE CORE LOOP (G1 - G6)
-- Idempotent migration (safe to run multiple times).
-- ============================================================================

-- 1. G1: Canonicalize sparks.state ('ACTIVE'/'LIVE' -> 'SPARK')
UPDATE public.sparks
SET state = 'SPARK'
WHERE state IN ('ACTIVE', 'LIVE') OR state IS NULL;

ALTER TABLE public.sparks
  ALTER COLUMN state SET DEFAULT 'SPARK';

ALTER TABLE public.sparks
  DROP CONSTRAINT IF EXISTS chk_sparks_state_v21;
ALTER TABLE public.sparks
  ADD CONSTRAINT chk_sparks_state_v21
  CHECK (state IN ('SPARK', 'SPOTLIGHT_ELIGIBLE', 'SPOTLIGHT', 'CLOSED'));

-- Ensure Explorers in the domain can read SPARK, SPOTLIGHT_ELIGIBLE, and SPOTLIGHT rows
DROP POLICY IF EXISTS sparks_explorer_read ON public.sparks;
CREATE POLICY sparks_explorer_read ON public.sparks
  FOR SELECT TO authenticated
  USING (
    state IN ('SPARK', 'SPOTLIGHT_ELIGIBLE', 'SPOTLIGHT')
    AND domain_id = (SELECT domain_id FROM public.explorer_profiles WHERE user_id = auth.uid())
  );

-- 2. G3: Link spotlights 1:1 to sparks and projects
ALTER TABLE public.spotlights
  ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_spotlights_spark_id
  ON public.spotlights (spark_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_spotlights_project_id
  ON public.spotlights (project_id)
  WHERE project_id IS NOT NULL;

-- 3. G5 / G6: Audience interest dedupe + Explorer access request workflow on audience_members
ALTER TABLE public.audience_members
  ADD COLUMN IF NOT EXISTS requester_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS access_status VARCHAR(20) NOT NULL DEFAULT 'NONE'
    CHECK (access_status IN ('NONE', 'REQUESTED', 'ACCEPTED', 'DECLINED')),
  ADD COLUMN IF NOT EXISTS access_note TEXT,
  ADD COLUMN IF NOT EXISTS access_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS access_decided_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS access_decided_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_audience_members_project_email
  ON public.audience_members (project_id, lower(email))
  WHERE email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_audience_members_project_user
  ON public.audience_members (project_id, requester_user_id)
  WHERE requester_user_id IS NOT NULL;

COMMIT;
