BEGIN;

-- Item 4: Enforce one LinkedIn profile per Explorer without deleting any existing rows.
-- Abort cleanly with a clear error message if duplicate normalized URLs already exist.
DO $$
DECLARE
  dup_count INT;
  sample_url TEXT;
BEGIN
  SELECT COUNT(*), MIN(norm_url)
  INTO dup_count, sample_url
  FROM (
    SELECT lower(trim(linkedin_profile_url)) AS norm_url
    FROM explorer_profiles
    WHERE linkedin_profile_url IS NOT NULL AND trim(linkedin_profile_url) <> ''
    GROUP BY lower(trim(linkedin_profile_url))
    HAVING COUNT(*) > 1
  ) dups;

  IF dup_count > 0 THEN
    RAISE EXCEPTION 'Migration aborted: % duplicate linkedin_profile_url group(s) already exist in explorer_profiles (sample: %). Resolve duplicates manually before adding uq_explorer_profiles_linkedin_url; no rows were deleted.',
      dup_count, sample_url;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_explorer_profiles_linkedin_url
  ON explorer_profiles (lower(linkedin_profile_url))
  WHERE linkedin_profile_url IS NOT NULL;

COMMIT;
