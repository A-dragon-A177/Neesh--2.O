-- One-to-one video calls inside an open Huddle. Sound and video never reach the database.
BEGIN;

CREATE TABLE IF NOT EXISTS huddle_calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  huddle_id UUID NOT NULL REFERENCES direct_requests(id) ON DELETE CASCADE,
  caller_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  callee_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status VARCHAR(16) NOT NULL DEFAULT 'RINGING'
    CHECK (status IN ('RINGING', 'ACTIVE', 'DECLINED', 'MISSED', 'ENDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  caller_seen_at TIMESTAMPTZ,
  callee_seen_at TIMESTAMPTZ,
  counted_to TIMESTAMPTZ,
  talk_seconds INT NOT NULL DEFAULT 0,
  relay_seconds INT NOT NULL DEFAULT 0,
  CHECK (caller_id <> callee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS huddle_calls_one_live ON huddle_calls (huddle_id) WHERE status IN ('RINGING', 'ACTIVE');
CREATE INDEX IF NOT EXISTS huddle_calls_huddle ON huddle_calls (huddle_id, created_at DESC);
CREATE INDEX IF NOT EXISTS huddle_calls_ringing ON huddle_calls (callee_id) WHERE status = 'RINGING';
CREATE INDEX IF NOT EXISTS huddle_calls_backup ON huddle_calls (created_at) WHERE relay_seconds > 0;

ALTER TABLE huddle_calls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON huddle_calls FROM anon, authenticated;
GRANT SELECT ON huddle_calls TO authenticated;
GRANT ALL ON huddle_calls TO service_role;

DROP POLICY IF EXISTS huddle_calls_own_read ON huddle_calls;
CREATE POLICY huddle_calls_own_read ON huddle_calls FOR SELECT TO authenticated
  USING (caller_id = (SELECT auth.uid()) OR callee_id = (SELECT auth.uid()));

-- The phone rings through this.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'huddle_calls') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE huddle_calls;
  END IF;
END $$;

-- Only the two people in a live call may use its private line, "huddle-call:<call id>".
CREATE OR REPLACE FUNCTION can_use_huddle_call_line(p_topic TEXT)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM huddle_calls c
    WHERE p_topic = 'huddle-call:' || c.id::text
      AND c.status IN ('RINGING', 'ACTIVE')
      AND auth.uid() IN (c.caller_id, c.callee_id)
  );
$$;
REVOKE ALL ON FUNCTION can_use_huddle_call_line(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION can_use_huddle_call_line(TEXT) TO authenticated;

DROP POLICY IF EXISTS huddle_call_line_listen ON realtime.messages;
CREATE POLICY huddle_call_line_listen ON realtime.messages FOR SELECT TO authenticated
  USING (extension = 'broadcast' AND public.can_use_huddle_call_line((SELECT realtime.topic())));
DROP POLICY IF EXISTS huddle_call_line_talk ON realtime.messages;
CREATE POLICY huddle_call_line_talk ON realtime.messages FOR INSERT TO authenticated
  WITH CHECK (extension = 'broadcast' AND public.can_use_huddle_call_line((SELECT realtime.topic())));

-- Each connected phone calls this every 15 seconds. Time counts only while both do.
CREATE OR REPLACE FUNCTION huddle_call_beat(
  p_call_id UUID,
  p_user_id UUID,
  p_relayed BOOLEAN,
  p_count_seconds INT,
  p_count_messages INT,
  p_max_seconds INT,
  p_now TIMESTAMPTZ DEFAULT NOW()
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_huddle direct_requests%ROWTYPE;
  v_call huddle_calls%ROWTYPE;
  v_other TIMESTAMPTZ;
  v_add INT := 0;
  v_total INT;
  v_unlocked BOOLEAN := false;
BEGIN
  -- The Huddle is locked first, the same order as sending a message.
  SELECT d.* INTO v_huddle FROM direct_requests d
    WHERE d.id = (SELECT huddle_id FROM huddle_calls WHERE id = p_call_id) FOR UPDATE;
  SELECT * INTO v_call FROM huddle_calls
    WHERE id = p_call_id AND p_user_id IN (caller_id, callee_id) FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_call.status = 'ACTIVE' AND (
    v_huddle.state IS DISTINCT FROM 'OPEN'
    OR p_now >= v_huddle.closes_at
    OR p_now >= v_call.accepted_at + make_interval(secs => p_max_seconds)
  ) THEN
    UPDATE huddle_calls SET status = 'ENDED', ended_at = p_now WHERE id = p_call_id RETURNING * INTO v_call;
  END IF;

  IF v_call.status = 'ACTIVE' THEN
    v_other := CASE WHEN p_user_id = v_call.caller_id THEN v_call.callee_seen_at ELSE v_call.caller_seen_at END;
    IF v_other > p_now - INTERVAL '40 seconds' THEN
      v_add := GREATEST(0, LEAST(40, FLOOR(EXTRACT(EPOCH FROM p_now - COALESCE(v_call.counted_to, p_now)))::INT));
      -- Whole seconds only, so the leftover part is counted next time.
      v_call.counted_to := COALESCE(v_call.counted_to + make_interval(secs => v_add), p_now);
      IF v_call.counted_to < p_now - INTERVAL '1 second' THEN v_call.counted_to := p_now; END IF;
    ELSE
      v_call.counted_to := NULL;
    END IF;
    UPDATE huddle_calls SET
      caller_seen_at = CASE WHEN p_user_id = caller_id THEN p_now ELSE caller_seen_at END,
      callee_seen_at = CASE WHEN p_user_id = callee_id THEN p_now ELSE callee_seen_at END,
      counted_to = v_call.counted_to,
      talk_seconds = talk_seconds + v_add,
      relay_seconds = relay_seconds + CASE WHEN p_relayed THEN v_add ELSE 0 END
    WHERE id = p_call_id;
  END IF;

  SELECT COALESCE(SUM(talk_seconds), 0) INTO v_total FROM huddle_calls WHERE huddle_id = v_call.huddle_id;

  -- Enough talking counts as the messages both people would have sent.
  IF v_add > 0 AND v_total >= p_count_seconds AND v_huddle.state = 'OPEN'
     AND (v_huddle.founder_msg_count < p_count_messages OR v_huddle.explorer_msg_count < p_count_messages) THEN
    UPDATE direct_requests SET
      founder_msg_count = GREATEST(founder_msg_count, p_count_messages),
      explorer_msg_count = GREATEST(explorer_msg_count, p_count_messages)
    WHERE id = v_huddle.id;
    v_unlocked := true;
  END IF;

  RETURN jsonb_build_object(
    'ended', v_call.status <> 'ACTIVE',
    'talkSeconds', v_total,
    'counted', v_total >= p_count_seconds,
    'justUnlocked', v_unlocked,
    'huddleId', v_call.huddle_id
  );
END;
$$;
REVOKE ALL ON FUNCTION huddle_call_beat(UUID, UUID, BOOLEAN, INT, INT, INT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION huddle_call_beat(UUID, UUID, BOOLEAN, INT, INT, INT, TIMESTAMPTZ) TO service_role;

-- Backup seconds used this month, for the safety stop.
CREATE OR REPLACE FUNCTION huddle_call_backup_seconds(p_since TIMESTAMPTZ)
RETURNS BIGINT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(relay_seconds), 0)::BIGINT FROM huddle_calls WHERE created_at >= p_since AND relay_seconds > 0;
$$;
REVOKE ALL ON FUNCTION huddle_call_backup_seconds(TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION huddle_call_backup_seconds(TIMESTAMPTZ) TO service_role;

COMMIT;
