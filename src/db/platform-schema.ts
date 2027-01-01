import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { companies, users } from '../../packages/db/src/schema.ts';

// Preserve existing Phase 1 serial sequences so drizzle-kit push does not attempt to drop them
export const importRowsIdSeq = pgSequence('import_rows_id_seq');
export const auditLogsIdSeq = pgSequence('audit_logs_id_seq');

// 1. Core Merchants / Leads table
export const merchants = pgTable(
  'merchants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    businessName: varchar('business_name', { length: 255 }),
    contactPerson: varchar('contact_person', { length: 255 }),
    phoneRaw: varchar('phone_raw', { length: 64 }),
    phoneE164: varchar('phone_e164', { length: 32 }),
    phoneType: varchar('phone_type', { length: 24 }).notNull().default('unknown'),
    email: varchar('email', { length: 254 }),
    category: varchar('category', { length: 120 }).notNull().default('General / E-Commerce'),
    categoryConfidence: varchar('category_confidence', { length: 16 }).notNull().default('estimated'),
    emirate: varchar('emirate', { length: 64 }).notNull().default('Unknown'),
    city: varchar('city', { length: 120 }),
    neighborhood: varchar('neighborhood', { length: 120 }),
    address: text('address'),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    locationVerified: boolean('location_verified').notNull().default(false),
    website: varchar('website', { length: 512 }),
    instagramHandle: varchar('instagram_handle', { length: 160 }),
    tiktokHandle: varchar('tiktok_handle', { length: 160 }),
    estimatedDailyOrders: integer('estimated_daily_orders'),
    existingProvider: varchar('existing_provider', { length: 120 }),
    codRequired: boolean('cod_required').notNull().default(true),
    returnsRequired: boolean('returns_required').notNull().default(true),
    pipelineStage: varchar('pipeline_stage', { length: 40 }).notNull().default('newly_discovered'),
    priority: varchar('priority', { length: 16 }).notNull().default('medium'),
    leadSource: varchar('lead_source', { length: 160 }).notNull().default('manual_entry'),
    sourceUrl: text('source_url'),
    verificationStatus: varchar('verification_status', { length: 24 }).notNull().default('unverified'),
    consentStatus: varchar('consent_status', { length: 24 }).notNull().default('unknown'),
    isSuppressed: boolean('is_suppressed').notNull().default(false),
    referralOwnerId: uuid('referral_owner_id').references(() => users.id, { onDelete: 'set null' }),
    tagsJson: jsonb('tags_json').$type<string[]>().notNull().default([]),
    notes: text('notes').notNull().default(''),
    followUpDate: date('follow_up_date'),
    lastContactedAt: timestamp('last_contacted_at', { withTimezone: true }),
    discoveredAt: timestamp('discovered_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_merchants_company_phone')
      .on(t.companyId, t.phoneE164)
      .where(sql`${t.phoneE164} IS NOT NULL`),
    index('idx_merchants_company_stage').on(t.companyId, t.pipelineStage),
    index('idx_merchants_company_emirate').on(t.companyId, t.emirate),
  ],
);

