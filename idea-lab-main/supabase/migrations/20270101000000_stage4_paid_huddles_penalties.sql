-- Stage 4: Paid Huddles, Demotion Price Cascade, Payout Review, Abuse Cases, Appeals, Bans & Complaints
-- Idempotent migration (never touches old migrations)

BEGIN;

-- 1. Profile, private & grade state columns
ALTER TABLE public.explorer_profiles
  ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS banned_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verified_legal_name TEXT;

ALTER TABLE public.explorer_private
  ADD COLUMN IF NOT EXISTS payout_paused_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payout_review_status VARCHAR(32) NOT NULL DEFAULT 'NONE'
    CHECK (payout_review_status IN ('NONE', 'VERIFIED', 'PENDING_ADMIN_NAME_REVIEW', 'MISMATCH_HELD', 'ADMIN_APPROVED', 'ADMIN_REJECTED')),
  ADD COLUMN IF NOT EXISTS cashfree_verified_name TEXT;

ALTER TABLE public.explorer_grade_state
  ADD COLUMN IF NOT EXISTS penalty_paid_paused_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS complaint_paused_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS max_abuse_step INT NOT NULL DEFAULT 0;

-- 2. Item 26 & 27: Abuse Cases table (RLS + backend-only)
CREATE TABLE IF NOT EXISTS public.abuse_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  explorer_id UUID REFERENCES public.explorer_profiles(id) ON DELETE SET NULL,
  subject_role VARCHAR(16) NOT NULL DEFAULT 'EXPLORER' CHECK (subject_role IN ('EXPLORER', 'FOUNDER')),
  type VARCHAR(40) NOT NULL CHECK (type IN ('FAKE_SIGNATURES', 'BOUGHT_SIGNATURES', 'PROVEN_THREAT', 'PAYMENT_FRAUD', 'SPAM', 'OTHER')),
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  removed_tap_ids UUID[] NOT NULL DEFAULT '{}',
  removed_huddle_ids UUID[] NOT NULL DEFAULT '{}',
  removed_interaction_ids UUID[] NOT NULL DEFAULT '{}',
  step SMALLINT NOT NULL CHECK (step BETWEEN 1 AND 3),
  prior_grade VARCHAR(16),
  prior_paid_enabled BOOLEAN,
  prior_fee_min_paise BIGINT,
  prior_fee_max_paise BIGINT,
  status VARCHAR(32) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'APPLIED', 'APPEALED', 'REVERSED', 'UPHELD', 'DISMISSED')),
  decided_by TEXT,
  decided_at TIMESTAMPTZ,
  decision_note TEXT,
  appeal_text TEXT,
  appealed_at TIMESTAMPTZ,
  appeal_deadline TIMESTAMPTZ,
  appeal_decided_by TEXT,
  appeal_decided_at TIMESTAMPTZ,
  appeal_decision_note TEXT,
  outcome VARCHAR(32),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_abuse_cases_user_status ON public.abuse_cases (user_id, status, created_at DESC);

-- 3. Item 28: Keyed HMAC hashes for banned phone/LinkedIn/UPI/vendor + admin review queue
CREATE TABLE IF NOT EXISTS public.banned_identifier_hashes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  abuse_case_id UUID REFERENCES public.abuse_cases(id) ON DELETE CASCADE,
  id_type VARCHAR(16) NOT NULL CHECK (id_type IN ('PHONE', 'LINKEDIN', 'UPI', 'VENDOR')),
  id_hash VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id_type, id_hash, source_user_id)
);
CREATE INDEX IF NOT EXISTS idx_banned_id_hashes_lookup ON public.banned_identifier_hashes (id_type, id_hash);

