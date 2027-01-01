BEGIN;

-- ============================================================================
-- COMMIT A: DATABASE SECURITY HARDENING (A1 - A6)
-- Idempotent migration (safe to run twice).
-- ============================================================================

-- 1. A2: Enable RLS & lock down internal/private tables that lacked RLS
DO $$
DECLARE
  tbl TEXT;
  closed_tables TEXT[] := ARRAY[
    'users',
    'user_api_keys',
    'interactions',
    'pioneer_grade_history',
    'founding_explorer_registrations',
    'project_embeddings',
    'questions',
    'manual_answers',
    'answer_logs',
    'feedback',
    'question_clusters',
    'blog_promotions',
    'promotion_tags',
    'domain_explorer_waitlist',
    'spark_ignition_invites'
  ];
BEGIN
  FOREACH tbl IN ARRAY closed_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_service_role_all', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',
      tbl || '_service_role_all',
      tbl
    );
  END LOOP;
END $$;

-- Public read-only tables allowed for browser: domains & domain_stats
ALTER TABLE public.domains ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.domains FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.domains TO anon, authenticated;
GRANT ALL ON TABLE public.domains TO service_role;
DROP POLICY IF EXISTS domains_public_read ON public.domains;
CREATE POLICY domains_public_read ON public.domains
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS domains_service_role_all ON public.domains;
CREATE POLICY domains_service_role_all ON public.domains
  FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.domain_stats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.domain_stats FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.domain_stats TO anon, authenticated;
GRANT ALL ON TABLE public.domain_stats TO service_role;
DROP POLICY IF EXISTS domain_stats_public_read ON public.domain_stats;
CREATE POLICY domain_stats_public_read ON public.domain_stats
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS domain_stats_service_role_all ON public.domain_stats;
CREATE POLICY domain_stats_service_role_all ON public.domain_stats
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2. A2: Close future public tables by default (default privileges + DDL event trigger)
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated';
EXCEPTION
  WHEN insufficient_privilege OR undefined_object THEN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.enforce_closed_public_table()
RETURNS event_trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  obj RECORD;
BEGIN
  FOR obj IN
    SELECT * FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS')
      AND schema_name = 'public'
  LOOP
    IF obj.object_identity IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', obj.object_identity);
      EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC, anon, authenticated', obj.object_identity);
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_closed_public_table() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  DROP EVENT TRIGGER IF EXISTS trg_enforce_closed_public_table;
  CREATE EVENT TRIGGER trg_enforce_closed_public_table
    ON ddl_command_end
    WHEN TAG IN ('CREATE TABLE', 'CREATE TABLE AS')
    EXECUTE FUNCTION public.enforce_closed_public_table();
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping event trigger creation due to insufficient_privilege';
END $$;

-- 3. A3: Make sparks, spotlights, sprint_sessions, guarantee_claims, interaction_events read-only for the browser
-- sparks: founder/explorer read-only; all mutations via backend service_role
ALTER TABLE public.sparks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "founder_own_sparks" ON public.sparks;
DROP POLICY IF EXISTS "explorer_view_sparks" ON public.sparks;
DROP POLICY IF EXISTS sparks_founder_read ON public.sparks;
DROP POLICY IF EXISTS sparks_explorer_read ON public.sparks;
DROP POLICY IF EXISTS sparks_service_role_all ON public.sparks;
CREATE POLICY sparks_founder_read ON public.sparks
  FOR SELECT TO authenticated USING (founder_id = auth.uid());
CREATE POLICY sparks_explorer_read ON public.sparks
  FOR SELECT TO authenticated
  USING (
    state IN ('ACTIVE', 'SPOTLIGHT_ELIGIBLE')
    AND domain_id = (SELECT domain_id FROM public.explorer_profiles WHERE user_id = auth.uid())
  );
CREATE POLICY sparks_service_role_all ON public.sparks
  FOR ALL TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON TABLE public.sparks FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.sparks TO authenticated;
GRANT ALL ON TABLE public.sparks TO service_role;

-- spotlights: founder & public read-only; all mutations via backend service_role
ALTER TABLE public.spotlights ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "founder_own_spotlights" ON public.spotlights;
DROP POLICY IF EXISTS "public_view_spotlights" ON public.spotlights;
DROP POLICY IF EXISTS spotlights_founder_read ON public.spotlights;
DROP POLICY IF EXISTS spotlights_public_read ON public.spotlights;
DROP POLICY IF EXISTS spotlights_service_role_all ON public.spotlights;
CREATE POLICY spotlights_founder_read ON public.spotlights
  FOR SELECT TO authenticated USING (founder_id = auth.uid());
