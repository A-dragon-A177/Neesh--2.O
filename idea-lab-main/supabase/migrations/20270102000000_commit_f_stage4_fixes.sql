-- Commit F: Stage 4 Fixes (F1-F7)
-- F1: Scoped FRAUD_HOLD & release to earlier split_status unless another active case holds it
-- F2: Penalty step calculated strictly from active (non-reversed) cases
-- F3: Reverse founder case restores founder_trust unless another active case applies
-- F4: Multi-case reversal in any order restores pre-first grade, prices & paid setting
-- F5: Ban closes unpaid AGREED Huddles, notifies other user, refunds upcoming paid Huddles for founder bans too
-- F6: Save ban hashes inside ban tx + durable pending_refunds table for retry job & admin alerts
-- F7: Fixed search_path on all SECURITY DEFINER functions in public schema

BEGIN;

-- 1. Columns on abuse_cases for reversible state snapshots & widen pioneer_grade_history.reason
ALTER TABLE public.pioneer_grade_history
  ALTER COLUMN reason TYPE TEXT;

ALTER TABLE public.abuse_cases
  ADD COLUMN IF NOT EXISTS prior_split_statuses JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS prior_founder_trust_status VARCHAR(16),
  ADD COLUMN IF NOT EXISTS prior_founder_trust_reason TEXT,
  ADD COLUMN IF NOT EXISTS prior_prices JSONB;

-- 2. Durable pending_refunds queue (RLS + backend-only)
CREATE TABLE IF NOT EXISTS public.pending_refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  huddle_id UUID NOT NULL REFERENCES public.direct_requests(id) ON DELETE CASCADE UNIQUE,
  actor TEXT NOT NULL DEFAULT 'SYSTEM',
  reason TEXT,
  status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED')),
  attempts INT NOT NULL DEFAULT 0,
  last_error TEXT,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pending_refunds_status_retry
  ON public.pending_refunds (status, next_retry_at);

ALTER TABLE public.pending_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pending_refunds FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pending_refunds FROM PUBLIC, anon, authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.pending_refunds FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.pending_refunds TO service_role;

-- 3. Replace apply_abuse_case_tx with optional p_ban_hashes inside tx & full F1/F2/F3/F4/F5/F6 support
DROP FUNCTION IF EXISTS public.apply_abuse_case_tx(UUID, TEXT, TEXT, TIMESTAMPTZ);

