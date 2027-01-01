BEGIN;

-- 1. Explorer profile additions
ALTER TABLE explorer_profiles
  ADD COLUMN IF NOT EXISTS role_title VARCHAR(120),
  ADD COLUMN IF NOT EXISTS role_company VARCHAR(120),
  ADD COLUMN IF NOT EXISTS role_status VARCHAR(16) NOT NULL DEFAULT 'NONE'
    CHECK (role_status IN ('NONE','SELF_REPORTED','VERIFIED')),
  ADD COLUMN IF NOT EXISTS role_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS paid_huddles_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS free_huddles_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fixed_price_only BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS assists_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS huddles_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS upi_id VARCHAR(100),
  ADD COLUMN IF NOT EXISTS pan_last4 VARCHAR(4),
  ADD COLUMN IF NOT EXISTS pan_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS gst_registered BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cashfree_vendor_id VARCHAR(64),
  ADD COLUMN IF NOT EXISTS fy_gross_paise BIGINT NOT NULL DEFAULT 0;
-- Full PAN is NOT stored here; it goes to Cashfree vendor KYC. Only the last 4 digits are kept.

-- 2. Price list per length (usual + floor)
CREATE TABLE IF NOT EXISTS explorer_huddle_prices (
  explorer_id UUID NOT NULL REFERENCES explorer_profiles(id) ON DELETE CASCADE,
  duration_minutes INT NOT NULL CHECK (duration_minutes IN (30,60,1440,2880,4320)),
  usual_price_paise BIGINT NOT NULL,
  floor_paise BIGINT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (explorer_id, duration_minutes),
  CHECK (floor_paise >= 19900),
  CHECK (floor_paise <= usual_price_paise),
  CHECK (usual_price_paise <= 1000000)
);

-- 3. Weekly availability (IST minutes from midnight)
CREATE TABLE IF NOT EXISTS explorer_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  explorer_id UUID NOT NULL REFERENCES explorer_profiles(id) ON DELETE CASCADE,
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_minute SMALLINT NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute SMALLINT NOT NULL CHECK (end_minute BETWEEN 1 AND 1440),
  CHECK (end_minute > start_minute)
);

-- 4. Reuse direct_requests as the Huddle table
ALTER TABLE direct_requests ALTER COLUMN spotlight_id DROP NOT NULL;
ALTER TABLE direct_requests ALTER COLUMN fee_paise SET DEFAULT 0;
ALTER TABLE direct_requests
  ADD COLUMN IF NOT EXISTS kind VARCHAR(16) NOT NULL DEFAULT 'LEGACY' CHECK (kind IN ('LEGACY','HUDDLE')),
  ADD COLUMN IF NOT EXISTS spark_id UUID REFERENCES sparks(id),
  ADD COLUMN IF NOT EXISTS source_interaction_id UUID REFERENCES interactions(id),
  ADD COLUMN IF NOT EXISTS domain_id UUID REFERENCES domains(id),
  ADD COLUMN IF NOT EXISTS is_free BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS agreed_price_paise BIGINT,
  ADD COLUMN IF NOT EXISTS agreed_duration_minutes INT,
  ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS closes_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS pay_by TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS founder_msg_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS explorer_msg_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS note_found VARCHAR(300),
  ADD COLUMN IF NOT EXISTS note_next_steps VARCHAR(300),
  ADD COLUMN IF NOT EXISTS note_resource VARCHAR(200),
  ADD COLUMN IF NOT EXISTS note_deadline_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS note_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS note_auto_accept_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reject_reason VARCHAR(500),
  ADD COLUMN IF NOT EXISTS ever_disputed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS resolution VARCHAR(16),
  ADD COLUMN IF NOT EXISTS resolved_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS founder_fee_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gst_on_fee_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS explorer_commission_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tds_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tcs_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS split_status VARCHAR(16),
  ADD COLUMN IF NOT EXISTS counts_toward_record BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_rating SMALLINT CHECK (review_rating BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS review_text VARCHAR(140),
  ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_dr_huddle_state_times
  ON direct_requests (kind, state, pay_by, starts_at, closes_at, note_deadline_at, note_auto_accept_at);
CREATE INDEX IF NOT EXISTS idx_dr_huddle_founder ON direct_requests (founder_id, kind, state);
CREATE UNIQUE INDEX IF NOT EXISTS uq_dr_one_active_huddle_per_pair
  ON direct_requests (founder_id, explorer_id)
  WHERE kind = 'HUDDLE' AND state IN ('NEGOTIATING','AGREED','SCHEDULED','OPEN','CLOSED_AWAITING_NOTE','NOTE_SUBMITTED','DISPUTED');

-- 5. Offers
CREATE TABLE IF NOT EXISTS huddle_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  huddle_id UUID NOT NULL REFERENCES direct_requests(id) ON DELETE CASCADE,
  round SMALLINT NOT NULL CHECK (round BETWEEN 1 AND 3),
  from_role VARCHAR(8) NOT NULL CHECK (from_role IN ('FOUNDER','EXPLORER')),
  price_paise BIGINT NOT NULL CHECK (price_paise = 0 OR price_paise BETWEEN 19900 AND 1000000),
  duration_minutes INT NOT NULL CHECK (duration_minutes IN (30,60,1440,2880,4320)),
  starts_at TIMESTAMPTZ,
  status VARCHAR(12) NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN','ACCEPTED','COUNTERED','DECLINED','EXPIRED')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (huddle_id, round)
);

