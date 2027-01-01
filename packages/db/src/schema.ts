import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  char,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// ============================================================================
// 1. IDENTITY, BETTER AUTH & RBAC
// ============================================================================

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  firebaseUid: text('firebase_uid').unique(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  name: text('name').notNull(),
  image: text('image'),
  locale: text('locale').$type<'ar' | 'en'>().notNull().default('ar'),
  digitPreference: text('digit_preference').$type<'latin' | 'arabic'>().notNull().default('latin'),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    passwordHash: text('password_hash'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('accounts_provider_account_uidx').on(t.providerId, t.accountId),
    index('accounts_user_idx').on(t.userId),
  ],
);

export const verifications = pgTable('verifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const roles = pgTable('roles', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  description: text('description'),
  isSystem: boolean('is_system').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const permissions = pgTable('permissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  module: text('module').notNull(),
  action: text('action').notNull(),
  descriptionEn: text('description_en').notNull(),
  descriptionAr: text('description_ar').notNull(),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: uuid('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionId] })],
);

// ============================================================================
// 2. ORGANIZATIONAL MASTER DATA
// ============================================================================

export const companies = pgTable('companies', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  tradeLicense: text('trade_license'),
  trn: text('trn'),
  defaultCurrency: char('default_currency', { length: 3 }).notNull().default('AED'),
  timezone: text('timezone').notNull().default('Asia/Dubai'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const clients = pgTable(
  'clients',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    code: text('code').notNull(),
    nameEn: text('name_en').notNull(),
    nameAr: text('name_ar').notNull(),
    contactName: text('contact_name'),
    contactPhone: text('contact_phone'),
    settlementCycleDays: integer('settlement_cycle_days').notNull().default(30),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('clients_company_code_uidx').on(t.companyId, t.code)],
);

export const drivers = pgTable(
  'drivers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    userId: uuid('user_id')
      .unique()
      .references(() => users.id),
    employeeCode: text('employee_code').notNull(),
    nameEn: text('name_en').notNull(),
    nameAr: text('name_ar').notNull(),
    phone: text('phone'),
    emiratesId: text('emirates_id'),
    licenseNumber: text('license_number'),
    licenseExpiry: date('license_expiry'),
    status: text('status').$type<'active' | 'inactive' | 'suspended' | 'terminated'>().notNull().default('active'),
    joinedAt: date('joined_at'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('drivers_company_emp_uidx').on(t.companyId, t.employeeCode)],
);

export const userRoles = pgTable(
  'user_roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    companyId: uuid('company_id').references(() => companies.id),
    driverId: uuid('driver_id').references(() => drivers.id),
    assignedBy: uuid('assigned_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('user_roles_uidx').on(t.userId, t.roleId, t.companyId),
    index('user_roles_user_idx').on(t.userId),
  ],
);

export const vehicles = pgTable(
  'vehicles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    plateNumber: text('plate_number').notNull(),
    internalNumber: text('internal_number'),
    make: text('make'),
    model: text('model'),
    modelYear: integer('model_year'),
    vin: text('vin'),
    ownershipType: text('ownership_type')
      .$type<'owned' | 'rented' | 'leased' | 'driver_owned'>()
      .notNull()
      .default('rented'),
    rentalCompany: text('rental_company'),
    dailyRent: numeric('daily_rent', { precision: 14, scale: 2 }).notNull().default('0.00'),
    monthlyRent: numeric('monthly_rent', { precision: 14, scale: 2 }),
    odometerKm: integer('odometer_km').notNull().default(0),
    fuelType: text('fuel_type').$type<'petrol' | 'diesel' | 'hybrid' | 'electric'>().notNull().default('petrol'),
    insuranceExpiry: date('insurance_expiry'),
    registrationExpiry: date('registration_expiry'),
    inspectionExpiry: date('inspection_expiry'),
    status: text('status').$type<'active' | 'maintenance' | 'inactive' | 'retired'>().notNull().default('active'),
    notes: text('notes'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('vehicles_company_plate_uidx').on(t.companyId, t.plateNumber)],
);

export const vehicleAssignments = pgTable(
  'vehicle_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.id),
    assignedFrom: date('assigned_from').notNull(),
    assignedTo: date('assigned_to'),
    notes: text('notes'),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('vehicle_assignments_driver_idx').on(t.driverId, t.assignedFrom)],
);

export const routes = pgTable(
  'routes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    clientId: uuid('client_id').references(() => clients.id),
    code: text('code').notNull(),
    nameEn: text('name_en').notNull(),
    nameAr: text('name_ar').notNull(),
    emirate: text('emirate'),
    zone: text('zone'),
    isActive: boolean('is_active').notNull().default(true),
  },
  (t) => [uniqueIndex('routes_company_code_uidx').on(t.companyId, t.code)],
);

export const shifts = pgTable(
  'shifts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    code: text('code').notNull(),
    nameEn: text('name_en').notNull(),
    nameAr: text('name_ar').notNull(),
    startTime: time('start_time'),
    endTime: time('end_time'),
    isActive: boolean('is_active').notNull().default(true),
  },
  (t) => [uniqueIndex('shifts_company_code_uidx').on(t.companyId, t.code)],
);

