-- ============================================================================
-- BASELINE MIGRATION: Java schema.sql + Legacy Backend Tables & Columns
-- Dated 2026-02-01 (before 20260514120000_update_embedding_dimensions.sql).
-- Uses IF NOT EXISTS / safe guards so it is idempotent on existing databases.
-- ============================================================================

-- 1. Extensions required by vector embeddings
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. users table (from Java schema.sql + Node ai-service columns)
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISABLED')),
    subscription_plan TEXT DEFAULT 'FREE',
    subscription_expires_at TIMESTAMP WITH TIME ZONE,
    custom_logo_url TEXT,
    custom_branding_text TEXT,
    occupation TEXT,
    profile_image_url TEXT,
    bio TEXT,
    phone TEXT,
    location TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS subscription_plan TEXT DEFAULT 'FREE';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS custom_logo_url TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS custom_branding_text TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS occupation TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS profile_image_url TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS bio TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS location TEXT;

-- 3. Additional columns added to pre-existing tables (projects, documents, audience_members)
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS industry TEXT;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS startup_stage TEXT;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS validation_answers JSONB;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS validation_report JSONB;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS chatbot_name TEXT;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS welcome_message TEXT;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS primary_color TEXT;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS bot_avatar_url TEXT;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS elevator_pitch_url TEXT;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS elevator_pitch_thumbnail TEXT;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS elevator_pitch_duration INTEGER;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS early_access_price NUMERIC;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS timer_deadline TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS stage3_deadline TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS pitch_view_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS content TEXT;

ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS persona_type TEXT;
ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS confidence_score DECIMAL(4,2);
ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS engagement_score INTEGER DEFAULT 0;
ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS feedback_text TEXT;
ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS feedback_source TEXT;
ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS feedback_submitted_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS has_explicit_intent BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS explicit_intent_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS interest_tag_id TEXT;
ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS interest_tag_label TEXT;
ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS interest_tag_priority INTEGER;
ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS interest_other_text TEXT;
ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS interested_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS in_pilot_cohort BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.audience_members ADD COLUMN IF NOT EXISTS pilot_enrolled_at TIMESTAMP WITH TIME ZONE;

-- 4. Project Embeddings / Vectors (initial 768-dim schema upgraded by 20260514120000 & 20260525000000)
CREATE TABLE IF NOT EXISTS public.project_embeddings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    document_group_id UUID NOT NULL,
    document_version INTEGER NOT NULL,
    chunk_index INTEGER NOT NULL,
    chunk_text TEXT NOT NULL,
    embedding VECTOR(768),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    source_type TEXT NOT NULL DEFAULT 'DOCUMENT' CHECK (source_type IN ('DOCUMENT', 'MANUAL')),
    manual_answer_type TEXT CHECK (manual_answer_type IN ('OVERRIDE', 'SUPPLEMENT')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_embeddings_project_id ON public.project_embeddings(project_id);
CREATE INDEX IF NOT EXISTS idx_embeddings_doc_group ON public.project_embeddings(document_group_id);
CREATE INDEX IF NOT EXISTS idx_embeddings_active ON public.project_embeddings(is_active);

-- Create initial 768-dim match_project_embeddings only if no match_project_embeddings exists yet
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'match_project_embeddings'
  ) THEN
    CREATE FUNCTION public.match_project_embeddings (
      query_embedding VECTOR(768),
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
      manual_answer_type TEXT
    )
    LANGUAGE plpgsql
    AS $fn$
    BEGIN
      RETURN QUERY
      SELECT
        pe.chunk_text,
        pe.document_group_id,
        pe.document_version,
        pe.chunk_index,
        1 - (pe.embedding <=> query_embedding) AS similarity,
        pe.source_type,
        pe.manual_answer_type
      FROM public.project_embeddings pe
      WHERE 1 - (pe.embedding <=> query_embedding) > match_threshold
        AND pe.project_id = filter_project_id
        AND pe.is_active = TRUE
      ORDER BY pe.embedding <=> query_embedding
      LIMIT match_count;
    END;
    $fn$;
  END IF;
END $$;

-- 5. Learning Loop Tables (from Java schema.sql)
CREATE TABLE IF NOT EXISTS public.questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    question_text TEXT NOT NULL,
    normalized_text TEXT NOT NULL,
    ask_count INTEGER NOT NULL DEFAULT 1,
    notification_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (notification_status IN ('OPEN', 'RESOLVED', 'REOPENED')),
    first_asked_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_asked_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_questions_project_normalized ON public.questions(project_id, normalized_text);

CREATE TABLE IF NOT EXISTS public.manual_answers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
    answer_text TEXT NOT NULL,
    answer_type TEXT NOT NULL DEFAULT 'SUPPLEMENT' CHECK (answer_type IN ('OVERRIDE', 'SUPPLEMENT')),
    created_by UUID NOT NULL REFERENCES public.users(id),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.answer_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
    answer_text TEXT NOT NULL,
    confidence_level TEXT NOT NULL,
    is_ai_answer BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
    answer_log_id UUID NOT NULL REFERENCES public.answer_logs(id) ON DELETE CASCADE,
    feedback_type TEXT NOT NULL CHECK (feedback_type IN ('POSITIVE', 'NEGATIVE')),
    comment TEXT,
    submitted_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 6. Tables used by Node ai-service absent from both Java schema.sql and later migrations
CREATE TABLE IF NOT EXISTS public.user_api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('GEMINI', 'OPENAI')),
    encrypted_api_key TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, provider)
);

CREATE TABLE IF NOT EXISTS public.blog_promotions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    blog_id UUID NOT NULL REFERENCES public.blogs(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.promotion_tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    promotion_id UUID NOT NULL REFERENCES public.blog_promotions(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.question_clusters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    canonical_question TEXT NOT NULL,
    total_ask_count INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
