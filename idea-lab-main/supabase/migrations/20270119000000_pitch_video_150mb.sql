-- Increase storage bucket file_size_limit from 50 MB to 150 MB for elevator pitch videos
-- Safe to run multiple times.

BEGIN;

UPDATE storage.buckets
SET file_size_limit = 157286400 -- 150 MB (150 * 1024 * 1024)
WHERE id IN ('blog-media', 'pitch-videos');

COMMIT;