CREATE TABLE IF NOT EXISTS public.identity_match_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  matched_ban_hash_id UUID REFERENCES public.banned_identifier_hashes(id) ON DELETE SET NULL,
  id_type VARCHAR(16) NOT NULL CHECK (id_type IN ('PHONE', 'LINKEDIN', 'UPI', 'VENDOR')),
  status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CLEARED', 'BANNED')),
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Item 29: User Complaints table (upheld only; 2 different founders in 180d -> 30d pause)
CREATE TABLE IF NOT EXISTS public.user_complaints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  founder_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  explorer_id UUID NOT NULL REFERENCES public.explorer_profiles(id) ON DELETE CASCADE,
  huddle_id UUID REFERENCES public.direct_requests(id) ON DELETE SET NULL,
  summary TEXT NOT NULL CHECK (char_length(trim(summary)) >= 5),
  status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'UPHELD', 'DISMISSED')),
  decided_by TEXT,
  decided_at TIMESTAMPTZ,
  decision_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_complaints_exp_status ON public.user_complaints (explorer_id, status, created_at DESC);

-- 5. Security: RLS ON + FORCE RLS + zero anon/authenticated access + C6 privileges
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'abuse_cases',
    'banned_identifier_hashes',
    'identity_match_reviews',
    'user_complaints'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', tbl);
    EXECUTE format('REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.%I FROM PUBLIC, anon, authenticated', tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', tbl);
  END LOOP;
END $$;

-- 6. Item 24: Extend approve_grade_review_tx so demotion transaction turns off paid Huddles / lowers saved prices / closes too-expensive unpaid offers
CREATE OR REPLACE FUNCTION public.approve_grade_review_tx(
  p_queue_id UUID,
  p_admin_id TEXT,
  p_reason TEXT,
  p_now TIMESTAMPTZ,
  p_fee_min BIGINT,
  p_fee_max BIGINT,
  p_hist_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_q public.grade_review_queue%ROWTYPE;
  v_exp public.explorer_profiles%ROWTYPE;
  v_closed JSONB := '[]'::jsonb;
  v_rec RECORD;
BEGIN
  SELECT * INTO v_q
  FROM public.grade_review_queue
  WHERE id = p_queue_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUEUE_ITEM_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_q.status <> 'PENDING' THEN
    RAISE EXCEPTION 'ALREADY_DECIDED: review item status is %', v_q.status USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_exp
  FROM public.explorer_profiles
  WHERE id = v_q.explorer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EXPLORER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_exp.pioneer_grade IN ('SUSPENDED', 'DELETED') OR COALESCE(v_exp.is_banned, false) THEN
    RAISE EXCEPTION 'ACCOUNT_INACTIVE: account status is %', v_exp.pioneer_grade USING ERRCODE = 'P0001';
  END IF;

  IF v_exp.pioneer_grade <> v_q.current_grade THEN
    RAISE EXCEPTION 'GRADE_MISMATCH: expected %, actual %', v_q.current_grade, v_exp.pioneer_grade USING ERRCODE = 'P0001';
  END IF;

  IF v_q.review_type IN ('PROMOTION', 'SENIOR_LANE_PROMOTION') AND EXISTS (
    SELECT 1 FROM public.rating_threat_reports
    WHERE explorer_id = v_q.explorer_id AND status = 'PENDING'
  ) THEN
    RAISE EXCEPTION 'PENDING_THREAT_REPORT: promotion blocked while a threat report is pending' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.explorer_profiles
  SET
    pioneer_grade = v_q.target_grade,
    fee_min_paise = p_fee_min,
    fee_max_paise = p_fee_max,
    paid_huddles_enabled = CASE
      WHEN v_q.review_type = 'DEMOTION' AND v_q.target_grade IN ('NEW', 'SCOUT') THEN false
      ELSE paid_huddles_enabled
    END
  WHERE id = v_q.explorer_id;

  INSERT INTO public.pioneer_grade_history (
    explorer_id,
    from_grade,
    to_grade,
    reason,
    admin_user_id,
    pioneer_points_at_change
  ) VALUES (
    v_q.explorer_id,
    v_q.current_grade,
    v_q.target_grade,
    COALESCE(p_hist_reason, 'ADMIN_DECISION'),
    p_admin_id,
    COALESCE(v_exp.pioneer_points, 0)
  );

  IF v_q.review_type = 'SENIOR_LANE_PROMOTION' THEN
    UPDATE public.senior_lane
    SET used_at = p_now
    WHERE explorer_id = v_q.explorer_id
      AND used_at IS NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'SENIOR_LANE_UNAVAILABLE: no unused senior lane grant found' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF v_q.review_type = 'DEMOTION' THEN
    -- Item 24: lower saved prices & floors to new max for SEED / RISING
    IF v_q.target_grade IN ('SEED', 'RISING') AND p_fee_max > 0 THEN
      UPDATE public.explorer_huddle_prices
      SET
        floor_paise = LEAST(floor_paise, p_fee_max),
        usual_price_paise = LEAST(usual_price_paise, p_fee_max),
        updated_at = p_now
      WHERE explorer_id = v_q.explorer_id
        AND (usual_price_paise > p_fee_max OR floor_paise > p_fee_max);
    END IF;

    -- Item 24: close unpaid negotiating Huddle offers that are now above p_fee_max (agreed+ Huddles stay intact)
    FOR v_rec IN
      SELECT dr.id, dr.founder_id, dr.explorer_id,
        COALESCE(
          (SELECT o.price_paise FROM public.huddle_offers o WHERE o.huddle_id = dr.id AND o.status = 'OPEN' ORDER BY o.round DESC LIMIT 1),
          dr.fee_paise
        ) AS active_price_paise
      FROM public.direct_requests dr
      WHERE dr.kind = 'HUDDLE'
        AND dr.explorer_id = v_q.explorer_id
        AND dr.state = 'NEGOTIATING'
        AND COALESCE(
          (SELECT o.price_paise FROM public.huddle_offers o WHERE o.huddle_id = dr.id AND o.status = 'OPEN' ORDER BY o.round DESC LIMIT 1),
          dr.fee_paise
        ) > p_fee_max
      FOR UPDATE
    LOOP
      UPDATE public.huddle_offers
      SET status = 'EXPIRED'
      WHERE huddle_id = v_rec.id AND status = 'OPEN';

      UPDATE public.direct_requests
      SET state = 'CANCELLED',
          reject_reason = 'CLOSED_ON_DEMOTION_PRICE_LIMIT',
          version = version + 1
      WHERE id = v_rec.id;

      INSERT INTO public.huddle_events (huddle_id, from_state, to_state, actor, meta)
      VALUES (
        v_rec.id,
        'NEGOTIATING',
        'CANCELLED',
        'SYSTEM',
        jsonb_build_object('reason', 'DEMOTION_PRICE_CAP', 'newMaxPricePaise', p_fee_max, 'offerPricePaise', v_rec.active_price_paise)
      );

      v_closed := v_closed || jsonb_build_array(
        jsonb_build_object(
          'huddleId', v_rec.id,
          'founderId', v_rec.founder_id,
          'explorerId', v_rec.explorer_id,
          'pricePaise', v_rec.active_price_paise
        )
      );
    END LOOP;

    INSERT INTO public.explorer_grade_state (
      explorer_id,
      warning_started_at,
      day1_warned_at,
      day7_warned_at,
      day14_queued_at,
      paid_blocked,
      email_retry_needed,
      last_email_error,
      last_demoted_at,
      demoted_from_grade,
      updated_at
    ) VALUES (
      v_q.explorer_id,
      NULL, NULL, NULL, NULL,
      false, false, NULL,
      p_now,
      v_q.current_grade,
      p_now
    )
    ON CONFLICT (explorer_id) DO UPDATE SET
      warning_started_at = NULL,
      day1_warned_at = NULL,
      day7_warned_at = NULL,
      day14_queued_at = NULL,
      paid_blocked = false,
      email_retry_needed = false,
      last_email_error = NULL,
      last_demoted_at = EXCLUDED.last_demoted_at,
      demoted_from_grade = EXCLUDED.demoted_from_grade,
      updated_at = EXCLUDED.updated_at;
  END IF;

  UPDATE public.grade_review_queue
  SET
    status = 'APPROVED',
    decided_by = p_admin_id,
    decided_at = p_now,
    decision_reason = p_reason
  WHERE id = p_queue_id;

  RETURN jsonb_build_object(
    'success', true,
    'queueId', v_q.id,
    'explorerId', v_q.explorer_id,
    'previousGrade', v_q.current_grade,
    'newGrade', v_q.target_grade,
    'reviewType', v_q.review_type,
    'closedHuddles', v_closed
  );
END;
$$;

-- 7. Item 26: Single-transaction abuse case enforcement RPC
CREATE OR REPLACE FUNCTION public.apply_abuse_case_tx(
  p_case_id UUID,
  p_admin_id TEXT,
  p_note TEXT,
  p_now TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_case public.abuse_cases%ROWTYPE;
  v_exp public.explorer_profiles%ROWTYPE;
  v_has_exp BOOLEAN := false;
  v_closed JSONB := '[]'::jsonb;
  v_refundable_ids UUID[] := '{}';
  v_rec RECORD;
BEGIN
  SELECT * INTO v_case
  FROM public.abuse_cases
  WHERE id = p_case_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ABUSE_CASE_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_case.status <> 'OPEN' THEN
    RAISE EXCEPTION 'ALREADY_DECIDED: abuse case status is %', v_case.status USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_exp
  FROM public.explorer_profiles
  WHERE user_id = v_case.user_id
  FOR UPDATE;

  IF FOUND THEN
    v_has_exp := true;
    UPDATE public.abuse_cases
    SET
      explorer_id = v_exp.id,
      prior_grade = v_exp.pioneer_grade,
      prior_paid_enabled = v_exp.paid_huddles_enabled,
      prior_fee_min_paise = v_exp.fee_min_paise,
      prior_fee_max_paise = v_exp.fee_max_paise
    WHERE id = p_case_id;
  END IF;

  IF v_case.subject_role = 'FOUNDER' AND v_case.step >= 2 THEN
    UPDATE public.founder_trust
    SET status = 'REVOKED',
        reason = COALESCE(p_note, 'Revoked via abuse case'),
        updated_at = p_now
    WHERE founder_id = v_case.user_id;
  END IF;

  IF v_has_exp THEN
    IF v_case.step = 1 THEN
      INSERT INTO public.explorer_grade_state (explorer_id, max_abuse_step, updated_at)
      VALUES (v_exp.id, 1, p_now)
      ON CONFLICT (explorer_id) DO UPDATE
      SET max_abuse_step = GREATEST(explorer_grade_state.max_abuse_step, 1),
          updated_at = p_now;

    ELSIF v_case.step = 2 THEN
      UPDATE public.explorer_profiles
      SET pioneer_grade = 'NEW',
          fee_min_paise = 0,
          fee_max_paise = 0,
          paid_huddles_enabled = false
      WHERE id = v_exp.id;

      INSERT INTO public.pioneer_grade_history (
        explorer_id, from_grade, to_grade, reason, admin_user_id, pioneer_points_at_change
      ) VALUES (
        v_exp.id,
        v_exp.pioneer_grade,
        'NEW',
        'ABUSE_STEP_2_' || v_case.type || ': ' || COALESCE(p_note, 'Step 2 penalty (90d paid pause)'),
        p_admin_id,
        COALESCE(v_exp.pioneer_points, 0)
      );

      INSERT INTO public.explorer_grade_state (
        explorer_id, penalty_paid_paused_until, max_abuse_step, updated_at
      ) VALUES (
        v_exp.id,
        p_now + interval '90 days',
        2,
        p_now
      )
      ON CONFLICT (explorer_id) DO UPDATE
      SET penalty_paid_paused_until = GREATEST(
            COALESCE(explorer_grade_state.penalty_paid_paused_until, p_now),
            p_now + interval '90 days'
          ),
          max_abuse_step = GREATEST(explorer_grade_state.max_abuse_step, 2),
          updated_at = p_now;

      -- Close unpaid negotiating paid offers
      FOR v_rec IN
        SELECT dr.id, dr.founder_id, dr.explorer_id
        FROM public.direct_requests dr
        WHERE dr.kind = 'HUDDLE' AND dr.explorer_id = v_exp.id AND dr.state = 'NEGOTIATING' AND dr.is_free = false
        FOR UPDATE
      LOOP
        UPDATE public.huddle_offers SET status = 'EXPIRED' WHERE huddle_id = v_rec.id AND status = 'OPEN';
        UPDATE public.direct_requests SET state = 'CANCELLED', reject_reason = 'CLOSED_ON_ABUSE_STEP2', version = version + 1 WHERE id = v_rec.id;
        INSERT INTO public.huddle_events (huddle_id, from_state, to_state, actor, meta)
        VALUES (v_rec.id, 'NEGOTIATING', 'CANCELLED', 'SYSTEM', jsonb_build_object('caseId', p_case_id, 'step', 2));
        v_closed := v_closed || jsonb_build_array(v_rec.id);
      END LOOP;

    ELSIF v_case.step = 3 THEN
      UPDATE public.explorer_profiles
      SET pioneer_grade = 'SUSPENDED',
          is_banned = true,
          banned_at = p_now,
          fee_min_paise = 0,
          fee_max_paise = 0,
          paid_huddles_enabled = false
      WHERE id = v_exp.id;

      INSERT INTO public.pioneer_grade_history (
        explorer_id, from_grade, to_grade, reason, admin_user_id, pioneer_points_at_change
      ) VALUES (
        v_exp.id,
        v_exp.pioneer_grade,
        'SUSPENDED',
        'ABUSE_STEP_3_BAN_' || v_case.type || ': ' || COALESCE(p_note, 'Permanent ban'),
        p_admin_id,
        COALESCE(v_exp.pioneer_points, 0)
      );

      INSERT INTO public.explorer_grade_state (explorer_id, max_abuse_step, updated_at)
      VALUES (v_exp.id, 3, p_now)
      ON CONFLICT (explorer_id) DO UPDATE
      SET max_abuse_step = 3,
          updated_at = p_now;

      -- Close negotiating offers involving this Explorer
      FOR v_rec IN
        SELECT dr.id
        FROM public.direct_requests dr
        WHERE dr.kind = 'HUDDLE' AND dr.explorer_id = v_exp.id AND dr.state = 'NEGOTIATING'
        FOR UPDATE
      LOOP
        UPDATE public.huddle_offers SET status = 'EXPIRED' WHERE huddle_id = v_rec.id AND status = 'OPEN';
        UPDATE public.direct_requests SET state = 'CANCELLED', reject_reason = 'USER_BANNED', version = version + 1 WHERE id = v_rec.id;
        INSERT INTO public.huddle_events (huddle_id, from_state, to_state, actor, meta)
        VALUES (v_rec.id, 'NEGOTIATING', 'CANCELLED', 'SYSTEM', jsonb_build_object('caseId', p_case_id, 'step', 3));
      END LOOP;

      -- Collect paid Huddles that have not happened (SCHEDULED) to refund to founder; hold completed ONLY if PAYMENT_FRAUD
      SELECT ARRAY(
        SELECT id FROM public.direct_requests
        WHERE kind = 'HUDDLE' AND explorer_id = v_exp.id AND is_free = false AND state = 'SCHEDULED'
      ) INTO v_refundable_ids;

      IF v_case.type = 'PAYMENT_FRAUD' THEN
        UPDATE public.direct_requests
        SET split_status = 'FRAUD_HOLD'
        WHERE kind = 'HUDDLE'
          AND explorer_id = v_exp.id
          AND state = 'COMPLETED'
          AND split_status IS DISTINCT FROM 'RELEASED'
          AND (array_length(v_case.removed_huddle_ids, 1) IS NULL OR id = ANY(v_case.removed_huddle_ids));
      END IF;
    END IF;
  END IF;

  UPDATE public.abuse_cases
  SET
    status = 'APPLIED',
    outcome = CASE
      WHEN v_case.step = 1 THEN 'WARNED'
      WHEN v_case.step = 2 THEN 'DEMOTED_90D_PAUSE'
      ELSE 'BANNED'
    END,
    decided_by = p_admin_id,
    decided_at = p_now,
    decision_note = p_note,
    appeal_deadline = p_now + interval '14 days'
  WHERE id = p_case_id;

  RETURN jsonb_build_object(
    'success', true,
    'caseId', p_case_id,
    'step', v_case.step,
    'explorerId', v_exp.id,
    'refundableHuddleIds', to_jsonb(v_refundable_ids),
    'closedHuddleIds', v_closed
  );
END;
$$;

-- 8. Item 27: Single-transaction appeal reversal RPC
CREATE OR REPLACE FUNCTION public.reverse_abuse_case_tx(
  p_case_id UUID,
  p_admin_id TEXT,
  p_note TEXT,
  p_now TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_case public.abuse_cases%ROWTYPE;
  v_exp public.explorer_profiles%ROWTYPE;
  v_has_newer_ban BOOLEAN := false;
  v_has_newer_step2 BOOLEAN := false;
BEGIN
  SELECT * INTO v_case
  FROM public.abuse_cases
  WHERE id = p_case_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ABUSE_CASE_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_case.status NOT IN ('APPLIED', 'APPEALED', 'UPHELD') THEN
    RAISE EXCEPTION 'ALREADY_DECIDED: cannot reverse case in status %', v_case.status USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.abuse_cases
  SET
    status = 'REVERSED',
    outcome = 'REVERSED',
    appeal_decided_by = p_admin_id,
    appeal_decided_at = p_now,
    appeal_decision_note = p_note
  WHERE id = p_case_id;

  SELECT EXISTS (
    SELECT 1 FROM public.abuse_cases
    WHERE user_id = v_case.user_id AND id <> p_case_id AND step = 3 AND status IN ('APPLIED', 'APPEALED', 'UPHELD')
  ) INTO v_has_newer_ban;

  SELECT EXISTS (
    SELECT 1 FROM public.abuse_cases
    WHERE user_id = v_case.user_id AND id <> p_case_id AND step >= 2 AND status IN ('APPLIED', 'APPEALED', 'UPHELD')
  ) INTO v_has_newer_step2;

  IF v_case.step = 3 AND NOT v_has_newer_ban THEN
    DELETE FROM public.banned_identifier_hashes WHERE abuse_case_id = p_case_id;
  END IF;

  IF v_case.explorer_id IS NOT NULL THEN
    SELECT * INTO v_exp FROM public.explorer_profiles WHERE id = v_case.explorer_id FOR UPDATE;
    IF FOUND THEN
      IF NOT v_has_newer_ban AND NOT v_has_newer_step2 AND v_case.step >= 2 THEN
        UPDATE public.explorer_profiles
        SET
          pioneer_grade = COALESCE(v_case.prior_grade, 'NEW'),
          fee_min_paise = COALESCE(v_case.prior_fee_min_paise, 0),
          fee_max_paise = COALESCE(v_case.prior_fee_max_paise, 0),
          paid_huddles_enabled = COALESCE(v_case.prior_paid_enabled, false),
          is_banned = false,
          banned_at = NULL
        WHERE id = v_exp.id;

        UPDATE public.explorer_grade_state
        SET penalty_paid_paused_until = NULL,
            updated_at = p_now
        WHERE explorer_id = v_exp.id;

        INSERT INTO public.pioneer_grade_history (
          explorer_id, from_grade, to_grade, reason, admin_user_id, pioneer_points_at_change
        ) VALUES (
          v_exp.id,
          v_exp.pioneer_grade,
          COALESCE(v_case.prior_grade, 'NEW'),
          'APPEAL_REVERSED: ' || COALESCE(p_note, 'Decision reversed'),
          p_admin_id,
          COALESCE(v_exp.pioneer_points, 0)
        );
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'caseId', p_case_id,
    'restoredGrade', CASE WHEN NOT v_has_newer_ban AND NOT v_has_newer_step2 THEN COALESCE(v_case.prior_grade, 'NEW') ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_grade_review_tx(UUID, TEXT, TEXT, TIMESTAMPTZ, BIGINT, BIGINT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_grade_review_tx(UUID, TEXT, TEXT, TIMESTAMPTZ, BIGINT, BIGINT, TEXT) TO service_role;
REVOKE ALL ON FUNCTION public.apply_abuse_case_tx(UUID, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_abuse_case_tx(UUID, TEXT, TEXT, TIMESTAMPTZ) TO service_role;
REVOKE ALL ON FUNCTION public.reverse_abuse_case_tx(UUID, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_abuse_case_tx(UUID, TEXT, TEXT, TIMESTAMPTZ) TO service_role;

COMMIT;

