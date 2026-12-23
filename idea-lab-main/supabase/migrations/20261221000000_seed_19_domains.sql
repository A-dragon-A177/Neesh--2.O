-- ============================================================================
-- Seed all 19 canonical Neesh AI Domains (14 Basic + 5 Advanced)
-- Safe & idempotent regardless of prior UUIDs or legacy slugs.
-- ============================================================================

ALTER TABLE domains
  ADD COLUMN IF NOT EXISTS tier VARCHAR(20) NOT NULL DEFAULT 'basic';

-- Normalize legacy seeded names/slugs if they used previous labels
UPDATE domains SET name = 'SaaS', slug = 'saas', tier = 'basic'
WHERE slug IN ('b2b-saas', 'saas');

UPDATE domains SET name = 'SaaS & Dev Tools', slug = 'saas-dev-tools', tier = 'advanced'
WHERE slug IN ('ai-developer-tools', 'ai-devtools', 'saas-dev-tools');

DO $$
DECLARE
  v_domain RECORD;
BEGIN
  FOR v_domain IN
    SELECT * FROM (VALUES
      ('11111111-1111-1111-1111-111111111111'::uuid, 'SaaS', 'saas', 'basic', 8, true),
      ('22222222-2222-2222-2222-222222222222'::uuid, 'FinTech', 'fintech', 'basic', 6, true),
      ('33333333-3333-3333-3333-333333333333'::uuid, 'HealthTech', 'healthtech', 'basic', 5, true),
      ('55555555-5555-5555-5555-555555555555'::uuid, 'EdTech', 'edtech', 'basic', 5, true),
      ('66666666-6666-6666-6666-666666666666'::uuid, 'E-Commerce', 'e-commerce', 'basic', 7, true),
      ('77777777-7777-7777-7777-777777777777'::uuid, 'AI/ML', 'ai-ml', 'basic', 9, true),
      ('88888888-8888-8888-8888-888888888888'::uuid, 'CleanTech', 'cleantech', 'basic', 5, true),
      ('99999999-9999-9999-9999-999999999999'::uuid, 'FoodTech', 'foodtech', 'basic', 5, true),
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'Logistics', 'logistics', 'basic', 5, true),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid, 'Social Media', 'social-media', 'basic', 6, true),
      ('cccccccc-cccc-cccc-cccc-cccccccccccc'::uuid, 'Gaming', 'gaming', 'basic', 5, true),
      ('dddddddd-dddd-dddd-dddd-dddddddddddd'::uuid, 'Real Estate', 'real-estate', 'basic', 5, true),
      ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'::uuid, 'Travel', 'travel', 'basic', 5, true),
      ('ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid, 'Media & Entertainment', 'media-entertainment', 'basic', 5, true),
      ('10101010-1010-1010-1010-101010101010'::uuid, 'AI & Agentic', 'ai-agentic', 'advanced', 7, true),
      ('20202020-2020-2020-2020-202020202020'::uuid, 'FinTech & DeFi', 'fintech-defi', 'advanced', 6, true),
      ('30303030-3030-3030-3030-303030303030'::uuid, 'BioTech & Health', 'biotech-health', 'advanced', 5, true),
      ('40404040-4040-4040-4040-404040404040'::uuid, 'Quantum & Hardware', 'quantum-hardware', 'advanced', 5, true),
      ('44444444-4444-4444-4444-444444444444'::uuid, 'SaaS & Dev Tools', 'saas-dev-tools', 'advanced', 11, true)
    ) AS t(id, name, slug, tier, active_cnt, open_flag)
  LOOP
    IF EXISTS (SELECT 1 FROM domains WHERE slug = v_domain.slug OR id = v_domain.id) THEN
      UPDATE domains
      SET name = v_domain.name,
          slug = v_domain.slug,
          tier = v_domain.tier
      WHERE slug = v_domain.slug OR id = v_domain.id;
    ELSE
      INSERT INTO domains (id, name, slug, tier, active_sprint_founder_count, explorer_signup_open)
      VALUES (v_domain.id, v_domain.name, v_domain.slug, v_domain.tier, v_domain.active_cnt, v_domain.open_flag);
    END IF;
  END LOOP;
END $$;
