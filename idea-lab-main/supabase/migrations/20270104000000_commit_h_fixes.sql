-- Commit H fixes (H1, H3, H7, H10)
-- Idempotent migration; never modifies earlier migrations.

BEGIN;

-- ── H1 & H3: Explicit draft/published visibility + reopen timer-LOCKED projects ─────────────
ALTER TABLE public.projects
  ALTER COLUMN status SET DEFAULT 'draft';

DO $$
DECLARE
  v_reopened_locked_count INT := 0;
  v_published_count INT := 0;
  v_draft_count INT := 0;
BEGIN
  SELECT COUNT(*) INTO v_reopened_locked_count
  FROM public.projects p
  WHERE COALESCE(p.deleted, false) = false
    AND UPPER(COALESCE(p.status, '')) = 'LOCKED';

  -- Non-deleted projects with an active promotion OR a non-empty pitch video become 'published'.
  -- Existing explicitly published projects stay 'published'; everything else becomes 'draft'.
  UPDATE public.projects p
  SET status = CASE
    WHEN (
      LOWER(COALESCE(p.status, '')) = 'published'
      OR EXISTS (
        SELECT 1
        FROM public.blogs b
        JOIN public.blog_promotions bp ON bp.blog_id = b.id
        WHERE b.project_id = p.id
          AND UPPER(COALESCE(bp.status, '')) = 'ACTIVE'
      )
      OR COALESCE(NULLIF(TRIM(p.elevator_pitch_url), ''), '') <> ''
      OR EXISTS (
        SELECT 1
        FROM public.spotlights sp
        WHERE sp.project_id = p.id
          AND COALESCE(NULLIF(TRIM(sp.elevator_pitch_video_url), ''), '') <> ''
      )
    ) THEN 'published'
    ELSE 'draft'
  END
  WHERE COALESCE(p.deleted, false) = false;

  SELECT COUNT(*) INTO v_published_count
  FROM public.projects
  WHERE COALESCE(deleted, false) = false AND status = 'published';

  SELECT COUNT(*) INTO v_draft_count
  FROM public.projects
  WHERE COALESCE(deleted, false) = false AND status = 'draft';

  RAISE NOTICE 'Commit H backfill: published=%, draft=%, reopened_locked=%',
    v_published_count, v_draft_count, v_reopened_locked_count;
END $$;

-- ── H7: Private founder accept message + single https:// link on audience_members ────────────
ALTER TABLE public.audience_members
  ADD COLUMN IF NOT EXISTS access_message VARCHAR(500),
  ADD COLUMN IF NOT EXISTS access_link TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'audience_members_access_link_https_chk'
      AND conrelid = 'public.audience_members'::regclass
  ) THEN
    ALTER TABLE public.audience_members
      ADD CONSTRAINT audience_members_access_link_https_chk
      CHECK (access_link IS NULL OR access_link ~ '^https://');
  END IF;
END $$;