-- 6. Messages
CREATE TABLE IF NOT EXISTS huddle_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  huddle_id UUID NOT NULL REFERENCES direct_requests(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES auth.users(id),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  counted BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_huddle_messages_huddle ON huddle_messages (huddle_id, created_at);

-- 7. Audit trail of state changes
CREATE TABLE IF NOT EXISTS huddle_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  huddle_id UUID NOT NULL REFERENCES direct_requests(id) ON DELETE CASCADE,
  from_state VARCHAR(32),
  to_state VARCHAR(32) NOT NULL,
  actor VARCHAR(16) NOT NULL,           -- FOUNDER | EXPLORER | SYSTEM | ADMIN | WEBHOOK
  meta JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Helped taps
CREATE TABLE IF NOT EXISTS helped_taps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  interaction_id UUID NOT NULL UNIQUE REFERENCES interactions(id) ON DELETE CASCADE,
  founder_id UUID NOT NULL REFERENCES auth.users(id),
  explorer_id UUID NOT NULL REFERENCES explorer_profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  undone_at TIMESTAMPTZ
);

-- 9. Showcase consent (double opt-in)
CREATE TABLE IF NOT EXISTS huddle_showcase_consents (
  huddle_id UUID PRIMARY KEY REFERENCES direct_requests(id) ON DELETE CASCADE,
  founder_consent BOOLEAN NOT NULL DEFAULT false,
  explorer_consent BOOLEAN NOT NULL DEFAULT false,
  attribution VARCHAR(10) NOT NULL DEFAULT 'ANONYMOUS' CHECK (attribution IN ('ANONYMOUS','NAMED')),
  pinned BOOLEAN NOT NULL DEFAULT false,
  content_check_passed BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. Views
CREATE OR REPLACE VIEW explorer_domain_huddles AS
  SELECT explorer_id, domain_id, COUNT(DISTINCT founder_id)::INT AS huddles
  FROM direct_requests
  WHERE kind = 'HUDDLE' AND state = 'COMPLETED' AND counts_toward_record
  GROUP BY explorer_id, domain_id;

CREATE OR REPLACE VIEW public_showcase_notes AS
  SELECT d.id AS huddle_id, d.explorer_id, d.domain_id, d.note_found, d.note_next_steps,
         d.note_resource, d.note_submitted_at, c.attribution, c.pinned, d.founder_id
  FROM direct_requests d
  JOIN huddle_showcase_consents c ON c.huddle_id = d.id
  WHERE d.kind = 'HUDDLE' AND d.state = 'COMPLETED' AND d.ever_disputed = false
    AND c.founder_consent AND c.explorer_consent AND c.content_check_passed;

-- 11. RLS: clients may READ their own rows; all WRITES go through ai-service (service role)
ALTER TABLE explorer_huddle_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE explorer_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE huddle_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE huddle_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE huddle_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE helped_taps ENABLE ROW LEVEL SECURITY;
ALTER TABLE huddle_showcase_consents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS huddle_prices_public_read ON explorer_huddle_prices;
CREATE POLICY huddle_prices_public_read ON explorer_huddle_prices FOR SELECT USING (true);

DROP POLICY IF EXISTS huddle_messages_participants_read ON huddle_messages;
CREATE POLICY huddle_messages_participants_read ON huddle_messages FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM direct_requests d
    JOIN explorer_profiles e ON e.id = d.explorer_id
    WHERE d.id = huddle_messages.huddle_id
      AND (d.founder_id = auth.uid() OR e.user_id = auth.uid())
  )
);

DROP POLICY IF EXISTS huddle_offers_participants_read ON huddle_offers;
CREATE POLICY huddle_offers_participants_read ON huddle_offers FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM direct_requests d
    JOIN explorer_profiles e ON e.id = d.explorer_id
    WHERE d.id = huddle_offers.huddle_id
      AND (d.founder_id = auth.uid() OR e.user_id = auth.uid())
  )
);

