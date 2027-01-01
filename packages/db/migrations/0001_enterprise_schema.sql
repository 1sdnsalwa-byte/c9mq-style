-- ============================================================================
-- Itejahat Operations & Financial Control Platform
-- Migration 0001: Complete Enterprise PostgreSQL Schema, Constraints & Triggers
-- Monetary storage: NUMERIC(14,2) in AED (2 decimal places). Never float.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ============================================================================
-- 1. IDENTITY, BETTER AUTH & RBAC
-- ============================================================================

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  email_verified boolean NOT NULL DEFAULT false,
  name text NOT NULL,
  image text,
  locale text NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'en')),
  digit_preference text NOT NULL DEFAULT 'latin' CHECK (digit_preference IN ('latin', 'arabic')),
  mfa_enabled boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  ip_address text,
  user_agent text,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id text NOT NULL,
  provider_id text NOT NULL,
  access_token text,
  refresh_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_id, account_id)
);
CREATE INDEX accounts_user_idx ON accounts (user_id);

CREATE TABLE verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier text NOT NULL,
  value text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  description text,
  is_system boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  module text NOT NULL,
  action text NOT NULL,
  description_en text NOT NULL,
  description_ar text NOT NULL
);

CREATE TABLE role_permissions (
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- ============================================================================
-- 2. ORGANIZATIONAL MASTER DATA
-- ============================================================================

CREATE TABLE companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  trade_license text,
  trn text,
  default_currency char(3) NOT NULL DEFAULT 'AED',
  timezone text NOT NULL DEFAULT 'Asia/Dubai',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  contact_name text,
  contact_phone text,
  settlement_cycle_days int NOT NULL DEFAULT 30 CHECK (settlement_cycle_days > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);

CREATE TABLE drivers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  user_id uuid UNIQUE REFERENCES users(id),
  employee_code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  phone text,
  emirates_id text,
  license_number text,
  license_expiry date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'suspended', 'terminated')),
  joined_at date,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, employee_code)
);
CREATE INDEX drivers_company_status_idx ON drivers (company_id, status) WHERE deleted_at IS NULL;

CREATE TABLE user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  company_id uuid REFERENCES companies(id),
  driver_id uuid REFERENCES drivers(id),
  assigned_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role_id, company_id)
);
CREATE INDEX user_roles_user_idx ON user_roles (user_id);

CREATE TABLE vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  plate_number text NOT NULL,
  internal_number text,
  make text,
  model text,
  model_year int CHECK (model_year IS NULL OR model_year BETWEEN 1990 AND 2100),
  vin text,
  ownership_type text NOT NULL DEFAULT 'rented' CHECK (ownership_type IN ('owned', 'rented', 'leased', 'driver_owned')),
  rental_company text,
  daily_rent numeric(14,2) NOT NULL DEFAULT 0 CHECK (daily_rent >= 0),
  monthly_rent numeric(14,2) CHECK (monthly_rent IS NULL OR monthly_rent >= 0),
  odometer_km int NOT NULL DEFAULT 0 CHECK (odometer_km >= 0),
  fuel_type text NOT NULL DEFAULT 'petrol' CHECK (fuel_type IN ('petrol', 'diesel', 'hybrid', 'electric')),
  insurance_expiry date,
  registration_expiry date,
  inspection_expiry date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'maintenance', 'inactive', 'retired')),
  notes text,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, plate_number)
);
CREATE INDEX vehicles_company_status_idx ON vehicles (company_id, status) WHERE deleted_at IS NULL;

CREATE TABLE vehicle_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  driver_id uuid NOT NULL REFERENCES drivers(id),
  assigned_from date NOT NULL,
  assigned_to date,
  notes text,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (assigned_to IS NULL OR assigned_to >= assigned_from),
  EXCLUDE USING gist (
    vehicle_id WITH =,
    daterange(assigned_from, COALESCE(assigned_to, 'infinity'::date), '[]') WITH &&
  )
);
CREATE INDEX vehicle_assignments_driver_idx ON vehicle_assignments (driver_id, assigned_from);

