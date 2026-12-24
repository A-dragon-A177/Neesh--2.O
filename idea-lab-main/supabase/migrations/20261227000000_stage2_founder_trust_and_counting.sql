BEGIN;

-- 1. Item 7 & 8: founder_trust table (backend access only)
CREATE TABLE IF NOT EXISTS public.founder_trust (
  founder_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  phone_verified_at TIMESTAMPTZ,
  linkedin_checked_at TIMESTAMPTZ,
  check_method VARCHAR(32) NOT NULL DEFAULT 'MANUAL'
    CHECK (check_method IN ('MANUAL', 'SMS_OTP', 'LINKEDIN_OAUTH', 'HYBRID')),
  phone_check_note VARCHAR(300),
  linkedin_check_note VARCHAR(300),
  verified_phone_hash VARCHAR(128),
  verified_linkedin_url VARCHAR(500),
  status VARCHAR(16) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REVOKED')),
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  reason VARCHAR(500),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_founder_trust_status ON public.founder_trust (status);
CREATE INDEX IF NOT EXISTS idx_founder_trust_phone_hash ON public.founder_trust (verified_phone_hash) WHERE verified_phone_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_founder_trust_linkedin ON public.founder_trust (lower(verified_linkedin_url)) WHERE verified_linkedin_url IS NOT NULL;

ALTER TABLE public.founder_trust ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.founder_trust FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.founder_trust TO service_role;

DROP POLICY IF EXISTS founder_trust_service_role_all ON public.founder_trust;
CREATE POLICY founder_trust_service_role_all ON public.founder_trust
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 2. Item 10: One-line "What I will change" note (10-200 chars) on helped_taps
ALTER TABLE public.helped_taps
  ADD COLUMN IF NOT EXISTS change_note VARCHAR(200);

DROP FUNCTION IF EXISTS public.tap_helped(UUID, UUID);
DROP FUNCTION IF EXISTS public.tap_helped(UUID, UUID, TEXT);

CREATE OR REPLACE FUNCTION public.tap_helped(
  p_founder_user_id UUID,
  p_interaction_id UUID,
  p_change_note TEXT DEFAULT NULL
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
  v_clean_note TEXT;
BEGIN
  v_clean_note := btrim(regexp_replace(COALESCE(p_change_note, ''), '[\r\n]+', ' ', 'g'));
  IF char_length(v_clean_note) < 10 OR char_length(v_clean_note) > 200 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'status', 400,
      'code', 'INVALID_CHANGE_NOTE',
      'message', 'Please write a one-line "What I will change" note (10-200 characters).'
    );
  END IF;

  SELECT id, spark_id, explorer_id, founder_id, interaction_type
  INTO v_interaction
  FROM public.interactions
  WHERE id = p_interaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'INTERACTION_NOT_FOUND', 'message', 'Interaction not found');
  END IF;

  IF v_interaction.interaction_type IS DISTINCT FROM 'ORGANIC' OR v_interaction.spark_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'NOT_ORGANIC_SPARK_COMMENT', 'message', 'Helped is only allowed on ORGANIC interactions on a Spark');
  END IF;

  SELECT id, founder_id INTO v_spark
  FROM public.sparks
  WHERE id = v_interaction.spark_id;

  IF NOT FOUND OR v_spark.founder_id IS DISTINCT FROM p_founder_user_id THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'NOT_SPARK_OWNER', 'message', 'Only the Spark owner can tap Helped');
  END IF;

  SELECT id, user_id, assists_count INTO v_explorer
  FROM public.explorer_profiles
  WHERE id = v_interaction.explorer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'EXPLORER_NOT_FOUND', 'message', 'Explorer profile not found');
  END IF;

  IF v_explorer.user_id = p_founder_user_id THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'SELF_TAP_FORBIDDEN', 'message', 'Cannot tap Helped on your own comment');
  END IF;

  IF EXISTS (SELECT 1 FROM public.helped_taps WHERE interaction_id = p_interaction_id) THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'ALREADY_HELPED', 'message', 'Helped has already been recorded for this interaction');
  END IF;

  INSERT INTO public.helped_taps (interaction_id, founder_id, explorer_id, change_note)
  VALUES (p_interaction_id, p_founder_user_id, v_explorer.id, v_clean_note)
  RETURNING id INTO v_tap_id;

  UPDATE public.explorer_profiles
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
    'changeNote', v_clean_note,
    'assistsCount', v_new_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.tap_helped(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tap_helped(UUID, UUID, TEXT) TO service_role;

-- 3. Items 11 & 12: Payer identifier storage when Cashfree provides one (e.g. UPI VPA)
ALTER TABLE public.huddle_orders
  ADD COLUMN IF NOT EXISTS payer_identifier VARCHAR(255);

ALTER TABLE public.direct_requests
  ADD COLUMN IF NOT EXISTS payer_identifier VARCHAR(255);

COMMIT;