-- Tightened direct_requests RLS (was FOR ALL in 20261101000000_v19_core_schema.sql:327):
-- Participants (founder or explorer) may SELECT their own rows (LEGACY + HUDDLE);
-- all direct_requests writes must go through ai-service using service_role.
ALTER TABLE direct_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "founder_explorer_direct_requests" ON direct_requests;
DROP POLICY IF EXISTS direct_requests_participants_read ON direct_requests;
CREATE POLICY direct_requests_participants_read ON direct_requests
  FOR SELECT
  TO authenticated
  USING (
    founder_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM explorer_profiles e
      WHERE e.id = direct_requests.explorer_id
        AND e.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS direct_requests_service_role_all ON direct_requests;
CREATE POLICY direct_requests_service_role_all ON direct_requests
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Note on ledger_entries:
-- 20261101000000_v19_core_schema.sql defines ledger_entries.entry_type as VARCHAR(64) NOT NULL
-- with no CHECK constraint, so the 8 HUDDLE_* entry types are already permitted at the DB layer.

-- No INSERT/UPDATE/DELETE policies for authenticated/anon: clients cannot write directly.

-- 12. Realtime for chat
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND tablename = 'huddle_messages'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE huddle_messages;
  END IF;
END $$;

-- 13. Atomic RPCs for Helped / Assists (T3) — service_role only
CREATE OR REPLACE FUNCTION tap_helped(
  p_founder_user_id UUID,
  p_interaction_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_interaction RECORD;
  v_spark RECORD;
  v_explorer RECORD;
  v_tap_id UUID;
  v_new_count INT;
BEGIN
  SELECT id, spark_id, explorer_id, founder_id, interaction_type
  INTO v_interaction
  FROM interactions
  WHERE id = p_interaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'INTERACTION_NOT_FOUND', 'message', 'Interaction not found');
  END IF;

  IF v_interaction.interaction_type IS DISTINCT FROM 'ORGANIC' OR v_interaction.spark_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'NOT_ORGANIC_SPARK_COMMENT', 'message', 'Helped is only allowed on ORGANIC interactions on a Spark');
  END IF;

  SELECT id, founder_id INTO v_spark
  FROM sparks
  WHERE id = v_interaction.spark_id;

  IF NOT FOUND OR v_spark.founder_id IS DISTINCT FROM p_founder_user_id THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'NOT_SPARK_OWNER', 'message', 'Only the Spark owner can tap Helped');
  END IF;

  SELECT id, user_id, assists_count INTO v_explorer
  FROM explorer_profiles
  WHERE id = v_interaction.explorer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'EXPLORER_NOT_FOUND', 'message', 'Explorer profile not found');
  END IF;

  IF v_explorer.user_id = p_founder_user_id THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'SELF_TAP_FORBIDDEN', 'message', 'Cannot tap Helped on your own comment');
  END IF;

  IF EXISTS (SELECT 1 FROM helped_taps WHERE interaction_id = p_interaction_id) THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'ALREADY_HELPED', 'message', 'Helped has already been recorded for this interaction');
  END IF;

  INSERT INTO helped_taps (interaction_id, founder_id, explorer_id)
  VALUES (p_interaction_id, p_founder_user_id, v_explorer.id)
  RETURNING id INTO v_tap_id;

  UPDATE explorer_profiles
  SET assists_count = assists_count + 1
  WHERE id = v_explorer.id
  RETURNING assists_count INTO v_new_count;

  RETURN jsonb_build_object(
    'ok', true,
    'status', 201,
    'tapId', v_tap_id,
    'interactionId', p_interaction_id,
    'explorerId', v_explorer.id,
    'explorerUserId', v_explorer.user_id,
    'assistsCount', v_new_count
  );
END;
$$;

CREATE OR REPLACE FUNCTION undo_helped(
  p_founder_user_id UUID,
  p_interaction_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_tap RECORD;
  v_new_count INT;
BEGIN
  SELECT id, interaction_id, founder_id, explorer_id, created_at, undone_at
  INTO v_tap
  FROM helped_taps
  WHERE interaction_id = p_interaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'HELPED_NOT_FOUND', 'message', 'No Helped tap found for this interaction');
  END IF;

  IF v_tap.founder_id IS DISTINCT FROM p_founder_user_id THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'NOT_SPARK_OWNER', 'message', 'Only the founder who tapped Helped can undo it');
  END IF;

  IF v_tap.undone_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'ALREADY_UNDONE', 'message', 'Helped has already been undone');
  END IF;

  IF NOW() - v_tap.created_at > INTERVAL '10 minutes' THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'UNDO_WINDOW_EXPIRED', 'message', 'Helped undo window (10 minutes) has expired');
  END IF;

  UPDATE helped_taps
  SET undone_at = NOW()
  WHERE id = v_tap.id;

  UPDATE explorer_profiles
  SET assists_count = GREATEST(assists_count - 1, 0)
  WHERE id = v_tap.explorer_id
  RETURNING assists_count INTO v_new_count;

  RETURN jsonb_build_object(
    'ok', true,
    'status', 200,
    'tapId', v_tap.id,
    'interactionId', p_interaction_id,
    'explorerId', v_tap.explorer_id,
    'assistsCount', v_new_count
  );
END;
$$;

REVOKE ALL ON FUNCTION tap_helped(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION undo_helped(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION tap_helped(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION undo_helped(UUID, UUID) TO service_role;

COMMIT;
