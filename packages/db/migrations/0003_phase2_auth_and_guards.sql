-- ============================================================================
-- Migration 0003: Phase 2 Auth Linkage, Order Over-Allocation Guard,
-- Fleet Vehicle Seed, and Initial Enterprise RBAC User Accounts (No Passwords)
-- ============================================================================

-- 1. Firebase Auth UID linkage on users
ALTER TABLE users ADD COLUMN IF NOT EXISTS firebase_uid text UNIQUE;

-- 2. Strict database constraint rejecting order over-allocation
ALTER TABLE delivery_metrics DROP CONSTRAINT IF EXISTS chk_delivery_no_over_allocation;
ALTER TABLE delivery_metrics
  ADD CONSTRAINT chk_delivery_no_over_allocation
  CHECK (
    orders_delivered + orders_returned + orders_pending +
    orders_cancelled + orders_rescheduled + orders_rejected + orders_damaged <= orders_received
  );

-- 3. Default Company Vehicle & Assignment for Mahmoud Saber (DRV-001)
INSERT INTO drivers (id, company_id, employee_code, name_en, name_ar, status, joined_at)
VALUES (
  '00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000001',
  'DRV-001',
  'Mahmoud Saber',
  'محمود صابر',
  'active',
  '2026-10-01'
) ON CONFLICT (company_id, employee_code) DO NOTHING;

INSERT INTO vehicles (
  id, company_id, plate_number, internal_number, make, model, model_year,
  ownership_type, daily_rent, fuel_type, status
) VALUES (
  '00000000-0000-4000-8000-000000000501',
  '00000000-0000-4000-8000-000000000001',
  'DXB-40218',
  'VEH-001',
  'Toyota',
  'Hiace',
  2024,
  'rented',
  40.00,
  'petrol',
  'active'
) ON CONFLICT (company_id, plate_number) DO NOTHING;

INSERT INTO vehicle_assignments (
  id, company_id, vehicle_id, driver_id, assigned_from, assigned_to, notes
) VALUES (
  '00000000-0000-4000-8000-000000000601',
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000501',
  '00000000-0000-4000-8000-000000000201',
  '2026-10-01',
  NULL,
  'Primary vehicle assignment for Mahmoud Saber'
) ON CONFLICT DO NOTHING;

-- 4. Enterprise Operational Users + RBAC Role Mappings (Identity via Firebase Auth; no shared passwords)
INSERT INTO users (id, email, email_verified, name, locale, digit_preference, is_active) VALUES
  ('00000000-0000-4000-8000-000000000010', 'bootstrap-owner@itejahat.local', true, 'Platform Owner', 'ar', 'latin', true),
  ('00000000-0000-4000-8000-000000000011', 'owner@itejahat.ae',      true, 'أحمد المنصوري (المالك)', 'ar', 'latin', true),
  ('00000000-0000-4000-8000-000000000012', 'ops@itejahat.ae',        true, 'خالد العتيبي (العمليات)','ar', 'latin', true),
  ('00000000-0000-4000-8000-000000000013', 'accountant@itejahat.ae', true, 'نورة الشامسي (المحاسب)', 'ar', 'latin', true),
  ('00000000-0000-4000-8000-000000000014', 'driver@itejahat.ae',     true, 'محمود صابر (المندوب)',   'ar', 'latin', true),
  ('00000000-0000-4000-8000-000000000015', 'sysadmin@itejahat.ae',   true, 'System Admin',           'ar', 'latin', true),
  ('00000000-0000-4000-8000-000000000016', 'fleet@itejahat.ae',      true, 'Fleet Manager',          'ar', 'latin', true),
  ('00000000-0000-4000-8000-000000000017', 'supervisor@itejahat.ae', true, 'Operations Supervisor',  'ar', 'latin', true),
  ('00000000-0000-4000-8000-000000000018', 'auditor@itejahat.ae',    true, 'Read-Only Auditor',      'ar', 'latin', true)
ON CONFLICT (email) DO NOTHING;

-- Link DRV-001 driver record to driver user account
UPDATE drivers
SET user_id = '00000000-0000-4000-8000-000000000014'
WHERE id = '00000000-0000-4000-8000-000000000201' AND user_id IS NULL;

INSERT INTO user_roles (user_id, role_id, company_id, driver_id)
SELECT '00000000-0000-4000-8000-000000000010'::uuid, id, '00000000-0000-4000-8000-000000000001'::uuid, NULL FROM roles WHERE code = 'owner'
ON CONFLICT (user_id, role_id, company_id) DO NOTHING;

INSERT INTO user_roles (user_id, role_id, company_id, driver_id)
SELECT '00000000-0000-4000-8000-000000000011'::uuid, id, '00000000-0000-4000-8000-000000000001'::uuid, NULL FROM roles WHERE code = 'owner'
ON CONFLICT (user_id, role_id, company_id) DO NOTHING;

INSERT INTO user_roles (user_id, role_id, company_id, driver_id)
SELECT '00000000-0000-4000-8000-000000000012'::uuid, id, '00000000-0000-4000-8000-000000000001'::uuid, NULL FROM roles WHERE code = 'operations_manager'
ON CONFLICT (user_id, role_id, company_id) DO NOTHING;

INSERT INTO user_roles (user_id, role_id, company_id, driver_id)
SELECT '00000000-0000-4000-8000-000000000013'::uuid, id, '00000000-0000-4000-8000-000000000001'::uuid, NULL FROM roles WHERE code = 'accountant'
ON CONFLICT (user_id, role_id, company_id) DO NOTHING;

INSERT INTO user_roles (user_id, role_id, company_id, driver_id)
SELECT '00000000-0000-4000-8000-000000000014'::uuid, id, '00000000-0000-4000-8000-000000000001'::uuid, '00000000-0000-4000-8000-000000000201'::uuid
FROM roles WHERE code = 'driver'
ON CONFLICT (user_id, role_id, company_id) DO NOTHING;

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
