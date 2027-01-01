BEGIN;

-- Atomic Huddle message insert + sender counter increment (T8, PRD FR-6.3)
CREATE OR REPLACE FUNCTION send_huddle_message(
  p_huddle_id UUID,
  p_sender_id UUID,
  p_body TEXT,
  p_now TIMESTAMPTZ DEFAULT NOW()
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_huddle RECORD;
  v_explorer_user_id UUID;
  v_role TEXT;
  v_trimmed TEXT;
  v_counted BOOLEAN;
  v_msg RECORD;
  v_new_founder_count INT;
  v_new_explorer_count INT;
BEGIN
  v_trimmed := btrim(COALESCE(p_body, ''));
  IF char_length(v_trimmed) < 1 OR char_length(p_body) > 2000 THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'INVALID_MESSAGE', 'message', 'Message body must be 1 to 2000 characters');
  END IF;

  SELECT d.*, e.user_id AS explorer_user_id
  INTO v_huddle
  FROM direct_requests d
  JOIN explorer_profiles e ON e.id = d.explorer_id
  WHERE d.id = p_huddle_id AND d.kind = 'HUDDLE'
  FOR UPDATE OF d;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'HUDDLE_NOT_FOUND', 'message', 'Huddle not found');
  END IF;

  IF v_huddle.founder_id = p_sender_id THEN
    v_role := 'FOUNDER';
  ELSIF v_huddle.explorer_user_id = p_sender_id THEN
    v_role := 'EXPLORER';
  ELSE
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'HUDDLE_NOT_FOUND', 'message', 'Huddle not found');
  END IF;

  IF v_huddle.state IS DISTINCT FROM 'OPEN' THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'CHAT_NOT_OPEN', 'message', 'Huddle chat is not open');
  END IF;

  IF v_huddle.closes_at IS NOT NULL AND p_now >= v_huddle.closes_at THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'CHAT_CLOSED', 'message', 'Huddle chat window has closed');
  END IF;

  v_counted := char_length(v_trimmed) >= 2;

  INSERT INTO huddle_messages (huddle_id, sender_id, body, counted)
  VALUES (p_huddle_id, p_sender_id, p_body, v_counted)
  RETURNING id, huddle_id, sender_id, body, counted, created_at INTO v_msg;

  v_new_founder_count := v_huddle.founder_msg_count;
  v_new_explorer_count := v_huddle.explorer_msg_count;

  IF v_counted THEN
    IF v_role = 'FOUNDER' THEN
      v_new_founder_count := v_huddle.founder_msg_count + 1;
      UPDATE direct_requests SET founder_msg_count = v_new_founder_count WHERE id = p_huddle_id;
    ELSE
      v_new_explorer_count := v_huddle.explorer_msg_count + 1;
      UPDATE direct_requests SET explorer_msg_count = v_new_explorer_count WHERE id = p_huddle_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'status', 201,
    'senderRole', v_role,
    'founderMsgCount', v_new_founder_count,
    'explorerMsgCount', v_new_explorer_count,
    'prevFounderMsgCount', v_huddle.founder_msg_count,
    'prevExplorerMsgCount', v_huddle.explorer_msg_count,
    'message', jsonb_build_object(
      'id', v_msg.id,
      'huddle_id', v_msg.huddle_id,
      'sender_id', v_msg.sender_id,
      'body', v_msg.body,
      'counted', v_msg.counted,
      'created_at', v_msg.created_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION send_huddle_message(UUID, UUID, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION send_huddle_message(UUID, UUID, TEXT, TIMESTAMPTZ) TO service_role;

COMMIT;
