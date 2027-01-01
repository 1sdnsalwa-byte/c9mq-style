-- ============================================================================
-- Migration 0007: Merchant Intelligence Command Center
-- Additive forward migration ONLY — preserves 100% of existing accounting,
-- daily_work_records, rules, RBAC, sessions, audit_logs, and October 2026 data.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Core Merchants / Leads table
CREATE TABLE IF NOT EXISTS merchants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  business_name VARCHAR(255),
  contact_person VARCHAR(255),
  phone_raw VARCHAR(64),
  phone_e164 VARCHAR(32),
  phone_type VARCHAR(24) NOT NULL DEFAULT 'unknown'
    CHECK (phone_type IN ('business', 'personal', 'unknown')),
  email VARCHAR(254),
  category VARCHAR(120) NOT NULL DEFAULT 'General / E-Commerce',
  category_confidence VARCHAR(16) NOT NULL DEFAULT 'estimated'
    CHECK (category_confidence IN ('verified', 'estimated', 'unknown')),
  emirate VARCHAR(64) NOT NULL DEFAULT 'Unknown',
  city VARCHAR(120),
  neighborhood VARCHAR(120),
  address TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  location_verified BOOLEAN NOT NULL DEFAULT FALSE,
  website VARCHAR(512),
  instagram_handle VARCHAR(160),
  tiktok_handle VARCHAR(160),
  estimated_daily_orders INTEGER CHECK (estimated_daily_orders IS NULL OR estimated_daily_orders >= 0),
  existing_provider VARCHAR(120),
  cod_required BOOLEAN NOT NULL DEFAULT TRUE,
  returns_required BOOLEAN NOT NULL DEFAULT TRUE,
  pipeline_stage VARCHAR(40) NOT NULL DEFAULT 'newly_discovered'
    CHECK (pipeline_stage IN (
      'newly_discovered',
      'research_pending',
      'contact_not_attempted',
      'initial_outreach_sent',
      'interested',
      'follow_up_required',
      'meeting_negotiation',
      'registration_in_progress',
      'registered_partner',
      'active_merchant',
      'inactive_merchant',
      'lost_opportunity'
    )),
  priority VARCHAR(16) NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('high', 'medium', 'low')),
  lead_source VARCHAR(160) NOT NULL DEFAULT 'manual_entry',
  source_url TEXT,
  verification_status VARCHAR(24) NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('verified', 'needs_review', 'unverified', 'estimated')),
  consent_status VARCHAR(24) NOT NULL DEFAULT 'unknown'
    CHECK (consent_status IN ('opted_in', 'implied_b2b', 'unknown', 'opted_out')),
  is_suppressed BOOLEAN NOT NULL DEFAULT FALSE,
  referral_owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT NOT NULL DEFAULT '',
  follow_up_date DATE,
  last_contacted_at TIMESTAMPTZ,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_merchants_company_phone
  ON merchants(company_id, phone_e164)
  WHERE phone_e164 IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_merchants_company_stage
  ON merchants(company_id, pipeline_stage);

CREATE INDEX IF NOT EXISTS idx_merchants_company_emirate
  ON merchants(company_id, emirate);

CREATE INDEX IF NOT EXISTS idx_merchants_company_followup
  ON merchants(company_id, follow_up_date)
  WHERE follow_up_date IS NOT NULL;