// ============================================================================
// 3. IMPORTS & STAGING
// ============================================================================

export const imports = pgTable('imports', {
  id: uuid('id').defaultRandom().primaryKey(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id),
  batchCode: text('batch_code').notNull().unique(),
  sourceFile: text('source_file').notNull(),
  sourceFormat: text('source_format')
    .$type<'html_extract' | 'xlsx' | 'csv' | 'json' | 'ocr_review' | 'manual'>()
    .notNull(),
  fileSha256: text('file_sha256').notNull(),
  status: text('status')
    .$type<'staged' | 'validated' | 'committed' | 'failed' | 'rolled_back'>()
    .notNull()
    .default('staged'),
  totalRows: integer('total_rows').notNull().default(0),
  validRows: integer('valid_rows').notNull().default(0),
  warningRows: integer('warning_rows').notNull().default(0),
  errorRows: integer('error_rows').notNull().default(0),
  errorSummary: text('error_summary'),
  createdBy: uuid('created_by').references(() => users.id),
  committedBy: uuid('committed_by').references(() => users.id),
  rolledBackBy: uuid('rolled_back_by').references(() => users.id),
  rollbackReason: text('rollback_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  committedAt: timestamp('committed_at', { withTimezone: true }),
  rolledBackAt: timestamp('rolled_back_at', { withTimezone: true }),
});

export const importRows = pgTable(
  'import_rows',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    importId: uuid('import_id')
      .notNull()
      .references(() => imports.id, { onDelete: 'cascade' }),
    sourceRow: integer('source_row').notNull(),
    rawPayload: jsonb('raw_payload').$type<Record<string, unknown>>().notNull(),
    normalizedPayload: jsonb('normalized_payload').$type<Record<string, unknown>>(),
    validationStatus: text('validation_status').$type<'ok' | 'warning' | 'error' | 'duplicate'>().notNull(),
    warnings: text('warnings').array().notNull().default(sql`'{}'::text[]`),
    errors: text('errors').array().notNull().default(sql`'{}'::text[]`),
    targetEntity: text('target_entity'),
    targetEntityId: uuid('target_entity_id'),
  },
  (t) => [
    uniqueIndex('import_rows_import_row_uidx').on(t.importId, t.sourceRow),
    index('import_rows_status_idx').on(t.importId, t.validationStatus),
  ],
);

// ============================================================================
// 4. EFFECTIVE-DATED FINANCIAL RULES & SYSTEM SETTINGS
// ============================================================================

