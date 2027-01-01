-- ============================================================================
-- Migration 0005: Persisted Multi-Turn AI Assistant Threads & Messages
-- Scoped strictly to company_id + user_id with cascading thread cleanup
-- ============================================================================

CREATE TABLE IF NOT EXISTS ai_chat_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_preset text NOT NULL CHECK (
    role_preset IN ('financial_controller', 'operations_advisor', 'audit_reviewer', 'quick_dispatcher')
  ),
  model_id text NOT NULL CHECK (
    model_id IN ('gemini-4-hydrogen', 'gemini-3.1-flash-lite')
  ),
  title text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_chat_threads_user_updated_idx
  ON ai_chat_threads (company_id, user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS ai_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES ai_chat_threads(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES companies(id),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'model')),
  model_id text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_chat_messages_thread_created_idx
  ON ai_chat_messages (thread_id, created_at ASC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ai_studio_app_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ai_chat_threads, ai_chat_messages TO ai_studio_app_user;
  END IF;
END $$;