CREATE TABLE routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  client_id uuid REFERENCES clients(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  emirate text,
  zone text,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  start_time time,
  end_time time,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

-- ============================================================================
-- 3. IMPORTS & STAGING
-- ============================================================================

CREATE TABLE imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  batch_code text NOT NULL UNIQUE,
  source_file text NOT NULL,
  source_format text NOT NULL CHECK (source_format IN ('html_extract', 'xlsx', 'csv', 'json', 'ocr_review', 'manual')),
  file_sha256 text NOT NULL,
  status text NOT NULL DEFAULT 'staged' CHECK (status IN ('staged', 'validated', 'committed', 'failed', 'rolled_back')),
  total_rows int NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
  valid_rows int NOT NULL DEFAULT 0 CHECK (valid_rows >= 0),
  warning_rows int NOT NULL DEFAULT 0 CHECK (warning_rows >= 0),
  error_rows int NOT NULL DEFAULT 0 CHECK (error_rows >= 0),
  error_summary text,
  created_by uuid REFERENCES users(id),
  committed_by uuid REFERENCES users(id),
  rolled_back_by uuid REFERENCES users(id),
  rollback_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  committed_at timestamptz,
  rolled_back_at timestamptz
);

CREATE TABLE import_rows (
  id bigserial PRIMARY KEY,
  import_id uuid NOT NULL REFERENCES imports(id) ON DELETE CASCADE,
  source_row int NOT NULL CHECK (source_row > 0),
  raw_payload jsonb NOT NULL,
  normalized_payload jsonb,
  validation_status text NOT NULL CHECK (validation_status IN ('ok', 'warning', 'error', 'duplicate')),
  warnings text[] NOT NULL DEFAULT '{}',
  errors text[] NOT NULL DEFAULT '{}',
  target_entity text,
  target_entity_id uuid,
  UNIQUE (import_id, source_row)
);
CREATE INDEX import_rows_import_status_idx ON import_rows (import_id, validation_status);

-- ============================================================================
-- 4. EFFECTIVE-DATED FINANCIAL RULES & SYSTEM SETTINGS
-- ============================================================================

CREATE TABLE effective_dated_financial_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  client_id uuid REFERENCES clients(id),
  version int NOT NULL CHECK (version > 0),
  rule_name text NOT NULL,
  effective_from date NOT NULL,
  effective_to date,
  currency char(3) NOT NULL DEFAULT 'AED',
  commission_mode text NOT NULL CHECK (commission_mode IN ('per_delivered', 'fixed_daily', 'imported', 'manual', 'tiered')),
  per_delivered_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (per_delivered_amount >= 0),
  fixed_daily_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (fixed_daily_amount >= 0),
  tiers_json jsonb,
  fuel_per_workday numeric(14,2) NOT NULL DEFAULT 100.00 CHECK (fuel_per_workday >= 0),
  rent_mode text NOT NULL DEFAULT 'working_days' CHECK (rent_mode IN ('working_days', 'all_calendar_days', 'custom_schedule')),
  rent_per_day numeric(14,2) NOT NULL DEFAULT 40.00 CHECK (rent_per_day >= 0),
  rent_custom_dates date[],
  cancel_cash_policy text NOT NULL DEFAULT 'track_separately' CHECK (cancel_cash_policy IN ('track_separately', 'offset_cod_due')),
  order_reconcile_mode text NOT NULL DEFAULT 'strict' CHECK (order_reconcile_mode IN ('strict', 'warn_only')),
  target_delivery_rate numeric(5,2) NOT NULL DEFAULT 80.00 CHECK (target_delivery_rate BETWEEN 0 AND 100),
  target_return_rate numeric(5,2) NOT NULL DEFAULT 20.00 CHECK (target_return_rate BETWEEN 0 AND 100),
  target_daily_delivered int NOT NULL DEFAULT 25 CHECK (target_daily_delivered >= 0),
  target_daily_net numeric(14,2) NOT NULL DEFAULT 110.00,
  target_profit_margin numeric(5,2) NOT NULL DEFAULT 40.00 CHECK (target_profit_margin BETWEEN 0 AND 100),
  grade_rules_json jsonb NOT NULL,
  change_reason text NOT NULL CHECK (length(trim(change_reason)) > 0),
  changed_by uuid REFERENCES users(id),
  approved_by uuid REFERENCES users(id),
  supersedes_rule_id uuid REFERENCES effective_dated_financial_rules(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from),
  UNIQUE (company_id, client_id, version)
);
CREATE INDEX rules_effective_idx ON effective_dated_financial_rules (company_id, effective_from, effective_to);

CREATE OR REPLACE FUNCTION financial_rules_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Financial rules are versioned and cannot be deleted; create a new version instead.';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.version <> OLD.version
       OR NEW.effective_from <> OLD.effective_from
       OR NEW.commission_mode <> OLD.commission_mode
       OR NEW.per_delivered_amount <> OLD.per_delivered_amount
       OR NEW.fixed_daily_amount <> OLD.fixed_daily_amount
       OR NEW.fuel_per_workday <> OLD.fuel_per_workday
       OR NEW.rent_mode <> OLD.rent_mode
       OR NEW.rent_per_day <> OLD.rent_per_day
       OR NEW.cancel_cash_policy <> OLD.cancel_cash_policy
       OR NEW.order_reconcile_mode <> OLD.order_reconcile_mode THEN
      RAISE EXCEPTION 'Existing financial rule parameters cannot be overwritten; insert a new version with change_reason.';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_financial_rules_immutable
  BEFORE UPDATE OR DELETE ON effective_dated_financial_rules
  FOR EACH ROW EXECUTE FUNCTION financial_rules_immutable();

