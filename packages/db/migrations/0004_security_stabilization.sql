-- ============================================================================
-- Migration 0004: Security & Production Readiness Stabilization
-- 1. Purge shared demo credentials and revoke all prior sessions
-- 2. Add auth_lockouts table for login rate limiting and temporary lockout
-- 3. Add idempotency_keys table for double-submit prevention
-- 4. Seed remaining enterprise RBAC roles (without shared passwords)
-- ============================================================================

-- 1. Immediately revoke all prior sessions and purge any legacy shared demo hashes
UPDATE sessions
SET revoked_at = now(), updated_at = now()
WHERE revoked_at IS NULL;

DELETE FROM accounts
WHERE provider_id = 'credentials'
  AND (password_hash IS NULL OR password_hash LIKE 'itejahat_v1_salt:%');

-- 2. Login rate-limiting & temporary lockout store
CREATE TABLE IF NOT EXISTS auth_lockouts (
  key text PRIMARY KEY,
  failed_count int NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_lockouts_locked_idx ON auth_lockouts (locked_until) WHERE locked_until IS NOT NULL;

-- 3. Transactional idempotency store to prevent duplicate submissions
CREATE TABLE IF NOT EXISTS idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  idempotency_key text NOT NULL,
  request_hash text NOT NULL,
  response_status int NOT NULL,
  response_body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, user_id, endpoint, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idempotency_keys_created_idx ON idempotency_keys (created_at);

-- 4. Ensure all 8 enterprise RBAC roles exist cleanly
INSERT INTO users (id, email, email_verified, name, locale, digit_preference, is_active) VALUES
  ('00000000-0000-4000-8000-000000000015', 'sysadmin@itejahat.ae',   true, 'System Admin',          'ar', 'latin', true),
  ('00000000-0000-4000-8000-000000000016', 'fleet@itejahat.ae',      true, 'Fleet Manager',         'ar', 'latin', true),
  ('00000000-0000-4000-8000-000000000017', 'supervisor@itejahat.ae', true, 'Operations Supervisor', 'ar', 'latin', true),
  ('00000000-0000-4000-8000-000000000018', 'auditor@itejahat.ae',    true, 'Read-Only Auditor',     'ar', 'latin', true)
ON CONFLICT (email) DO NOTHING;

INSERT INTO user_roles (user_id, role_id, company_id, driver_id)
SELECT '00000000-0000-4000-8000-000000000015'::uuid, id, '00000000-0000-4000-8000-000000000001'::uuid, NULL FROM roles WHERE code = 'system_admin'
ON CONFLICT (user_id, role_id, company_id) DO NOTHING;

INSERT INTO user_roles (user_id, role_id, company_id, driver_id)
SELECT '00000000-0000-4000-8000-000000000016'::uuid, id, '00000000-0000-4000-8000-000000000001'::uuid, NULL FROM roles WHERE code = 'fleet_manager'
ON CONFLICT (user_id, role_id, company_id) DO NOTHING;

INSERT INTO user_roles (user_id, role_id, company_id, driver_id)
SELECT '00000000-0000-4000-8000-000000000017'::uuid, id, '00000000-0000-4000-8000-000000000001'::uuid, NULL FROM roles WHERE code = 'supervisor'
ON CONFLICT (user_id, role_id, company_id) DO NOTHING;

INSERT INTO user_roles (user_id, role_id, company_id, driver_id)
SELECT '00000000-0000-4000-8000-000000000018'::uuid, id, '00000000-0000-4000-8000-000000000001'::uuid, NULL FROM roles WHERE code = 'auditor'
ON CONFLICT (user_id, role_id, company_id) DO NOTHING;

-- 5. Record credential rotation & stabilization event in audit_logs
INSERT INTO audit_logs (company_id, actor_role, action, entity_type, entity_id, after_state, reason)
VALUES (
  '00000000-0000-4000-8000-000000000001',
  'system',
  'security.credentials_rotated',
  'accounts',
  'legacy_demo_credentials',
  '{"sharedPasswordsDisabled": true, "sessionsRevoked": true}'::jsonb,
  'Phase 2 security stabilization: disabled shared demo credentials and revoked prior sessions.'
);