CREATE OR REPLACE FUNCTION public.apply_abuse_case_tx(
  p_case_id UUID,
  p_admin_id TEXT,
  p_note TEXT,
  p_now TIMESTAMPTZ,
  p_ban_hashes JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_case public.abuse_cases%ROWTYPE;
  v_exp public.explorer_profiles%ROWTYPE;
  v_has_exp BOOLEAN := false;
  v_ft RECORD;
  v_prior_prices JSONB := '[]'::jsonb;
  v_prior_splits JSONB := '{}'::jsonb;
  v_closed JSONB := '[]'::jsonb;
  v_closed_agreed JSONB := '[]'::jsonb;
  v_refundable_ids UUID[] := '{}';
  v_rec RECORD;
  v_hash_item JSONB;
  v_hid UUID;
  v_active_max_step INT := 0;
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
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'duration_minutes', duration_minutes,
          'usual_price_paise', usual_price_paise,
          'floor_paise', floor_paise
        )
      ),
      '[]'::jsonb
    )
    INTO v_prior_prices
    FROM public.explorer_huddle_prices
    WHERE explorer_id = v_exp.id;

    UPDATE public.abuse_cases
    SET
      explorer_id = v_exp.id,
      prior_grade = v_exp.pioneer_grade,
      prior_paid_enabled = v_exp.paid_huddles_enabled,
      prior_fee_min_paise = v_exp.fee_min_paise,
      prior_fee_max_paise = v_exp.fee_max_paise,
      prior_prices = v_prior_prices
    WHERE id = p_case_id;
  END IF;

  -- F3: Capture prior founder_trust state before revoking
  IF v_case.subject_role = 'FOUNDER' AND v_case.step >= 2 THEN
    SELECT status, reason INTO v_ft
    FROM public.founder_trust
    WHERE founder_id = v_case.user_id
    FOR UPDATE;

    IF FOUND THEN
      UPDATE public.abuse_cases
      SET prior_founder_trust_status = v_ft.status,
          prior_founder_trust_reason = v_ft.reason
      WHERE id = p_case_id;

      UPDATE public.founder_trust
      SET status = 'REVOKED',
          reason = COALESCE(p_note, 'Revoked via abuse case'),
          updated_at = p_now
      WHERE founder_id = v_case.user_id;
    END IF;
  END IF;

  IF v_has_exp THEN
    IF v_case.step = 2 THEN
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
        GREATEST(2, v_case.step),
        p_now
      )
      ON CONFLICT (explorer_id) DO UPDATE
      SET penalty_paid_paused_until = GREATEST(
            COALESCE(explorer_grade_state.penalty_paid_paused_until, p_now),
            p_now + interval '90 days'
          ),
          max_abuse_step = GREATEST(explorer_grade_state.max_abuse_step, 2),
          updated_at = p_now;

      -- Close unpaid negotiating paid offers for this Explorer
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
    END IF;
  END IF;

  IF v_case.step = 3 THEN
    -- F5: Close NEGOTIATING and unpaid AGREED Huddles involving banned user (founder OR explorer)
    FOR v_rec IN
      SELECT dr.id, dr.state, dr.founder_id, dr.explorer_id, ep.user_id AS explorer_user_id
      FROM public.direct_requests dr
      LEFT JOIN public.explorer_profiles ep ON ep.id = dr.explorer_id
      WHERE dr.kind = 'HUDDLE'
        AND (
          dr.founder_id = v_case.user_id
          OR (v_has_exp AND dr.explorer_id = v_exp.id)
        )
        AND (
          dr.state = 'NEGOTIATING'
          OR (dr.state = 'AGREED' AND dr.paid_at IS NULL)
        )
      FOR UPDATE OF dr
    LOOP
      UPDATE public.huddle_offers SET status = 'EXPIRED' WHERE huddle_id = v_rec.id AND status = 'OPEN';
      UPDATE public.direct_requests
      SET state = 'CANCELLED', reject_reason = 'USER_BANNED', version = version + 1
      WHERE id = v_rec.id;
      INSERT INTO public.huddle_events (huddle_id, from_state, to_state, actor, meta)
      VALUES (v_rec.id, v_rec.state, 'CANCELLED', 'SYSTEM', jsonb_build_object('caseId', p_case_id, 'step', 3, 'reason', 'USER_BANNED'));

      IF v_rec.state = 'AGREED' THEN
        v_closed_agreed := v_closed_agreed || jsonb_build_array(
          jsonb_build_object(
            'huddleId', v_rec.id,
            'founderId', v_rec.founder_id,
            'explorerId', v_rec.explorer_id,
            'otherUserId', CASE WHEN v_rec.founder_id = v_case.user_id THEN v_rec.explorer_user_id ELSE v_rec.founder_id END
          )
        );
      END IF;
    END LOOP;

    -- F5 + F6: Queue refunds for upcoming paid SCHEDULED Huddles whether EXPLORER or FOUNDER is banned
    FOR v_rec IN
      SELECT dr.id
      FROM public.direct_requests dr
      WHERE dr.kind = 'HUDDLE'
        AND dr.is_free = false
        AND dr.state = 'SCHEDULED'
        AND (
          dr.founder_id = v_case.user_id
          OR (v_has_exp AND dr.explorer_id = v_exp.id)
        )
      FOR UPDATE
    LOOP
      v_refundable_ids := array_append(v_refundable_ids, v_rec.id);
      INSERT INTO public.pending_refunds (huddle_id, actor, reason, status, next_retry_at, updated_at)
      VALUES (v_rec.id, 'SYSTEM', 'USER_BANNED_REFUND', 'PENDING', p_now, p_now)
      ON CONFLICT (huddle_id) DO UPDATE
      SET status = CASE WHEN pending_refunds.status = 'SUCCEEDED' THEN 'SUCCEEDED' ELSE 'PENDING' END,
          next_retry_at = p_now,
          updated_at = p_now;
    END LOOP;

    -- F1: PAYMENT_FRAUD holds ONLY Huddles explicitly listed in removed_huddle_ids (never all by default!)
    IF v_case.type = 'PAYMENT_FRAUD' AND COALESCE(array_length(v_case.removed_huddle_ids, 1), 0) > 0 THEN
      FOR v_rec IN
        SELECT dr.id, dr.split_status
        FROM public.direct_requests dr
        WHERE dr.kind = 'HUDDLE'
          AND dr.state = 'COMPLETED'
          AND dr.split_status IS DISTINCT FROM 'RELEASED'
          AND dr.id = ANY(v_case.removed_huddle_ids)
          AND (dr.founder_id = v_case.user_id OR (v_has_exp AND dr.explorer_id = v_exp.id))
        FOR UPDATE
      LOOP
        v_prior_splits := v_prior_splits || jsonb_build_object(
          v_rec.id::text,
          COALESCE(
            CASE WHEN v_rec.split_status IS DISTINCT FROM 'FRAUD_HOLD' THEN COALESCE(v_rec.split_status, '__NULL__') END,
            (
              SELECT c0.prior_split_statuses->>(v_rec.id::text)
              FROM public.abuse_cases c0
              WHERE c0.type = 'PAYMENT_FRAUD'
                AND c0.prior_split_statuses ? (v_rec.id::text)
                AND (c0.prior_split_statuses->>(v_rec.id::text)) IS DISTINCT FROM 'FRAUD_HOLD'
              ORDER BY c0.decided_at ASC NULLS LAST
              LIMIT 1
            ),
            '__NULL__'
          )
        );
        UPDATE public.direct_requests
        SET split_status = 'FRAUD_HOLD'
        WHERE id = v_rec.id;
      END LOOP;
    END IF;

    -- F6: Persist ban identifier hashes INSIDE the ban transaction
    IF p_ban_hashes IS NOT NULL AND jsonb_typeof(p_ban_hashes) = 'array' THEN
      FOR v_hash_item IN SELECT * FROM jsonb_array_elements(p_ban_hashes)
      LOOP
        INSERT INTO public.banned_identifier_hashes (source_user_id, abuse_case_id, id_type, id_hash)
        VALUES (
          v_case.user_id,
          p_case_id,
          v_hash_item->>'idType',
          v_hash_item->>'idHash'
        )
        ON CONFLICT (id_type, id_hash, source_user_id) DO NOTHING;
      END LOOP;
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
    appeal_deadline = p_now + interval '14 days',
    prior_split_statuses = CASE WHEN v_prior_splits <> '{}'::jsonb THEN v_prior_splits ELSE prior_split_statuses END
  WHERE id = p_case_id;

  IF v_has_exp THEN
    SELECT COALESCE(MAX(step), 0) INTO v_active_max_step
    FROM public.abuse_cases
    WHERE user_id = v_case.user_id AND status IN ('APPLIED', 'APPEALED', 'UPHELD');

    INSERT INTO public.explorer_grade_state (explorer_id, max_abuse_step, updated_at)
    VALUES (v_exp.id, v_active_max_step, p_now)
    ON CONFLICT (explorer_id) DO UPDATE
    SET max_abuse_step = v_active_max_step,
        updated_at = p_now;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'caseId', p_case_id,
    'step', v_case.step,
    'explorerId', v_exp.id,
    'refundableHuddleIds', to_jsonb(v_refundable_ids),
    'closedHuddleIds', v_closed,
    'closedAgreedHuddles', v_closed_agreed
  );