CREATE TABLE commission_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  financial_rule_id uuid NOT NULL REFERENCES effective_dated_financial_rules(id) ON DELETE CASCADE,
  min_delivered int NOT NULL CHECK (min_delivered >= 0),
  max_delivered int CHECK (max_delivered IS NULL OR max_delivered >= min_delivered),
  rate_per_order numeric(14,2) NOT NULL CHECK (rate_per_order >= 0),
  flat_bonus numeric(14,2) NOT NULL DEFAULT 0 CHECK (flat_bonus >= 0),
  sort_order int NOT NULL DEFAULT 1
);

CREATE TABLE system_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES companies(id),
  setting_key text NOT NULL,
  setting_value jsonb NOT NULL,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, setting_key)
);

-- ============================================================================
-- 5. DAILY WORK RECORDS & ORDER RECONCILIATION
-- ============================================================================

CREATE TABLE daily_work_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  work_date date NOT NULL,
  driver_id uuid NOT NULL REFERENCES drivers(id),
  client_id uuid REFERENCES clients(id),
  vehicle_id uuid REFERENCES vehicles(id),
  route_id uuid REFERENCES routes(id),
  shift_id uuid REFERENCES shifts(id),
  supervisor_id uuid REFERENCES users(id),
  rule_id uuid NOT NULL REFERENCES effective_dated_financial_rules(id),
  day_type text NOT NULL CHECK (day_type IN ('workday', 'leave', 'sick_leave', 'public_holiday', 'no_assignment')),
  start_time time,
  end_time time,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'locked', 'archived')),
  notes text,
  voice_transcription text,
  document_reference text,
  source_type text NOT NULL DEFAULT 'manual' CHECK (source_type IN ('manual', 'duplicate', 'import', 'ocr')),
  source_import_id uuid REFERENCES imports(id),
  source_row int,
  submitted_by uuid REFERENCES users(id),
  submitted_at timestamptz,
  approved_by uuid REFERENCES users(id),
  approved_at timestamptz,
  locked_by uuid REFERENCES users(id),
  locked_at timestamptz,
  reopened_by uuid REFERENCES users(id),
  reopened_at timestamptz,
  reopen_reason text,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, driver_id, work_date),
  CHECK (end_time IS NULL OR start_time IS NULL OR end_time >= start_time)
);
CREATE INDEX daily_work_date_idx ON daily_work_records (company_id, work_date);
CREATE INDEX daily_work_driver_date_idx ON daily_work_records (driver_id, work_date);
CREATE INDEX daily_work_status_idx ON daily_work_records (company_id, status);

CREATE TABLE delivery_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  daily_work_record_id uuid NOT NULL UNIQUE REFERENCES daily_work_records(id) ON DELETE CASCADE,
  orders_received int NOT NULL DEFAULT 0 CHECK (orders_received >= 0),
  orders_assigned int NOT NULL DEFAULT 0 CHECK (orders_assigned >= 0),
  orders_delivered int NOT NULL DEFAULT 0 CHECK (orders_delivered >= 0),
  orders_attempted int NOT NULL DEFAULT 0 CHECK (orders_attempted >= 0),
  orders_returned int NOT NULL DEFAULT 0 CHECK (orders_returned >= 0),
  orders_cancelled int NOT NULL DEFAULT 0 CHECK (orders_cancelled >= 0),
  orders_rescheduled int NOT NULL DEFAULT 0 CHECK (orders_rescheduled >= 0),
  orders_rejected int NOT NULL DEFAULT 0 CHECK (orders_rejected >= 0),
  orders_pending int NOT NULL DEFAULT 0 CHECK (orders_pending >= 0),
  orders_damaged int NOT NULL DEFAULT 0 CHECK (orders_damaged >= 0),
  cash_orders int NOT NULL DEFAULT 0 CHECK (cash_orders >= 0),
  prepaid_orders int NOT NULL DEFAULT 0 CHECK (prepaid_orders >= 0),
  accounted_total int GENERATED ALWAYS AS (
    orders_delivered + orders_returned + orders_pending + orders_cancelled + orders_rescheduled + orders_rejected + orders_damaged
  ) STORED,
  discrepancy int GENERATED ALWAYS AS (
    orders_received - (orders_delivered + orders_returned + orders_pending + orders_cancelled + orders_rescheduled + orders_rejected + orders_damaged)
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (cash_orders + prepaid_orders <= orders_received)
);

