-- Explorers can be invited to free Huddles from day one. They can still switch this off in their settings.
-- Safe to run multiple times: old rows are only switched on the first time, so a later "off" is never undone.

BEGIN;

DO $$
BEGIN
  IF (SELECT column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'explorer_profiles' AND column_name = 'free_huddles_enabled') = 'false' THEN
    UPDATE public.explorer_profiles
    SET free_huddles_enabled = true
    WHERE free_huddles_enabled = false
      AND COALESCE(is_banned, false) = false
      AND pioneer_grade NOT IN ('SUSPENDED', 'DELETED');

    ALTER TABLE public.explorer_profiles ALTER COLUMN free_huddles_enabled SET DEFAULT true;
  END IF;
END $$;

COMMIT;
