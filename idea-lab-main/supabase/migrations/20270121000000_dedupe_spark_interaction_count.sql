-- Recompute sparks.interaction_count as distinct non-founder Explorers per Spark.
-- Prevents an Explorer submitting multiple feedback entries from inflating signal counts.
-- Safe and idempotent to run repeatedly.

BEGIN;

UPDATE sparks s
SET interaction_count = COALESCE((
  SELECT COUNT(DISTINCT i.explorer_id)
  FROM interactions i
  LEFT JOIN explorer_profiles ep ON ep.id = i.explorer_id
  WHERE i.spark_id = s.id
    AND i.explorer_id IS NOT NULL
    AND (ep.user_id IS NULL OR ep.user_id <> s.founder_id)
), 0)
WHERE s.interaction_count IS DISTINCT FROM COALESCE((
  SELECT COUNT(DISTINCT i.explorer_id)
  FROM interactions i
  LEFT JOIN explorer_profiles ep ON ep.id = i.explorer_id
  WHERE i.spark_id = s.id
    AND i.explorer_id IS NOT NULL
    AND (ep.user_id IS NULL OR ep.user_id <> s.founder_id)
), 0);

COMMIT;
