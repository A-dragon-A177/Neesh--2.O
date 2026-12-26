-- Part 4: Spotlight Knowledge Base status, pgvector chunk metadata, and visitor unanswered questions

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS index_status TEXT NOT NULL DEFAULT 'READY'
    CHECK (index_status IN ('PROCESSING', 'READY', 'FAILED')),
  ADD COLUMN IF NOT EXISTS index_error TEXT,
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'FILE'
    CHECK (source_type IN ('FILE', 'TEXT'));

ALTER TABLE public.project_embeddings
  ADD COLUMN IF NOT EXISTS document_id UUID REFERENCES public.documents(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS source_title TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB;

ALTER TABLE public.project_embeddings
  DROP CONSTRAINT IF EXISTS project_embeddings_source_type_check;

ALTER TABLE public.project_embeddings
  ADD CONSTRAINT project_embeddings_source_type_check
    CHECK (source_type IN ('DOCUMENT', 'MANUAL', 'SPOTLIGHT_PAGE'));

CREATE INDEX IF NOT EXISTS idx_project_embeddings_document_id
  ON public.project_embeddings(document_id);

DROP FUNCTION IF EXISTS public.match_project_embeddings(VECTOR(1536), FLOAT, INT, UUID);

CREATE OR REPLACE FUNCTION public.match_project_embeddings (
  query_embedding VECTOR(1536),
  match_threshold FLOAT,
  match_count INT,
  filter_project_id UUID
)
RETURNS TABLE (
  chunk_text TEXT,
  document_group_id UUID,
  document_version INT,
  chunk_index INT,
  similarity FLOAT,
  source_type TEXT,
  manual_answer_type TEXT,
  document_id UUID,
  source_title TEXT,
  metadata JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  SELECT
    pe.chunk_text,
    pe.document_group_id,
    pe.document_version,
    pe.chunk_index,
    1 - (pe.embedding <=> query_embedding) AS similarity,
    pe.source_type,
    pe.manual_answer_type,
    pe.document_id,
    pe.source_title,
    pe.metadata
  FROM public.project_embeddings pe
  WHERE (1 - (pe.embedding <=> query_embedding)) > match_threshold
    AND pe.project_id = filter_project_id
    AND pe.is_active = TRUE
  ORDER BY pe.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.match_project_embeddings(VECTOR(1536), FLOAT, INT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_project_embeddings(VECTOR(1536), FLOAT, INT, UUID) TO service_role;

CREATE TABLE IF NOT EXISTS public.spotlight_visitor_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  visitor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  visitor_name TEXT,
  question TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ANSWERED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_spotlight_visitor_questions_project
  ON public.spotlight_visitor_questions(project_id, created_at DESC);

ALTER TABLE public.spotlight_visitor_questions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.spotlight_visitor_questions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.spotlight_visitor_questions TO service_role;