END;
$$;

-- 4. Replace reverse_abuse_case_tx with F1, F2, F3, F4 correctness
CREATE OR REPLACE FUNCTION public.reverse_abuse_case_tx(
  p_case_id UUID,
  p_admin_id TEXT,
  p_note TEXT,
  p_now TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_case public.abuse_cases%ROWTYPE;
  v_exp public.explorer_profiles%ROWTYPE;
  v_has_newer_ban BOOLEAN := false;
  v_has_newer_step2 BOOLEAN := false;
  v_has_other_founder_case BOOLEAN := false;
  v_active_max_step INT := 0;
  v_root public.abuse_cases%ROWTYPE;
  v_prev public.abuse_cases%ROWTYPE;
  v_hid UUID;
  v_prev_split TEXT;
  v_other_fraud_hold BOOLEAN := false;
  v_price_elem JSONB;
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

  -- F1: Release FRAUD_HOLD back to earlier split_status unless another active fraud case also holds that Huddle
  IF v_case.type = 'PAYMENT_FRAUD' AND COALESCE(array_length(v_case.removed_huddle_ids, 1), 0) > 0 THEN
    FOREACH v_hid IN ARRAY v_case.removed_huddle_ids
    LOOP
      SELECT EXISTS (
        SELECT 1 FROM public.abuse_cases
        WHERE id <> p_case_id
          AND type = 'PAYMENT_FRAUD'
          AND status IN ('APPLIED', 'APPEALED', 'UPHELD')
          AND v_hid = ANY(removed_huddle_ids)
      ) INTO v_other_fraud_hold;

      IF NOT v_other_fraud_hold THEN
        v_prev_split := COALESCE(
          CASE WHEN (v_case.prior_split_statuses->>(v_hid::text)) IS DISTINCT FROM 'FRAUD_HOLD'
            THEN v_case.prior_split_statuses->>(v_hid::text) END,
          (
            SELECT c0.prior_split_statuses->>(v_hid::text)
            FROM public.abuse_cases c0
            WHERE c0.type = 'PAYMENT_FRAUD'
              AND c0.prior_split_statuses ? (v_hid::text)
              AND (c0.prior_split_statuses->>(v_hid::text)) IS DISTINCT FROM 'FRAUD_HOLD'
            ORDER BY c0.decided_at ASC NULLS LAST
            LIMIT 1
          )
        );
        UPDATE public.direct_requests
        SET split_status = CASE WHEN v_prev_split = '__NULL__' OR v_prev_split IS NULL THEN NULL ELSE v_prev_split END
        WHERE id = v_hid AND split_status = 'FRAUD_HOLD';
      END IF;
    END LOOP;
  END IF;

  -- F3: Restore founder_trust unless another active founder case applies
  IF v_case.subject_role = 'FOUNDER' AND v_case.step >= 2 AND v_case.prior_founder_trust_status IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.abuse_cases
      WHERE user_id = v_case.user_id
        AND id <> p_case_id
        AND subject_role = 'FOUNDER'
        AND step >= 2
        AND status IN ('APPLIED', 'APPEALED', 'UPHELD')
    ) INTO v_has_other_founder_case;

    IF NOT v_has_other_founder_case THEN
      UPDATE public.founder_trust
      SET status = v_case.prior_founder_trust_status,
          reason = v_case.prior_founder_trust_reason,
          updated_at = p_now
      WHERE founder_id = v_case.user_id;
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.abuse_cases
    WHERE user_id = v_case.user_id AND id <> p_case_id AND step = 3 AND status IN ('APPLIED', 'APPEALED', 'UPHELD')
  ) INTO v_has_newer_ban;

  SELECT EXISTS (
    SELECT 1 FROM public.abuse_cases
    WHERE user_id = v_case.user_id AND id <> p_case_id AND step >= 2 AND status IN ('APPLIED', 'APPEALED', 'UPHELD')
  ) INTO v_has_newer_step2;

  SELECT COALESCE(MAX(step), 0) INTO v_active_max_step
  FROM public.abuse_cases
  WHERE user_id = v_case.user_id AND id <> p_case_id AND status IN ('APPLIED', 'APPEALED', 'UPHELD');

  IF v_case.step = 3 AND NOT v_has_newer_ban THEN
    DELETE FROM public.banned_identifier_hashes WHERE abuse_case_id = p_case_id;
  END IF;

  IF v_case.explorer_id IS NOT NULL THEN
    SELECT * INTO v_exp FROM public.explorer_profiles WHERE id = v_case.explorer_id FOR UPDATE;
    IF FOUND THEN
      -- F2: Keep max_abuse_step reflecting ONLY active cases
      INSERT INTO public.explorer_grade_state (explorer_id, max_abuse_step, updated_at)
      VALUES (v_exp.id, v_active_max_step, p_now)
      ON CONFLICT (explorer_id) DO UPDATE
      SET max_abuse_step = v_active_max_step,
          updated_at = p_now;

      -- F4: Walk backwards across overlapping reversed >=step-2 cases so reversal order doesn't matter
      IF NOT v_has_newer_ban AND NOT v_has_newer_step2 AND v_case.step >= 2 THEN
        v_root := v_case;
        LOOP
          SELECT * INTO v_prev
          FROM public.abuse_cases c0
          WHERE c0.user_id = v_case.user_id
            AND c0.id <> v_root.id
            AND c0.step >= 2
            AND c0.status = 'REVERSED'
            AND c0.prior_grade IS NOT NULL
            AND c0.decided_at < v_root.decided_at
            AND (c0.appeal_decided_at IS NULL OR c0.appeal_decided_at > v_root.decided_at)
          ORDER BY c0.decided_at DESC
          LIMIT 1;
          EXIT WHEN NOT FOUND;
          v_root := v_prev;
        END LOOP;

        UPDATE public.explorer_profiles
        SET
          pioneer_grade = COALESCE(v_root.prior_grade, 'NEW'),
          fee_min_paise = COALESCE(v_root.prior_fee_min_paise, 0),
          fee_max_paise = COALESCE(v_root.prior_fee_max_paise, 0),
          paid_huddles_enabled = COALESCE(v_root.prior_paid_enabled, false),
          is_banned = false,
          banned_at = NULL
        WHERE id = v_exp.id;

        IF v_root.prior_prices IS NOT NULL AND jsonb_typeof(v_root.prior_prices) = 'array' THEN
          DELETE FROM public.explorer_huddle_prices WHERE explorer_id = v_exp.id;
          FOR v_price_elem IN SELECT * FROM jsonb_array_elements(v_root.prior_prices)
          LOOP
            INSERT INTO public.explorer_huddle_prices (explorer_id, duration_minutes, usual_price_paise, floor_paise, updated_at)
            VALUES (
              v_exp.id,
              (v_price_elem->>'duration_minutes')::INT,
              (v_price_elem->>'usual_price_paise')::BIGINT,
              (v_price_elem->>'floor_paise')::BIGINT,
              p_now
            )
            ON CONFLICT (explorer_id, duration_minutes) DO UPDATE
            SET usual_price_paise = EXCLUDED.usual_price_paise,
                floor_paise = EXCLUDED.floor_paise,
                updated_at = EXCLUDED.updated_at;
          END LOOP;
        END IF;

        UPDATE public.explorer_grade_state
        SET penalty_paid_paused_until = NULL,
            updated_at = p_now
        WHERE explorer_id = v_exp.id;

        INSERT INTO public.pioneer_grade_history (
          explorer_id, from_grade, to_grade, reason, admin_user_id, pioneer_points_at_change
        ) VALUES (
          v_exp.id,
          v_exp.pioneer_grade,
          COALESCE(v_root.prior_grade, 'NEW'),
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
    'restoredGrade', CASE WHEN NOT v_has_newer_ban AND NOT v_has_newer_step2 AND v_case.step >= 2 THEN COALESCE(v_root.prior_grade, 'NEW') ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_abuse_case_tx(UUID, TEXT, TEXT, TIMESTAMPTZ, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_abuse_case_tx(UUID, TEXT, TEXT, TIMESTAMPTZ, JSONB) TO service_role;
REVOKE ALL ON FUNCTION public.reverse_abuse_case_tx(UUID, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_abuse_case_tx(UUID, TEXT, TEXT, TIMESTAMPTZ) TO service_role;

-- 5. F7: Fix search_path on EVERY SECURITY DEFINER function in public schema
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid, n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prosecdef = true
  LOOP
    EXECUTE format('ALTER FUNCTION %I.%I(%s) SET search_path = public, pg_temp', r.nspname, r.proname, r.args);
  END LOOP;
END $$;

COMMIT;