-- 2. Import Batches & Preserved Raw Rows
CREATE TABLE IF NOT EXISTS merchant_import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  filename VARCHAR(255) NOT NULL,
  source_type VARCHAR(32) NOT NULL DEFAULT 'csv'
    CHECK (source_type IN ('csv', 'xlsx', 'vcf', 'paste', 'html_seed', 'manual')),
  total_rows INTEGER NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
  imported_count INTEGER NOT NULL DEFAULT 0 CHECK (imported_count >= 0),
  duplicate_count INTEGER NOT NULL DEFAULT 0 CHECK (duplicate_count >= 0),
  error_count INTEGER NOT NULL DEFAULT 0 CHECK (error_count >= 0),
  imported_by UUID REFERENCES users(id) ON DELETE SET NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS merchant_import_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES merchant_import_batches(id) ON DELETE CASCADE,
  row_index INTEGER NOT NULL,
  raw_json JSONB NOT NULL,
  status VARCHAR(24) NOT NULL CHECK (status IN ('imported', 'duplicate', 'error', 'skipped')),
  error_reason TEXT,
  merchant_id UUID REFERENCES merchants(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. CRM Activities, Notes, Calls, Follow-Up Tasks
CREATE TABLE IF NOT EXISTS merchant_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  activity_type VARCHAR(32) NOT NULL
    CHECK (activity_type IN ('note', 'call', 'whatsapp', 'sms', 'email', 'meeting', 'stage_change', 'task', 'import')),
  subject VARCHAR(255) NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  due_date DATE,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_merchant_activities_merchant
  ON merchant_activities(merchant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_merchant_activities_tasks
  ON merchant_activities(company_id, completed, due_date)
  WHERE activity_type = 'task';

-- 4. Merchant Onboarding & Registration Tracking
CREATE TABLE IF NOT EXISTS merchant_onboarding (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  merchant_id UUID NOT NULL UNIQUE REFERENCES merchants(id) ON DELETE CASCADE,
  stage VARCHAR(32) NOT NULL DEFAULT 'lead'
    CHECK (stage IN ('lead', 'interested', 'docs_requested', 'submitted', 'under_review', 'approved', 'activated')),
  legal_business_name VARCHAR(255),
  trade_license_no VARCHAR(120),
  pickup_address TEXT,
  pickup_emirate VARCHAR(64),
  expected_daily_volume INTEGER CHECK (expected_daily_volume IS NULL OR expected_daily_volume >= 0),
  cod_settlement_bank VARCHAR(160),
  returns_policy_note TEXT NOT NULL DEFAULT '',
  operational_notes TEXT NOT NULL DEFAULT '',
  assigned_staff_id UUID REFERENCES users(id) ON DELETE SET NULL,
  checklist_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  submitted_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  activated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Discovery Keyword Monitors & Market Intelligence Opportunities
CREATE TABLE IF NOT EXISTS merchant_discovery_keywords (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  keyword VARCHAR(160) NOT NULL,
  category VARCHAR(120) NOT NULL DEFAULT 'General / E-Commerce',
  target_emirate VARCHAR(64) NOT NULL DEFAULT 'All UAE',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, keyword, target_emirate)
);

CREATE TABLE IF NOT EXISTS merchant_opportunities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  business_name VARCHAR(255) NOT NULL,
  category VARCHAR(120) NOT NULL,
  emirate VARCHAR(64) NOT NULL,
  city VARCHAR(120),
  neighborhood VARCHAR(120),
  channel_type VARCHAR(64) NOT NULL DEFAULT 'Online / Social',
  verified_facts TEXT NOT NULL DEFAULT '',
  estimated_opportunity TEXT NOT NULL DEFAULT '',
  delivery_signals_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_url TEXT,
  source_label VARCHAR(160) NOT NULL,
  public_phone VARCHAR(64),
  website VARCHAR(512),
  instagram_handle VARCHAR(160),
  confidence_level VARCHAR(24) NOT NULL DEFAULT 'estimated'
    CHECK (confidence_level IN ('verified', 'estimated', 'research_needed')),
  promoted_merchant_id UUID REFERENCES merchants(id) ON DELETE SET NULL,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Communication Suppressions / Opt-Out List
CREATE TABLE IF NOT EXISTS communication_suppressions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  contact_value VARCHAR(254) NOT NULL,
  channel VARCHAR(24) NOT NULL DEFAULT 'all'
    CHECK (channel IN ('all', 'whatsapp', 'sms', 'email')),
  reason TEXT NOT NULL DEFAULT 'Requested opt-out',
  added_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, contact_value, channel)
);