-- ============================================================================
-- 6. DOUBLE-AWARE OPERATIONAL LEDGER: INCOME, EXPENSES, COD
-- ============================================================================

CREATE TABLE commission_statements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  client_id uuid REFERENCES clients(id),
  driver_id uuid NOT NULL REFERENCES drivers(id),
  statement_number text NOT NULL,
  period_start date NOT NULL,
  period_end date NOT NULL,
  imported_total numeric(14,2) NOT NULL CHECK (imported_total >= 0),
  currency char(3) NOT NULL DEFAULT 'AED',
  import_id uuid REFERENCES imports(id),
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'confirmed', 'disputed')),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (period_end >= period_start),
  UNIQUE (company_id, statement_number)
);

CREATE TABLE income_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  driver_id uuid NOT NULL REFERENCES drivers(id),
  client_id uuid REFERENCES clients(id),
  daily_work_record_id uuid REFERENCES daily_work_records(id),
  commission_statement_id uuid REFERENCES commission_statements(id),
  entry_date date NOT NULL,
  income_type text NOT NULL CHECK (income_type IN (
    'commission_expected', 'commission_confirmed', 'bonus', 'incentive',
    'overtime', 'other_income', 'reimbursement', 'manual_adjustment', 'reversal'
  )),
  amount numeric(14,2) NOT NULL,
  currency char(3) NOT NULL DEFAULT 'AED',
  description text NOT NULL DEFAULT '',
  reference_number text,
  approval_status text NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  reconciliation_status text NOT NULL DEFAULT 'unreconciled' CHECK (reconciliation_status IN ('unreconciled', 'matched', 'variance')),
  reverses_entry_id uuid REFERENCES income_entries(id),
  source_import_id uuid REFERENCES imports(id),
  source_row int,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((income_type = 'reversal') = (reverses_entry_id IS NOT NULL)),
  CHECK (income_type IN ('manual_adjustment', 'reversal') OR amount >= 0)
);
CREATE UNIQUE INDEX income_entries_one_reversal_idx ON income_entries (reverses_entry_id) WHERE reverses_entry_id IS NOT NULL;
CREATE INDEX income_entries_date_driver_idx ON income_entries (company_id, entry_date, driver_id);

CREATE TABLE expense_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  parent_group text NOT NULL CHECK (parent_group IN ('operating', 'vehicle', 'obligation')),
  is_system boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE expense_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  driver_id uuid REFERENCES drivers(id),
  vehicle_id uuid REFERENCES vehicles(id),
  client_id uuid REFERENCES clients(id),
  daily_work_record_id uuid REFERENCES daily_work_records(id),
  category_id uuid NOT NULL REFERENCES expense_categories(id),
  entry_date date NOT NULL,
  amount numeric(14,2) NOT NULL,
  currency char(3) NOT NULL DEFAULT 'AED',
  payment_method text NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'card', 'bank_transfer', 'salary_offset', 'company_account', 'unpaid_accrual')),
  payer text NOT NULL DEFAULT 'driver' CHECK (payer IN ('driver', 'company', 'shared')),
  beneficiary text,
  reference_number text,
  description text NOT NULL DEFAULT '',
  payment_status text NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid', 'unpaid', 'partial')),
  due_date date,
  approval_status text NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  reconciliation_status text NOT NULL DEFAULT 'unreconciled' CHECK (reconciliation_status IN ('unreconciled', 'matched', 'disputed')),
  reverses_entry_id uuid REFERENCES expense_entries(id),
  source_import_id uuid REFERENCES imports(id),
  source_row int,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((reverses_entry_id IS NOT NULL) OR amount >= 0)
);
CREATE UNIQUE INDEX expense_entries_one_reversal_idx ON expense_entries (reverses_entry_id) WHERE reverses_entry_id IS NOT NULL;
CREATE INDEX expense_entries_date_driver_idx ON expense_entries (company_id, entry_date, driver_id);
CREATE INDEX expense_entries_vehicle_idx ON expense_entries (vehicle_id, entry_date);