export const effectiveDatedFinancialRules = pgTable(
  'effective_dated_financial_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    clientId: uuid('client_id').references(() => clients.id),
    version: integer('version').notNull(),
    ruleName: text('rule_name').notNull(),
    effectiveFrom: date('effective_from').notNull(),
    effectiveTo: date('effective_to'),
    currency: char('currency', { length: 3 }).notNull().default('AED'),
    commissionMode: text('commission_mode')
      .$type<'per_delivered' | 'fixed_daily' | 'imported' | 'manual' | 'tiered'>()
      .notNull(),
    perDeliveredAmount: numeric('per_delivered_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    fixedDailyAmount: numeric('fixed_daily_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    tiersJson: jsonb('tiers_json').$type<
      Array<{ minDelivered: number; maxDelivered: number | null; ratePerOrder: number; flatBonus: number }>
    >(),
    fuelPerWorkday: numeric('fuel_per_workday', { precision: 14, scale: 2 }).notNull().default('100.00'),
    rentMode: text('rent_mode')
      .$type<'working_days' | 'all_calendar_days' | 'custom_schedule'>()
      .notNull()
      .default('working_days'),
    rentPerDay: numeric('rent_per_day', { precision: 14, scale: 2 }).notNull().default('40.00'),
    rentCustomDates: date('rent_custom_dates').array(),
    cancelCashPolicy: text('cancel_cash_policy')
      .$type<'track_separately' | 'offset_cod_due'>()
      .notNull()
      .default('track_separately'),
    orderReconcileMode: text('order_reconcile_mode').$type<'strict' | 'warn_only'>().notNull().default('strict'),
    targetDeliveryRate: numeric('target_delivery_rate', { precision: 5, scale: 2 }).notNull().default('80.00'),
    targetReturnRate: numeric('target_return_rate', { precision: 5, scale: 2 }).notNull().default('20.00'),
    targetDailyDelivered: integer('target_daily_delivered').notNull().default(25),
    targetDailyNet: numeric('target_daily_net', { precision: 14, scale: 2 }).notNull().default('110.00'),
    targetProfitMargin: numeric('target_profit_margin', { precision: 5, scale: 2 }).notNull().default('40.00'),
    gradeRulesJson: jsonb('grade_rules_json').$type<Record<string, unknown>>().notNull(),
    changeReason: text('change_reason').notNull(),
    changedBy: uuid('changed_by').references(() => users.id),
    approvedBy: uuid('approved_by').references(() => users.id),
    supersedesRuleId: uuid('supersedes_rule_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('rules_company_client_ver_uidx').on(t.companyId, t.clientId, t.version),
    index('rules_effective_idx').on(t.companyId, t.effectiveFrom, t.effectiveTo),
  ],
);

export const commissionRules = pgTable('commission_rules', {
  id: uuid('id').defaultRandom().primaryKey(),
  financialRuleId: uuid('financial_rule_id')
    .notNull()
    .references(() => effectiveDatedFinancialRules.id, { onDelete: 'cascade' }),
  minDelivered: integer('min_delivered').notNull(),
  maxDelivered: integer('max_delivered'),
  ratePerOrder: numeric('rate_per_order', { precision: 14, scale: 2 }).notNull(),
  flatBonus: numeric('flat_bonus', { precision: 14, scale: 2 }).notNull().default('0.00'),
  sortOrder: integer('sort_order').notNull().default(1),
});

export const systemSettings = pgTable(
  'system_settings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id').references(() => companies.id),
    settingKey: text('setting_key').notNull(),
    settingValue: jsonb('setting_value').$type<Record<string, unknown>>().notNull(),
    updatedBy: uuid('updated_by').references(() => users.id),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('system_settings_uidx').on(t.companyId, t.settingKey)],
);

// ============================================================================
// 5. DAILY WORK RECORDS & DELIVERY METRICS
// ============================================================================

export const dailyWorkRecords = pgTable(
  'daily_work_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    workDate: date('work_date').notNull(),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.id),
    clientId: uuid('client_id').references(() => clients.id),
    vehicleId: uuid('vehicle_id').references(() => vehicles.id),
    routeId: uuid('route_id').references(() => routes.id),
    shiftId: uuid('shift_id').references(() => shifts.id),
    supervisorId: uuid('supervisor_id').references(() => users.id),
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => effectiveDatedFinancialRules.id),
    dayType: text('day_type')
      .$type<'workday' | 'leave' | 'sick_leave' | 'public_holiday' | 'no_assignment'>()
      .notNull(),
    startTime: time('start_time'),
    endTime: time('end_time'),
    status: text('status')
      .$type<'draft' | 'submitted' | 'approved' | 'locked' | 'archived'>()
      .notNull()
      .default('draft'),
    notes: text('notes'),
    voiceTranscription: text('voice_transcription'),
    documentReference: text('document_reference'),
    sourceType: text('source_type').$type<'manual' | 'duplicate' | 'import' | 'ocr'>().notNull().default('manual'),
    sourceImportId: uuid('source_import_id').references(() => imports.id),
    sourceRow: integer('source_row'),
    submittedBy: uuid('submitted_by').references(() => users.id),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    approvedBy: uuid('approved_by').references(() => users.id),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    lockedBy: uuid('locked_by').references(() => users.id),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    reopenedBy: uuid('reopened_by').references(() => users.id),
    reopenedAt: timestamp('reopened_at', { withTimezone: true }),
    reopenReason: text('reopen_reason'),
    createdBy: uuid('created_by').references(() => users.id),
    updatedBy: uuid('updated_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('daily_work_company_driver_date_uidx').on(t.companyId, t.driverId, t.workDate),
    index('daily_work_date_idx').on(t.companyId, t.workDate),
    index('daily_work_driver_date_idx').on(t.driverId, t.workDate),
    index('daily_work_status_idx').on(t.companyId, t.status),
  ],
);

