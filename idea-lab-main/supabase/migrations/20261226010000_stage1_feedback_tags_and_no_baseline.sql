BEGIN;

-- 1. Persist custom review focus categories on sparks (Item 6)
ALTER TABLE sparks
  ADD COLUMN IF NOT EXISTS feedback_tags TEXT[] NOT NULL DEFAULT ARRAY[
    'Market Feasibility',
    'Pricing & WTP',
    'Competitor Moat',
    'GTM Strategy',
    'Technical Architecture'
  ];

-- 2. Remove Rs 2,500 Founding Explorer earnings baseline default and uncredited amounts (Item 10c)
ALTER TABLE founding_explorer_registrations
  ALTER COLUMN baseline_credit_amount_paise SET DEFAULT 0;

UPDATE founding_explorer_registrations
SET baseline_credit_amount_paise = 0
WHERE COALESCE(earnings_baseline_credited, false) = false
  AND baseline_credit_amount_paise <> 0;

COMMIT;
