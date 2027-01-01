-- ============================================================================
-- Migration 0002: Enterprise RBAC Matrix, Default Expense Categories,
-- October 2026 Historical Rule (v1: all_calendar_days rent) &
-- New-Period Default Rule (v2: working_days rent from 2026-11-01)
-- ============================================================================

INSERT INTO companies (id, code, name_en, name_ar, default_currency, timezone)
VALUES (
  '00000000-0000-4000-8000-000000000001',
  'ITEJAHAT',
  'Itejahat Delivery Services',
  'اتجاهات لخدمات التوصيل',
  'AED',
  'Asia/Dubai'
) ON CONFLICT (code) DO NOTHING;

-- 1. Roles (8 enterprise roles)
INSERT INTO roles (code, name_en, name_ar, description) VALUES
  ('owner',              'Owner',                'المالك',              'Unrestricted operational, financial, rule, closing, and reopening authority'),
  ('system_admin',       'System Administrator', 'مدير النظام',         'User management, system settings, backups, imports, and technical operations'),
  ('operations_manager', 'Operations Manager',   'مدير العمليات',       'Daily operations approval, driver/route oversight, operational reports'),
  ('accountant',         'Accountant',           'المحاسب',             'Financial ledger, COD reconciliation, debts, deductions, closing execution'),
  ('fleet_manager',      'Fleet Manager',        'مدير الأسطول',        'Vehicles, assignments, fuel, preventive maintenance, traffic fines'),
  ('supervisor',         'Supervisor',           'المشرف',              'Team daily work entry verification and shift/route monitoring'),
  ('driver',             'Driver',               'المندوب',             'Self-service daily draft submission, own performance, debts, and statements'),
  ('auditor',            'Read-only Auditor',    'مدقق قراءة فقط',      'Immutable read-only access across records, snapshots, and audit logs')
ON CONFLICT (code) DO NOTHING;