CREATE TABLE fuel_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  expense_entry_id uuid NOT NULL UNIQUE REFERENCES expense_entries(id),
  vehicle_id uuid REFERENCES vehicles(id),
  driver_id uuid NOT NULL REFERENCES drivers(id),
  daily_work_record_id uuid REFERENCES daily_work_records(id),
  fuel_date date NOT NULL,
  liters numeric(10,3) CHECK (liters IS NULL OR liters >= 0),
  price_per_liter numeric(10,3) CHECK (price_per_liter IS NULL OR price_per_liter >= 0),
  total_amount numeric(14,2) NOT NULL CHECK (total_amount >= 0),
  odometer_km int CHECK (odometer_km IS NULL OR odometer_km >= 0),
  station_name text,
  receipt_number text,
  is_default_allocation boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fuel_entries_date_idx ON fuel_entries (company_id, fuel_date);

CREATE TABLE cod_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  driver_id uuid NOT NULL REFERENCES drivers(id),
  client_id uuid REFERENCES clients(id),
  daily_work_record_id uuid REFERENCES daily_work_records(id),
  tx_date date NOT NULL,
  cod_expected numeric(14,2) NOT NULL DEFAULT 0 CHECK (cod_expected >= 0),
  cod_collected numeric(14,2) NOT NULL DEFAULT 0 CHECK (cod_collected >= 0),
  cod_deposited numeric(14,2) NOT NULL DEFAULT 0 CHECK (cod_deposited >= 0),
  cancel_cash numeric(14,2) NOT NULL DEFAULT 0 CHECK (cancel_cash >= 0),
  cod_adjustment numeric(14,2) NOT NULL DEFAULT 0,
  cod_variance numeric(14,2) GENERATED ALWAYS AS (cod_collected + cod_adjustment - cod_deposited) STORED,
  deposit_reference text,
  deposit_date date,
  recipient_name text,
  reconciliation_status text NOT NULL DEFAULT 'pending' CHECK (reconciliation_status IN ('pending', 'matched', 'shortage', 'surplus', 'adjusted')),
  is_summary_baseline boolean NOT NULL DEFAULT false,
  notes text,
  reverses_tx_id uuid REFERENCES cod_transactions(id),
  source_import_id uuid REFERENCES imports(id),
  source_row int,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (reverses_tx_id IS NOT NULL OR cod_deposited <= cod_collected + cod_adjustment)
);
CREATE UNIQUE INDEX cod_one_reversal_idx ON cod_transactions (reverses_tx_id) WHERE reverses_tx_id IS NOT NULL;
CREATE INDEX cod_driver_date_idx ON cod_transactions (company_id, driver_id, tx_date);

-- ============================================================================
-- 7. FLEET MAINTENANCE, TRAFFIC FINES, DEBTS & DEDUCTIONS
-- ============================================================================

CREATE TABLE maintenance_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  service_category text NOT NULL CHECK (service_category IN ('oil_change', 'tyres', 'battery', 'brake_service', 'general_service', 'registration_renewal', 'insurance_renewal', 'inspection_renewal', 'other')),
  interval_days int CHECK (interval_days IS NULL OR interval_days > 0),
  interval_km int CHECK (interval_km IS NULL OR interval_km > 0),
  last_service_date date,
  last_service_odometer int,
  next_due_date date,
  next_due_odometer int,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE maintenance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  driver_id uuid REFERENCES drivers(id),
  schedule_id uuid REFERENCES maintenance_schedules(id),
  expense_entry_id uuid REFERENCES expense_entries(id),
  service_date date NOT NULL,
  service_category text NOT NULL CHECK (service_category IN ('preventive', 'emergency_repair', 'tyres', 'oil_change', 'battery', 'towing', 'registration', 'insurance', 'inspection', 'other')),
  description text NOT NULL,
  parts_cost numeric(14,2) NOT NULL DEFAULT 0 CHECK (parts_cost >= 0),
  labour_cost numeric(14,2) NOT NULL DEFAULT 0 CHECK (labour_cost >= 0),
  total_cost numeric(14,2) GENERATED ALWAYS AS (parts_cost + labour_cost) STORED,
  supplier text,
  invoice_number text,
  odometer_km int CHECK (odometer_km IS NULL OR odometer_km >= 0),
  downtime_hours numeric(8,2) NOT NULL DEFAULT 0 CHECK (downtime_hours >= 0),
  responsibility text NOT NULL DEFAULT 'undetermined' CHECK (responsibility IN ('driver', 'company', 'shared', 'undetermined')),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled')),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX maintenance_vehicle_date_idx ON maintenance_records (vehicle_id, service_date);