CREATE POLICY spotlights_public_read ON public.spotlights
  FOR SELECT TO anon, authenticated USING (state IN ('FREE_PERIOD', 'SPRINT_ACTIVE', 'PAUSED'));
CREATE POLICY spotlights_service_role_all ON public.spotlights
  FOR ALL TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON TABLE public.spotlights FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.spotlights TO anon, authenticated;
GRANT ALL ON TABLE public.spotlights TO service_role;

-- sprint_sessions: founder read-only; payment states & claims via backend service_role only
ALTER TABLE public.sprint_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "founder_own_sprint_sessions" ON public.sprint_sessions;
DROP POLICY IF EXISTS sprint_sessions_founder_read ON public.sprint_sessions;
DROP POLICY IF EXISTS sprint_sessions_service_role_all ON public.sprint_sessions;
CREATE POLICY sprint_sessions_founder_read ON public.sprint_sessions
  FOR SELECT TO authenticated USING (founder_id = auth.uid());
CREATE POLICY sprint_sessions_service_role_all ON public.sprint_sessions
  FOR ALL TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON TABLE public.sprint_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.sprint_sessions TO authenticated;
GRANT ALL ON TABLE public.sprint_sessions TO service_role;

-- guarantee_claims: founder read-only; claims created/updated via backend service_role only
ALTER TABLE public.guarantee_claims ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "founder_own_guarantee_claims" ON public.guarantee_claims;
DROP POLICY IF EXISTS guarantee_claims_founder_read ON public.guarantee_claims;
DROP POLICY IF EXISTS guarantee_claims_service_role_all ON public.guarantee_claims;
CREATE POLICY guarantee_claims_founder_read ON public.guarantee_claims
  FOR SELECT TO authenticated USING (founder_id = auth.uid());
CREATE POLICY guarantee_claims_service_role_all ON public.guarantee_claims
  FOR ALL TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON TABLE public.guarantee_claims FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.guarantee_claims TO authenticated;
GRANT ALL ON TABLE public.guarantee_claims TO service_role;

-- interaction_events: drop browser INSERT policy; read-only for participants
ALTER TABLE public.interaction_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS auth_insert_interaction_events ON public.interaction_events;
REVOKE ALL ON TABLE public.interaction_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.interaction_events TO authenticated;
GRANT ALL ON TABLE public.interaction_events TO service_role;

-- Tighten SQL write privileges on Huddle, ledger, and audit tables (no direct browser writes)
REVOKE ALL ON TABLE public.direct_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.direct_requests TO authenticated;
GRANT ALL ON TABLE public.direct_requests TO service_role;

REVOKE ALL ON TABLE public.huddle_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.huddle_messages TO authenticated;
GRANT ALL ON TABLE public.huddle_messages TO service_role;

REVOKE ALL ON TABLE public.huddle_offers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.huddle_offers TO authenticated;
GRANT ALL ON TABLE public.huddle_offers TO service_role;

REVOKE ALL ON TABLE public.huddle_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.huddle_events TO service_role;

REVOKE ALL ON TABLE public.helped_taps FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.helped_taps TO service_role;

REVOKE ALL ON TABLE public.huddle_showcase_consents FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.huddle_showcase_consents TO service_role;

REVOKE ALL ON TABLE public.explorer_huddle_prices FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.explorer_huddle_prices TO anon, authenticated;
GRANT ALL ON TABLE public.explorer_huddle_prices TO service_role;

REVOKE ALL ON TABLE public.explorer_availability FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.explorer_availability TO service_role;

REVOKE ALL ON TABLE public.ledger_entries FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.ledger_entries FROM authenticated;
GRANT SELECT ON TABLE public.ledger_entries TO authenticated;

REVOKE ALL ON TABLE public.security_audit_log FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.security_audit_log FROM authenticated;
GRANT SELECT ON TABLE public.security_audit_log TO authenticated;
GRANT ALL ON TABLE public.security_audit_log TO service_role;

-- 4. A5: Lock down audience_members, persona_insights, audience_questions, projects, documents, profiles, views, and functions

