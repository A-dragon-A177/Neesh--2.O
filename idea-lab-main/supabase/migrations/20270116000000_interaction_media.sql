-- Allow Explorers to attach images or GIFs to Spark/Spotlight feedback (interactions)
-- Safe to run multiple times.

BEGIN;

ALTER TABLE public.interactions
  ADD COLUMN IF NOT EXISTS media_url TEXT,
  ADD COLUMN IF NOT EXISTS media_type VARCHAR(16);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'interactions_media_type_check'
      AND conrelid = 'public.interactions'::regclass
  ) THEN
    ALTER TABLE public.interactions
      ADD CONSTRAINT interactions_media_type_check
      CHECK (media_type IS NULL OR media_type IN ('image', 'gif'));
  END IF;
END $$;

COMMIT;
