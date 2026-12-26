-- Commit J (A. Safety): unique open reports, hidden_content moderation table,
-- chat report context metadata, and users.sessions_revoked_at for hard account deletion.

CREATE UNIQUE INDEX IF NOT EXISTS idx_content_reports_one_open_per_user
  ON public.content_reports(reporter_user_id, target_type, target_id)
  WHERE status = 'OPEN';

ALTER TABLE public.content_reports
  ADD COLUMN IF NOT EXISTS restored_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS restored_by TEXT;

CREATE TABLE IF NOT EXISTS public.hidden_content (
  target_type TEXT NOT NULL CHECK (target_type IN ('SPARK', 'COMMENT', 'REEL', 'SPOTLIGHT', 'PROFILE', 'CHAT')),
  target_id TEXT NOT NULL,
  owner_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  report_id UUID REFERENCES public.content_reports(id) ON DELETE SET NULL,
  hidden_reason TEXT NOT NULL,
  hidden_by TEXT NOT NULL,
  hidden_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  restored_at TIMESTAMPTZ,
  restored_by TEXT,
  PRIMARY KEY (target_type, target_id)
);

CREATE INDEX IF NOT EXISTS idx_hidden_content_active
  ON public.hidden_content(target_type)
  WHERE restored_at IS NULL;

ALTER TABLE public.hidden_content ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hidden_content FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.hidden_content TO service_role;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS sessions_revoked_at TIMESTAMPTZ;