-- audience_members, persona_insights, audience_questions: owner-only SELECT, backend service_role writes
ALTER TABLE public.audience_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read access to audience_members" ON public.audience_members;
DROP POLICY IF EXISTS "Allow public insert to audience_members" ON public.audience_members;
DROP POLICY IF EXISTS "Allow public update to audience_members" ON public.audience_members;
DROP POLICY IF EXISTS audience_members_owner_read ON public.audience_members;
DROP POLICY IF EXISTS audience_members_service_role_all ON public.audience_members;
CREATE POLICY audience_members_owner_read ON public.audience_members
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id::text = audience_members.project_id::text
        AND p.owner_id = auth.uid()
    )
  );
CREATE POLICY audience_members_service_role_all ON public.audience_members
  FOR ALL TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON TABLE public.audience_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.audience_members TO authenticated;
GRANT ALL ON TABLE public.audience_members TO service_role;

ALTER TABLE public.persona_insights ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read access to persona_insights" ON public.persona_insights;
DROP POLICY IF EXISTS "Allow public insert to persona_insights" ON public.persona_insights;
DROP POLICY IF EXISTS "Allow public update to persona_insights" ON public.persona_insights;
DROP POLICY IF EXISTS persona_insights_owner_read ON public.persona_insights;
DROP POLICY IF EXISTS persona_insights_service_role_all ON public.persona_insights;
CREATE POLICY persona_insights_owner_read ON public.persona_insights
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id::text = persona_insights.project_id::text
        AND p.owner_id = auth.uid()
    )
  );
CREATE POLICY persona_insights_service_role_all ON public.persona_insights
  FOR ALL TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON TABLE public.persona_insights FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.persona_insights TO authenticated;
GRANT ALL ON TABLE public.persona_insights TO service_role;

ALTER TABLE public.audience_questions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read access to audience_questions" ON public.audience_questions;
DROP POLICY IF EXISTS "Allow public insert to audience_questions" ON public.audience_questions;
DROP POLICY IF EXISTS audience_questions_owner_read ON public.audience_questions;
DROP POLICY IF EXISTS audience_questions_service_role_all ON public.audience_questions;
CREATE POLICY audience_questions_owner_read ON public.audience_questions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id::text = audience_questions.project_id::text
        AND p.owner_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.audience_members m
      JOIN public.projects p ON p.id::text = m.project_id::text
      WHERE m.id = audience_questions.member_id
        AND p.owner_id = auth.uid()
    )
  );
CREATE POLICY audience_questions_service_role_all ON public.audience_questions
  FOR ALL TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON TABLE public.audience_questions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.audience_questions TO authenticated;
GRANT ALL ON TABLE public.audience_questions TO service_role;

-- projects: stop exposing validation_answers, validation_report, owner_id to anon/strangers on PUBLISHED projects
CREATE OR REPLACE FUNCTION public.is_project_published(p_project_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.projects
    WHERE id = p_project_id
      AND status = 'PUBLISHED'
      AND deleted = false
  );
$$;
REVOKE ALL ON FUNCTION public.is_project_published(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_project_published(UUID) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Public can view published projects" ON public.projects;
REVOKE ALL ON TABLE public.projects FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.projects TO authenticated;
GRANT ALL ON TABLE public.projects TO service_role;

-- Keep blogs published-read working without exposing projects columns
DROP POLICY IF EXISTS "Public can view published blogs" ON public.blogs;
CREATE POLICY "Public can view published blogs" ON public.blogs
  FOR SELECT TO anon, authenticated
  USING (public.is_project_published(blogs.project_id));
REVOKE ALL ON TABLE public.blogs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.blogs TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.blogs TO authenticated;
GRANT ALL ON TABLE public.blogs TO service_role;

-- documents & profiles: revoke all from anon, keep owner-only authenticated policies
REVOKE ALL ON TABLE public.documents FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.documents TO authenticated;
GRANT ALL ON TABLE public.documents TO service_role;

REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;

-- Revoke RPC execute on match_project_embeddings and internal trigger functions from anon/authenticated
REVOKE ALL ON FUNCTION public.match_project_embeddings(VECTOR(1536), FLOAT, INT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_project_embeddings(VECTOR(1536), FLOAT, INT, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_ledger_mutation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_explorer_profile_trust_fields() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;

-- Ensure Huddle views remain closed to anon/authenticated and set security_invoker
REVOKE ALL ON public.public_showcase_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_showcase_notes TO service_role;
REVOKE ALL ON public.explorer_domain_huddles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.explorer_domain_huddles TO service_role;

COMMIT;