// 2. Import Batches & Raw Rows
export const merchantImportBatches = pgTable('merchant_import_batches', {
  id: uuid('id').defaultRandom().primaryKey(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' }),
  filename: varchar('filename', { length: 255 }).notNull(),
  sourceType: varchar('source_type', { length: 32 }).notNull().default('csv'),
  totalRows: integer('total_rows').notNull().default(0),
  importedCount: integer('imported_count').notNull().default(0),
  duplicateCount: integer('duplicate_count').notNull().default(0),
  errorCount: integer('error_count').notNull().default(0),
  importedBy: uuid('imported_by').references(() => users.id, { onDelete: 'set null' }),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const merchantImportRows = pgTable('merchant_import_rows', {
  id: uuid('id').defaultRandom().primaryKey(),
  batchId: uuid('batch_id')
    .notNull()
    .references(() => merchantImportBatches.id, { onDelete: 'cascade' }),
  rowIndex: integer('row_index').notNull(),
  rawJson: jsonb('raw_json').$type<Record<string, unknown>>().notNull(),
  status: varchar('status', { length: 24 }).notNull(),
  errorReason: text('error_reason'),
  merchantId: uuid('merchant_id').references(() => merchants.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 3. CRM Activities & Tasks
export const merchantActivities = pgTable(
  'merchant_activities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    merchantId: uuid('merchant_id')
      .notNull()
      .references(() => merchants.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    activityType: varchar('activity_type', { length: 32 }).notNull(),
    subject: varchar('subject', { length: 255 }).notNull(),
    body: text('body').notNull().default(''),
    dueDate: date('due_date'),
    completed: boolean('completed').notNull().default(false),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_merchant_activities_merchant').on(t.merchantId, t.createdAt)],
);

// 4. Onboarding
export const merchantOnboarding = pgTable('merchant_onboarding', {
  id: uuid('id').defaultRandom().primaryKey(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' }),
  merchantId: uuid('merchant_id')
    .notNull()
    .unique()
    .references(() => merchants.id, { onDelete: 'cascade' }),
  stage: varchar('stage', { length: 32 }).notNull().default('lead'),
  legalBusinessName: varchar('legal_business_name', { length: 255 }),
  tradeLicenseNo: varchar('trade_license_no', { length: 120 }),
  pickupAddress: text('pickup_address'),
  pickupEmirate: varchar('pickup_emirate', { length: 64 }),
  expectedDailyVolume: integer('expected_daily_volume'),
  codSettlementBank: varchar('cod_settlement_bank', { length: 160 }),
  returnsPolicyNote: text('returns_policy_note').notNull().default(''),
  operationalNotes: text('operational_notes').notNull().default(''),
  assignedStaffId: uuid('assigned_staff_id').references(() => users.id, { onDelete: 'set null' }),
  checklistJson: jsonb('checklist_json').$type<Array<Record<string, unknown>>>().notNull().default([]),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  activatedAt: timestamp('activated_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 5. Discovery Keywords & Opportunities
export const merchantDiscoveryKeywords = pgTable(
  'merchant_discovery_keywords',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    keyword: varchar('keyword', { length: 160 }).notNull(),
    category: varchar('category', { length: 120 }).notNull().default('General / E-Commerce'),
    targetEmirate: varchar('target_emirate', { length: 64 }).notNull().default('All UAE'),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('uq_discovery_kw_scope').on(t.companyId, t.keyword, t.targetEmirate)],
);

export const merchantOpportunities = pgTable('merchant_opportunities', {
  id: uuid('id').defaultRandom().primaryKey(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' }),
  businessName: varchar('business_name', { length: 255 }).notNull(),
  category: varchar('category', { length: 120 }).notNull(),
  emirate: varchar('emirate', { length: 64 }).notNull(),
  city: varchar('city', { length: 120 }),
  neighborhood: varchar('neighborhood', { length: 120 }),
  channelType: varchar('channel_type', { length: 64 }).notNull().default('Online / Social'),
  verifiedFacts: text('verified_facts').notNull().default(''),
  estimatedOpportunity: text('estimated_opportunity').notNull().default(''),
  deliverySignalsJson: jsonb('delivery_signals_json').$type<string[]>().notNull().default([]),
  sourceUrl: text('source_url'),
  sourceLabel: varchar('source_label', { length: 160 }).notNull(),
  publicPhone: varchar('public_phone', { length: 64 }),
  website: varchar('website', { length: 512 }),
  instagramHandle: varchar('instagram_handle', { length: 160 }),
  confidenceLevel: varchar('confidence_level', { length: 24 }).notNull().default('estimated'),
  promotedMerchantId: uuid('promoted_merchant_id').references(() => merchants.id, { onDelete: 'set null' }),
  discoveredAt: timestamp('discovered_at', { withTimezone: true }).notNull().defaultNow(),
});

// 6. Communication Suppressions
export const communicationSuppressions = pgTable(
  'communication_suppressions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    contactValue: varchar('contact_value', { length: 254 }).notNull(),
    channel: varchar('channel', { length: 24 }).notNull().default('all'),
    reason: text('reason').notNull().default('Requested opt-out'),
    addedBy: uuid('added_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('uq_comm_supp_scope').on(t.companyId, t.contactValue, t.channel)],
);

// 7. Marketing Campaigns & Messages
export const marketingCampaigns = pgTable('marketing_campaigns', {
  id: uuid('id').defaultRandom().primaryKey(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 255 }).notNull(),
  channel: varchar('channel', { length: 24 }).notNull(),
  language: varchar('language', { length: 8 }).notNull().default('ar'),
  tone: varchar('tone', { length: 40 }).notNull().default('professional_b2b'),
  subject: varchar('subject', { length: 255 }),
  templateBody: text('template_body').notNull(),
  targetSegment: varchar('target_segment', { length: 120 }).notNull().default('all_eligible'),
  status: varchar('status', { length: 24 }).notNull().default('draft'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const marketingMessages = pgTable('marketing_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' }),
  campaignId: uuid('campaign_id').references(() => marketingCampaigns.id, { onDelete: 'set null' }),
  merchantId: uuid('merchant_id')
    .notNull()
    .references(() => merchants.id, { onDelete: 'cascade' }),
  channel: varchar('channel', { length: 24 }).notNull(),
  language: varchar('language', { length: 8 }).notNull().default('ar'),
  tone: varchar('tone', { length: 40 }).notNull().default('professional_b2b'),
  renderedSubject: varchar('rendered_subject', { length: 255 }),
  renderedBody: text('rendered_body').notNull(),
  recipientValue: varchar('recipient_value', { length: 254 }).notNull(),
  approvalStatus: varchar('approval_status', { length: 24 }).notNull().default('pending_review'),
  sendStatus: varchar('send_status', { length: 24 }).notNull().default('queued'),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 8. Referral Commission Rules
export const referralCommissionRules = pgTable('referral_commission_rules', {
  id: uuid('id').defaultRandom().primaryKey(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' }),
  ruleName: varchar('rule_name', { length: 160 }).notNull(),
  amountPerEligibleOrderFils: integer('amount_per_eligible_order_fils').notNull(),
  effectiveFrom: date('effective_from').notNull(),
  effectiveTo: date('effective_to'),
  eligibilityNote: text('eligibility_note').notNull().default('Delivered orders only; cancelled and returned orders are excluded.'),
  isActive: boolean('is_active').notNull().default(true),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 9. Merchant Orders
export const merchantOrders = pgTable(
  'merchant_orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    merchantId: uuid('merchant_id').references(() => merchants.id, { onDelete: 'set null' }),
    merchantNameRaw: varchar('merchant_name_raw', { length: 255 }).notNull(),
    trackingNo: varchar('tracking_no', { length: 120 }).notNull(),
    orderDate: date('order_date').notNull(),
    area: varchar('area', { length: 160 }),
    driverCode: varchar('driver_code', { length: 32 }),
    codAmountFils: integer('cod_amount_fils').notNull().default(0),
    orderStatus: varchar('order_status', { length: 24 }).notNull().default('pending'),
    sourceRef: varchar('source_ref', { length: 160 }).notNull().default('manual_import'),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_merchant_orders_tracking').on(t.companyId, t.trackingNo),
    index('idx_merchant_orders_merchant').on(t.companyId, t.merchantId, t.orderDate),
  ],
);

// 10. Referral Commission Ledger
export const referralCommissionLedger = pgTable(
  'referral_commission_ledger',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id')
      .notNull()
      .unique()
      .references(() => merchantOrders.id, { onDelete: 'restrict' }),
    merchantId: uuid('merchant_id')
      .notNull()
      .references(() => merchants.id, { onDelete: 'restrict' }),
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => referralCommissionRules.id, { onDelete: 'restrict' }),
    referralOwnerId: uuid('referral_owner_id').references(() => users.id, { onDelete: 'set null' }),
    amountFils: integer('amount_fils').notNull(),
    status: varchar('status', { length: 24 }).notNull().default('pending'),
    payoutReference: varchar('payout_reference', { length: 120 }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_ref_comm_company_status').on(t.companyId, t.status)],
);

// 11. Workflow Automation Notifications
export const workflowNotifications = pgTable(
  'workflow_notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    triggerType: varchar('trigger_type', { length: 64 }).notNull(),
    titleAr: varchar('title_ar', { length: 255 }).notNull(),
    titleEn: varchar('title_en', { length: 255 }).notNull(),
    messageAr: text('message_ar').notNull(),
    messageEn: text('message_en').notNull(),
    severity: varchar('severity', { length: 16 }).notNull().default('info'),
    entityType: varchar('entity_type', { length: 64 }),
    entityId: uuid('entity_id'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_workflow_notifications_unread').on(t.companyId, t.isRead, t.createdAt)],
);
