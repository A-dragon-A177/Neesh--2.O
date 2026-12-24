BEGIN;

-- ============================================================================
-- COMMIT B: STAGE 2 PAYER HASH ISOLATION & FOUNDER TRUST INDEXES (B6, B9)
-- Idempotent migration (safe to run twice).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.huddle_payer_hashes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  huddle_id UUID NOT NULL UNIQUE REFERENCES public.direct_requests(id) ON DELETE CASCADE,
  order_id VARCHAR(64),
  founder_id UUID NOT NULL REFERENCES auth.users(id),
  explorer_id UUID NOT NULL REFERENCES public.explorer_profiles(id),
  payer_hash VARCHAR(64) NOT NULL CHECK (payer_hash ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_huddle_payer_hashes_explorer
  ON public.huddle_payer_hashes(explorer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_huddle_payer_hashes_hash
  ON public.huddle_payer_hashes(payer_hash);

ALTER TABLE public.huddle_payer_hashes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.huddle_payer_hashes FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.huddle_payer_hashes TO service_role;

DROP POLICY IF EXISTS huddle_payer_hashes_service_role_all ON public.huddle_payer_hashes;
CREATE POLICY huddle_payer_hashes_service_role_all ON public.huddle_payer_hashes
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Migrate any existing direct_requests.payer_identifier values safely to keyed HMAC hashes
DO $$
DECLARE
  v_secret TEXT := NULLIF(current_setting('app.identity_hash_secret', true), '');
  v_raw_count INT := 0;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'direct_requests' AND column_name = 'payer_identifier'
  ) THEN
    INSERT INTO public.huddle_payer_hashes (huddle_id, order_id, founder_id, explorer_id, payer_hash, created_at)
    SELECT
      id,
      cashfree_order_id,
      founder_id,
      explorer_id,
      lower(btrim(payer_identifier)),
      COALESCE(paid_at, created_at, NOW())
    FROM public.direct_requests
    WHERE kind = 'HUDDLE'
      AND payer_identifier IS NOT NULL
      AND btrim(payer_identifier) ~ '^[0-9a-fA-F]{64}$'
    ON CONFLICT (huddle_id) DO NOTHING;

    SELECT COUNT(*) INTO v_raw_count
    FROM public.direct_requests
    WHERE payer_identifier IS NOT NULL
      AND btrim(payer_identifier) <> ''
      AND btrim(payer_identifier) !~ '^[0-9a-fA-F]{64}$';

    IF v_raw_count > 0 THEN
      IF v_secret IS NULL THEN
        RAISE EXCEPTION 'Found % unhashed direct_requests.payer_identifier rows. Set app.identity_hash_secret before running migration so raw UPI IDs are converted via HMAC-SHA256.', v_raw_count;
      END IF;

      INSERT INTO public.huddle_payer_hashes (huddle_id, order_id, founder_id, explorer_id, payer_hash, created_at)
      SELECT
        id,
        cashfree_order_id,
        founder_id,
        explorer_id,
        encode(
          hmac(
            convert_to('payer:' || lower(btrim(payer_identifier)), 'utf8'),
            convert_to(v_secret, 'utf8'),
            'sha256'
          ),
          'hex'
        ),
        COALESCE(paid_at, created_at, NOW())
      FROM public.direct_requests
      WHERE kind = 'HUDDLE'
        AND payer_identifier IS NOT NULL
        AND btrim(payer_identifier) <> ''
        AND btrim(payer_identifier) !~ '^[0-9a-fA-F]{64}$'
      ON CONFLICT (huddle_id) DO NOTHING;
    END IF;
  END IF;
END $$;

ALTER TABLE public.direct_requests DROP COLUMN IF EXISTS payer_identifier;
ALTER TABLE public.huddle_orders DROP COLUMN IF EXISTS payer_identifier;

-- Indexes on founder_trust shared-account detection columns (B9)
CREATE INDEX IF NOT EXISTS idx_founder_trust_phone_hash
  ON public.founder_trust(verified_phone_hash)
  WHERE verified_phone_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_founder_trust_linkedin_url
  ON public.founder_trust(verified_linkedin_url)
  WHERE verified_linkedin_url IS NOT NULL;

COMMIT;