-- 2. Granular Permissions
INSERT INTO permissions (code, module, action, description_en, description_ar) VALUES
  ('dashboard:read',        'dashboard',    'read',     'View executive dashboard', 'عرض لوحة الأداء التنفيذية'),
  ('daily:read',            'daily',        'read',     'View daily work records', 'عرض السجلات اليومية'),
  ('daily:write_draft',     'daily',        'write',    'Create and edit daily drafts', 'إنشاء وتعديل مسودات اليوم'),
  ('daily:submit',          'daily',        'submit',   'Submit daily records for review', 'اعتماد إرسال اليوم للمراجعة'),
  ('daily:approve',         'daily',        'approve',  'Approve submitted daily records', 'الموافقة على السجلات اليومية'),
  ('daily:lock',            'daily',        'lock',     'Lock daily records', 'قفل السجلات اليومية'),
  ('daily:reopen',          'daily',        'reopen',   'Reopen locked daily records with reason', 'إعادة فتح يوم مقفل مع سبب'),
  ('income:read',           'income',       'read',     'View income and commissions', 'عرض الدخل والعمولات'),
  ('income:write',          'income',       'write',    'Create or adjust income entries', 'إضافة وتعديل قيود الدخل'),
  ('rules:read',            'rules',        'read',     'View effective-dated financial rules', 'عرض القواعد المالية'),
  ('rules:write',           'rules',        'write',    'Create new effective-dated rule versions', 'إنشاء إصدارات قواعد مالية جديدة'),
  ('expenses:read',         'expenses',     'read',     'View operating and vehicle expenses', 'عرض المصروفات'),
  ('expenses:write',        'expenses',     'write',    'Record and approve expenses', 'تسجيل واعتماد المصروفات'),
  ('cod:read',              'cod',          'read',     'View COD and Cancel Cash', 'عرض مبالغ التحصيل والنقد الملغي'),
  ('cod:write',             'cod',          'write',    'Record COD deposits and reconciliations', 'تسجيل إيداعات وتسويات COD'),
  ('fleet:read',            'fleet',        'read',     'View vehicles and maintenance', 'عرض المركبات والصيانة'),
  ('fleet:write',           'fleet',        'write',    'Manage vehicles, assignments, and maintenance', 'إدارة المركبات والتعيينات والصيانة'),
  ('fines:read',            'fines',        'read',     'View traffic fines', 'عرض المخالفات المرورية'),
  ('fines:write',           'fines',        'write',    'Manage traffic fines and disputes', 'إدارة المخالفات والاعتراضات'),
  ('debts:read',            'debts',        'read',     'View debts and deductions', 'عرض الديون والخصومات'),
  ('debts:write',           'debts',        'write',    'Record debts, repayments, and deductions', 'تسجيل الديون والسداد والخصومات'),
  ('closing:execute',       'closing',      'execute',  'Execute monthly closing and lock period', 'تنفيذ الإقفال الشهري'),
  ('closing:reopen',        'closing',      'reopen',   'Reopen a closed accounting period', 'إعادة فتح فترة مقفلة'),
  ('reports:read',          'reports',      'read',     'Preview and export reports', 'معاينة وتصدير التقارير'),
  ('imports:execute',       'imports',      'execute',  'Stage, validate, and commit imports', 'استيراد ومطابقة البيانات'),
  ('imports:rollback',      'imports',      'rollback', 'Rollback committed import batches', 'التراجع عن دفعات الاستيراد'),
  ('audit:read',            'audit',        'read',     'View immutable audit logs', 'عرض سجل التدقيق'),
  ('users:manage',          'users',        'manage',   'Manage users, roles, and permissions', 'إدارة المستخدمين والصلاحيات'),
  ('backup:manage',         'backup',       'manage',   'Manage backup and restore operations', 'إدارة النسخ الاحتياطي والاستعادة')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.code = 'owner'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'dashboard:read','daily:read','daily:approve','daily:lock','income:read','income:write',
  'rules:read','rules:write','expenses:read','expenses:write','cod:read','cod:write',
  'fleet:read','fines:read','fines:write','debts:read','debts:write','closing:execute',
  'reports:read','imports:execute','audit:read'
) WHERE r.code = 'accountant'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'dashboard:read','daily:read','daily:write_draft','daily:submit','daily:approve','daily:lock',
  'income:read','rules:read','expenses:read','expenses:write','cod:read','cod:write',
  'fleet:read','fines:read','reports:read','imports:execute','audit:read'
) WHERE r.code = 'operations_manager'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'dashboard:read','daily:read','expenses:read','expenses:write','fleet:read','fleet:write',
  'fines:read','fines:write','reports:read','imports:execute','audit:read'
) WHERE r.code = 'fleet_manager'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'dashboard:read','daily:read','daily:write_draft','daily:submit','daily:reopen',
  'rules:read','reports:read','imports:execute','imports:rollback','audit:read','users:manage','backup:manage'
) WHERE r.code = 'system_admin'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'dashboard:read','daily:read','daily:write_draft','daily:submit','daily:approve',
  'expenses:read','cod:read','fleet:read','reports:read'
) WHERE r.code = 'supervisor'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'dashboard:read','daily:read','daily:write_draft','daily:submit','income:read',
  'expenses:read','expenses:write','cod:read','cod:write','fines:read','debts:read','reports:read'
) WHERE r.code = 'driver'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'dashboard:read','daily:read','income:read','rules:read','expenses:read','cod:read',
  'fleet:read','fines:read','debts:read','reports:read','audit:read'
) WHERE r.code = 'auditor'
ON CONFLICT DO NOTHING;