export const deliveryMetrics = pgTable('delivery_metrics', {
  id: uuid('id').defaultRandom().primaryKey(),
  dailyWorkRecordId: uuid('daily_work_record_id')
    .notNull()
    .unique()
    .references(() => dailyWorkRecords.id, { onDelete: 'cascade' }),
  ordersReceived: integer('orders_received').notNull().default(0),
  ordersAssigned: integer('orders_assigned').notNull().default(0),
  ordersDelivered: integer('orders_delivered').notNull().default(0),
  ordersAttempted: integer('orders_attempted').notNull().default(0),
  ordersReturned: integer('orders_returned').notNull().default(0),
  ordersCancelled: integer('orders_cancelled').notNull().default(0),
  ordersRescheduled: integer('orders_rescheduled').notNull().default(0),
  ordersRejected: integer('orders_rejected').notNull().default(0),
  ordersPending: integer('orders_pending').notNull().default(0),
  ordersDamaged: integer('orders_damaged').notNull().default(0),
  cashOrders: integer('cash_orders').notNull().default(0),
  prepaidOrders: integer('prepaid_orders').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================================
// 6. INCOME, EXPENSES, FUEL & COD LEDGER
// ============================================================================

export const commissionStatements = pgTable(
  'commission_statements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    clientId: uuid('client_id').references(() => clients.id),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.id),
    statementNumber: text('statement_number').notNull(),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    importedTotal: numeric('imported_total', { precision: 14, scale: 2 }).notNull(),
    currency: char('currency', { length: 3 }).notNull().default('AED'),
    importId: uuid('import_id').references(() => imports.id),
    status: text('status').$type<'pending_review' | 'confirmed' | 'disputed'>().notNull().default('pending_review'),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('commission_stmt_uidx').on(t.companyId, t.statementNumber)],
);

export const incomeEntries = pgTable(
  'income_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.id),
    clientId: uuid('client_id').references(() => clients.id),
    dailyWorkRecordId: uuid('daily_work_record_id').references(() => dailyWorkRecords.id),
    commissionStatementId: uuid('commission_statement_id').references(() => commissionStatements.id),
    entryDate: date('entry_date').notNull(),
    incomeType: text('income_type')
      .$type<
        | 'commission_expected'
        | 'commission_confirmed'
        | 'bonus'
        | 'incentive'
        | 'overtime'
        | 'other_income'
        | 'reimbursement'
        | 'manual_adjustment'
        | 'reversal'
      >()
      .notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: char('currency', { length: 3 }).notNull().default('AED'),
    description: text('description').notNull().default(''),
    referenceNumber: text('reference_number'),
    approvalStatus: text('approval_status').$type<'pending' | 'approved' | 'rejected'>().notNull().default('pending'),
    reconciliationStatus: text('reconciliation_status')
      .$type<'unreconciled' | 'matched' | 'variance'>()
      .notNull()
      .default('unreconciled'),
    reversesEntryId: uuid('reverses_entry_id'),
    sourceImportId: uuid('source_import_id').references(() => imports.id),
    sourceRow: integer('source_row'),
    createdBy: uuid('created_by').references(() => users.id),
    updatedBy: uuid('updated_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('income_entries_one_reversal_idx')
      .on(t.reversesEntryId)
      .where(sql`${t.reversesEntryId} IS NOT NULL`),
    index('income_entries_date_driver_idx').on(t.companyId, t.entryDate, t.driverId),
  ],
);

export const expenseCategories = pgTable(
  'expense_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    code: text('code').notNull(),
    nameEn: text('name_en').notNull(),
    nameAr: text('name_ar').notNull(),
    parentGroup: text('parent_group').$type<'operating' | 'vehicle' | 'obligation'>().notNull(),
    isSystem: boolean('is_system').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
  },
  (t) => [uniqueIndex('expense_cat_uidx').on(t.companyId, t.code)],
);