-- 7. Marketing Campaigns & Individual Outreach Approval Queue
CREATE TABLE IF NOT EXISTS marketing_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  channel VARCHAR(24) NOT NULL
    CHECK (channel IN ('whatsapp_manual', 'sms', 'email', 'social')),
  language VARCHAR(8) NOT NULL DEFAULT 'ar' CHECK (language IN ('ar', 'en', 'bi')),
  tone VARCHAR(40) NOT NULL DEFAULT 'professional_b2b',
  subject VARCHAR(255),
  template_body TEXT NOT NULL,
  target_segment VARCHAR(120) NOT NULL DEFAULT 'all_eligible',
  status VARCHAR(24) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_approval', 'approved', 'active', 'paused', 'completed')),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS marketing_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES marketing_campaigns(id) ON DELETE SET NULL,
  merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  channel VARCHAR(24) NOT NULL
    CHECK (channel IN ('whatsapp_manual', 'sms', 'email', 'social')),
  language VARCHAR(8) NOT NULL DEFAULT 'ar',
  tone VARCHAR(40) NOT NULL DEFAULT 'professional_b2b',
  rendered_subject VARCHAR(255),
  rendered_body TEXT NOT NULL,
  recipient_value VARCHAR(254) NOT NULL,
  approval_status VARCHAR(24) NOT NULL DEFAULT 'pending_review'
    CHECK (approval_status IN ('pending_review', 'approved', 'blocked_suppressed', 'rejected')),
  send_status VARCHAR(24) NOT NULL DEFAULT 'queued'
    CHECK (send_status IN ('queued', 'opened_manual', 'sent', 'failed', 'skipped')),
  sent_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Configurable Commission Rules (Default: AED 5.00 = 500 fils per eligible order)
CREATE TABLE IF NOT EXISTS referral_commission_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  rule_name VARCHAR(160) NOT NULL,
  amount_per_eligible_order_fils INTEGER NOT NULL CHECK (amount_per_eligible_order_fils >= 0),
  effective_from DATE NOT NULL,
  effective_to DATE,
  eligibility_note TEXT NOT NULL DEFAULT 'Delivered orders only; cancelled and returned orders are excluded.',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Partner Orders Synced per Merchant (Duplicate-proof by tracking_no)
CREATE TABLE IF NOT EXISTS merchant_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  merchant_id UUID REFERENCES merchants(id) ON DELETE SET NULL,
  merchant_name_raw VARCHAR(255) NOT NULL,
  tracking_no VARCHAR(120) NOT NULL,
  order_date DATE NOT NULL,
  area VARCHAR(160),
  driver_code VARCHAR(32),
  cod_amount_fils INTEGER NOT NULL DEFAULT 0 CHECK (cod_amount_fils >= 0),
  order_status VARCHAR(24) NOT NULL DEFAULT 'pending'
    CHECK (order_status IN ('eligible', 'pending', 'cancelled', 'returned')),
  source_ref VARCHAR(160) NOT NULL DEFAULT 'manual_import',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, tracking_no)
);

CREATE INDEX IF NOT EXISTS idx_merchant_orders_merchant
  ON merchant_orders(company_id, merchant_id, order_date DESC);

-- 10. Referral Commission Ledger (Strictly separated from Delivery Cost Calculator!)
CREATE TABLE IF NOT EXISTS referral_commission_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  order_id UUID NOT NULL UNIQUE REFERENCES merchant_orders(id) ON DELETE RESTRICT,
  merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE RESTRICT,
  rule_id UUID NOT NULL REFERENCES referral_commission_rules(id) ON DELETE RESTRICT,
  referral_owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
  amount_fils INTEGER NOT NULL CHECK (amount_fils >= 0),
  status VARCHAR(24) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'paid', 'reversed')),
  payout_reference VARCHAR(120),
  paid_at TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ref_comm_company_status
  ON referral_commission_ledger(company_id, status);

-- 11. Workflow Automation Notifications
CREATE TABLE IF NOT EXISTS workflow_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  trigger_type VARCHAR(64) NOT NULL,
  title_ar VARCHAR(255) NOT NULL,
  title_en VARCHAR(255) NOT NULL,
  message_ar TEXT NOT NULL,
  message_en TEXT NOT NULL,
  severity VARCHAR(16) NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'success', 'warning')),
  entity_type VARCHAR(64),
  entity_id UUID,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflow_notifications_unread
  ON workflow_notifications(company_id, is_read, created_at DESC);