-- 3. Default System Expense Categories
INSERT INTO expense_categories (company_id, code, name_en, name_ar, parent_group, is_system) VALUES
  ('00000000-0000-4000-8000-000000000001', 'FUEL',         'Fuel',                   'البترول',              'operating', true),
  ('00000000-0000-4000-8000-000000000001', 'RENT',         'Vehicle Rental',         'إيجار المركبة',        'operating', true),
  ('00000000-0000-4000-8000-000000000001', 'SALIK',        'Salik / Tolls',          'سالك / رسوم المرور',   'operating', true),
  ('00000000-0000-4000-8000-000000000001', 'PARKING',      'Parking',                'مواقف السيارات',       'operating', true),
  ('00000000-0000-4000-8000-000000000001', 'WASHING',      'Vehicle Washing',        'غسيل المركبة',         'operating', true),
  ('00000000-0000-4000-8000-000000000001', 'MOBILE_DATA',  'Mobile & Data',          'الاتصالات والإنترنت',  'operating', true),
  ('00000000-0000-4000-8000-000000000001', 'MEALS',        'Meals',                  'الوجبات',              'operating', true),
  ('00000000-0000-4000-8000-000000000001', 'SUPPLIES',     'Delivery Supplies',      'مستلزمات التوصيل',     'operating', true),
  ('00000000-0000-4000-8000-000000000001', 'MISC_OP',      'Miscellaneous Operating','مصروفات تشغيلية أخرى', 'operating', true),
  ('00000000-0000-4000-8000-000000000001', 'MAINTENANCE',  'Routine Maintenance',    'الصيانة الدورية',      'vehicle',   true),
  ('00000000-0000-4000-8000-000000000001', 'REPAIR',       'Emergency Repair',       'إصلاح طارئ',           'vehicle',   true),
  ('00000000-0000-4000-8000-000000000001', 'TYRES',        'Tyres',                  'الإطارات',             'vehicle',   true),
  ('00000000-0000-4000-8000-000000000001', 'OIL_CHANGE',   'Oil Change',             'تغيير الزيت',          'vehicle',   true),
  ('00000000-0000-4000-8000-000000000001', 'BATTERY',      'Battery',                'البطارية',             'vehicle',   true),
  ('00000000-0000-4000-8000-000000000001', 'TOWING',       'Towing',                 'السحب والقطر',         'vehicle',   true),
  ('00000000-0000-4000-8000-000000000001', 'REGISTRATION', 'Registration',           'التسجيل',              'vehicle',   true),
  ('00000000-0000-4000-8000-000000000001', 'INSURANCE',    'Insurance Allocation',   'تخصيص التأمين',        'vehicle',   true),
  ('00000000-0000-4000-8000-000000000001', 'INSPECTION',   'Technical Inspection',   'الفحص الفني',          'vehicle',   true)
ON CONFLICT (company_id, code) DO NOTHING;

-- 4. Effective-Dated Rules:
--    v1: Historical October 2026 Rule (all_calendar_days rent = AED 1,240 & Net = AED 1,890)
--    v2: Enterprise Default from 2026-11-01 onward (working_days rent = AED 0 on leave)
INSERT INTO effective_dated_financial_rules (
  id, company_id, client_id, version, rule_name,
  effective_from, effective_to, currency,
  commission_mode, per_delivered_amount, fixed_daily_amount,
  fuel_per_workday, rent_mode, rent_per_day,
  cancel_cash_policy, order_reconcile_mode,
  target_delivery_rate, target_return_rate, target_daily_delivered, target_daily_net, target_profit_margin,
  grade_rules_json, change_reason
) VALUES
(
  '00000000-0000-4000-8000-000000000101',
  '00000000-0000-4000-8000-000000000001',
  NULL,
  1,
  'October 2026 Historical Report Rule',
  '2026-10-01',
  '2026-10-31',
  'AED',
  'per_delivered', 10.00, 0.00,
  100.00, 'all_calendar_days', 40.00,
  'track_separately', 'strict',
  80.00, 20.00, 25, 110.00, 40.00,
  '{"excellent":{"minRate":85,"minMargin":45},"strong":{"minRate":75,"minMargin":35},"stable":{"minRate":65,"minNet":0},"risk":{"minRate":0}}'::jsonb,
  'Historical baseline extracted from October 2026 PDF report: AED 40/day vehicle rent applied across all 31 calendar days.'
),
(
  '00000000-0000-4000-8000-000000000102',
  '00000000-0000-4000-8000-000000000001',
  NULL,
  2,
  'Enterprise Standard Rule (Working-Day Rental Default)',
  '2026-11-01',
  NULL,
  'AED',
  'per_delivered', 10.00, 0.00,
  100.00, 'working_days', 40.00,
  'track_separately', 'strict',
  80.00, 20.00, 25, 110.00, 40.00,
  '{"excellent":{"minRate":85,"minMargin":45},"strong":{"minRate":75,"minMargin":35},"stable":{"minRate":65,"minNet":0},"risk":{"minRate":0}}'::jsonb,
  'Enterprise default policy effective 2026-11-01: leave days carry zero automatic fuel and zero automatic vehicle rental deduction.'
)
ON CONFLICT DO NOTHING;
