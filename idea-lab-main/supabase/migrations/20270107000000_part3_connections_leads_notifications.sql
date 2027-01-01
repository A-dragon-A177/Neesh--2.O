-- Part 3: Connections, Leads Inbox, Private Access Chat, In-App Notifications & Email Preferences
-- Safe to run multiple times (IF NOT EXISTS).

BEGIN;

-- 1. Founder bio on users & founder private notes on audience_members
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS bio TEXT;

ALTER TABLE audience_members
  ADD COLUMN IF NOT EXISTS founder_note TEXT;

-- 2. Follow a startup
CREATE TABLE IF NOT EXISTS startup_follows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, project_id)
);

CREATE INDEX IF NOT EXISTS idx_startup_follows_user ON startup_follows (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_startup_follows_project ON startup_follows (project_id);

-- 3. Bookmark/save a Spark or Spotlight
CREATE TABLE IF NOT EXISTS user_bookmarks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('SPARK', 'SPOTLIGHT')),
  target_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS idx_user_bookmarks_user ON user_bookmarks (user_id, created_at DESC);

-- 4. Private 1:1 access chat after founder accepts an access request (NOT a Huddle, never affects grades)
CREATE TABLE IF NOT EXISTS access_chats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audience_member_id UUID UNIQUE NOT NULL REFERENCES audience_members(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  founder_id UUID NOT NULL,
  explorer_user_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED', 'BLOCKED')),
  closed_by UUID,
  blocked_by UUID,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_access_chats_participants ON access_chats (founder_id, explorer_user_id);

CREATE TABLE IF NOT EXISTS access_chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id UUID NOT NULL REFERENCES access_chats(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL,
  body TEXT NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_access_chat_messages_chat ON access_chat_messages (chat_id, created_at ASC);

-- 5. In-app notifications with deduplication
CREATE TABLE IF NOT EXISTS in_app_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT,
  dedup_key TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_in_app_notifications_dedup
  ON in_app_notifications (user_id, dedup_key)
  WHERE dedup_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_in_app_notifications_user_created
  ON in_app_notifications (user_id, created_at DESC);

-- 6. Selective email notification preferences + unsubscribe token
CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id UUID PRIMARY KEY,
  comments_replies BOOLEAN NOT NULL DEFAULT true,
  reviews_ratings BOOLEAN NOT NULL DEFAULT true,
  leads_access BOOLEAN NOT NULL DEFAULT true,
  access_messages BOOLEAN NOT NULL DEFAULT true,
  huddles_updates BOOLEAN NOT NULL DEFAULT true,
  grade_changes BOOLEAN NOT NULL DEFAULT true,
  marketing_digest BOOLEAN NOT NULL DEFAULT true,
  unsubscribe_token TEXT UNIQUE NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Strict Row-Level Security: backend service_role only (no direct browser tampering)
ALTER TABLE startup_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE access_chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE access_chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE in_app_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE startup_follows FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE user_bookmarks FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE access_chats FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE access_chat_messages FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE in_app_notifications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE notification_preferences FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE startup_follows TO service_role;
GRANT ALL ON TABLE user_bookmarks TO service_role;
GRANT ALL ON TABLE access_chats TO service_role;
GRANT ALL ON TABLE access_chat_messages TO service_role;
GRANT ALL ON TABLE in_app_notifications TO service_role;
GRANT ALL ON TABLE notification_preferences TO service_role;

COMMIT;