export const expenseEntries = pgTable(
  'expense_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    driverId: uuid('driver_id').references(() => drivers.id),
    vehicleId: uuid('vehicle_id').references(() => vehicles.id),
    clientId: uuid('client_id').references(() => clients.id),
    dailyWorkRecordId: uuid('daily_work_record_id').references(() => dailyWorkRecords.id),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => expenseCategories.id),
    entryDate: date('entry_date').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: char('currency', { length: 3 }).notNull().default('AED'),
    paymentMethod: text('payment_method')
      .$type<'cash' | 'card' | 'bank_transfer' | 'salary_offset' | 'company_account' | 'unpaid_accrual'>()
      .notNull()
      .default('cash'),
    payer: text('payer').$type<'driver' | 'company' | 'shared'>().notNull().default('driver'),
    beneficiary: text('beneficiary'),
    referenceNumber: text('reference_number'),
    description: text('description').notNull().default(''),
    paymentStatus: text('payment_status').$type<'paid' | 'unpaid' | 'partial'>().notNull().default('paid'),
    dueDate: date('due_date'),
    approvalStatus: text('approval_status').$type<'pending' | 'approved' | 'rejected'>().notNull().default('approved'),
    reconciliationStatus: text('reconciliation_status')
      .$type<'unreconciled' | 'matched' | 'disputed'>()
      .notNull()
      .default('unreconciled'),
    reversesEntryId: uuid('reverses_entry_id'),
    sourceImportId: uuid('source_import_id').references(() => imports.id),
    sourceRow: integer('source_row'),
    createdBy: uuid('created_by').references(() => users.id),
    updatedBy: uuid('updated_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('expense_entries_one_reversal_idx')
      .on(t.reversesEntryId)
      .where(sql`${t.reversesEntryId} IS NOT NULL`),
    index('expense_entries_date_driver_idx').on(t.companyId, t.entryDate, t.driverId),
    index('expense_entries_vehicle_idx').on(t.vehicleId, t.entryDate),
  ],
);

export const fuelEntries = pgTable(
  'fuel_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    expenseEntryId: uuid('expense_entry_id')
      .notNull()
      .unique()
      .references(() => expenseEntries.id),
    vehicleId: uuid('vehicle_id').references(() => vehicles.id),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.id),
    dailyWorkRecordId: uuid('daily_work_record_id').references(() => dailyWorkRecords.id),
    fuelDate: date('fuel_date').notNull(),
    liters: numeric('liters', { precision: 10, scale: 3 }),
    pricePerLiter: numeric('price_per_liter', { precision: 10, scale: 3 }),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
    odometerKm: integer('odometer_km'),
    stationName: text('station_name'),
    receiptNumber: text('receipt_number'),
    isDefaultAllocation: boolean('is_default_allocation').notNull().default(false),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('fuel_entries_date_idx').on(t.companyId, t.fuelDate)],
);

export const codTransactions = pgTable(
  'cod_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.id),
    clientId: uuid('client_id').references(() => clients.id),
    dailyWorkRecordId: uuid('daily_work_record_id').references(() => dailyWorkRecords.id),
    txDate: date('tx_date').notNull(),
    codExpected: numeric('cod_expected', { precision: 14, scale: 2 }).notNull().default('0.00'),
    codCollected: numeric('cod_collected', { precision: 14, scale: 2 }).notNull().default('0.00'),
    codDeposited: numeric('cod_deposited', { precision: 14, scale: 2 }).notNull().default('0.00'),
    cancelCash: numeric('cancel_cash', { precision: 14, scale: 2 }).notNull().default('0.00'),
    codAdjustment: numeric('cod_adjustment', { precision: 14, scale: 2 }).notNull().default('0.00'),
    depositReference: text('deposit_reference'),
    depositDate: date('deposit_date'),
    recipientName: text('recipient_name'),
    reconciliationStatus: text('reconciliation_status')
      .$type<'pending' | 'matched' | 'shortage' | 'surplus' | 'adjusted'>()
      .notNull()
      .default('pending'),
    isSummaryBaseline: boolean('is_summary_baseline').notNull().default(false),
    notes: text('notes'),
    reversesTxId: uuid('reverses_tx_id'),
    sourceImportId: uuid('source_import_id').references(() => imports.id),
    sourceRow: integer('source_row'),
    createdBy: uuid('created_by').references(() => users.id),
    updatedBy: uuid('updated_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('cod_one_reversal_idx')
      .on(t.reversesTxId)
      .where(sql`${t.reversesTxId} IS NOT NULL`),
    index('cod_driver_date_idx').on(t.companyId, t.driverId, t.txDate),
  ],
);

// ============================================================================
// 7. MAINTENANCE, TRAFFIC FINES, DEBTS & DEDUCTIONS
// ============================================================================

