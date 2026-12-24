-- Stage 3: Streak, Daily Question, Senior Lane, Promotion Queue, Demotion Warnings, Rating Privacy & Threats
-- Idempotent migration (safe to apply on clean db reset or existing Stage 2 database)

BEGIN;

-- 1. Item 15: Server-only activity days in Asia/Kolkata
CREATE TABLE IF NOT EXISTS public.explorer_activity_days (
  explorer_id UUID NOT NULL REFERENCES public.explorer_profiles(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  action VARCHAR(32) NOT NULL CHECK (action IN ('REVIEW', 'FOUNDER_REPLY', 'HUDDLE_MESSAGE', 'DAILY_QUESTION')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (explorer_id, day)
);
CREATE INDEX IF NOT EXISTS idx_explorer_activity_days_day ON public.explorer_activity_days (day);

-- 2. Item 16: Explorer Holiday Pauses (max 2 per year, <= 10 weekdays each)
CREATE TABLE IF NOT EXISTS public.explorer_holiday_pauses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  explorer_id UUID NOT NULL REFERENCES public.explorer_profiles(id) ON DELETE CASCADE,
  start_day DATE NOT NULL,
  end_day DATE NOT NULL,
  weekdays_count SMALLINT NOT NULL CHECK (weekdays_count BETWEEN 1 AND 10),
  year SMALLINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_day >= start_day)
);
CREATE INDEX IF NOT EXISTS idx_explorer_holiday_pauses_exp_year ON public.explorer_holiday_pauses (explorer_id, year);

-- 3. Item 17: Daily Question (one short question on an existing Spark, 1 answer/day >= 20 chars)
CREATE TABLE IF NOT EXISTS public.daily_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  day DATE NOT NULL UNIQUE,
  spark_id UUID NOT NULL REFERENCES public.sparks(id) ON DELETE CASCADE,
  prompt TEXT NOT NULL CHECK (char_length(trim(prompt)) >= 5),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.daily_question_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES public.daily_questions(id) ON DELETE CASCADE,
  explorer_id UUID NOT NULL REFERENCES public.explorer_profiles(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  answer_text TEXT NOT NULL CHECK (char_length(trim(answer_text)) >= 20),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (explorer_id, day)
);

-- 4. Item 19: Senior Lane (Admin-granted only, max 15 people ever, never public)
CREATE TABLE IF NOT EXISTS public.senior_lane (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  explorer_id UUID NOT NULL UNIQUE REFERENCES public.explorer_profiles(id) ON DELETE CASCADE,
  role VARCHAR(120) NOT NULL,
  company VARCHAR(120) NOT NULL,
  linkedin_checked_at TIMESTAMPTZ NOT NULL,
  work_email_checked_at TIMESTAMPTZ NOT NULL,
  granted_by UUID REFERENCES auth.users(id),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  used_at TIMESTAMPTZ
);

CREATE OR REPLACE FUNCTION public.enforce_senior_lane_max_15()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  total_grants INT;
BEGIN
  -- Serialize concurrent inserts across transactions
  PERFORM pg_advisory_xact_lock(918273645);
  SELECT COUNT(*) INTO total_grants FROM public.senior_lane;
  IF total_grants >= 15 THEN
    RAISE EXCEPTION 'SENIOR_LANE_LIMIT_REACHED: maximum 15 grants allowed ever'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_senior_lane_max_15 ON public.senior_lane;
CREATE TRIGGER trg_enforce_senior_lane_max_15
  BEFORE INSERT ON public.senior_lane
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_senior_lane_max_15();

