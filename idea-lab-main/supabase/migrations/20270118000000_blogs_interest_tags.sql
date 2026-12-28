-- Add missing interest_tags column to public.blogs (fixes PUT /api/projects/:id/blog PGRST204)
-- Safe to run multiple times.

BEGIN;

ALTER TABLE public.blogs
  ADD COLUMN IF NOT EXISTS interest_tags JSONB DEFAULT '[]'::jsonb;

COMMIT;
