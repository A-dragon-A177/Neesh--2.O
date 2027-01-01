-- Every question a visitor asks the Spotlight chatbot, with the answer it gave.
-- Private to the founder. Kept apart from spotlight_visitor_questions, because replies there are shown publicly as FAQs.
-- No name, email or user id is stored.

BEGIN;

CREATE TABLE IF NOT EXISTS public.chatbot_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  -- The same question in small letters without punctuation, so repeats can be counted together.
  question_key TEXT NOT NULL,
  answer TEXT,
  -- BUSY means the AI was down, not that the founder's page lacked the answer.
  status TEXT NOT NULL CHECK (status IN ('ANSWERED', 'NOT_ANSWERED', 'BUSY')),
  -- The founder's own answer, taught to the chatbot.
  founder_answer TEXT,
  founder_answered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chatbot_questions_project
  ON public.chatbot_questions (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chatbot_questions_key
  ON public.chatbot_questions (project_id, question_key);

ALTER TABLE public.chatbot_questions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.chatbot_questions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.chatbot_questions TO service_role;

COMMIT;
