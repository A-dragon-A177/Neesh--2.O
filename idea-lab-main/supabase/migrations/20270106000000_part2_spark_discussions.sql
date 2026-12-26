-- Part 2: Sparks as Real Discussions (Items 7-11)
-- Safe to run multiple times (IF NOT EXISTS / OR REPLACE).

BEGIN;

-- 1. Spark types, comment_count and activity timestamp on sparks
ALTER TABLE sparks
  ADD COLUMN IF NOT EXISTS spark_type TEXT NOT NULL DEFAULT 'idea'
    CHECK (spark_type IN ('idea', 'problem', 'discussion')),
  ADD COLUMN IF NOT EXISTS comment_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

UPDATE sparks
SET last_activity_at = COALESCE(updated_at, created_at, NOW())
WHERE last_activity_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_sparks_last_activity ON sparks (last_activity_at DESC);
CREATE INDEX IF NOT EXISTS idx_sparks_spark_type ON sparks (spark_type);

-- 2. Open discussion comments on Sparks (max 1-level replies, separate from rated Explorer interactions)
CREATE TABLE IF NOT EXISTS spark_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  spark_id UUID NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES spark_comments(id) ON DELETE CASCADE,
  author_id UUID NOT NULL,
  body TEXT NOT NULL CHECK (char_length(trim(body)) BETWEEN 2 AND 1500),
  edited_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_spark_comments_spark_created
  ON spark_comments (spark_id, created_at ASC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_spark_comments_parent
  ON spark_comments (parent_id)
  WHERE deleted_at IS NULL;

-- Enforce 1-level reply depth & matching spark_id in DB
CREATE OR REPLACE FUNCTION public.enforce_spark_comment_depth()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  parent_row RECORD;
BEGIN
  IF NEW.parent_id IS NOT NULL THEN
    SELECT id, spark_id, parent_id, deleted_at
    INTO parent_row
    FROM public.spark_comments
    WHERE id = NEW.parent_id;

    IF NOT FOUND OR parent_row.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'Parent comment not found';
    END IF;

    IF parent_row.spark_id <> NEW.spark_id THEN
      RAISE EXCEPTION 'Reply must belong to the same Spark';
    END IF;

    IF parent_row.parent_id IS NOT NULL THEN
      RAISE EXCEPTION 'Replies are limited to 1 level deep';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_spark_comment_depth ON spark_comments;
CREATE TRIGGER trg_enforce_spark_comment_depth
  BEFORE INSERT ON spark_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_spark_comment_depth();

-- Keep sparks.comment_count & sparks.last_activity_at synced without affecting interaction_count
CREATE OR REPLACE FUNCTION public.sync_spark_comment_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_spark_id UUID;
  cnt INT;
BEGIN
  target_spark_id := COALESCE(NEW.spark_id, OLD.spark_id);
  SELECT COUNT(*) INTO cnt
  FROM public.spark_comments
  WHERE spark_id = target_spark_id AND deleted_at IS NULL;

  UPDATE public.sparks
  SET comment_count = cnt,
      last_activity_at = GREATEST(COALESCE(last_activity_at, created_at), NOW())
  WHERE id = target_spark_id;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_spark_comment_activity ON spark_comments;
CREATE TRIGGER trg_sync_spark_comment_activity
  AFTER INSERT OR UPDATE OR DELETE ON spark_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_spark_comment_activity();

-- 3. Row-level security: backend-only writes (and backend serves reads cleanly)
ALTER TABLE spark_comments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE spark_comments FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE spark_comments TO service_role;

COMMIT;
