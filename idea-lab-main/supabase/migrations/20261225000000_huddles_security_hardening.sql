BEGIN;

-- ============================================================================
-- HUDDLES SECURITY & PAYMENTS HARDENING MIGRATION (Issues 1, 2, 3, 4, 9, 10)
-- ============================================================================

-- 1. Issue 1: Fix security_audit_log RLS policy to trust ONLY app_metadata (never user_metadata)
ALTER TABLE security_audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin_view_security_audit_log" ON security_audit_log;
CREATE POLICY "admin_view_security_audit_log" ON security_audit_log
  FOR SELECT
  TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'ADMIN');

DROP POLICY IF EXISTS "service_role_all_security_audit_log" ON security_audit_log;
CREATE POLICY "service_role_all_security_audit_log" ON security_audit_log
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 2. Issue 2 & 10: Move private financial/KYC columns out of explorer_profiles into explorer_private
CREATE TABLE IF NOT EXISTS explorer_private (
  explorer_id UUID PRIMARY KEY REFERENCES explorer_profiles(id) ON DELETE CASCADE,
  upi_id VARCHAR(100),
  pan_last4 VARCHAR(4),
  pan_verified BOOLEAN NOT NULL DEFAULT false,
  pan_kyc_status VARCHAR(24) NOT NULL DEFAULT 'NONE'
    CHECK (pan_kyc_status IN ('NONE', 'PENDING', 'VERIFIED', 'FAILED')),
  phone VARCHAR(20),
  gst_registered BOOLEAN NOT NULL DEFAULT false,
  cashfree_vendor_id VARCHAR(64),
  fy_gross_paise BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Copy existing values if columns currently exist on explorer_profiles
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'explorer_profiles' AND column_name = 'upi_id'
  ) THEN
    INSERT INTO explorer_private (
      explorer_id,
      upi_id,
      pan_last4,
      pan_verified,
      pan_kyc_status,
      gst_registered,
      cashfree_vendor_id,
      fy_gross_paise,
      updated_at
    )
    SELECT
      id,
      upi_id,
      pan_last4,
      COALESCE(pan_verified, false),
      CASE WHEN COALESCE(pan_verified, false) THEN 'VERIFIED' ELSE 'NONE' END,
      COALESCE(gst_registered, false),
      cashfree_vendor_id,
      COALESCE(fy_gross_paise, 0),
      NOW()
    FROM explorer_profiles
    ON CONFLICT (explorer_id) DO NOTHING;
  END IF;
END $$;

ALTER TABLE explorer_profiles
  DROP COLUMN IF EXISTS upi_id,
  DROP COLUMN IF EXISTS pan_last4,
  DROP COLUMN IF EXISTS pan_verified,
  DROP COLUMN IF EXISTS gst_registered,
  DROP COLUMN IF EXISTS cashfree_vendor_id,
  DROP COLUMN IF EXISTS fy_gross_paise;

ALTER TABLE explorer_private ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE explorer_private FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE explorer_private TO service_role;

DROP POLICY IF EXISTS explorer_private_service_role_all ON explorer_private;
CREATE POLICY explorer_private_service_role_all ON explorer_private
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 3. Issue 3: Lock down explorer_profiles so clients cannot modify trust/verified/grade/count fields
ALTER TABLE explorer_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "explorer_own_profile" ON explorer_profiles;
DROP POLICY IF EXISTS "public_view_explorer_profile" ON explorer_profiles;
DROP POLICY IF EXISTS explorer_profiles_public_read ON explorer_profiles;
DROP POLICY IF EXISTS explorer_own_profile_safe_update ON explorer_profiles;
DROP POLICY IF EXISTS explorer_profiles_service_role_all ON explorer_profiles;

CREATE POLICY explorer_profiles_public_read ON explorer_profiles
  FOR SELECT
  USING (true);

CREATE POLICY explorer_own_profile_safe_update ON explorer_profiles
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY explorer_profiles_service_role_all ON explorer_profiles
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

REVOKE INSERT, UPDATE, DELETE ON TABLE explorer_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE explorer_profiles TO anon, authenticated;
GRANT UPDATE (display_name, bio, show_employer_name, show_public_excerpts, updated_at)
  ON TABLE explorer_profiles TO authenticated;
GRANT ALL ON TABLE explorer_profiles TO service_role;