-- ── H10: Fix Step 2 + Step 3 ban-only reversal AND founder 2-case oldest-first reversal ───────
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
AS $function$
DECLARE
  v_case public.abuse_cases%ROWTYPE;
  v_exp public.explorer_profiles%ROWTYPE;
  v_has_newer_ban BOOLEAN := false;
  v_has_newer_step2 BOOLEAN := false;
  v_has_other_founder_case BOOLEAN := false;
  v_active_max_step INT := 0;
  v_root public.abuse_cases%ROWTYPE;
  v_prev public.abuse_cases%ROWTYPE;
  v_ft_root public.abuse_cases%ROWTYPE;
  v_ft_prev public.abuse_cases%ROWTYPE;
  v_ban_target_grade TEXT;
  v_hid UUID;
  v_prev_split TEXT;
  v_other_fraud_hold BOOLEAN := false;
  v_price_elem JSONB;
  v_restored_grade TEXT := NULL;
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

  -- H10b + F3: Restore founder_trust unless another active founder case applies,
  -- walking backwards across overlapping REVERSED founder cases so oldest-first order works identically.
  IF v_case.subject_role = 'FOUNDER' AND v_case.step >= 2 THEN
    SELECT EXISTS (
      SELECT 1 FROM public.abuse_cases
      WHERE user_id = v_case.user_id
        AND id <> p_case_id
        AND subject_role = 'FOUNDER'
        AND step >= 2
        AND status IN ('APPLIED', 'APPEALED', 'UPHELD')
    ) INTO v_has_other_founder_case;

    IF NOT v_has_other_founder_case THEN
      v_ft_root := v_case;
      LOOP
        SELECT * INTO v_ft_prev
        FROM public.abuse_cases c0
        WHERE c0.user_id = v_case.user_id
          AND c0.id <> v_ft_root.id
          AND c0.subject_role = 'FOUNDER'
          AND c0.step >= 2
          AND c0.status = 'REVERSED'
          AND c0.prior_founder_trust_status IS NOT NULL
          AND c0.decided_at < v_ft_root.decided_at
          AND (c0.appeal_decided_at IS NULL OR c0.appeal_decided_at > v_ft_root.decided_at)
        ORDER BY c0.decided_at DESC
        LIMIT 1;
        EXIT WHEN NOT FOUND;
        v_ft_root := v_ft_prev;
      END LOOP;

      IF v_ft_root.prior_founder_trust_status IS NOT NULL THEN
        UPDATE public.founder_trust
        SET status = v_ft_root.prior_founder_trust_status,
            reason = v_ft_root.prior_founder_trust_reason,
            updated_at = p_now
        WHERE founder_id = v_case.user_id;
      END IF;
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

      -- Case 1: No remaining active bans AND no remaining active >=step-2 penalties -> full restore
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

        v_restored_grade := COALESCE(v_root.prior_grade, 'NEW');

        UPDATE public.explorer_profiles
        SET
          pioneer_grade = v_restored_grade,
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
          v_restored_grade,
          'APPEAL_REVERSED: ' || COALESCE(p_note, 'Decision reversed'),
          p_admin_id,
          COALESCE(v_exp.pioneer_points, 0)
        );

      -- H10a: Only the Step 3 ban is reversed while a Step 2 case stays active:
      -- Unban the Explorer and return them to pre-ban state, keeping Step 2 pause + original end date intact.
      ELSIF v_case.step = 3 AND NOT v_has_newer_ban AND v_has_newer_step2 THEN
        v_root := v_case;
        LOOP
          SELECT * INTO v_prev
          FROM public.abuse_cases c0
          WHERE c0.user_id = v_case.user_id
            AND c0.id <> v_root.id
            AND c0.step = 3
            AND c0.status = 'REVERSED'
            AND c0.prior_grade IS NOT NULL
            AND c0.decided_at < v_root.decided_at
            AND (c0.appeal_decided_at IS NULL OR c0.appeal_decided_at > v_root.decided_at)
          ORDER BY c0.decided_at DESC
          LIMIT 1;
          EXIT WHEN NOT FOUND;
          v_root := v_prev;
        END LOOP;

        v_ban_target_grade := CASE
          WHEN COALESCE(v_root.prior_grade, 'NEW') IN ('SUSPENDED', 'DELETED') THEN 'NEW'
          ELSE COALESCE(v_root.prior_grade, 'NEW')
        END;
        v_restored_grade := v_ban_target_grade;

        UPDATE public.explorer_profiles
        SET
          pioneer_grade = v_ban_target_grade,
          fee_min_paise = COALESCE(v_root.prior_fee_min_paise, 0),
          fee_max_paise = COALESCE(v_root.prior_fee_max_paise, 0),
          paid_huddles_enabled = false,
          is_banned = false,
          banned_at = NULL
        WHERE id = v_exp.id;

        INSERT INTO public.pioneer_grade_history (
          explorer_id, from_grade, to_grade, reason, admin_user_id, pioneer_points_at_change
        ) VALUES (
          v_exp.id,
          v_exp.pioneer_grade,
          v_ban_target_grade,
          'APPEAL_REVERSED_BAN_ONLY: ' || COALESCE(p_note, 'Ban reversed; earlier Step 2 penalty remains active'),
          p_admin_id,
          COALESCE(v_exp.pioneer_points, 0)
        );
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'caseId', p_case_id,
    'restoredGrade', v_restored_grade
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.reverse_abuse_case_tx(UUID, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_abuse_case_tx(UUID, TEXT, TEXT, TIMESTAMPTZ) TO service_role;

COMMIT;
