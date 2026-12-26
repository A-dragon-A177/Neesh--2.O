-- Part 1: Security & Locks (Items 1 & 2)
-- Idempotent migration; never modifies earlier migrations.

BEGIN;

-- ── Item 1: Remove direct browser INSERT / UPDATE / DELETE on core tables ──────────────────
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blogs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.explorer_profiles ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
    DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
    DROP POLICY IF EXISTS "Users can delete their own profile" ON public.profiles;
    DROP POLICY IF EXISTS "profiles_own_write" ON public.profiles;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.profiles FROM anon, authenticated;
  END IF;
END $$;

DROP POLICY IF EXISTS "Users can create their own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can update their own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can delete their own projects" ON public.projects;

DROP POLICY IF EXISTS "Users can create blogs for their projects" ON public.blogs;
DROP POLICY IF EXISTS "Users can update blogs for their projects" ON public.blogs;
DROP POLICY IF EXISTS "Users can delete blogs for their projects" ON public.blogs;

DROP POLICY IF EXISTS "Users can create documents for their projects" ON public.documents;
DROP POLICY IF EXISTS "Users can update documents for their projects" ON public.documents;
DROP POLICY IF EXISTS "Users can delete documents for their projects" ON public.documents;

DROP POLICY IF EXISTS "explorer_own_profile_safe_update" ON public.explorer_profiles;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.projects, public.blogs, public.documents, public.explorer_profiles
  FROM anon, authenticated;

-- ── Item 2: Enforce 50 MB size cap & safe MIME allowlist on storage buckets ────────────────
UPDATE storage.buckets
SET
  file_size_limit = 52428800, -- 50 MB
  allowed_mime_types = ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'application/pdf'
  ]
WHERE id = 'blog-media';

UPDATE storage.buckets
SET
  file_size_limit = 52428800, -- 50 MB
  allowed_mime_types = ARRAY[
    'video/mp4',
    'video/webm',
    'video/quicktime'
  ]
WHERE id = 'pitch-videos';

COMMIT;