CREATE OR REPLACE FUNCTION guard_explorer_profile_trust_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- Only enforce when called as anon or authenticated client (not service_role / postgres admin)
  IF COALESCE(current_setting('request.jwt.claim.role', true), '') IN ('anon', 'authenticated')
     OR current_user IN ('anon', 'authenticated') THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.username IS DISTINCT FROM OLD.username
       OR NEW.domain_id IS DISTINCT FROM OLD.domain_id
       OR NEW.pioneer_grade IS DISTINCT FROM OLD.pioneer_grade
       OR NEW.pioneer_points IS DISTINCT FROM OLD.pioneer_points
       OR NEW.verified_interaction_count IS DISTINCT FROM OLD.verified_interaction_count
       OR NEW.avg_founder_rating IS DISTINCT FROM OLD.avg_founder_rating
       OR NEW.linkedin_profile_url IS DISTINCT FROM OLD.linkedin_profile_url
       OR NEW.linkedin_verified IS DISTINCT FROM OLD.linkedin_verified
       OR NEW.linkedin_verified_at IS DISTINCT FROM OLD.linkedin_verified_at
       OR NEW.linkedin_domain_tenure_years IS DISTINCT FROM OLD.linkedin_domain_tenure_years
       OR NEW.linkedin_tenure_months IS DISTINCT FROM OLD.linkedin_tenure_months
       OR NEW.is_founding_explorer IS DISTINCT FROM OLD.is_founding_explorer
       OR NEW.founding_explorer_enrolled_at IS DISTINCT FROM OLD.founding_explorer_enrolled_at
       OR NEW.commission_free_until IS DISTINCT FROM OLD.commission_free_until
       OR NEW.senior_fast_track IS DISTINCT FROM OLD.senior_fast_track
       OR NEW.fee_min_paise IS DISTINCT FROM OLD.fee_min_paise
       OR NEW.fee_max_paise IS DISTINCT FROM OLD.fee_max_paise
       OR NEW.role_title IS DISTINCT FROM OLD.role_title
       OR NEW.role_company IS DISTINCT FROM OLD.role_company
       OR NEW.role_status IS DISTINCT FROM OLD.role_status
       OR NEW.role_verified_at IS DISTINCT FROM OLD.role_verified_at
       OR NEW.paid_huddles_enabled IS DISTINCT FROM OLD.paid_huddles_enabled
       OR NEW.free_huddles_enabled IS DISTINCT FROM OLD.free_huddles_enabled
       OR NEW.fixed_price_only IS DISTINCT FROM OLD.fixed_price_only
       OR NEW.assists_count IS DISTINCT FROM OLD.assists_count
       OR NEW.huddles_count IS DISTINCT FROM OLD.huddles_count THEN
      RAISE EXCEPTION 'Direct modification of trust, role, grade, count, or monetization fields is forbidden';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_explorer_profile_trust_fields ON explorer_profiles;
CREATE TRIGGER trg_guard_explorer_profile_trust_fields
  BEFORE UPDATE ON explorer_profiles
  FOR EACH ROW
  EXECUTE FUNCTION guard_explorer_profile_trust_fields();

-- 4. Issue 4: Revoke anon/authenticated on Huddle views & remove founder_id from public_showcase_notes
DROP VIEW IF EXISTS public_showcase_notes;
CREATE OR REPLACE VIEW public_showcase_notes AS
  SELECT d.id AS huddle_id, d.explorer_id, d.domain_id, d.note_found, d.note_next_steps,
         d.note_resource, d.note_submitted_at, c.attribution, c.pinned
  FROM direct_requests d
  JOIN huddle_showcase_consents c ON c.huddle_id = d.id
  WHERE d.kind = 'HUDDLE' AND d.state = 'COMPLETED' AND d.ever_disputed = false
    AND c.founder_consent AND c.explorer_consent AND c.content_check_passed;

REVOKE ALL ON public_showcase_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public_showcase_notes TO service_role;

REVOKE ALL ON explorer_domain_huddles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON explorer_domain_huddles TO service_role;

-- 5. Issue 9: Keep every Cashfree Huddle order_id (session reuse + late-payment refund traceability)
CREATE TABLE IF NOT EXISTS huddle_orders (
  order_id VARCHAR(64) PRIMARY KEY,
  huddle_id UUID NOT NULL REFERENCES direct_requests(id) ON DELETE CASCADE,
  cf_order_id VARCHAR(64),
  payment_session_id TEXT,
  amount_paise BIGINT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_huddle_orders_huddle
  ON huddle_orders (huddle_id, created_at DESC);

ALTER TABLE huddle_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE huddle_orders FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE huddle_orders TO service_role;

DROP POLICY IF EXISTS huddle_orders_service_role_all ON huddle_orders;
CREATE POLICY huddle_orders_service_role_all ON huddle_orders
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

INSERT INTO huddle_orders (order_id, huddle_id, amount_paise, status, created_at, updated_at)
SELECT
  cashfree_order_id,
  id,
  COALESCE(agreed_price_paise, 0) + COALESCE(founder_fee_paise, 0) + COALESCE(gst_on_fee_paise, 0),
  CASE WHEN paid_at IS NOT NULL THEN 'PAID' ELSE 'ACTIVE' END,
  COALESCE(created_at, NOW()),
  NOW()
FROM direct_requests
WHERE kind = 'HUDDLE' AND cashfree_order_id IS NOT NULL
ON CONFLICT (order_id) DO NOTHING;

COMMIT;
