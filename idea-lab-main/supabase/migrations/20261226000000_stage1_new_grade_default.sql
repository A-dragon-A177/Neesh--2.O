BEGIN;

-- ============================================================================
-- STAGE 1 MIGRATION: NEW GRADE DEFAULT & EXISTING EXPLORER RESET
-- Do not run on production directly without backup/review.
-- ============================================================================

-- 1. Allow 'NEW' grade (and retain legacy/hidden values cleanly) and make 'NEW' the column default
ALTER TABLE explorer_profiles
  ALTER COLUMN pioneer_grade SET DEFAULT 'NEW';

DO $$
DECLARE
  con_name text;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    WHERE t.relname = 'explorer_profiles'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%pioneer_grade%'
  LOOP
    EXECUTE format('ALTER TABLE explorer_profiles DROP CONSTRAINT IF EXISTS %I', con_name);
  END LOOP;
END $$;

ALTER TABLE explorer_profiles
  ADD CONSTRAINT chk_explorer_profiles_pioneer_grade
  CHECK (pioneer_grade IN ('NEW', 'SCOUT', 'SEED', 'RISING', 'PRO', 'MASTER', 'ELITE', 'SUSPENDED', 'DELETED'));

-- 2. Save existing grades in pioneer_grade_history before resetting to 'NEW'
INSERT INTO pioneer_grade_history (
  explorer_id,
  from_grade,
  to_grade,
  reason,
  pioneer_points_at_change
)
SELECT
  id,
  pioneer_grade,
  'NEW',
  'V3_STAGE1_NEW_DEFAULT',
  COALESCE(pioneer_points, 0)
FROM explorer_profiles
WHERE pioneer_grade IS DISTINCT FROM 'NEW'
  AND pioneer_grade NOT IN ('SUSPENDED', 'DELETED');

-- 3. Set existing Explorers to NEW and reset paid flags/fees (preserving SUSPENDED and DELETED)
UPDATE explorer_profiles
SET
  pioneer_grade = 'NEW',
  fee_min_paise = 0,
  fee_max_paise = 0,
  paid_huddles_enabled = false,
  updated_at = NOW()
WHERE pioneer_grade IS DISTINCT FROM 'NEW'
  AND pioneer_grade NOT IN ('SUSPENDED', 'DELETED');

COMMENT ON COLUMN explorer_profiles.pioneer_grade IS 'Explorer Grade v3: NEW (default, free only), SCOUT (free only), SEED, RISING, PRO (flagged). MASTER/ELITE hidden.';

COMMIT;
