-- Commit J (B): Search, Embeddings Model Tracking, Atomic AI Usage Counters & Visitor Question Replies (J7-J14)

BEGIN;

-- J8: Track embedding model & status on documents, project_embeddings, and sparks
ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS embedding_model TEXT,
  ADD COLUMN IF NOT EXISTS embedding_status TEXT;

ALTER TABLE public.project_embeddings
  ADD COLUMN IF NOT EXISTS embedding_model TEXT;

ALTER TABLE public.sparks
  ADD COLUMN IF NOT EXISTS embedding VECTOR(1536),
  ADD COLUMN IF NOT EXISTS embedding_model TEXT,
  ADD COLUMN IF NOT EXISTS embedding_status TEXT;

-- J7 & J8: In-DB search RPC matching ONLY identical embedding_model (never compares different models)
CREATE OR REPLACE FUNCTION public.match_public_search_embeddings(
  query_embedding VECTOR(1536),
  query_model TEXT,
  match_threshold FLOAT DEFAULT 0.25,
  match_count INT DEFAULT 20
)
RETURNS TABLE (
  entity_type TEXT,
  entity_id UUID,
  project_id UUID,
  content TEXT,
  similarity FLOAT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  RETURN QUERY
  SELECT
    'SPOTLIGHT'::TEXT AS entity_type,
    pe.project_id AS entity_id,
    pe.project_id,
    pe.content,
    (1 - (pe.embedding <=> query_embedding))::FLOAT AS similarity
  FROM public.project_embeddings pe
  JOIN public.projects p ON p.id = pe.project_id
  WHERE pe.embedding_model = query_model
    AND p.deleted = false
    AND LOWER(COALESCE(p.status, '')) = 'published'
    AND (pe.source_type = 'SPOTLIGHT_PAGE' OR COALESCE(p.kb_searchable_in_search, false) = true)
    AND (1 - (pe.embedding <=> query_embedding)) > match_threshold
  UNION ALL
  SELECT
    'SPARK'::TEXT AS entity_type,
    s.id AS entity_id,
    NULL::UUID AS project_id,
    COALESCE(s.startup_name, '') || ' ' || COALESCE(s.one_sentence_pitch, '') || ' ' || COALESCE(s.problem_solving, '') AS content,
    (1 - (s.embedding <=> query_embedding))::FLOAT AS similarity
  FROM public.sparks s
  WHERE s.embedding IS NOT NULL
    AND s.embedding_model = query_model
    AND s.state IN ('SPARK', 'ACTIVE', 'LIVE', 'SPOTLIGHT_ELIGIBLE')
    AND (1 - (s.embedding <=> query_embedding)) > match_threshold
  ORDER BY similarity DESC
  LIMIT match_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.match_public_search_embeddings(VECTOR(1536), TEXT, FLOAT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_public_search_embeddings(VECTOR(1536), TEXT, FLOAT, INT) TO service_role;

-- J12: Chatbot daily AI usage table (matches search_ai_daily_usage) + atomic increment RPCs
CREATE TABLE IF NOT EXISTS public.chatbot_ai_daily_usage (
  usage_date DATE PRIMARY KEY,
  call_count INT NOT NULL DEFAULT 0,
  estimated_tokens INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.chatbot_ai_daily_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.chatbot_ai_daily_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.chatbot_ai_daily_usage TO service_role;

CREATE OR REPLACE FUNCTION public.try_increment_search_ai_usage(
  p_usage_date DATE,
  p_daily_limit INT,
  p_tokens INT DEFAULT 0
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_count INT;
BEGIN
  INSERT INTO public.search_ai_daily_usage (usage_date, call_count, estimated_tokens, updated_at)
  VALUES (p_usage_date, 1, GREATEST(0, p_tokens), NOW())
  ON CONFLICT (usage_date) DO UPDATE
    SET call_count = public.search_ai_daily_usage.call_count + 1,
        estimated_tokens = public.search_ai_daily_usage.estimated_tokens + GREATEST(0, p_tokens),
        updated_at = NOW()
    WHERE public.search_ai_daily_usage.call_count < p_daily_limit
  RETURNING call_count INTO v_new_count;

  RETURN v_new_count IS NOT NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.try_increment_search_ai_usage(DATE, INT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.try_increment_search_ai_usage(DATE, INT, INT) TO service_role;

CREATE OR REPLACE FUNCTION public.try_increment_chatbot_ai_usage(
  p_usage_date DATE,
  p_daily_limit INT,
  p_tokens INT DEFAULT 0
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_count INT;
BEGIN
  INSERT INTO public.chatbot_ai_daily_usage (usage_date, call_count, estimated_tokens, updated_at)
  VALUES (p_usage_date, 1, GREATEST(0, p_tokens), NOW())
  ON CONFLICT (usage_date) DO UPDATE
    SET call_count = public.chatbot_ai_daily_usage.call_count + 1,
        estimated_tokens = public.chatbot_ai_daily_usage.estimated_tokens + GREATEST(0, p_tokens),
        updated_at = NOW()
    WHERE public.chatbot_ai_daily_usage.call_count < p_daily_limit
  RETURNING call_count INTO v_new_count;

  RETURN v_new_count IS NOT NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.try_increment_chatbot_ai_usage(DATE, INT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.try_increment_chatbot_ai_usage(DATE, INT, INT) TO service_role;

-- J13: Visitor question replies + add-to-KB tracking
ALTER TABLE public.spotlight_visitor_questions
  ADD COLUMN IF NOT EXISTS answer TEXT,
  ADD COLUMN IF NOT EXISTS answered_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS answered_by UUID,
  ADD COLUMN IF NOT EXISTS added_to_kb BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS added_document_id UUID;

COMMIT;