CREATE TABLE traffic_fines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  vehicle_id uuid REFERENCES vehicles(id),
  driver_id uuid REFERENCES drivers(id),
  daily_work_record_id uuid REFERENCES daily_work_records(id),
  fine_number text NOT NULL,
  fine_datetime timestamptz NOT NULL,
  authority text NOT NULL,
  emirate text NOT NULL,
  location text,
  violation_category text NOT NULL,
  description text NOT NULL DEFAULT '',
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  black_points int NOT NULL DEFAULT 0 CHECK (black_points >= 0),
  impoundment_days int NOT NULL DEFAULT 0 CHECK (impoundment_days >= 0),
  impoundment_notes text,
  payment_status text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid', 'partial', 'disputed', 'waived')),
  payment_date date,
  due_date date,
  discount_eligible boolean NOT NULL DEFAULT false,
  discount_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  responsibility text NOT NULL DEFAULT 'undetermined' CHECK (responsibility IN ('driver', 'company', 'shared', 'undetermined')),
  dispute_status text NOT NULL DEFAULT 'none' CHECK (dispute_status IN ('none', 'submitted', 'under_review', 'accepted', 'rejected')),
  dispute_notes text,
  prevention_note text,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, fine_number)
);
CREATE INDEX traffic_fines_driver_idx ON traffic_fines (driver_id, payment_status);
CREATE INDEX traffic_fines_vehicle_idx ON traffic_fines (vehicle_id, fine_datetime);

CREATE TABLE debts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  driver_id uuid NOT NULL REFERENCES drivers(id),
  daily_work_record_id uuid REFERENCES daily_work_records(id),
  debt_type text NOT NULL CHECK (debt_type IN ('company_advance', 'personal_debt', 'salary_advance', 'loan', 'fine_recovery', 'damage_recovery', 'missing_order_recovery')),
  creditor_name text NOT NULL,
  debtor_name text NOT NULL,
  description text NOT NULL,
  original_amount numeric(14,2) NOT NULL CHECK (original_amount > 0),
  currency char(3) NOT NULL DEFAULT 'AED',
  due_date date,
  instalment_count int CHECK (instalment_count IS NULL OR instalment_count > 0),
  instalment_amount numeric(14,2) CHECK (instalment_amount IS NULL OR instalment_amount > 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'partial', 'settled', 'disputed', 'written_off')),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX debts_driver_status_idx ON debts (company_id, driver_id, status);

CREATE TABLE debt_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  debt_id uuid NOT NULL REFERENCES debts(id),
  daily_work_record_id uuid REFERENCES daily_work_records(id),
  tx_date date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('repayment', 'adjustment_increase', 'adjustment_decrease', 'write_off', 'reversal')),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  payment_method text NOT NULL DEFAULT 'salary_deduction' CHECK (payment_method IN ('cash', 'bank_transfer', 'salary_deduction', 'adjustment')),
  reference_number text,
  notes text,
  reverses_tx_id uuid REFERENCES debt_transactions(id),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'reversal') = (reverses_tx_id IS NOT NULL))
);
CREATE UNIQUE INDEX debt_tx_one_reversal_idx ON debt_transactions (reverses_tx_id) WHERE reverses_tx_id IS NOT NULL;
CREATE INDEX debt_tx_debt_date_idx ON debt_transactions (debt_id, tx_date);

CREATE VIEW debt_balances AS
SELECT
  d.id AS debt_id,
  d.company_id,
  d.driver_id,
  d.original_amount,
  COALESCE(SUM(
    CASE t.kind
      WHEN 'repayment' THEN t.amount
      WHEN 'write_off' THEN t.amount
      WHEN 'adjustment_decrease' THEN t.amount
      WHEN 'reversal' THEN
        CASE orig.kind
          WHEN 'repayment' THEN -orig.amount
          WHEN 'write_off' THEN -orig.amount
          WHEN 'adjustment_decrease' THEN -orig.amount
          ELSE 0
        END
      ELSE 0
    END
  ), 0)::numeric(14,2) AS amount_paid_or_credited,
  (d.original_amount + COALESCE(SUM(
    CASE t.kind
      WHEN 'adjustment_increase' THEN t.amount
      WHEN 'repayment' THEN -t.amount
      WHEN 'write_off' THEN -t.amount
      WHEN 'adjustment_decrease' THEN -t.amount
      WHEN 'reversal' THEN
        CASE orig.kind
          WHEN 'adjustment_increase' THEN -orig.amount
          WHEN 'repayment' THEN orig.amount
          WHEN 'write_off' THEN orig.amount
          WHEN 'adjustment_decrease' THEN orig.amount
          ELSE 0
        END
      ELSE 0
    END
  ), 0))::numeric(14,2) AS outstanding_balance
