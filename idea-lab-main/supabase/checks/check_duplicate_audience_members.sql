-- Read-only pre-flight check (H11): list duplicate audience_members rows by (project_id, lower(email)).
-- Safe to run against any environment; performs zero mutations.

SELECT
  am.project_id,
  LOWER(TRIM(am.email)) AS normalized_email,
  COUNT(*) AS duplicate_count,
  ARRAY_AGG(am.id ORDER BY am.first_interaction_at ASC NULLS LAST, am.id ASC) AS member_ids,
  ARRAY_AGG(COALESCE(am.access_status, 'NONE') ORDER BY am.first_interaction_at ASC NULLS LAST, am.id ASC) AS access_statuses,
  MIN(am.first_interaction_at) AS earliest_interaction_at,
  MAX(am.last_interaction_at) AS latest_interaction_at
FROM public.audience_members am
WHERE am.project_id IS NOT NULL
  AND am.email IS NOT NULL
  AND TRIM(am.email) <> ''
GROUP BY am.project_id, LOWER(TRIM(am.email))
HAVING COUNT(*) > 1
ORDER BY duplicate_count DESC, am.project_id, normalized_email;