export const maintenanceSchedules = pgTable('maintenance_schedules', {
  id: uuid('id').defaultRandom().primaryKey(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id),
  vehicleId: uuid('vehicle_id')
    .notNull()
    .references(() => vehicles.id),
  serviceCategory: text('service_category')
    .$type<
      | 'oil_change'
      | 'tyres'
      | 'battery'
      | 'brake_service'
      | 'general_service'
      | 'registration_renewal'
      | 'insurance_renewal'
      | 'inspection_renewal'
      | 'other'
    >()
    .notNull(),
  intervalDays: integer('interval_days'),
  intervalKm: integer('interval_km'),
  lastServiceDate: date('last_service_date'),
  lastServiceOdometer: integer('last_service_odometer'),
  nextDueDate: date('next_due_date'),
  nextDueOdometer: integer('next_due_odometer'),
  isActive: boolean('is_active').notNull().default(true),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const maintenanceRecords = pgTable(
  'maintenance_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id),
    driverId: uuid('driver_id').references(() => drivers.id),
    scheduleId: uuid('schedule_id').references(() => maintenanceSchedules.id),
    expenseEntryId: uuid('expense_entry_id').references(() => expenseEntries.id),
    serviceDate: date('service_date').notNull(),
    serviceCategory: text('service_category')
      .$type<
        | 'preventive'
        | 'emergency_repair'
        | 'tyres'
        | 'oil_change'
        | 'battery'
        | 'towing'
        | 'registration'
        | 'insurance'
        | 'inspection'
        | 'other'
      >()
      .notNull(),
    description: text('description').notNull(),
    partsCost: numeric('parts_cost', { precision: 14, scale: 2 }).notNull().default('0.00'),
    labourCost: numeric('labour_cost', { precision: 14, scale: 2 }).notNull().default('0.00'),
    supplier: text('supplier'),
    invoiceNumber: text('invoice_number'),
    odometerKm: integer('odometer_km'),
    downtimeHours: numeric('downtime_hours', { precision: 8, scale: 2 }).notNull().default('0.00'),
    responsibility: text('responsibility')
      .$type<'driver' | 'company' | 'shared' | 'undetermined'>()
      .notNull()
      .default('undetermined'),
    status: text('status')
      .$type<'scheduled' | 'in_progress' | 'completed' | 'cancelled'>()
      .notNull()
      .default('completed'),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('maintenance_vehicle_date_idx').on(t.vehicleId, t.serviceDate)],
);

export const trafficFines = pgTable(
  'traffic_fines',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    vehicleId: uuid('vehicle_id').references(() => vehicles.id),
    driverId: uuid('driver_id').references(() => drivers.id),
    dailyWorkRecordId: uuid('daily_work_record_id').references(() => dailyWorkRecords.id),
    fineNumber: text('fine_number').notNull(),
    fineDatetime: timestamp('fine_datetime', { withTimezone: true }).notNull(),
    authority: text('authority').notNull(),
    emirate: text('emirate').notNull(),
    location: text('location'),
    violationCategory: text('violation_category').notNull(),
    description: text('description').notNull().default(''),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    blackPoints: integer('black_points').notNull().default(0),
    impoundmentDays: integer('impoundment_days').notNull().default(0),
    impoundmentNotes: text('impoundment_notes'),
    paymentStatus: text('payment_status')
      .$type<'unpaid' | 'paid' | 'partial' | 'disputed' | 'waived'>()
      .notNull()
      .default('unpaid'),
    paymentDate: date('payment_date'),
    dueDate: date('due_date'),
    discountEligible: boolean('discount_eligible').notNull().default(false),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    responsibility: text('responsibility')
      .$type<'driver' | 'company' | 'shared' | 'undetermined'>()
      .notNull()
      .default('undetermined'),
    disputeStatus: text('dispute_status')
      .$type<'none' | 'submitted' | 'under_review' | 'accepted' | 'rejected'>()
      .notNull()
      .default('none'),
    disputeNotes: text('dispute_notes'),
    preventionNote: text('prevention_note'),
    createdBy: uuid('created_by').references(() => users.id),
    updatedBy: uuid('updated_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('traffic_fines_company_num_uidx').on(t.companyId, t.fineNumber),
    index('traffic_fines_driver_idx').on(t.driverId, t.paymentStatus),
    index('traffic_fines_vehicle_idx').on(t.vehicleId, t.fineDatetime),
  ],
);

export const debts = pgTable(
  'debts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.id),
    dailyWorkRecordId: uuid('daily_work_record_id').references(() => dailyWorkRecords.id),
    debtType: text('debt_type')
      .$type<
        | 'company_advance'
        | 'personal_debt'
        | 'salary_advance'
        | 'loan'
        | 'fine_recovery'
        | 'damage_recovery'
        | 'missing_order_recovery'
      >()
      .notNull(),
    creditorName: text('creditor_name').notNull(),
    debtorName: text('debtor_name').notNull(),
    description: text('description').notNull(),
    originalAmount: numeric('original_amount', { precision: 14, scale: 2 }).notNull(),
    currency: char('currency', { length: 3 }).notNull().default('AED'),
    dueDate: date('due_date'),
    instalmentCount: integer('instalment_count'),
    instalmentAmount: numeric('instalment_amount', { precision: 14, scale: 2 }),
    status: text('status').$type<'open' | 'partial' | 'settled' | 'disputed' | 'written_off'>().notNull().default('open'),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('debts_driver_status_idx').on(t.companyId, t.driverId, t.status)],
);