FROM debts d
LEFT JOIN debt_transactions t ON t.debt_id = d.id
LEFT JOIN debt_transactions orig ON orig.id = t.reverses_tx_id
GROUP BY d.id;

CREATE TABLE deductions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  driver_id uuid NOT NULL REFERENCES drivers(id),
  daily_work_record_id uuid REFERENCES daily_work_records(id),
  deduction_type text NOT NULL CHECK (deduction_type IN ('salary_deduction', 'company_deduction', 'penalty', 'damage_charge', 'missing_order_charge', 'fine_deduction', 'other_liability')),
  deduction_date date NOT NULL,
  amount numeric(14,2) NOT NULL,
  currency char(3) NOT NULL DEFAULT 'AED',
  description text NOT NULL,
  reference_number text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied', 'disputed', 'reversed')),
  dispute_reason text,
  reverses_deduction_id uuid REFERENCES deductions(id),
  approved_by uuid REFERENCES users(id),
  approved_at timestamptz,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'reversed' AND reverses_deduction_id IS NULL) OR reverses_deduction_id IS NOT NULL OR amount > 0)
);
CREATE UNIQUE INDEX deductions_one_reversal_idx ON deductions (reverses_deduction_id) WHERE reverses_deduction_id IS NOT NULL;
CREATE INDEX deductions_driver_date_idx ON deductions (company_id, driver_id, deduction_date);

-- ============================================================================
-- 8. RECONCILIATIONS, ATTACHMENTS, APPROVALS, CLOSING, SNAPSHOTS, NOTIFICATIONS
-- ============================================================================

CREATE TABLE reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  period_start date NOT NULL,
  period_end date NOT NULL,
  driver_id uuid REFERENCES drivers(id),
  reconciliation_type text NOT NULL CHECK (reconciliation_type IN ('daily_orders', 'cod', 'commission', 'monthly_closing')),
  expected_amount numeric(14,2) NOT NULL,
  actual_amount numeric(14,2) NOT NULL,
  variance numeric(14,2) GENERATED ALWAYS AS (actual_amount - expected_amount) STORED,
  status text NOT NULL DEFAULT 'variance_open' CHECK (status IN ('balanced', 'variance_open', 'resolved')),
  resolution_notes text,
  resolved_by uuid REFERENCES users(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (period_end >= period_start)
);

CREATE TABLE attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 26214400),
  sha256_hash text NOT NULL,
  storage_key text NOT NULL UNIQUE,
  scan_status text NOT NULL DEFAULT 'pending' CHECK (scan_status IN ('pending', 'clean', 'quarantined')),
  uploaded_by uuid REFERENCES users(id),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attachments_entity_idx ON attachments (entity_type, entity_id) WHERE deleted_at IS NULL;

CREATE TABLE approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('submitted', 'approved', 'rejected', 'reopened', 'locked')),
  actor_id uuid NOT NULL REFERENCES users(id),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX approvals_entity_idx ON approvals (entity_type, entity_id, created_at DESC);

CREATE TABLE period_closures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  period_start date NOT NULL,
  period_end date NOT NULL,
  status text NOT NULL DEFAULT 'closed' CHECK (status IN ('closed', 'reopened')),
  closed_by uuid NOT NULL REFERENCES users(id),
  closed_at timestamptz NOT NULL DEFAULT now(),
  invariant_summary_json jsonb NOT NULL,
  closing_snapshot_json jsonb NOT NULL,
  snapshot_sha256 text NOT NULL,
  signature_metadata_json jsonb,
  reopened_by uuid REFERENCES users(id),
  reopened_at timestamptz,
  reopen_reason text,
  CHECK (period_end >= period_start),
  CHECK ((status = 'reopened') = (reopened_at IS NOT NULL AND reopen_reason IS NOT NULL AND length(trim(reopen_reason)) > 0))
);
CREATE INDEX period_closures_active_idx ON period_closures (company_id, period_start, period_end) WHERE status = 'closed';

CREATE TABLE report_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  report_number text NOT NULL UNIQUE,
  report_type text NOT NULL,
  language text NOT NULL CHECK (language IN ('ar', 'en')),
  orientation text NOT NULL DEFAULT 'portrait' CHECK (orientation IN ('portrait', 'landscape')),
  paper_size text NOT NULL DEFAULT 'A4' CHECK (paper_size IN ('A4', 'A3')),
  filter_params_json jsonb NOT NULL,
  payload_json jsonb NOT NULL,
  payload_sha256 text NOT NULL,
  generated_by uuid REFERENCES users(id),
  generated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  category text NOT NULL,
  title_en text NOT NULL,
  title_ar text NOT NULL,
  body_en text NOT NULL,
  body_ar text NOT NULL,
  entity_type text,
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_unread_idx ON notifications (user_id, read_at) WHERE read_at IS NULL;

