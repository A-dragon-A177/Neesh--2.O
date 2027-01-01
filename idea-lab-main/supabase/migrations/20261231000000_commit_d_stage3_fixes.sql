-- Commit D: Stage 3 Hardening & Fixes (D1, D2, D6, D7)
-- Idempotent migration (never touches old migrations)

BEGIN;

-- D1: Admin login signs adminId = 'admin' (TEXT), not a Supabase auth.users UUID.
-- Convert decided_by / granted_by columns to TEXT across Stage 3 tables.
ALTER TABLE public.grade_review_queue
  DROP CONSTRAINT IF EXISTS grade_review_queue_decided_by_fkey;
ALTER TABLE public.grade_review_queue
  ALTER COLUMN decided_by TYPE TEXT USING decided_by::text;

ALTER TABLE public.senior_lane
  DROP CONSTRAINT IF EXISTS senior_lane_granted_by_fkey;
ALTER TABLE public.senior_lane
  ALTER COLUMN granted_by TYPE TEXT USING granted_by::text;

ALTER TABLE public.rating_threat_reports
  DROP CONSTRAINT IF EXISTS rating_threat_reports_decided_by_fkey;
ALTER TABLE public.rating_threat_reports
  ALTER COLUMN decided_by TYPE TEXT USING decided_by::text;

ALTER TABLE public.pioneer_grade_history
  DROP CONSTRAINT IF EXISTS pioneer_grade_history_admin_user_id_fkey;
ALTER TABLE public.pioneer_grade_history
  ALTER COLUMN admin_user_id TYPE TEXT USING admin_user_id::text;

-- D6: Track warning email delivery failures so daily job retries & alerts AdminDashboard
ALTER TABLE public.explorer_grade_state
  ADD COLUMN IF NOT EXISTS email_retry_needed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_email_error TEXT;

-- D7: Enforce India-time start >= today, <= 2 pauses/year, and zero overlapping pauses atomically in Postgres
CREATE OR REPLACE FUNCTION public.enforce_holiday_pause_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  today_ist DATE;
  year_count INT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('hp:' || NEW.explorer_id::text));

  today_ist := (timezone('Asia/Kolkata', NOW()))::date;
  IF NEW.start_day < today_ist THEN
    RAISE EXCEPTION 'HOLIDAY_PAUSE_PAST_DATE: holiday pause must start today or later (IST)'
      USING ERRCODE = 'P0001';
  END IF;

  IF NEW.end_day < NEW.start_day THEN
    RAISE EXCEPTION 'HOLIDAY_PAUSE_INVALID_RANGE: end_day before start_day'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT COUNT(*) INTO year_count
  FROM public.explorer_holiday_pauses
  WHERE explorer_id = NEW.explorer_id
    AND year = NEW.year
    AND id <> NEW.id;

  IF year_count >= 2 THEN
    RAISE EXCEPTION 'HOLIDAY_PAUSE_YEAR_LIMIT: maximum 2 holiday pauses per year allowed'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.explorer_holiday_pauses
    WHERE explorer_id = NEW.explorer_id
      AND id <> NEW.id
      AND NOT (NEW.end_day < start_day OR NEW.start_day > end_day)
  ) THEN
    RAISE EXCEPTION 'HOLIDAY_PAUSE_OVERLAP: overlaps existing holiday pause'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_holiday_pause_rules ON public.explorer_holiday_pauses;
CREATE TRIGGER trg_enforce_holiday_pause_rules
  BEFORE INSERT OR UPDATE ON public.explorer_holiday_pauses
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_holiday_pause_rules();

-- D2: Single-transaction approval RPC with FOR UPDATE row locks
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

  IF v_exp.pioneer_grade IN ('SUSPENDED', 'DELETED') THEN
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
    fee_max_paise = p_fee_max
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
    'reviewType', v_q.review_type
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_grade_review_tx(UUID, TEXT, TEXT, TIMESTAMPTZ, BIGINT, BIGINT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_grade_review_tx(UUID, TEXT, TEXT, TIMESTAMPTZ, BIGINT, BIGINT, TEXT) TO service_role;

COMMIT;
