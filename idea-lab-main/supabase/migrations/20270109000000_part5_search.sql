-- Part 5: Search opt-in flag for Knowledge Base, AI cost cap tracking, and search query cache

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS kb_searchable_in_search BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.search_ai_daily_usage (
  usage_date DATE PRIMARY KEY DEFAULT CURRENT_DATE,
  call_count INT NOT NULL DEFAULT 0,
  estimated_tokens INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.search_query_cache (
  cache_key TEXT PRIMARY KEY,
  response_json JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_search_query_cache_expires
  ON public.search_query_cache(expires_at);

ALTER TABLE public.search_ai_daily_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.search_ai_daily_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.search_ai_daily_usage TO service_role;

ALTER TABLE public.search_query_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.search_query_cache FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.search_query_cache TO service_role;