export const debtTransactions = pgTable(
  'debt_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    debtId: uuid('debt_id')
      .notNull()
      .references(() => debts.id),
    dailyWorkRecordId: uuid('daily_work_record_id').references(() => dailyWorkRecords.id),
    txDate: date('tx_date').notNull(),
    kind: text('kind')
      .$type<'repayment' | 'adjustment_increase' | 'adjustment_decrease' | 'write_off' | 'reversal'>()
      .notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    paymentMethod: text('payment_method')
      .$type<'cash' | 'bank_transfer' | 'salary_deduction' | 'adjustment'>()
      .notNull()
      .default('salary_deduction'),
    referenceNumber: text('reference_number'),
    notes: text('notes'),
    reversesTxId: uuid('reverses_tx_id'),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('debt_tx_one_reversal_idx')
      .on(t.reversesTxId)
      .where(sql`${t.reversesTxId} IS NOT NULL`),
    index('debt_tx_debt_date_idx').on(t.debtId, t.txDate),
  ],
);

export const deductions = pgTable(
  'deductions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    driverId: uuid('driver_id')
      .notNull()
      .references(() => drivers.id),
    dailyWorkRecordId: uuid('daily_work_record_id').references(() => dailyWorkRecords.id),
    deductionType: text('deduction_type')
      .$type<
        | 'salary_deduction'
        | 'company_deduction'
        | 'penalty'
        | 'damage_charge'
        | 'missing_order_charge'
        | 'fine_deduction'
        | 'other_liability'
      >()
      .notNull(),
    deductionDate: date('deduction_date').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: char('currency', { length: 3 }).notNull().default('AED'),
    description: text('description').notNull(),
    referenceNumber: text('reference_number'),
    status: text('status').$type<'pending' | 'applied' | 'disputed' | 'reversed'>().notNull().default('pending'),
    disputeReason: text('dispute_reason'),
    reversesDeductionId: uuid('reverses_deduction_id'),
    approvedBy: uuid('approved_by').references(() => users.id),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('deductions_one_reversal_idx')
      .on(t.reversesDeductionId)
      .where(sql`${t.reversesDeductionId} IS NOT NULL`),
    index('deductions_driver_date_idx').on(t.companyId, t.driverId, t.deductionDate),
  ],
);

// ============================================================================
// 8. RECONCILIATIONS, ATTACHMENTS, APPROVALS, CLOSING, SNAPSHOTS, AUDIT
// ============================================================================