-- ============================================================================
-- 9. IMMUTABLE AUDIT LOG & FINANCIAL/PERIOD ENFORCEMENT TRIGGERS
-- ============================================================================

CREATE TABLE audit_logs (
  id bigserial PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  company_id uuid,
  actor_id uuid,
  actor_role text,
  ip_address text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  before_state jsonb,
  after_state jsonb,
  reason text,
  request_id text
);
CREATE INDEX audit_logs_entity_idx ON audit_logs (entity_type, entity_id, occurred_at DESC);
CREATE INDEX audit_logs_actor_idx ON audit_logs (actor_id, occurred_at DESC);

CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is strictly append-only; UPDATE, DELETE, and TRUNCATE are prohibited.';
END $$;

CREATE TRIGGER trg_audit_no_mutate
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();

CREATE TRIGGER trg_audit_no_truncate
  BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_immutable();

CREATE OR REPLACE FUNCTION guard_closed_period() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target_company uuid;
  target_date date;
BEGIN
  target_company := COALESCE(NEW.company_id, OLD.company_id);
  IF TG_TABLE_NAME = 'daily_work_records' THEN
    target_date := COALESCE(NEW.work_date, OLD.work_date);
  ELSIF TG_TABLE_NAME IN ('income_entries', 'expense_entries') THEN
    target_date := COALESCE(NEW.entry_date, OLD.entry_date);
  ELSIF TG_TABLE_NAME IN ('cod_transactions', 'debt_transactions') THEN
    target_date := COALESCE(NEW.tx_date, OLD.tx_date);
  ELSIF TG_TABLE_NAME = 'deductions' THEN
    target_date := COALESCE(NEW.deduction_date, OLD.deduction_date);
  END IF;

  IF EXISTS (
    SELECT 1 FROM period_closures pc
    WHERE pc.company_id = target_company
      AND pc.status = 'closed'
      AND target_date BETWEEN pc.period_start AND pc.period_end
  ) THEN
    RAISE EXCEPTION 'Accounting period containing % for company % is CLOSED. Reopen the period with authorization and reason first.',
      target_date, target_company
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN COALESCE(NEW, OLD);
END $$;

CREATE TRIGGER trg_guard_daily_work_closed
  BEFORE INSERT OR UPDATE OR DELETE ON daily_work_records
  FOR EACH ROW EXECUTE FUNCTION guard_closed_period();

CREATE TRIGGER trg_guard_income_closed
  BEFORE INSERT OR UPDATE OR DELETE ON income_entries
  FOR EACH ROW EXECUTE FUNCTION guard_closed_period();

CREATE TRIGGER trg_guard_expense_closed
  BEFORE INSERT OR UPDATE OR DELETE ON expense_entries
  FOR EACH ROW EXECUTE FUNCTION guard_closed_period();

CREATE TRIGGER trg_guard_cod_closed
  BEFORE INSERT OR UPDATE OR DELETE ON cod_transactions
  FOR EACH ROW EXECUTE FUNCTION guard_closed_period();

CREATE TRIGGER trg_guard_debt_tx_closed
  BEFORE INSERT OR UPDATE OR DELETE ON debt_transactions
  FOR EACH ROW EXECUTE FUNCTION guard_closed_period();

CREATE TRIGGER trg_guard_deductions_closed
  BEFORE INSERT OR UPDATE OR DELETE ON deductions
  FOR EACH ROW EXECUTE FUNCTION guard_closed_period();

CREATE OR REPLACE FUNCTION forbid_financial_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Direct deletion of financial ledger entries in % is prohibited; post a reversal transaction instead.', TG_TABLE_NAME;
END $$;

CREATE TRIGGER trg_no_delete_income BEFORE DELETE ON income_entries FOR EACH ROW EXECUTE FUNCTION forbid_financial_delete();
CREATE TRIGGER trg_no_delete_expense BEFORE DELETE ON expense_entries FOR EACH ROW EXECUTE FUNCTION forbid_financial_delete();
CREATE TRIGGER trg_no_delete_cod BEFORE DELETE ON cod_transactions FOR EACH ROW EXECUTE FUNCTION forbid_financial_delete();
CREATE TRIGGER trg_no_delete_debt_tx BEFORE DELETE ON debt_transactions FOR EACH ROW EXECUTE FUNCTION forbid_financial_delete();
CREATE TRIGGER trg_no_delete_deductions BEFORE DELETE ON deductions FOR EACH ROW EXECUTE FUNCTION forbid_financial_delete();