-- 5. Item 20 & 21: Demotion Warnings, Paid Blocks & Win-back State (backend-only)
CREATE TABLE IF NOT EXISTS public.explorer_grade_state (
  explorer_id UUID PRIMARY KEY REFERENCES public.explorer_profiles(id) ON DELETE CASCADE,
  warning_started_at TIMESTAMPTZ,
  day1_warned_at TIMESTAMPTZ,
  day7_warned_at TIMESTAMPTZ,
  day14_queued_at TIMESTAMPTZ,
  paid_blocked BOOLEAN NOT NULL DEFAULT false,
  last_demoted_at TIMESTAMPTZ,
  demoted_from_grade VARCHAR(16),
  warning_recovered_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Item 18, 19, 20: Admin Grade Review Queue (Promotions, Senior Lane & Demotions)
CREATE TABLE IF NOT EXISTS public.grade_review_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  explorer_id UUID NOT NULL REFERENCES public.explorer_profiles(id) ON DELETE CASCADE,
  review_type VARCHAR(32) NOT NULL CHECK (review_type IN ('PROMOTION', 'SENIOR_LANE_PROMOTION', 'DEMOTION')),
  current_grade VARCHAR(16) NOT NULL,
  target_grade VARCHAR(16) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
  metrics_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  sample_signatures JSONB NOT NULL DEFAULT '[]'::jsonb,
  decided_by UUID REFERENCES auth.users(id),
  decided_at TIMESTAMPTZ,
  decision_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent duplicate PENDING queue rows for the same Explorer / review_type / target_grade
CREATE UNIQUE INDEX IF NOT EXISTS uq_grade_review_queue_pending
  ON public.grade_review_queue (explorer_id, review_type, target_grade)
  WHERE status = 'PENDING';
CREATE INDEX IF NOT EXISTS idx_grade_review_queue_status_created
  ON public.grade_review_queue (status, created_at);

-- 7. Item 22: Separate backend-only Huddle ratings table + interaction rating_reason + Threat reports
ALTER TABLE public.interactions
  ADD COLUMN IF NOT EXISTS rating_reason VARCHAR(500);

CREATE TABLE IF NOT EXISTS public.huddle_ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  huddle_id UUID NOT NULL UNIQUE REFERENCES public.direct_requests(id) ON DELETE CASCADE,
  explorer_id UUID NOT NULL REFERENCES public.explorer_profiles(id) ON DELETE CASCADE,
  founder_id UUID NOT NULL REFERENCES auth.users(id),
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  rating_reason VARCHAR(500),
  review_text VARCHAR(140),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_huddle_ratings_explorer ON public.huddle_ratings (explorer_id, created_at DESC);

-- Backfill existing Huddle ratings into huddle_ratings safely
INSERT INTO public.huddle_ratings (huddle_id, explorer_id, founder_id, rating, review_text, created_at)
SELECT
  id,
  explorer_id,
  founder_id,
  review_rating,
  review_text,
  COALESCE(resolved_at, note_submitted_at, created_at, NOW())
FROM public.direct_requests
WHERE kind = 'HUDDLE' AND review_rating IS NOT NULL
ON CONFLICT (huddle_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.rating_threat_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  explorer_id UUID NOT NULL REFERENCES public.explorer_profiles(id) ON DELETE CASCADE,
  source_type VARCHAR(16) NOT NULL CHECK (source_type IN ('INTERACTION', 'HUDDLE')),
  source_id UUID NOT NULL,
  reason VARCHAR(500) NOT NULL CHECK (char_length(trim(reason)) >= 10),
  status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'DISMISSED', 'UPHELD')),
  decided_by UUID REFERENCES auth.users(id),
  decided_at TIMESTAMPTZ,
  decision_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source_type, source_id)
);
CREATE INDEX IF NOT EXISTS idx_rating_threat_reports_status ON public.rating_threat_reports (status, created_at);

-- 8. Item 22 + C6: Explorers must never match a rating to a founder, including via direct_requests
REVOKE SELECT ON public.direct_requests FROM authenticated;
GRANT SELECT (
  id, founder_id, explorer_id, spotlight_id, message, fee_paise, cashfree_order_id,
  state, interaction_id, created_at, accepted_at, declined_at, completed_at, expires_at,
  kind, spark_id, source_interaction_id, domain_id, is_free, agreed_price_paise,
  agreed_duration_minutes, starts_at, closes_at, pay_by, paid_at,
  founder_msg_count, explorer_msg_count, note_found, note_next_steps, note_resource,
  note_deadline_at, note_submitted_at, note_auto_accept_at, reject_reason, ever_disputed,
  resolution, resolved_by, resolved_at, founder_fee_paise, gst_on_fee_paise,
  explorer_commission_paise, tds_paise, tcs_paise, split_status, counts_toward_record,
  version, hold_expires_at, hold_expiry_alerted_at
) ON public.direct_requests TO authenticated;

-- 9. Strict RLS + zero anon/authenticated access + C6 privileges on all Stage 3 tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'explorer_activity_days',
    'explorer_holiday_pauses',
    'daily_questions',
    'daily_question_answers',
    'senior_lane',
    'explorer_grade_state',
    'grade_review_queue',
    'huddle_ratings',
    'rating_threat_reports'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', tbl);
    EXECUTE format('REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.%I FROM PUBLIC, anon, authenticated', tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', tbl);
  END LOOP;
END $$;

COMMIT;
