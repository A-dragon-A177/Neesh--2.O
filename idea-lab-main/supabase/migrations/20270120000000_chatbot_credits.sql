-- RAG Chatbot Credits (per-project Higgsfield-style credit balance & ledger)
-- Safe to run multiple times.

BEGIN;

CREATE TABLE IF NOT EXISTS public.chatbot_credit_balances (
  project_id UUID PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  credits_remaining INT NOT NULL DEFAULT 0 CHECK (credits_remaining >= 0),
  credits_used INT NOT NULL DEFAULT 0 CHECK (credits_used >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.chatbot_credit_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  delta INT NOT NULL,
  amount_dollars NUMERIC(10,2) NOT NULL DEFAULT 0,
  pack_id VARCHAR(32),
  reason VARCHAR(64) NOT NULL,
  payment_ref VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chatbot_credit_ledger_project
  ON public.chatbot_credit_ledger (project_id, created_at DESC);

-- RLS enabled, backend service_role only (consistent with Commit A security policy)
ALTER TABLE public.chatbot_credit_balances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.chatbot_credit_balances FROM anon, authenticated;

ALTER TABLE public.chatbot_credit_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.chatbot_credit_ledger FROM anon, authenticated;

COMMIT;