export const reconciliations = pgTable('reconciliations', {
  id: uuid('id').defaultRandom().primaryKey(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id),
  periodStart: date('period_start').notNull(),
  periodEnd: date('period_end').notNull(),
  driverId: uuid('driver_id').references(() => drivers.id),
  reconciliationType: text('reconciliation_type')
    .$type<'daily_orders' | 'cod' | 'commission' | 'monthly_closing'>()
    .notNull(),
  expectedAmount: numeric('expected_amount', { precision: 14, scale: 2 }).notNull(),
  actualAmount: numeric('actual_amount', { precision: 14, scale: 2 }).notNull(),
  status: text('status').$type<'balanced' | 'variance_open' | 'resolved'>().notNull().default('variance_open'),
  resolutionNotes: text('resolution_notes'),
  resolvedBy: uuid('resolved_by').references(() => users.id),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const attachments = pgTable(
  'attachments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    fileSizeBytes: bigint('file_size_bytes', { mode: 'number' }).notNull(),
    sha256Hash: text('sha256_hash').notNull(),
    storageKey: text('storage_key').notNull().unique(),
    scanStatus: text('scan_status').$type<'pending' | 'clean' | 'quarantined'>().notNull().default('pending'),
    uploadedBy: uuid('uploaded_by').references(() => users.id),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('attachments_entity_idx')
      .on(t.entityType, t.entityId)
      .where(sql`${t.deletedAt} IS NULL`),
  ],
);

export const approvals = pgTable(
  'approvals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    action: text('action').$type<'submitted' | 'approved' | 'rejected' | 'reopened' | 'locked'>().notNull(),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('approvals_entity_idx').on(t.entityType, t.entityId, t.createdAt)],
);

export const periodClosures = pgTable(
  'period_closures',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    status: text('status').$type<'closed' | 'reopened'>().notNull().default('closed'),
    closedBy: uuid('closed_by')
      .notNull()
      .references(() => users.id),
    closedAt: timestamp('closed_at', { withTimezone: true }).notNull().defaultNow(),
    invariantSummaryJson: jsonb('invariant_summary_json').$type<Record<string, unknown>>().notNull(),
    closingSnapshotJson: jsonb('closing_snapshot_json').$type<Record<string, unknown>>().notNull(),
    snapshotSha256: text('snapshot_sha256').notNull(),
    signatureMetadataJson: jsonb('signature_metadata_json').$type<Record<string, unknown>>(),
    reopenedBy: uuid('reopened_by').references(() => users.id),
    reopenedAt: timestamp('reopened_at', { withTimezone: true }),
    reopenReason: text('reopen_reason'),
  },
  (t) => [
    index('period_closures_active_idx')
      .on(t.companyId, t.periodStart, t.periodEnd)
      .where(sql`${t.status} = 'closed'`),
  ],
);

export const reportSnapshots = pgTable('report_snapshots', {
  id: uuid('id').defaultRandom().primaryKey(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id),
  reportNumber: text('report_number').notNull().unique(),
  reportType: text('report_type').notNull(),
  language: text('language').$type<'ar' | 'en'>().notNull(),
  orientation: text('orientation').$type<'portrait' | 'landscape'>().notNull().default('portrait'),
  paperSize: text('paper_size').$type<'A4' | 'A3'>().notNull().default('A4'),
  filterParamsJson: jsonb('filter_params_json').$type<Record<string, unknown>>().notNull(),
  payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull(),
  payloadSha256: text('payload_sha256').notNull(),
  generatedBy: uuid('generated_by').references(() => users.id),
  generatedAt: timestamp('generated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    severity: text('severity').$type<'info' | 'warning' | 'critical'>().notNull().default('info'),
    category: text('category').notNull(),
    titleEn: text('title_en').notNull(),
    titleAr: text('title_ar').notNull(),
    bodyEn: text('body_en').notNull(),
    bodyAr: text('body_ar').notNull(),
    entityType: text('entity_type'),
    entityId: uuid('entity_id'),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('notifications_unread_idx')
      .on(t.userId, t.readAt)
      .where(sql`${t.readAt} IS NULL`),
  ],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    companyId: uuid('company_id'),
    actorId: uuid('actor_id'),
    actorRole: text('actor_role'),
    ipAddress: text('ip_address'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    beforeState: jsonb('before_state').$type<Record<string, unknown>>(),
    afterState: jsonb('after_state').$type<Record<string, unknown>>(),
    reason: text('reason'),
    requestId: text('request_id'),
  },
  (t) => [
    index('audit_logs_entity_idx').on(t.entityType, t.entityId, t.occurredAt),
    index('audit_logs_actor_idx').on(t.actorId, t.occurredAt),
  ],
);

export const authLockouts = pgTable('auth_lockouts', {
  key: text('key').primaryKey(),
  failedCount: integer('failed_count').notNull().default(0),
  windowStartedAt: timestamp('window_started_at', { withTimezone: true }).notNull().defaultNow(),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    requestHash: text('request_hash').notNull(),
    responseStatus: integer('response_status').notNull(),
    responseBody: jsonb('response_body').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('idempotency_keys_scope_uidx').on(t.companyId, t.userId, t.endpoint, t.idempotencyKey),
    index('idempotency_keys_created_idx').on(t.createdAt),
  ],
);



