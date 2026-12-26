-- Commit K (B): Fix match_public_search_embeddings column name (chunk_text) & add model filtering to match_project_embeddings (K3, K6)

BEGIN;

-- K3: pe.content does not exist — the column is pe.chunk_text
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
    pe.chunk_text AS content,
    (1 - (pe.embedding <=> query_embedding))::FLOAT AS similarity
  FROM public.project_embeddings pe
  JOIN public.projects p ON p.id = pe.project_id
  WHERE pe.embedding_model IS NOT NULL
    AND pe.embedding_model = query_model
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
    AND s.embedding_model IS NOT NULL
    AND s.embedding_model = query_model
    AND s.state IN ('SPARK', 'ACTIVE', 'LIVE', 'SPOTLIGHT_ELIGIBLE')
    AND (1 - (s.embedding <=> query_embedding)) > match_threshold
  ORDER BY similarity DESC
  LIMIT match_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.match_public_search_embeddings(VECTOR(1536), TEXT, FLOAT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_public_search_embeddings(VECTOR(1536), TEXT, FLOAT, INT) TO service_role;

-- K6: Chatbot match_project_embeddings must compare ONLY the same embedding_model
DROP FUNCTION IF EXISTS public.match_project_embeddings(VECTOR(1536), FLOAT, INT, UUID, TEXT);
CREATE OR REPLACE FUNCTION public.match_project_embeddings(
  query_embedding VECTOR(1536),
  match_threshold FLOAT,
  match_count INT,
  p_project_id UUID,
  query_model TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  project_id UUID,
  document_id UUID,
  document_group_id UUID,
  document_version INT,
  chunk_index INT,
  chunk_text TEXT,
  source_type TEXT,
  source_title TEXT,
  similarity FLOAT,
  metadata JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  RETURN QUERY
  SELECT
    pe.id,
    pe.project_id,
    pe.document_id,
    pe.document_group_id,
    pe.document_version,
    pe.chunk_index,
    pe.chunk_text,
    pe.source_type,
    pe.source_title,
    (1 - (pe.embedding <=> query_embedding))::FLOAT AS similarity,
    pe.metadata
  FROM public.project_embeddings pe
  WHERE pe.project_id = p_project_id
    AND (
      query_model IS NULL
      OR (pe.embedding_model IS NOT NULL AND pe.embedding_model = query_model)
    )
    AND (1 - (pe.embedding <=> query_embedding)) > match_threshold
  ORDER BY pe.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.match_project_embeddings(VECTOR(1536), FLOAT, INT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_project_embeddings(VECTOR(1536), FLOAT, INT, UUID, TEXT) TO service_role;

COMMIT;
