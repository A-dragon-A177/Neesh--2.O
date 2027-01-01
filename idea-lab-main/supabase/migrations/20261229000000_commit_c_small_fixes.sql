BEGIN;

-- ============================================================================
-- COMMIT C: SMALL SECURITY & PRIVILEGE FIXES (C5, C6)
-- Idempotent migration (safe to run twice).
-- ============================================================================

-- C5: Prevent founders / browser clients from modifying projects.pitch_view_count
-- or changing project ownership directly via Supabase REST.
CREATE OR REPLACE FUNCTION public.guard_projects_protected_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF COALESCE(current_setting('request.jwt.claim.role', true), '') IN ('anon', 'authenticated')
     OR current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      IF COALESCE(NEW.pitch_view_count, 0) <> 0 THEN
        RAISE EXCEPTION 'Direct setting of pitch_view_count from browser is forbidden';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.pitch_view_count IS DISTINCT FROM OLD.pitch_view_count THEN
        RAISE EXCEPTION 'Direct modification of pitch_view_count from browser is forbidden';
      END IF;
      IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
        RAISE EXCEPTION 'Direct transfer of project ownership from browser is forbidden';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_projects_protected_columns() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_projects_protected_columns ON public.projects;
CREATE TRIGGER trg_guard_projects_protected_columns
  BEFORE INSERT OR UPDATE ON public.projects
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_projects_protected_columns();

-- C6: Revoke TRUNCATE, REFERENCES, and TRIGGER from PUBLIC, anon, and authenticated
-- across every existing public table, and ensure future public tables keep all privileges revoked.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format(
      'REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.%I FROM PUBLIC, anon, authenticated',
      r.tablename
    );
  END LOOP;
END $$;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;

COMMIT;
