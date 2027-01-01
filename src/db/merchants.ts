import fs from 'node:fs';
import path from 'node:path';
import { pool } from './index.ts';
import { writeAuditLog, type AuthUserContext } from './users.ts';
import { DomainHttpError } from './operations.ts';
import { getAccessPolicyForUser, type RepAccessPolicy } from './team-access.ts';
import {
  BRAND_CONFIG,
  DEFAULT_DELIVERY_ZONES,
  formatZoneRateDisplay,
  type DeliveryZoneRate,
} from '../config/brand.ts';
import {
  PRIVATE_DR0212_SHIPMENTS_OCT22,
  PRIVATE_RAW_CONTACTS,
} from '../server-data/private-seed-data.ts';
import {
  classifyContactType,
  defaultOnboardingChecklist,
  extractUaeLocation,
  inferMerchantCategory,
  normalizeImportRecord,
  normalizeNameKey,
  normalizeUaePhone,
  renderOutreachTemplate,
  type OnboardingChecklistItem,
  type OnboardingStage,
  type OutreachTone,
  type PipelineStage,
} from '../lib/merchant-utils.ts';

let migrationEnsured = false;

const DEFAULT_COMPANY_ID = '00000000-0000-4000-8000-000000000001';
const DELIVERY_RATES_SETTING_KEY = 'delivery_zone_rates';
const DEFAULT_REFERRAL_COMMISSION_FILS = 500;

export async function getDeliveryZoneRates(companyId = DEFAULT_COMPANY_ID): Promise<DeliveryZoneRate[]> {
  const res = await pool.query<{ setting_value: unknown }>(
    `SELECT setting_value FROM system_settings WHERE company_id = $1 AND setting_key = $2 LIMIT 1`,
    [companyId, DELIVERY_RATES_SETTING_KEY],
  );
  const val = res.rows[0]?.setting_value;
  if (!Array.isArray(val)) return [];
  return val as DeliveryZoneRate[];
}

export async function saveDeliveryZoneRates(
  actor: AuthUserContext,
  rates: DeliveryZoneRate[],
): Promise<DeliveryZoneRate[]> {
  const sanitized: DeliveryZoneRate[] = rates.map((r) => ({
    id: String(r.id).trim().slice(0, 64),
    titleAr: String(r.titleAr).trim().slice(0, 160),
    titleEn: String(r.titleEn).trim().slice(0, 160),
    scheduleAr: String(r.scheduleAr).trim().slice(0, 120),
    scheduleEn: String(r.scheduleEn).trim().slice(0, 120),
    areasAr: Array.isArray(r.areasAr) ? r.areasAr.map((a) => String(a).trim()).filter(Boolean).slice(0, 40) : [],
    areasEn: Array.isArray(r.areasEn) ? r.areasEn.map((a) => String(a).trim()).filter(Boolean).slice(0, 40) : [],
    baseAed: r.baseAed == null || !Number.isFinite(Number(r.baseAed)) ? null : Math.round(Number(r.baseAed) * 100) / 100,
    vatPct: Number.isFinite(Number(r.vatPct)) ? Math.max(0, Math.min(50, Number(r.vatPct))) : 5,
    totalAed: r.totalAed == null || !Number.isFinite(Number(r.totalAed)) ? null : Math.round(Number(r.totalAed) * 100) / 100,
    customNoteAr: r.customNoteAr ? String(r.customNoteAr).trim().slice(0, 300) : undefined,
    customNoteEn: r.customNoteEn ? String(r.customNoteEn).trim().slice(0, 300) : undefined,
  }));

  const existing = await pool.query<{ id: string }>(
    `SELECT id FROM system_settings WHERE company_id = $1 AND setting_key = $2 LIMIT 1`,
    [actor.companyId, DELIVERY_RATES_SETTING_KEY],
  );
  if (existing.rows[0]) {
    await pool.query(
      `UPDATE system_settings SET setting_value = $1::jsonb, updated_by = $2, updated_at = now() WHERE id = $3`,
      [JSON.stringify(sanitized), actor.id, existing.rows[0].id],
    );
  } else {
    await pool.query(
      `INSERT INTO system_settings (company_id, setting_key, setting_value, updated_by)
       VALUES ($1, $2, $3::jsonb, $4)`,
      [actor.companyId, DELIVERY_RATES_SETTING_KEY, JSON.stringify(sanitized), actor.id],
    );
  }

  await writeAuditLog({
    companyId: actor.companyId,
    actorId: actor.id,
    actorRole: actor.roleCode,
    action: 'settings.delivery_rates_updated',
    entityType: 'system_settings',
    entityId: DELIVERY_RATES_SETTING_KEY,
    afterState: { zonesCount: sanitized.length },
    reason: 'Owner updated delivery zone pricing table',
  }).catch(() => {});

  return sanitized;
}

export async function ensurePlatformSchema(): Promise<void> {
  if (migrationEnsured) return;
  const check = await pool.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = 'merchants'
     ) AS exists`,
  );
  if (check.rows[0]?.exists) {
    migrationEnsured = true;
    return;
  }
  const migrationPath = path.resolve(
    process.cwd(),
    'packages/db/migrations/0007_merchant_intelligence.sql',
  );
  if (fs.existsSync(migrationPath)) {
    await pool.query(fs.readFileSync(migrationPath, 'utf8'));
    migrationEnsured = true;
  }
}

export async function ensureDefaultCommissionRule(companyId: string, actorId?: string): Promise<string> {
  await ensurePlatformSchema();
  const existing = await pool.query<{ id: string }>(
    `SELECT id FROM referral_commission_rules WHERE company_id = $1 AND is_active = TRUE ORDER BY effective_from DESC, created_at DESC LIMIT 1`,
    [companyId],
  );
  if (existing.rows[0]?.id) return existing.rows[0].id;

  const inserted = await pool.query<{ id: string }>(
    `INSERT INTO referral_commission_rules (
       company_id, rule_name, amount_per_eligible_order_fils, effective_from,
       eligibility_note, is_active, created_by
     ) VALUES ($1, $2, $3, $4, $5, TRUE, $6)
     RETURNING id`,
    [
      companyId,
      `${BRAND_CONFIG.nameEn} Referral Standard`,
      DEFAULT_REFERRAL_COMMISSION_FILS,
      '2026-10-01',
      'Paid per eligible delivered order generated by a referred merchant. Cancelled and returned orders are excluded. Strictly separate from personal delivery cost calculator.',
      actorId ?? null,
    ],
  );
  return inserted.rows[0].id;
}

export async function seedDefaultMerchantsData(user: AuthUserContext): Promise<{
  alreadySeeded: boolean;
  merchantsInserted: number;
  merchantsSkipped: number;
  ordersInserted: number;
  ordersSkipped: number;
  commissionRuleId: string;
}> {
  await ensurePlatformSchema();
  const ruleId = await ensureDefaultCommissionRule(user.companyId, user.id);

  // Check if html_seed batch was already executed for this company
  const batchCheck = await pool.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM merchant_import_batches WHERE company_id = $1 AND source_type = 'html_seed'`,
    [user.companyId],
  );
  const alreadySeeded = Number(batchCheck.rows[0]?.cnt ?? 0) > 0;
  if (alreadySeeded) {
    return {
      alreadySeeded: true,
      merchantsInserted: 0,
      merchantsSkipped: PRIVATE_RAW_CONTACTS.length,
      ordersInserted: 0,
      ordersSkipped: PRIVATE_DR0212_SHIPMENTS_OCT22.length,
      commissionRuleId: ruleId,
    };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const batchRes = await client.query<{ id: string }>(
      `INSERT INTO merchant_import_batches (
         company_id, filename, source_type, total_rows, imported_by, notes
       ) VALUES ($1, $2, 'html_seed', $3, $4, $5)
       RETURNING id`,
      [
        user.companyId,
        'followup-merchants-import.html',
        PRIVATE_RAW_CONTACTS.length,
        user.id,
        'Initial merchant & DR0212 shipment import. Zero fabricated contacts.',
      ],
    );
    const batchId = batchRes.rows[0].id;

    let merchantsInserted = 0;
    let merchantsSkipped = 0;
    const merchantIdByNameKey = new Map<string, string>();

    for (let idx = 0; idx < PRIVATE_RAW_CONTACTS.length; idx++) {
      const [rawName, rawPhone] = PRIVATE_RAW_CONTACTS[idx];
      const norm = normalizeUaePhone(rawPhone);
      const cat = inferMerchantCategory(rawName);
      const phoneType = classifyContactType(rawName, norm.e164);
      const geo = extractUaeLocation(rawName);
      const emirate = geo?.emirate ?? (norm.isUae ? 'UAE (City Pending)' : 'International');
      const stage: PipelineStage =
        phoneType === 'personal' ? 'research_pending' : 'contact_not_attempted';

      if (norm.e164) {
        const dup = await client.query<{ id: string }>(
          `SELECT id FROM merchants WHERE company_id = $1 AND phone_e164 = $2 LIMIT 1`,
          [user.companyId, norm.e164],
        );
        if (dup.rows[0]?.id) {
          merchantsSkipped++;
          merchantIdByNameKey.set(normalizeNameKey(rawName), dup.rows[0].id);
          await client.query(
            `INSERT INTO merchant_import_rows (batch_id, row_index, raw_json, status, error_reason, merchant_id)
             VALUES ($1, $2, $3::jsonb, 'duplicate', 'Phone already exists', $4)`,
            [batchId, idx + 1, JSON.stringify({ name: rawName, phone: rawPhone }), dup.rows[0].id],
          );
          continue;
        }
      }

      const ins = await client.query<{ id: string }>(
        `INSERT INTO merchants (
           company_id, name, business_name, phone_raw, phone_e164, phone_type,
           category, category_confidence, emirate, city, neighborhood,
           latitude, longitude, location_verified,
           pipeline_stage, priority, lead_source, verification_status,
           consent_status, referral_owner_id, tags_json, notes
         ) VALUES (
           $1, $2, $2, $3, $4, $5,
           $6, $7, $8, $9, $10,
           $11, $12, $13,
           $14, $15, 'followup-merchants-import', $16,
           'implied_b2b', $17, $18::jsonb, $19
         ) RETURNING id`,
        [
          user.companyId,
          rawName.trim(),
          rawPhone,
          norm.e164,
          phoneType,
          cat.category,
          cat.confidence,
          emirate,
          geo?.city ?? null,
          geo?.neighborhood ?? null,
          geo?.lat ?? null,
          geo?.lng ?? null,
          geo?.verified ?? false,
          stage,
          phoneType === 'business' ? 'high' : 'low',
          phoneType === 'personal' ? 'needs_review' : 'estimated',
          user.id,
          JSON.stringify(norm.isUae ? ['imported_contacts', 'uae'] : ['imported_contacts', 'international']),
          norm.isUae
            ? 'Imported from follow-up contact list. Category and city require verification if marked estimated.'
            : 'International contact imported from follow-up contact list.',
        ],
      );
      const merchantId = ins.rows[0].id;
      merchantsInserted++;
      merchantIdByNameKey.set(normalizeNameKey(rawName), merchantId);

      await client.query(
        `INSERT INTO merchant_import_rows (batch_id, row_index, raw_json, status, merchant_id)
         VALUES ($1, $2, $3::jsonb, 'imported', $4)`,
        [batchId, idx + 1, JSON.stringify({ name: rawName, phone: rawPhone }), merchantId],
      );
    }

    // Seed real shipment merchants/orders from DR0212 22-10-2026 run
    let ordersInserted = 0;
    let ordersSkipped = 0;
    for (const s of PRIVATE_DR0212_SHIPMENTS_OCT22) {
      const mName = s.s.trim();
      const key = normalizeNameKey(mName);
      let merchantId = merchantIdByNameKey.get(key) ?? null;

      if (!merchantId) {
        const existingByName = await client.query<{ id: string }>(
          `SELECT id FROM merchants WHERE company_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1`,
          [user.companyId, mName],
        );
        merchantId = existingByName.rows[0]?.id ?? null;
      }

      const geo = extractUaeLocation(s.area);
      if (!merchantId) {
        const cat = inferMerchantCategory(mName);
        const createdM = await client.query<{ id: string }>(
          `INSERT INTO merchants (
             company_id, name, business_name, phone_type, category, category_confidence,
             emirate, city, neighborhood, latitude, longitude, location_verified,
             pipeline_stage, priority, lead_source, verification_status, consent_status,
             referral_owner_id, tags_json, notes
           ) VALUES (
             $1, $2, $2, 'business', $3, $4,
             $5, $6, $7, $8, $9, $10,
             'active_merchant', 'high', 'run-DR0212-22-10-2026', 'verified', 'implied_b2b',
             $11, '["dr0212_active_sender","verified_sender"]'::jsonb, $12
           ) RETURNING id`,
          [
            user.companyId,
            mName,
            cat.category,
            cat.confidence,
            geo?.emirate ?? 'Dubai',
            geo?.city ?? 'Dubai',
            geo?.neighborhood ?? s.area,
            geo?.lat ?? 25.2048,
            geo?.lng ?? 55.2708,
            Boolean(geo?.verified),
            user.id,
            `Active sender observed in DR0212 manifest on 2026-10-22 (area: ${s.area}). Phone not listed in manifest.`,
          ],
        );
        merchantId = createdM.rows[0].id;
        merchantsInserted++;
        merchantIdByNameKey.set(key, merchantId);
      } else if (geo) {
        // Enrich existing merchant missing location with verified delivery zone
        await client.query(
          `UPDATE merchants
           SET emirate = CASE WHEN emirate IN ('UAE (City Pending)', 'Unknown') THEN $2 ELSE emirate END,
               city = COALESCE(city, $3),
               neighborhood = COALESCE(neighborhood, $4),
               latitude = COALESCE(latitude, $5),
               longitude = COALESCE(longitude, $6),
               location_verified = CASE WHEN latitude IS NULL THEN $7 ELSE location_verified END,
               tags_json = CASE
                 WHEN NOT (tags_json @> '["dr0212_active_sender"]'::jsonb)
                 THEN tags_json || '["dr0212_active_sender"]'::jsonb
                 ELSE tags_json
               END,
               updated_at = NOW()
           WHERE id = $1`,
          [merchantId, geo.emirate, geo.city, geo.neighborhood ?? s.area, geo.lat, geo.lng, geo.verified],
        );
      }

      const ordRes = await client.query<{ id: string }>(
        `INSERT INTO merchant_orders (
           company_id, merchant_id, merchant_name_raw, tracking_no, order_date,
           area, driver_code, cod_amount_fils, order_status, source_ref, notes
         ) VALUES ($1, $2, $3, $4, '2026-10-22', $5, $6, $7, 'pending', 'run-DR0212-22-10-2026', $8)
         ON CONFLICT (company_id, tracking_no) DO NOTHING
         RETURNING id`,
        [
          user.companyId,
          merchantId,
          mName,
          s.trk,
          s.area,
          s.drv,
          Math.round((Number(s.cod) || 0) * 100),
          `Job #${s.job} — shipment imported from DR0212 manifest; mark eligible after confirming delivery & referral ownership.`,
        ],
      );
      if (ordRes.rows[0]?.id) {
        ordersInserted++;
      } else {
        ordersSkipped++;
      }
    }

    await client.query(
      `UPDATE merchant_import_batches SET imported_count = $2, duplicate_count = $3 WHERE id = $1`,
      [batchId, merchantsInserted, merchantsSkipped],
    );

    // Seed default market-intelligence keyword monitors
    const defaultKeywords: Array<[string, string, string]> = [
      ['perfume store UAE', 'Perfumes & Oud', 'Dubai'],
      ['abaya boutique Sharjah', 'Abayas & Modest Fashion', 'Sharjah'],
      ['flowers gift delivery Dubai', 'Gifts & Flowers', 'Dubai'],
      ['chocolate bakery online Ajman', 'Food, Sweets & Coffee', 'Ajman'],
      ['cosmetics store Abu Dhabi', 'Beauty & Cosmetics', 'Abu Dhabi'],
      ['oud incense online UAE', 'Perfumes & Oud', 'All UAE'],
    ];
    for (const [kw, cat, em] of defaultKeywords) {
      await client.query(
        `INSERT INTO merchant_discovery_keywords (company_id, keyword, category, target_emirate, created_by)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (company_id, keyword, target_emirate) DO NOTHING`,
        [user.companyId, kw, cat, em, user.id],
      );
    }

    await client.query(
      `INSERT INTO workflow_notifications (
         company_id, trigger_type, title_ar, title_en, message_ar, message_en, severity
       ) VALUES ($1, 'initial_seed', $2, $3, $4, $5, 'success')`,
      [
        user.companyId,
        `تم استيراد بيانات ${BRAND_CONFIG.nameAr}`,
        `${BRAND_CONFIG.nameEn} Data Imported`,
        `تم استيراد ${merchantsInserted} تاجراً و ${ordersInserted} شحنة بنجاح بدون أي بيانات وهمية.`,
        `Imported ${merchantsInserted} merchants and ${ordersInserted} shipments with zero fabricated records.`,
      ],
    );

    await client.query('COMMIT');

    await writeAuditLog({
      companyId: user.companyId,
      actorId: user.id,
      actorRole: user.roleCode,
      action: 'platform.initial_seed',
      entityType: 'merchant_import_batches',
      entityId: batchId,
      afterState: { merchantsInserted, merchantsSkipped, ordersInserted, ordersSkipped },
      reason: 'Seeded default contacts and DR0212 shipments',
    });

    return {
      alreadySeeded: false,
      merchantsInserted,
      merchantsSkipped,
      ordersInserted,
      ordersSkipped,
      commissionRuleId: ruleId,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export interface MerchantFilter {
  search?: string;
  emirate?: string;
  category?: string;
  stage?: string;
  phoneType?: string;
  priority?: string;
  onlyVerified?: boolean;
  onlySuppressed?: boolean;
  limit?: number;
}

async function resolveMerchantScope(
  user: AuthUserContext,
): Promise<{ policy: RepAccessPolicy | null; ownerOnlyId: string | null }> {
  if (user.roleCode === 'owner') {
    return { policy: null, ownerOnlyId: null };
  }
  const policy = await getAccessPolicyForUser(user.companyId, user.id, user.roleCode);
  if (!policy) {
    throw new DomainHttpError(
      403,
      'ACCESS_POLICY_MISSING',
      'Forbidden: no access policy is assigned to this account.',
      'ممنوع: لا توجد سياسة صلاحيات معيّنة لهذا الحساب.',
    );
  }
  return { policy, ownerOnlyId: policy.viewAllLeads ? null : user.id };
}

export async function listMerchants(user: AuthUserContext, filter: MerchantFilter = {}) {
  await ensurePlatformSchema();
  const { ownerOnlyId } = await resolveMerchantScope(user);
  const params: unknown[] = [user.companyId];
  const where: string[] = ['m.company_id = $1'];

  // Enforce per-rep lead visibility scope on the server (default-deny when no policy)
  if (ownerOnlyId) {
    params.push(ownerOnlyId);
    where.push(`m.referral_owner_id = $${params.length}`);
  }

  if (filter.search?.trim()) {
    params.push(`%${filter.search.trim()}%`);
    const i = params.length;
    where.push(
      `(m.name ILIKE $${i} OR COALESCE(m.business_name,'') ILIKE $${i} OR COALESCE(m.phone_e164,'') ILIKE $${i} OR COALESCE(m.phone_raw,'') ILIKE $${i} OR COALESCE(m.city,'') ILIKE $${i} OR COALESCE(m.neighborhood,'') ILIKE $${i} OR COALESCE(m.notes,'') ILIKE $${i})`,
    );
  }
  if (filter.emirate && filter.emirate !== 'all') {
    params.push(filter.emirate);
    where.push(`m.emirate = $${params.length}`);
  }
  if (filter.category && filter.category !== 'all') {
    params.push(filter.category);
    where.push(`m.category = $${params.length}`);
  }
  if (filter.stage && filter.stage !== 'all') {
    params.push(filter.stage);
    where.push(`m.pipeline_stage = $${params.length}`);
  }
  if (filter.phoneType && filter.phoneType !== 'all') {
    params.push(filter.phoneType);
    where.push(`m.phone_type = $${params.length}`);
  }
  if (filter.priority && filter.priority !== 'all') {
    params.push(filter.priority);
    where.push(`m.priority = $${params.length}`);
  }
  if (filter.onlyVerified) {
    where.push(`m.verification_status = 'verified'`);
  }
  if (filter.onlySuppressed) {
    where.push(`m.is_suppressed = TRUE`);
  }

  const limit = Math.min(Math.max(filter.limit ?? 300, 1), 1000);
  params.push(limit);

  const isOwner = user.roleCode === 'owner';
  const res = await pool.query(
    `SELECT
       m.*,
       COALESCE(o.order_count, 0)::int AS order_count,
       COALESCE(o.eligible_count, 0)::int AS eligible_order_count,
       ${isOwner ? 'COALESCE(c.earned_fils, 0)::int' : 'NULL::int'} AS commission_earned_fils,
       COALESCE(t.open_tasks, 0)::int AS open_tasks_count,
       ob.stage AS onboarding_stage
     FROM merchants m
     LEFT JOIN (
       SELECT
         merchant_id,
         COUNT(*) AS order_count,
         COUNT(*) FILTER (WHERE order_status = 'eligible') AS eligible_count
       FROM merchant_orders
       WHERE company_id = $1
       GROUP BY merchant_id
     ) o ON o.merchant_id = m.id
     ${
       isOwner
         ? `LEFT JOIN (
       SELECT merchant_id, SUM(amount_fils) AS earned_fils
       FROM referral_commission_ledger
       WHERE company_id = $1 AND status != 'reversed'
       GROUP BY merchant_id
     ) c ON c.merchant_id = m.id`
         : ''
     }
     LEFT JOIN (
       SELECT merchant_id, COUNT(*) AS open_tasks
       FROM merchant_activities
       WHERE company_id = $1 AND activity_type = 'task' AND completed = FALSE
       GROUP BY merchant_id
     ) t ON t.merchant_id = m.id
     LEFT JOIN merchant_onboarding ob ON ob.merchant_id = m.id
     WHERE ${where.join(' AND ')}
     ORDER BY m.updated_at DESC, m.name ASC
     LIMIT $${params.length}`,
    params,
  );
  return res.rows;
}

async function assertMerchantAccess(
  user: AuthUserContext,
  merchant: { id: string; referral_owner_id?: string | null },
): Promise<{ policy: RepAccessPolicy | null; ownerOnlyId: string | null }> {
  const scope = await resolveMerchantScope(user);
  if (scope.ownerOnlyId && merchant.referral_owner_id !== scope.ownerOnlyId) {
    throw new DomainHttpError(
      403,
      'MERCHANT_ACCESS_DENIED',
      'Forbidden: you can only access merchants assigned to your account.',
      'ممنوع: يمكنك الوصول فقط للتجار المضافين لحسابك.',
    );
  }
  return scope;
}

export async function getMerchantDetail(user: AuthUserContext, merchantId: string) {
  await ensurePlatformSchema();
  const mRes = await pool.query(
    `SELECT * FROM merchants WHERE id = $1 AND company_id = $2`,
    [merchantId, user.companyId],
  );
  if (!mRes.rows[0]) {
    throw new DomainHttpError(404, 'MERCHANT_NOT_FOUND', 'Merchant not found.', 'التاجر غير موجود.');
  }
  await assertMerchantAccess(user, mRes.rows[0]);
  const canReadCommissions = user.roleCode === 'owner';

  const [activities, orders, onboarding, commissions] = await Promise.all([
    pool.query(
      `SELECT * FROM merchant_activities WHERE merchant_id = $1 AND company_id = $2 ORDER BY created_at DESC LIMIT 100`,
      [merchantId, user.companyId],
    ),
    pool.query(
      `SELECT * FROM merchant_orders WHERE merchant_id = $1 AND company_id = $2 ORDER BY order_date DESC, created_at DESC LIMIT 100`,
      [merchantId, user.companyId],
    ),
    pool.query(
      `SELECT * FROM merchant_onboarding WHERE merchant_id = $1 AND company_id = $2`,
      [merchantId, user.companyId],
    ),
    canReadCommissions
      ? pool.query(
          `SELECT l.*, mo.tracking_no, mo.order_date
           FROM referral_commission_ledger l
           JOIN merchant_orders mo ON mo.id = l.order_id
           WHERE l.merchant_id = $1 AND l.company_id = $2
           ORDER BY l.created_at DESC LIMIT 100`,
          [merchantId, user.companyId],
        )
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
  ]);
  return {
    merchant: mRes.rows[0],
    activities: activities.rows,
    orders: orders.rows,
    onboarding: onboarding.rows[0] ?? null,
    commissions: commissions.rows,
  };
}

export interface CreateMerchantInput {
  name: string;
  businessName?: string;
  contactPerson?: string;
  phoneRaw?: string;
  phoneType?: 'business' | 'personal' | 'unknown';
  email?: string;
  category?: string;
  emirate?: string;
  city?: string;
  neighborhood?: string;
  address?: string;
  website?: string;
  instagramHandle?: string;
  tiktokHandle?: string;
  estimatedDailyOrders?: number | null;
  existingProvider?: string;
  codRequired?: boolean;
  returnsRequired?: boolean;
  pipelineStage?: PipelineStage;
  priority?: 'high' | 'medium' | 'low';
  leadSource?: string;
  sourceUrl?: string;
  consentStatus?: 'opted_in' | 'implied_b2b' | 'unknown' | 'opted_out';
  tags?: string[];
  notes?: string;
  followUpDate?: string | null;
}

export async function createMerchant(user: AuthUserContext, input: CreateMerchantInput) {
  await ensurePlatformSchema();
  const normPhone = normalizeUaePhone(input.phoneRaw);
  const geo = extractUaeLocation(
    `${input.emirate ?? ''} ${input.city ?? ''} ${input.neighborhood ?? ''} ${input.address ?? ''} ${input.name}`,
  );
  const cat = input.category?.trim()
    ? { category: input.category.trim(), confidence: 'verified' as const }
    : inferMerchantCategory(input.name);
  const phoneType = input.phoneType ?? classifyContactType(input.name, normPhone.e164);

  if (normPhone.e164) {
    const dup = await pool.query<{ id: string; name: string }>(
      `SELECT id, name FROM merchants WHERE company_id = $1 AND phone_e164 = $2`,
      [user.companyId, normPhone.e164],
    );
    if (dup.rows[0]) {
      throw new DomainHttpError(
        409,
        'DUPLICATE_MERCHANT_PHONE',
        `A merchant with phone ${normPhone.e164} already exists (${dup.rows[0].name}).`,
        `يوجد تاجر مسجل مسبقاً بنفس الرقم ${normPhone.e164} (${dup.rows[0].name}).`,
      );
    }
  }

  const res = await pool.query(
    `INSERT INTO merchants (
       company_id, name, business_name, contact_person, phone_raw, phone_e164, phone_type,
       email, category, category_confidence, emirate, city, neighborhood, address,
       latitude, longitude, location_verified, website, instagram_handle, tiktok_handle,
       estimated_daily_orders, existing_provider, cod_required, returns_required,
       pipeline_stage, priority, lead_source, source_url, verification_status,
       consent_status, referral_owner_id, tags_json, notes, follow_up_date
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,
       $8,$9,$10,$11,$12,$13,$14,
       $15,$16,$17,$18,$19,$20,
       $21,$22,$23,$24,
       $25,$26,$27,$28,$29,
       $30,$31,$32::jsonb,$33,$34
     ) RETURNING *`,
    [
      user.companyId,
      input.name.trim(),
      input.businessName?.trim() || input.name.trim(),
      input.contactPerson?.trim() || null,
      input.phoneRaw?.trim() || null,
      normPhone.e164,
      phoneType,
      input.email?.trim() || null,
      cat.category,
      cat.confidence,
      input.emirate?.trim() || geo?.emirate || 'Unknown',
      input.city?.trim() || geo?.city || null,
      input.neighborhood?.trim() || geo?.neighborhood || null,
      input.address?.trim() || null,
      geo?.lat ?? null,
      geo?.lng ?? null,
      Boolean(geo?.verified),
      input.website?.trim() || null,
      input.instagramHandle?.trim() || null,
      input.tiktokHandle?.trim() || null,
      input.estimatedDailyOrders ?? null,
      input.existingProvider?.trim() || null,
      input.codRequired ?? true,
      input.returnsRequired ?? true,
      input.pipelineStage ?? 'newly_discovered',
      input.priority ?? 'medium',
      input.leadSource?.trim() || 'manual_entry',
      input.sourceUrl?.trim() || null,
      'verified',
      input.consentStatus ?? 'unknown',
      user.id,
      JSON.stringify(input.tags ?? []),
      input.notes ?? '',
      input.followUpDate || null,
    ],
  );
  const merchant = res.rows[0];

  await pool.query(
    `INSERT INTO merchant_activities (company_id, merchant_id, actor_id, activity_type, subject, body)
     VALUES ($1, $2, $3, 'note', 'Merchant created', $4)`,
    [user.companyId, merchant.id, user.id, `Added via ${merchant.lead_source}`],
  );

  // Workflow trigger: High-priority lead notification
  if (merchant.priority === 'high') {
    await pool.query(
      `INSERT INTO workflow_notifications (
         company_id, trigger_type, title_ar, title_en, message_ar, message_en, severity, entity_type, entity_id
       ) VALUES ($1, 'high_priority_lead', $2, $3, $4, $5, 'info', 'merchants', $6)`,
      [
        user.companyId,
        'تاجر ذو أولوية عالية',
        'High-Priority Merchant Lead',
        `تمت إضافة "${merchant.name}" بأولوية عالية في ${merchant.emirate}.`,
        `"${merchant.name}" was added as a high-priority lead in ${merchant.emirate}.`,
        merchant.id,
      ],
    );
  }

  await writeAuditLog({
    companyId: user.companyId,
    actorId: user.id,
    actorRole: user.roleCode,
    action: 'merchant.created',
    entityType: 'merchants',
    entityId: merchant.id,
    afterState: { merchantName: merchant.name, emirate: merchant.emirate, leadSource: merchant.lead_source },
    reason: 'Merchant added',
  }).catch(() => {});

  return merchant;
}

export async function updateMerchant(
  user: AuthUserContext,
  merchantId: string,
  patch: Partial<CreateMerchantInput> & { verificationStatus?: string; isSuppressed?: boolean },
) {
  await ensurePlatformSchema();
  const prevRes = await pool.query(
    `SELECT * FROM merchants WHERE id = $1 AND company_id = $2`,
    [merchantId, user.companyId],
  );
  const prev = prevRes.rows[0];
  if (!prev) {
    throw new DomainHttpError(404, 'MERCHANT_NOT_FOUND', 'Merchant not found.', 'التاجر غير موجود.');
  }
  await assertMerchantAccess(user, prev);

  let phoneRaw = prev.phone_raw as string | null;
  let phoneE164 = prev.phone_e164 as string | null;
  if (patch.phoneRaw !== undefined) {
    const norm = normalizeUaePhone(patch.phoneRaw);
    phoneRaw = patch.phoneRaw.trim() || null;
    phoneE164 = norm.e164;
  }

  const nextEmirate = patch.emirate !== undefined ? patch.emirate.trim() || 'Unknown' : prev.emirate;
  const nextCity = patch.city !== undefined ? patch.city.trim() || null : prev.city;
  const nextNeighborhood =
    patch.neighborhood !== undefined ? patch.neighborhood.trim() || null : prev.neighborhood;
  const geo = extractUaeLocation(`${nextEmirate} ${nextCity ?? ''} ${nextNeighborhood ?? ''}`);

  const nextStage = (patch.pipelineStage ?? prev.pipeline_stage) as PipelineStage;

  const updRes = await pool.query(
    `UPDATE merchants SET
       name = $3,
       business_name = $4,
       contact_person = $5,
       phone_raw = $6,
       phone_e164 = $7,
       phone_type = $8,
       email = $9,
       category = $10,
       emirate = $11,
       city = $12,
       neighborhood = $13,
       address = $14,
       latitude = $15,
       longitude = $16,
       location_verified = $17,
       website = $18,
       instagram_handle = $19,
       tiktok_handle = $20,
       estimated_daily_orders = $21,
       existing_provider = $22,
       cod_required = $23,
       returns_required = $24,
       pipeline_stage = $25,
       priority = $26,
       verification_status = $27,
       consent_status = $28,
       is_suppressed = $29,
       tags_json = $30::jsonb,
       notes = $31,
       follow_up_date = $32,
       updated_at = NOW()
     WHERE id = $1 AND company_id = $2
     RETURNING *`,
    [
      merchantId,
      user.companyId,
      patch.name?.trim() ?? prev.name,
      patch.businessName?.trim() ?? prev.business_name,
      patch.contactPerson !== undefined ? patch.contactPerson.trim() || null : prev.contact_person,
      phoneRaw,
      phoneE164,
      patch.phoneType ?? prev.phone_type,
      patch.email !== undefined ? patch.email.trim() || null : prev.email,
      patch.category?.trim() ?? prev.category,
      nextEmirate,
      nextCity,
      nextNeighborhood,
      patch.address !== undefined ? patch.address.trim() || null : prev.address,
      geo?.lat ?? prev.latitude,
      geo?.lng ?? prev.longitude,
      geo ? geo.verified : prev.location_verified,
      patch.website !== undefined ? patch.website.trim() || null : prev.website,
      patch.instagramHandle !== undefined ? patch.instagramHandle.trim() || null : prev.instagram_handle,
      patch.tiktokHandle !== undefined ? patch.tiktokHandle.trim() || null : prev.tiktok_handle,
      patch.estimatedDailyOrders !== undefined ? patch.estimatedDailyOrders : prev.estimated_daily_orders,
      patch.existingProvider !== undefined ? patch.existingProvider.trim() || null : prev.existing_provider,
      patch.codRequired ?? prev.cod_required,
      patch.returnsRequired ?? prev.returns_required,
      nextStage,
      patch.priority ?? prev.priority,
      patch.verificationStatus ?? prev.verification_status,
      patch.consentStatus ?? prev.consent_status,
      patch.isSuppressed ?? prev.is_suppressed,
      JSON.stringify(patch.tags ?? prev.tags_json ?? []),
      patch.notes ?? prev.notes,
      patch.followUpDate !== undefined ? patch.followUpDate || null : prev.follow_up_date,
    ],
  );
  const updated = updRes.rows[0];

  // Smart workflow trigger when pipeline stage changes
  if (nextStage !== prev.pipeline_stage) {
    await pool.query(
      `INSERT INTO merchant_activities (company_id, merchant_id, actor_id, activity_type, subject, body, metadata_json)
       VALUES ($1, $2, $3, 'stage_change', $4, $5, $6::jsonb)`,
      [
        user.companyId,
        merchantId,
        user.id,
        `Stage changed: ${prev.pipeline_stage} -> ${nextStage}`,
        `Pipeline stage updated by ${user.name}.`,
        JSON.stringify({ from: prev.pipeline_stage, to: nextStage }),
      ],
    );

    if (nextStage === 'interested') {
      const dueDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      await pool.query(
        `INSERT INTO merchant_activities (company_id, merchant_id, actor_id, activity_type, subject, body, due_date)
         VALUES ($1, $2, $3, 'task', $4, $5, $6)`,
        [
          user.companyId,
          merchantId,
          user.id,
          `Follow up & send ${BRAND_CONFIG.nameEn} rate card to ${updated.name}`,
          'Automatically created when merchant moved to Interested.',
          dueDate,
        ],
      );
      await pool.query(
        `INSERT INTO merchant_onboarding (company_id, merchant_id, stage, legal_business_name, pickup_emirate, checklist_json, assigned_staff_id)
         VALUES ($1, $2, 'interested', $3, $4, $5::jsonb, $6)
         ON CONFLICT (merchant_id) DO NOTHING`,
        [
          user.companyId,
          merchantId,
          updated.business_name ?? updated.name,
          updated.emirate,
          JSON.stringify(defaultOnboardingChecklist()),
          user.id,
        ],
      );
    }

    if (nextStage === 'registration_in_progress' || nextStage === 'registered_partner' || nextStage === 'active_merchant') {
      const obStage: OnboardingStage =
        nextStage === 'active_merchant'
          ? 'activated'
          : nextStage === 'registered_partner'
            ? 'approved'
            : 'docs_requested';
      await pool.query(
        `INSERT INTO merchant_onboarding (company_id, merchant_id, stage, legal_business_name, pickup_emirate, checklist_json, assigned_staff_id)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
         ON CONFLICT (merchant_id) DO UPDATE SET stage = EXCLUDED.stage, updated_at = NOW()`,
        [
          user.companyId,
          merchantId,
          obStage,
          updated.business_name ?? updated.name,
          updated.emirate,
          JSON.stringify(defaultOnboardingChecklist()),
          user.id,
        ],
      );
      if (nextStage === 'active_merchant') {
        await pool.query(
          `INSERT INTO workflow_notifications (
             company_id, trigger_type, title_ar, title_en, message_ar, message_en, severity, entity_type, entity_id
           ) VALUES ($1, 'merchant_activated', $2, $3, $4, $5, 'success', 'merchants', $6)`,
          [
            user.companyId,
            `تفعيل تاجر جديد في ${BRAND_CONFIG.nameAr}`,
            `Merchant Activated on ${BRAND_CONFIG.nameEn}`,
            `تم تفعيل التاجر "${updated.name}". ستُحتسب عمولاته المؤهلة تلقائياً عند مطابقة الطلبات.`,
            `Merchant "${updated.name}" is now active. Eligible orders will accrue commissions upon reconciliation.`,
            merchantId,
          ],
        );
      }
    }
  }

  const wasUnassigned = !prev.referral_owner_id && Boolean(updated.referral_owner_id);
  await writeAuditLog({
    companyId: user.companyId,
    actorId: user.id,
    actorRole: user.roleCode,
    action: wasUnassigned ? 'merchant.claimed' : 'merchant.updated',
    entityType: 'merchants',
    entityId: merchantId,
    afterState: {
      merchantName: updated.name,
      pipelineStage: updated.pipeline_stage,
      emirate: updated.emirate,
      claimed: wasUnassigned,
    },
    reason: wasUnassigned ? 'Merchant claimed' : 'Merchant updated',
  }).catch(() => {});

  return updated;
}

export async function addMerchantActivity(
  user: AuthUserContext,
  merchantId: string,
  payload: {
    activityType: 'note' | 'call' | 'whatsapp' | 'sms' | 'email' | 'meeting' | 'task';
    subject: string;
    body?: string;
    dueDate?: string | null;
  },
) {
  await ensurePlatformSchema();
  const mCheck = await pool.query<{ id: string; referral_owner_id: string | null }>(
    `SELECT id, referral_owner_id FROM merchants WHERE id = $1 AND company_id = $2 LIMIT 1`,
    [merchantId, user.companyId],
  );
  if (!mCheck.rows[0]) {
    throw new DomainHttpError(404, 'MERCHANT_NOT_FOUND', 'Merchant not found.', 'التاجر غير موجود.');
  }
  await assertMerchantAccess(user, mCheck.rows[0]);
  const res = await pool.query(
    `INSERT INTO merchant_activities (company_id, merchant_id, actor_id, activity_type, subject, body, due_date)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      user.companyId,
      merchantId,
      user.id,
      payload.activityType,
      payload.subject.trim(),
      payload.body?.trim() ?? '',
      payload.dueDate || null,
    ],
  );
  if (['call', 'whatsapp', 'sms', 'email', 'meeting'].includes(payload.activityType)) {
    await pool.query(
      `UPDATE merchants SET last_contacted_at = NOW(), updated_at = NOW() WHERE id = $1 AND company_id = $2`,
      [merchantId, user.companyId],
    );
  }
  return res.rows[0];
}

export async function toggleActivityComplete(user: AuthUserContext, activityId: string, completed: boolean) {
  await ensurePlatformSchema();
  const check = await pool.query<{ id: string; merchant_id: string; referral_owner_id: string | null }>(
    `SELECT a.id, a.merchant_id, m.referral_owner_id
     FROM merchant_activities a
     JOIN merchants m ON m.id = a.merchant_id
     WHERE a.id = $1 AND a.company_id = $2
     LIMIT 1`,
    [activityId, user.companyId],
  );
  if (!check.rows[0]) {
    throw new DomainHttpError(404, 'ACTIVITY_NOT_FOUND', 'Activity not found.', 'النشاط غير موجود.');
  }
  await assertMerchantAccess(user, {
    id: check.rows[0].merchant_id,
    referral_owner_id: check.rows[0].referral_owner_id,
  });

  const res = await pool.query(
    `UPDATE merchant_activities
     SET completed = $3, completed_at = CASE WHEN $3 THEN NOW() ELSE NULL END
     WHERE id = $1 AND company_id = $2
     RETURNING *`,
    [activityId, user.companyId, completed],
  );
  const row = res.rows[0];
  if (completed && row) {
    await writeAuditLog({
      companyId: user.companyId,
      actorId: user.id,
      actorRole: user.roleCode,
      action: 'activity.followup_completed',
      entityType: 'merchants',
      entityId: check.rows[0].merchant_id,
      afterState: { merchantId: check.rows[0].merchant_id, activityId },
      reason: 'Follow-up completed',
    }).catch(() => {});
  }
  return row;
}

export async function previewMerchantImport(
  user: AuthUserContext,
  rows: Array<Record<string, string>>,
) {
  await ensurePlatformSchema();
  const { ownerOnlyId } = await resolveMerchantScope(user);
  const existingPhonesRes = await pool.query<{ phone_e164: string; name: string; referral_owner_id: string | null }>(
    `SELECT phone_e164, name, referral_owner_id FROM merchants WHERE company_id = $1 AND phone_e164 IS NOT NULL`,
    [user.companyId],
  );
  const existingPhones = new Map<string, { name: string; referralOwnerId: string | null }>();
  for (const r of existingPhonesRes.rows) {
    existingPhones.set(r.phone_e164, { name: r.name, referralOwnerId: r.referral_owner_id });
  }

  const seenBatchPhones = new Set<string>();
  const preview = rows.map((raw, idx) => {
    const parsed = normalizeImportRecord(raw, idx + 1);
    let status: 'ready' | 'duplicate' | 'error' = 'ready';
    let statusReason = '';
    if (parsed.error) {
      status = 'error';
      statusReason = parsed.error;
    } else if (parsed.phoneE164 && existingPhones.has(parsed.phoneE164)) {
      status = 'duplicate';
      const existing = existingPhones.get(parsed.phoneE164)!;
      // Do not leak another sales rep's merchant name during duplicate checks
      statusReason =
        !ownerOnlyId || existing.referralOwnerId === ownerOnlyId
          ? `Matches existing merchant: ${existing.name}`
          : 'Matches an existing phone number in the system';
    } else if (parsed.phoneE164 && seenBatchPhones.has(parsed.phoneE164)) {
      status = 'duplicate';
      statusReason = 'Duplicate phone within this import batch';
    }
    if (parsed.phoneE164) seenBatchPhones.add(parsed.phoneE164);
    return { ...parsed, status, statusReason };
  });

  return {
    totalRows: preview.length,
    readyCount: preview.filter((p) => p.status === 'ready').length,
    duplicateCount: preview.filter((p) => p.status === 'duplicate').length,
    errorCount: preview.filter((p) => p.status === 'error').length,
    preview,
  };
}

export async function commitMerchantImport(
  user: AuthUserContext,
  filename: string,
  sourceType: 'csv' | 'xlsx' | 'vcf' | 'paste',
  rows: Array<Record<string, string>>,
) {
  await ensurePlatformSchema();
  const previewData = await previewMerchantImport(user, rows);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const batchRes = await client.query<{ id: string }>(
      `INSERT INTO merchant_import_batches (
         company_id, filename, source_type, total_rows, imported_by
       ) VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [user.companyId, filename.slice(0, 255), sourceType, previewData.totalRows, user.id],
    );
    const batchId = batchRes.rows[0].id;
    let importedCount = 0;
    let duplicateCount = 0;
    let errorCount = 0;

    for (const item of previewData.preview) {
      if (item.status === 'error') {
        errorCount++;
        await client.query(
          `INSERT INTO merchant_import_rows (batch_id, row_index, raw_json, status, error_reason)
           VALUES ($1, $2, $3::jsonb, 'error', $4)`,
          [batchId, item.rowIndex, JSON.stringify(item.raw), item.statusReason],
        );
        continue;
      }
      if (item.status === 'duplicate') {
        duplicateCount++;
        await client.query(
          `INSERT INTO merchant_import_rows (batch_id, row_index, raw_json, status, error_reason)
           VALUES ($1, $2, $3::jsonb, 'duplicate', $4)`,
          [batchId, item.rowIndex, JSON.stringify(item.raw), item.statusReason],
        );
        continue;
      }
      const geo = extractUaeLocation(`${item.name} ${item.emirate} ${item.city} ${item.notes}`);
      const ins = await client.query<{ id: string }>(
        `INSERT INTO merchants (
           company_id, name, business_name, phone_raw, phone_e164, phone_type, email,
           category, category_confidence, emirate, city, neighborhood,
           latitude, longitude, location_verified,
           pipeline_stage, priority, lead_source, verification_status, referral_owner_id, notes
         ) VALUES (
           $1,$2,$2,$3,$4,$5,$6,
           $7,'estimated',$8,$9,$10,
           $11,$12,$13,
           'newly_discovered',$14,$15,'unverified',$16,$17
         )
         ON CONFLICT (company_id, phone_e164) WHERE phone_e164 IS NOT NULL DO NOTHING
         RETURNING id`,
        [
          user.companyId,
          item.name,
          item.phoneRaw || null,
          item.phoneE164,
          item.phoneType,
          item.email || null,
          item.category,
          item.emirate,
          item.city || null,
          geo?.neighborhood ?? null,
          geo?.lat ?? null,
          geo?.lng ?? null,
          Boolean(geo?.verified),
          item.phoneType === 'business' ? 'medium' : 'low',
          `import:${filename.slice(0, 120)}`,
          user.id,
          item.notes,
        ],
      );
      if (ins.rows[0]?.id) {
        importedCount++;
        await client.query(
          `INSERT INTO merchant_import_rows (batch_id, row_index, raw_json, status, merchant_id)
           VALUES ($1, $2, $3::jsonb, 'imported', $4)`,
          [batchId, item.rowIndex, JSON.stringify(item.raw), ins.rows[0].id],
        );
      } else {
        duplicateCount++;
        await client.query(
          `INSERT INTO merchant_import_rows (batch_id, row_index, raw_json, status, error_reason)
           VALUES ($1, $2, $3::jsonb, 'duplicate', 'Phone conflict on insert')`,
          [batchId, item.rowIndex, JSON.stringify(item.raw)],
        );
      }
    }

    await client.query(
      `UPDATE merchant_import_batches SET imported_count = $2, duplicate_count = $3, error_count = $4 WHERE id = $1`,
      [batchId, importedCount, duplicateCount, errorCount],
    );
    await client.query('COMMIT');
    return { batchId, totalRows: previewData.totalRows, importedCount, duplicateCount, errorCount };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function listImportBatches(user: AuthUserContext) {
  await ensurePlatformSchema();
  const { ownerOnlyId } = await resolveMerchantScope(user);
  const res = ownerOnlyId
    ? await pool.query(
        `SELECT * FROM merchant_import_batches WHERE company_id = $1 AND imported_by = $2 ORDER BY created_at DESC LIMIT 30`,
        [user.companyId, ownerOnlyId],
      )
    : await pool.query(
        `SELECT * FROM merchant_import_batches WHERE company_id = $1 ORDER BY created_at DESC LIMIT 30`,
        [user.companyId],
      );
  return res.rows;
}

// ============================================================================
// Onboarding
// ============================================================================

export async function listOnboarding(user: AuthUserContext) {
  await ensurePlatformSchema();
  const { ownerOnlyId } = await resolveMerchantScope(user);
  const res = ownerOnlyId
    ? await pool.query(
        `SELECT o.*, m.name AS merchant_name, m.phone_e164, m.category, m.emirate, m.pipeline_stage
         FROM merchant_onboarding o
         JOIN merchants m ON m.id = o.merchant_id
         WHERE o.company_id = $1 AND m.referral_owner_id = $2
         ORDER BY o.updated_at DESC`,
        [user.companyId, ownerOnlyId],
      )
    : await pool.query(
        `SELECT o.*, m.name AS merchant_name, m.phone_e164, m.category, m.emirate, m.pipeline_stage
         FROM merchant_onboarding o
         JOIN merchants m ON m.id = o.merchant_id
         WHERE o.company_id = $1
         ORDER BY o.updated_at DESC`,
        [user.companyId],
      );
  return res.rows;
}

export async function upsertOnboarding(
  user: AuthUserContext,
  merchantId: string,
  payload: {
    stage: OnboardingStage;
    legalBusinessName?: string;
    tradeLicenseNo?: string;
    pickupAddress?: string;
    pickupEmirate?: string;
    expectedDailyVolume?: number | null;
    codSettlementBank?: string;
    returnsPolicyNote?: string;
    operationalNotes?: string;
    checklist?: OnboardingChecklistItem[];
  },
) {
  await ensurePlatformSchema();
  const mCheck = await pool.query<{ id: string; referral_owner_id: string | null }>(
    `SELECT id, referral_owner_id FROM merchants WHERE id = $1 AND company_id = $2 LIMIT 1`,
    [merchantId, user.companyId],
  );
  if (!mCheck.rows[0]) {
    throw new DomainHttpError(404, 'MERCHANT_NOT_FOUND', 'Merchant not found.', 'التاجر غير موجود.');
  }
  await assertMerchantAccess(user, mCheck.rows[0]);
  const res = await pool.query(
    `INSERT INTO merchant_onboarding (
       company_id, merchant_id, stage, legal_business_name, trade_license_no,
       pickup_address, pickup_emirate, expected_daily_volume, cod_settlement_bank,
       returns_policy_note, operational_notes, assigned_staff_id, checklist_json,
       submitted_at, approved_at, activated_at
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,
       CASE WHEN $3 = 'submitted' THEN NOW() ELSE NULL END,
       CASE WHEN $3 = 'approved' THEN NOW() ELSE NULL END,
       CASE WHEN $3 = 'activated' THEN NOW() ELSE NULL END
     )
     ON CONFLICT (merchant_id) DO UPDATE SET
       stage = EXCLUDED.stage,
       legal_business_name = COALESCE(EXCLUDED.legal_business_name, merchant_onboarding.legal_business_name),
       trade_license_no = COALESCE(EXCLUDED.trade_license_no, merchant_onboarding.trade_license_no),
       pickup_address = COALESCE(EXCLUDED.pickup_address, merchant_onboarding.pickup_address),
       pickup_emirate = COALESCE(EXCLUDED.pickup_emirate, merchant_onboarding.pickup_emirate),
       expected_daily_volume = COALESCE(EXCLUDED.expected_daily_volume, merchant_onboarding.expected_daily_volume),
       cod_settlement_bank = COALESCE(EXCLUDED.cod_settlement_bank, merchant_onboarding.cod_settlement_bank),
       returns_policy_note = EXCLUDED.returns_policy_note,
       operational_notes = EXCLUDED.operational_notes,
       checklist_json = EXCLUDED.checklist_json,
       submitted_at = CASE WHEN EXCLUDED.stage = 'submitted' THEN COALESCE(merchant_onboarding.submitted_at, NOW()) ELSE merchant_onboarding.submitted_at END,
       approved_at = CASE WHEN EXCLUDED.stage = 'approved' THEN COALESCE(merchant_onboarding.approved_at, NOW()) ELSE merchant_onboarding.approved_at END,
       activated_at = CASE WHEN EXCLUDED.stage = 'activated' THEN COALESCE(merchant_onboarding.activated_at, NOW()) ELSE merchant_onboarding.activated_at END,
       updated_at = NOW()
     RETURNING *`,
    [
      user.companyId,
      merchantId,
      payload.stage,
      payload.legalBusinessName?.trim() || null,
      payload.tradeLicenseNo?.trim() || null,
      payload.pickupAddress?.trim() || null,
      payload.pickupEmirate?.trim() || null,
      payload.expectedDailyVolume ?? null,
      payload.codSettlementBank?.trim() || null,
      payload.returnsPolicyNote?.trim() ?? '',
      payload.operationalNotes?.trim() ?? '',
      user.id,
      JSON.stringify(payload.checklist ?? defaultOnboardingChecklist()),
    ],
  );
  if (payload.stage === 'activated') {
    await pool.query(
      `UPDATE merchants SET pipeline_stage = 'active_merchant', updated_at = NOW() WHERE id = $1 AND company_id = $2`,
      [merchantId, user.companyId],
    );
  }
  return res.rows[0];
}

// ============================================================================
// Discovery & Market Intelligence
// ============================================================================

export async function listDiscoveryData(user: AuthUserContext) {
  await ensurePlatformSchema();
  await resolveMerchantScope(user);
  const [keywords, opportunities] = await Promise.all([
    pool.query(
      `SELECT * FROM merchant_discovery_keywords WHERE company_id = $1 ORDER BY created_at DESC`,
      [user.companyId],
    ),
    pool.query(
      `SELECT * FROM merchant_opportunities WHERE company_id = $1 ORDER BY discovered_at DESC LIMIT 200`,
      [user.companyId],
    ),
  ]);
  return { keywords: keywords.rows, opportunities: opportunities.rows };
}

export async function addDiscoveryKeyword(
  user: AuthUserContext,
  payload: { keyword: string; category: string; targetEmirate: string },
) {
  await ensurePlatformSchema();
  await resolveMerchantScope(user);
  const res = await pool.query(
    `INSERT INTO merchant_discovery_keywords (company_id, keyword, category, target_emirate, created_by)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (company_id, keyword, target_emirate) DO UPDATE SET is_active = TRUE, category = EXCLUDED.category
     RETURNING *`,
    [user.companyId, payload.keyword.trim(), payload.category.trim(), payload.targetEmirate.trim(), user.id],
  );
  return res.rows[0];
}

export async function addDiscoveryOpportunity(
  user: AuthUserContext,
  payload: {
    businessName: string;
    category: string;
    emirate: string;
    city?: string;
    neighborhood?: string;
    channelType?: string;
    verifiedFacts?: string;
    estimatedOpportunity?: string;
    deliverySignals?: string[];
    sourceUrl?: string;
    sourceLabel: string;
    publicPhone?: string;
    website?: string;
    instagramHandle?: string;
    confidenceLevel?: 'verified' | 'estimated' | 'research_needed';
  },
) {
  await ensurePlatformSchema();
  await resolveMerchantScope(user);
  const res = await pool.query(
    `INSERT INTO merchant_opportunities (
       company_id, business_name, category, emirate, city, neighborhood, channel_type,
       verified_facts, estimated_opportunity, delivery_signals_json, source_url, source_label,
       public_phone, website, instagram_handle, confidence_level
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16)
     RETURNING *`,
    [
      user.companyId,
      payload.businessName.trim(),
      payload.category.trim(),
      payload.emirate.trim(),
      payload.city?.trim() || null,
      payload.neighborhood?.trim() || null,
      payload.channelType?.trim() || 'Online / Social',
      payload.verifiedFacts?.trim() ?? '',
      payload.estimatedOpportunity?.trim() ?? '',
      JSON.stringify(payload.deliverySignals ?? []),
      payload.sourceUrl?.trim() || null,
      payload.sourceLabel.trim(),
      payload.publicPhone?.trim() || null,
      payload.website?.trim() || null,
      payload.instagramHandle?.trim() || null,
      payload.confidenceLevel ?? 'research_needed',
    ],
  );
  return res.rows[0];
}

export async function promoteOpportunityToMerchant(user: AuthUserContext, opportunityId: string) {
  await ensurePlatformSchema();
  await resolveMerchantScope(user);
  const oppRes = await pool.query(
    `SELECT * FROM merchant_opportunities WHERE id = $1 AND company_id = $2`,
    [opportunityId, user.companyId],
  );
  const opp = oppRes.rows[0];
  if (!opp) {
    throw new DomainHttpError(404, 'OPPORTUNITY_NOT_FOUND', 'Opportunity not found.', 'الفرصة غير موجودة.');
  }
  if (opp.promoted_merchant_id) {
    return { alreadyPromoted: true, merchantId: opp.promoted_merchant_id };
  }
  const merchant = await createMerchant(user, {
    name: opp.business_name,
    phoneRaw: opp.public_phone ?? undefined,
    category: opp.category,
    emirate: opp.emirate,
    city: opp.city ?? undefined,
    neighborhood: opp.neighborhood ?? undefined,
    website: opp.website ?? undefined,
    instagramHandle: opp.instagram_handle ?? undefined,
    leadSource: opp.source_label,
    sourceUrl: opp.source_url ?? undefined,
    pipelineStage: 'newly_discovered',
    priority: 'medium',
    notes: `Verified facts: ${opp.verified_facts || 'None'}\nEstimated opportunity: ${opp.estimated_opportunity || 'Pending review'}`,
  });
  await pool.query(
    `UPDATE merchant_opportunities SET promoted_merchant_id = $1 WHERE id = $2 AND company_id = $3`,
    [merchant.id, opportunityId, user.companyId],
  );
  return { alreadyPromoted: false, merchantId: merchant.id, merchant };
}

// ============================================================================
// Marketing, Consent & Suppression Enforcement
// ============================================================================

export async function listMarketingData(user: AuthUserContext) {
  await ensurePlatformSchema();
  const { ownerOnlyId } = await resolveMerchantScope(user);
  const [campaigns, messages, suppressions] = await Promise.all([
    ownerOnlyId
      ? pool.query(
          `SELECT * FROM marketing_campaigns WHERE company_id = $1 AND created_by = $2 ORDER BY created_at DESC LIMIT 50`,
          [user.companyId, ownerOnlyId],
        )
      : pool.query(
          `SELECT * FROM marketing_campaigns WHERE company_id = $1 ORDER BY created_at DESC LIMIT 50`,
          [user.companyId],
        ),
    ownerOnlyId
      ? pool.query(
          `SELECT mm.*, m.name AS merchant_name, m.phone_e164, m.is_suppressed, m.consent_status
           FROM marketing_messages mm
           JOIN merchants m ON m.id = mm.merchant_id
           WHERE mm.company_id = $1 AND m.referral_owner_id = $2
           ORDER BY mm.created_at DESC LIMIT 120`,
          [user.companyId, ownerOnlyId],
        )
      : pool.query(
          `SELECT mm.*, m.name AS merchant_name, m.phone_e164, m.is_suppressed, m.consent_status
           FROM marketing_messages mm
           JOIN merchants m ON m.id = mm.merchant_id
           WHERE mm.company_id = $1
           ORDER BY mm.created_at DESC LIMIT 120`,
          [user.companyId],
        ),
    pool.query(
      `SELECT * FROM communication_suppressions WHERE company_id = $1 ORDER BY created_at DESC LIMIT 200`,
      [user.companyId],
    ),
  ]);
  return { campaigns: campaigns.rows, messages: messages.rows, suppressions: suppressions.rows };
}

export async function addSuppression(
  user: AuthUserContext,
  payload: { contactValue: string; channel: 'all' | 'whatsapp' | 'sms' | 'email'; reason: string },
) {
  await ensurePlatformSchema();
  const { ownerOnlyId } = await resolveMerchantScope(user);
  const rawVal = payload.contactValue.trim();
  const normPhone = normalizeUaePhone(rawVal);
  const value = rawVal.includes('@') ? rawVal.toLowerCase() : (normPhone.e164 ?? rawVal);

  const res = await pool.query(
    `INSERT INTO communication_suppressions (company_id, contact_value, channel, reason, added_by)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (company_id, contact_value, channel) DO UPDATE SET reason = EXCLUDED.reason
     RETURNING *`,
    [user.companyId, value, payload.channel, payload.reason.trim(), user.id],
  );
  if (ownerOnlyId) {
    await pool.query(
      `UPDATE merchants SET is_suppressed = TRUE, consent_status = 'opted_out', updated_at = NOW()
       WHERE company_id = $1 AND referral_owner_id = $3 AND (phone_e164 = $2 OR LOWER(email) = LOWER($2))`,
      [user.companyId, value, ownerOnlyId],
    );
  } else {
    await pool.query(
      `UPDATE merchants SET is_suppressed = TRUE, consent_status = 'opted_out', updated_at = NOW()
       WHERE company_id = $1 AND (phone_e164 = $2 OR LOWER(email) = LOWER($2))`,
      [user.companyId, value],
    );
  }
  return res.rows[0];
}

export async function createOutreachDrafts(
  user: AuthUserContext,
  payload: {
    campaignName?: string;
    channel: 'whatsapp_manual' | 'sms' | 'email' | 'social';
    language: 'ar' | 'en' | 'bi';
    tone: OutreachTone;
    merchantIds: string[];
    customSubject?: string;
    customBody?: string;
  },
) {
  await ensurePlatformSchema();
  const { ownerOnlyId } = await resolveMerchantScope(user);

  const mRes = await pool.query(
    `SELECT * FROM merchants WHERE company_id = $1 AND id = ANY($2::uuid[])`,
    [user.companyId, payload.merchantIds],
  );
  if (ownerOnlyId && mRes.rows.some((m) => m.referral_owner_id !== ownerOnlyId)) {
    throw new DomainHttpError(
      403,
      'MERCHANT_ACCESS_DENIED',
      'Forbidden: you can only create outreach drafts for merchants assigned to your account.',
      'ممنوع: يمكنك إنشاء مسودات تسويق للتجار المضافين لحسابك فقط.',
    );
  }

  const supRes = await pool.query<{ contact_value: string; channel: string }>(
    `SELECT contact_value, channel FROM communication_suppressions WHERE company_id = $1`,
    [user.companyId],
  );
  const supSet = new Set(supRes.rows.map((r) => `${r.contact_value.toLowerCase()}|${r.channel}`));

  let campaignId: string | null = null;
  if (payload.campaignName?.trim()) {
    const campRes = await pool.query<{ id: string }>(
      `INSERT INTO marketing_campaigns (
         company_id, name, channel, language, tone, subject, template_body, status, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'pending_approval',$8)
       RETURNING id`,
      [
        user.companyId,
        payload.campaignName.trim(),
        payload.channel,
        payload.language,
        payload.tone,
        payload.customSubject?.trim() || null,
        payload.customBody?.trim() || `Template (${payload.tone} / ${payload.language})`,
        user.id,
      ],
    );
    campaignId = campRes.rows[0].id;
  }

  const created = [];
  let blockedCount = 0;
  for (const m of mRes.rows) {
    const recipient =
      payload.channel === 'email'
        ? String(m.email ?? '').trim()
        : String(m.phone_e164 ?? m.phone_raw ?? '').trim();
    const matchChan = payload.channel === 'whatsapp_manual' ? 'whatsapp' : payload.channel;
    const isSuppressed =
      Boolean(m.is_suppressed) ||
      m.consent_status === 'opted_out' ||
      (recipient &&
        (supSet.has(`${recipient.toLowerCase()}|all`) ||
          supSet.has(`${recipient.toLowerCase()}|${matchChan}`)));

    const tpl = renderOutreachTemplate({
      tone: payload.tone,
      language: payload.language,
      merchantName: m.name,
      city: m.city || m.emirate,
      category: m.category,
    });
    const subject = payload.customSubject?.trim()
      ? payload.customSubject.replace(/\{name\}/g, m.name)
      : tpl.subject;
    const body = payload.customBody?.trim()
      ? payload.customBody.replace(/\{name\}/g, m.name).replace(/\{city\}/g, m.city || m.emirate || 'UAE')
      : tpl.body;

    const approvalStatus = isSuppressed ? 'blocked_suppressed' : 'pending_review';
    if (isSuppressed) blockedCount++;

    const ins = await pool.query(
      `INSERT INTO marketing_messages (
         company_id, campaign_id, merchant_id, channel, language, tone,
         rendered_subject, rendered_body, recipient_value, approval_status, send_status, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING *`,
      [
        user.companyId,
        campaignId,
        m.id,
        payload.channel,
        payload.language,
        payload.tone,
        subject,
        body,
        recipient || 'missing_contact',
        approvalStatus,
        isSuppressed ? 'skipped' : 'queued',
        user.id,
      ],
    );
    created.push(ins.rows[0]);
  }
  return { campaignId, createdCount: created.length, blockedCount, messages: created };
}

export async function updateMarketingMessageStatus(
  user: AuthUserContext,
  messageId: string,
  payload: { approvalStatus?: 'approved' | 'rejected'; sendStatus?: 'opened_manual' | 'sent' | 'skipped' },
) {
  await ensurePlatformSchema();
  const prevRes = await pool.query(
    `SELECT mm.*, m.referral_owner_id
     FROM marketing_messages mm
     JOIN merchants m ON m.id = mm.merchant_id
     WHERE mm.id = $1 AND mm.company_id = $2`,
    [messageId, user.companyId],
  );
  const prev = prevRes.rows[0];
  if (!prev) {
    throw new DomainHttpError(404, 'MESSAGE_NOT_FOUND', 'Message not found.', 'الرسالة غير موجودة.');
  }
  await assertMerchantAccess(user, { id: prev.merchant_id, referral_owner_id: prev.referral_owner_id });
  if (prev.approval_status === 'blocked_suppressed' && payload.approvalStatus === 'approved') {
    throw new DomainHttpError(
      403,
      'CONTACT_SUPPRESSED',
      'Cannot approve outreach to an opted-out / suppressed contact.',
      'لا يمكن الموافقة على مراسلة جهة اتصال مسجلة في قائمة إلغاء الاشتراك.',
    );
  }
  const res = await pool.query(
    `UPDATE marketing_messages
     SET approval_status = COALESCE($3, approval_status),
         send_status = COALESCE($4, send_status),
         sent_at = CASE WHEN $4 IN ('opened_manual', 'sent') THEN NOW() ELSE sent_at END
     WHERE id = $1 AND company_id = $2
     RETURNING *`,
    [messageId, user.companyId, payload.approvalStatus ?? null, payload.sendStatus ?? null],
  );
  if (payload.sendStatus === 'opened_manual' || payload.sendStatus === 'sent') {
    await pool.query(
      `INSERT INTO merchant_activities (company_id, merchant_id, actor_id, activity_type, subject, body)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        user.companyId,
        prev.merchant_id,
        user.id,
        prev.channel === 'whatsapp_manual' ? 'whatsapp' : prev.channel === 'email' ? 'email' : 'sms',
        `Outreach ${payload.sendStatus === 'opened_manual' ? 'opened manually' : 'sent'} (${prev.tone})`,
        String(prev.rendered_body).slice(0, 400),
      ],
    );
    await pool.query(
      `UPDATE merchants
       SET last_contacted_at = NOW(),
           pipeline_stage = CASE WHEN pipeline_stage IN ('newly_discovered','research_pending','contact_not_attempted') THEN 'initial_outreach_sent' ELSE pipeline_stage END,
           updated_at = NOW()
       WHERE id = $1 AND company_id = $2`,
      [prev.merchant_id, user.companyId],
    );
  }
  return res.rows[0];
}

// ============================================================================
// Referral Commission Rules, Orders & Immutable Ledger
// ============================================================================

export async function getCommissionsOverview(user: AuthUserContext) {
  await ensurePlatformSchema();
  if (user.roleCode !== 'owner') {
    throw new DomainHttpError(
      403,
      'COMMISSIONS_OWNER_ONLY',
      'Forbidden: commissions data and actions are restricted to the owner only.',
      'ممنوع: بيانات وإجراءات العمولات مقتصرة على المالك فقط.',
    );
  }
  const { ownerOnlyId } = await resolveMerchantScope(user);
  const activeRuleId = await ensureDefaultCommissionRule(user.companyId, user.id);
  const [rules, summary, ledger, orders] = await Promise.all([
    pool.query(
      `SELECT * FROM referral_commission_rules WHERE company_id = $1 ORDER BY is_active DESC, effective_from DESC`,
      [user.companyId],
    ),
    ownerOnlyId
      ? pool.query(
          `SELECT
             COUNT(*)::int AS total_orders,
             COUNT(*) FILTER (WHERE mo.order_status = 'eligible')::int AS eligible_orders,
             COUNT(*) FILTER (WHERE mo.order_status = 'pending')::int AS pending_orders,
             COUNT(*) FILTER (WHERE mo.order_status = 'cancelled')::int AS cancelled_orders,
             COUNT(*) FILTER (WHERE mo.order_status = 'returned')::int AS returned_orders
           FROM merchant_orders mo
           JOIN merchants m ON m.id = mo.merchant_id
           WHERE mo.company_id = $1 AND m.referral_owner_id = $2`,
          [user.companyId, ownerOnlyId],
        )
      : pool.query(
          `SELECT
             COUNT(*)::int AS total_orders,
             COUNT(*) FILTER (WHERE order_status = 'eligible')::int AS eligible_orders,
             COUNT(*) FILTER (WHERE order_status = 'pending')::int AS pending_orders,
             COUNT(*) FILTER (WHERE order_status = 'cancelled')::int AS cancelled_orders,
             COUNT(*) FILTER (WHERE order_status = 'returned')::int AS returned_orders
           FROM merchant_orders WHERE company_id = $1`,
          [user.companyId],
        ),
    ownerOnlyId
      ? pool.query(
          `SELECT
             l.*,
             m.name AS merchant_name,
             mo.tracking_no,
             mo.order_date,
             mo.area,
             mo.order_status,
             r.rule_name
           FROM referral_commission_ledger l
           JOIN merchants m ON m.id = l.merchant_id
           JOIN merchant_orders mo ON mo.id = l.order_id
           JOIN referral_commission_rules r ON r.id = l.rule_id
           WHERE l.company_id = $1 AND (l.referral_owner_id = $2 OR m.referral_owner_id = $2)
           ORDER BY l.created_at DESC LIMIT 300`,
          [user.companyId, ownerOnlyId],
        )
      : pool.query(
          `SELECT
             l.*,
             m.name AS merchant_name,
             mo.tracking_no,
             mo.order_date,
             mo.area,
             mo.order_status,
             r.rule_name
           FROM referral_commission_ledger l
           JOIN merchants m ON m.id = l.merchant_id
           JOIN merchant_orders mo ON mo.id = l.order_id
           JOIN referral_commission_rules r ON r.id = l.rule_id
           WHERE l.company_id = $1
           ORDER BY l.created_at DESC LIMIT 300`,
          [user.companyId],
        ),
    ownerOnlyId
      ? pool.query(
          `SELECT mo.*, m.name AS merchant_name, l.id AS commission_id, l.amount_fils AS commission_fils, l.status AS commission_status
           FROM merchant_orders mo
           JOIN merchants m ON m.id = mo.merchant_id
           LEFT JOIN referral_commission_ledger l ON l.order_id = mo.id
           WHERE mo.company_id = $1 AND m.referral_owner_id = $2
           ORDER BY mo.order_date DESC, mo.created_at DESC LIMIT 200`,
          [user.companyId, ownerOnlyId],
        )
      : pool.query(
          `SELECT mo.*, m.name AS merchant_name, l.id AS commission_id, l.amount_fils AS commission_fils, l.status AS commission_status
           FROM merchant_orders mo
           LEFT JOIN merchants m ON m.id = mo.merchant_id
           LEFT JOIN referral_commission_ledger l ON l.order_id = mo.id
           WHERE mo.company_id = $1
           ORDER BY mo.order_date DESC, mo.created_at DESC LIMIT 200`,
          [user.companyId],
        ),
  ]);

  let pendingFils = 0;
  let approvedFils = 0;
  let paidFils = 0;
  let reversedFils = 0;
  for (const row of ledger.rows) {
    const amt = Number(row.amount_fils) || 0;
    if (row.status === 'pending') pendingFils += amt;
    else if (row.status === 'approved') approvedFils += amt;
    else if (row.status === 'paid') paidFils += amt;
    else if (row.status === 'reversed') reversedFils += amt;
  }

  return {
    activeRuleId,
    rules: rules.rows,
    orderStats: summary.rows[0] ?? {
      total_orders: 0,
      eligible_orders: 0,
      pending_orders: 0,
      cancelled_orders: 0,
      returned_orders: 0,
    },
    totals: {
      earnedFils: pendingFils + approvedFils + paidFils,
      pendingFils,
      approvedFils,
      paidFils,
      outstandingFils: pendingFils + approvedFils,
      reversedFils,
    },
    ledger: ledger.rows,
    orders: orders.rows,
  };
}

export async function updateCommissionRuleRate(
  user: AuthUserContext,
  payload: { ruleName: string; amountAed: number; effectiveFrom: string; eligibilityNote?: string },
) {
  await ensurePlatformSchema();
  const fils = Math.round(payload.amountAed * 100);
  if (!Number.isFinite(fils) || fils < 0 || fils > 100000) {
    throw new DomainHttpError(400, 'INVALID_RATE', 'Commission rate must be between 0 and 1000 AED.', 'قيمة العمولة غير صالحة.');
  }
  await pool.query(`UPDATE referral_commission_rules SET is_active = FALSE WHERE company_id = $1 AND is_active = TRUE`, [
    user.companyId,
  ]);
  const res = await pool.query(
    `INSERT INTO referral_commission_rules (
       company_id, rule_name, amount_per_eligible_order_fils, effective_from, eligibility_note, is_active, created_by
     ) VALUES ($1,$2,$3,$4,$5,TRUE,$6) RETURNING *`,
    [
      user.companyId,
      payload.ruleName.trim(),
      fils,
      payload.effectiveFrom,
      payload.eligibilityNote?.trim() || 'Delivered orders only; cancelled and returned orders are excluded.',
      user.id,
    ],
  );
  return res.rows[0];
}

export async function recordOrUpdateMerchantOrder(
  user: AuthUserContext,
  payload: {
    merchantId: string;
    trackingNo: string;
    orderDate: string;
    area?: string;
    driverCode?: string;
    codAmountAed?: number;
    orderStatus: 'eligible' | 'pending' | 'cancelled' | 'returned';
    sourceRef?: string;
    notes?: string;
  },
) {
  await ensurePlatformSchema();
  const ruleRes = await pool.query<{ id: string; amount_per_eligible_order_fils: number }>(
    `SELECT id, amount_per_eligible_order_fils
     FROM referral_commission_rules
     WHERE company_id = $1
       AND effective_from <= $2::date
       AND (effective_to IS NULL OR effective_to >= $2::date)
     ORDER BY is_active DESC, effective_from DESC, created_at DESC
     LIMIT 1`,
    [user.companyId, payload.orderDate],
  );
  const fallbackRes = ruleRes.rows[0]
    ? ruleRes
    : await pool.query<{ id: string; amount_per_eligible_order_fils: number }>(
        `SELECT id, amount_per_eligible_order_fils FROM referral_commission_rules WHERE company_id = $1 AND is_active = TRUE ORDER BY effective_from DESC LIMIT 1`,
        [user.companyId],
      );
  const rule = fallbackRes.rows[0] ?? {
    id: await ensureDefaultCommissionRule(user.companyId, user.id),
    amount_per_eligible_order_fils: DEFAULT_REFERRAL_COMMISSION_FILS,
  };

  const mRes = await pool.query<{ id: string; name: string; referral_owner_id: string | null }>(
    `SELECT id, name, referral_owner_id FROM merchants WHERE id = $1 AND company_id = $2`,
    [payload.merchantId, user.companyId],
  );
  const merchant = mRes.rows[0];
  if (!merchant) {
    throw new DomainHttpError(404, 'MERCHANT_NOT_FOUND', 'Merchant not found.', 'التاجر غير موجود.');
  }

  const orderRes = await pool.query(
    `INSERT INTO merchant_orders (
       company_id, merchant_id, merchant_name_raw, tracking_no, order_date,
       area, driver_code, cod_amount_fils, order_status, source_ref, notes
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (company_id, tracking_no) DO UPDATE SET
       merchant_id = EXCLUDED.merchant_id,
       order_status = EXCLUDED.order_status,
       area = COALESCE(EXCLUDED.area, merchant_orders.area),
       notes = EXCLUDED.notes
     RETURNING *`,
    [
      user.companyId,
      merchant.id,
      merchant.name,
      payload.trackingNo.trim(),
      payload.orderDate,
      payload.area?.trim() || null,
      payload.driverCode?.trim() || null,
      Math.round((payload.codAmountAed ?? 0) * 100),
      payload.orderStatus,
      payload.sourceRef?.trim() || 'manual_reconciliation',
      payload.notes?.trim() ?? '',
    ],
  );
  const order = orderRes.rows[0];

  let commissionCreated = false;
  if (payload.orderStatus === 'eligible') {
    const commIns = await pool.query(
      `INSERT INTO referral_commission_ledger (
         company_id, order_id, merchant_id, rule_id, referral_owner_id, amount_fils, status, notes
       ) VALUES ($1,$2,$3,$4,$5,$6,'pending',$7)
       ON CONFLICT (order_id) DO NOTHING
       RETURNING *`,
      [
        user.companyId,
        order.id,
        merchant.id,
        rule.id,
        merchant.referral_owner_id ?? user.id,
        rule.amount_per_eligible_order_fils,
        `Accrued from eligible tracking ${order.tracking_no}`,
      ],
    );
    if (commIns.rows[0]) {
      commissionCreated = true;
      await pool.query(
        `INSERT INTO workflow_notifications (
           company_id, trigger_type, title_ar, title_en, message_ar, message_en, severity, entity_type, entity_id
         ) VALUES ($1, 'commission_earned', $2, $3, $4, $5, 'success', 'referral_commission_ledger', $6)`,
        [
          user.companyId,
          'احتساب عمولة إحالة جديدة',
          'New Referral Commission Earned',
          `تم تسجيل عمولة بقيمة ${(rule.amount_per_eligible_order_fils / 100).toFixed(2)} درهم للشحنة ${order.tracking_no} (${merchant.name}).`,
          `Accrued AED ${(rule.amount_per_eligible_order_fils / 100).toFixed(2)} commission for tracking ${order.tracking_no} (${merchant.name}).`,
          commIns.rows[0].id,
        ],
      );
    }
  } else if (payload.orderStatus === 'cancelled' || payload.orderStatus === 'returned') {
    await pool.query(
      `UPDATE referral_commission_ledger SET status = 'reversed', updated_at = NOW(), notes = notes || ' [Auto-reversed: order ' || $2 || ']'
       WHERE order_id = $1 AND status IN ('pending', 'approved')`,
      [order.id, payload.orderStatus],
    );
  }

  return { order, commissionCreated };
}

export async function updateOrderStatusAndReconcile(
  user: AuthUserContext,
  orderId: string,
  orderStatus: 'eligible' | 'pending' | 'cancelled' | 'returned',
) {
  await ensurePlatformSchema();
  const oRes = await pool.query(
    `SELECT * FROM merchant_orders WHERE id = $1 AND company_id = $2`,
    [orderId, user.companyId],
  );
  const ord = oRes.rows[0];
  if (!ord) throw new DomainHttpError(404, 'ORDER_NOT_FOUND', 'Order not found.', 'الطلب غير موجود.');
  if (!ord.merchant_id) {
    throw new DomainHttpError(400, 'ORDER_NO_MERCHANT', 'Order is not linked to a merchant.', 'الطلب غير مرتبط بتاجر.');
  }
  return recordOrUpdateMerchantOrder(user, {
    merchantId: ord.merchant_id,
    trackingNo: ord.tracking_no,
    orderDate: new Date(ord.order_date).toISOString().slice(0, 10),
    area: ord.area ?? undefined,
    driverCode: ord.driver_code ?? undefined,
    codAmountAed: (Number(ord.cod_amount_fils) || 0) / 100,
    orderStatus,
    sourceRef: ord.source_ref,
    notes: ord.notes,
  });
}

export async function updateCommissionEntryStatus(
  user: AuthUserContext,
  entryId: string,
  status: 'approved' | 'paid' | 'reversed',
  payoutReference?: string,
) {
  await ensurePlatformSchema();
  const res = await pool.query(
    `UPDATE referral_commission_ledger
     SET status = $3,
         payout_reference = COALESCE($4, payout_reference),
         paid_at = CASE WHEN $3 = 'paid' THEN NOW() ELSE paid_at END,
         updated_at = NOW()
     WHERE id = $1 AND company_id = $2
     RETURNING *`,
    [entryId, user.companyId, status, payoutReference?.trim() || null],
  );
  if (!res.rows[0]) {
    throw new DomainHttpError(404, 'COMMISSION_NOT_FOUND', 'Commission entry not found.', 'سجل العمولة غير موجود.');
  }
  return res.rows[0];
}

// ============================================================================
// Executive BI Summary (100% Real DB Aggregates)
// ============================================================================

export async function getBiDashboardSummary(user: AuthUserContext) {
  await ensurePlatformSchema();
  const { ownerOnlyId } = await resolveMerchantScope(user);
  const isOwner = user.roleCode === 'owner';
  const ruleId = isOwner ? await ensureDefaultCommissionRule(user.companyId, user.id) : null;
  const p = ownerOnlyId ? [user.companyId, ownerOnlyId] : [user.companyId];
  const mOwnerWhere = ownerOnlyId ? ' AND referral_owner_id = $2' : '';
  const mAliasOwnerWhere = ownerOnlyId ? ' AND m.referral_owner_id = $2' : '';

  const [merchantsRes, byEmirateRes, byCategoryRes, byStageRes, ordersRes, commRes, topMerchantsRes, tasksRes, notifRes, ruleRes] =
    await Promise.all([
      pool.query(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE phone_type = 'business')::int AS business_leads,
           COUNT(*) FILTER (WHERE pipeline_stage IN ('newly_discovered','research_pending','contact_not_attempted'))::int AS new_leads,
           COUNT(*) FILTER (WHERE pipeline_stage IN ('initial_outreach_sent','interested','follow_up_required','meeting_negotiation','registration_in_progress'))::int AS in_progress,
           COUNT(*) FILTER (WHERE pipeline_stage IN ('initial_outreach_sent','interested','follow_up_required','meeting_negotiation','registration_in_progress','registered_partner','active_merchant'))::int AS contacted,
           COUNT(*) FILTER (WHERE pipeline_stage = 'interested')::int AS interested,
           COUNT(*) FILTER (WHERE pipeline_stage IN ('registered_partner','active_merchant'))::int AS registered,
           COUNT(*) FILTER (WHERE pipeline_stage = 'active_merchant')::int AS active,
           COUNT(*) FILTER (WHERE is_suppressed = TRUE)::int AS suppressed
         FROM merchants WHERE company_id = $1${mOwnerWhere}`,
        p,
      ),
      pool.query(
        `SELECT emirate AS name, COUNT(*)::int AS count
         FROM merchants WHERE company_id = $1${mOwnerWhere}
         GROUP BY emirate ORDER BY count DESC`,
        p,
      ),
      pool.query(
        `SELECT category AS name, COUNT(*)::int AS count
         FROM merchants WHERE company_id = $1${mOwnerWhere}
         GROUP BY category ORDER BY count DESC LIMIT 10`,
        p,
      ),
      pool.query(
        `SELECT pipeline_stage AS stage, COUNT(*)::int AS count
         FROM merchants WHERE company_id = $1${mOwnerWhere}
         GROUP BY pipeline_stage`,
        p,
      ),
      ownerOnlyId
        ? pool.query(
            `SELECT
               COUNT(*)::int AS total_orders,
               COUNT(*) FILTER (WHERE mo.order_status = 'eligible')::int AS eligible_orders,
               COUNT(*) FILTER (WHERE mo.order_status = 'pending')::int AS pending_orders,
               COUNT(*) FILTER (WHERE mo.order_status = 'cancelled')::int AS cancelled_orders,
               COUNT(*) FILTER (WHERE mo.order_status = 'returned')::int AS returned_orders,
               COUNT(DISTINCT mo.order_date)::int AS active_order_days
             FROM merchant_orders mo
             JOIN merchants m ON m.id = mo.merchant_id
             WHERE mo.company_id = $1 AND m.referral_owner_id = $2`,
            p,
          )
        : pool.query(
            `SELECT
               COUNT(*)::int AS total_orders,
               COUNT(*) FILTER (WHERE order_status = 'eligible')::int AS eligible_orders,
               COUNT(*) FILTER (WHERE order_status = 'pending')::int AS pending_orders,
               COUNT(*) FILTER (WHERE order_status = 'cancelled')::int AS cancelled_orders,
               COUNT(*) FILTER (WHERE order_status = 'returned')::int AS returned_orders,
               COUNT(DISTINCT order_date)::int AS active_order_days
             FROM merchant_orders WHERE company_id = $1`,
            p,
          ),
      !isOwner
        ? Promise.resolve({ rows: [{ earned_fils: 0, paid_fils: 0, outstanding_fils: 0 }] })
        : ownerOnlyId
          ? pool.query(
              `SELECT
                 COALESCE(SUM(l.amount_fils) FILTER (WHERE l.status != 'reversed'), 0)::int AS earned_fils,
                 COALESCE(SUM(l.amount_fils) FILTER (WHERE l.status = 'paid'), 0)::int AS paid_fils,
                 COALESCE(SUM(l.amount_fils) FILTER (WHERE l.status IN ('pending','approved')), 0)::int AS outstanding_fils
               FROM referral_commission_ledger l
               JOIN merchants m ON m.id = l.merchant_id
               WHERE l.company_id = $1 AND (l.referral_owner_id = $2 OR m.referral_owner_id = $2)`,
              p,
            )
          : pool.query(
              `SELECT
                 COALESCE(SUM(amount_fils) FILTER (WHERE status != 'reversed'), 0)::int AS earned_fils,
                 COALESCE(SUM(amount_fils) FILTER (WHERE status = 'paid'), 0)::int AS paid_fils,
                 COALESCE(SUM(amount_fils) FILTER (WHERE status IN ('pending','approved')), 0)::int AS outstanding_fils
               FROM referral_commission_ledger WHERE company_id = $1`,
              p,
            ),
      pool.query(
        `SELECT
           m.id, m.name, m.emirate, m.category, m.pipeline_stage,
           COUNT(mo.id)::int AS total_orders,
           COUNT(mo.id) FILTER (WHERE mo.order_status = 'eligible')::int AS eligible_orders,
           COALESCE(SUM(mo.cod_amount_fils), 0)::int AS cod_fils
         FROM merchants m
         LEFT JOIN merchant_orders mo ON mo.merchant_id = m.id AND mo.company_id = m.company_id
         WHERE m.company_id = $1${mAliasOwnerWhere}
         GROUP BY m.id
         HAVING COUNT(mo.id) > 0
         ORDER BY total_orders DESC, cod_fils DESC
         LIMIT 10`,
        p,
      ),
      ownerOnlyId
        ? pool.query(
            `SELECT COUNT(*)::int AS open_tasks
             FROM merchant_activities a
             JOIN merchants m ON m.id = a.merchant_id
             WHERE a.company_id = $1 AND a.activity_type = 'task' AND a.completed = FALSE AND m.referral_owner_id = $2`,
            p,
          )
        : pool.query(
            `SELECT COUNT(*)::int AS open_tasks FROM merchant_activities
             WHERE company_id = $1 AND activity_type = 'task' AND completed = FALSE`,
            p,
          ),
      ownerOnlyId
        ? pool.query(
            `SELECT COUNT(*)::int AS unread_notifications
             FROM workflow_notifications wn
             JOIN merchants m ON m.id = wn.entity_id AND wn.entity_type = 'merchants'
             WHERE wn.company_id = $1 AND wn.is_read = FALSE AND m.referral_owner_id = $2`,
            p,
          )
        : pool.query(
            `SELECT COUNT(*)::int AS unread_notifications FROM workflow_notifications
             WHERE company_id = $1 AND is_read = FALSE`,
            p,
          ),
      isOwner && ruleId
        ? pool.query(`SELECT amount_per_eligible_order_fils, rule_name FROM referral_commission_rules WHERE id = $1`, [ruleId])
        : Promise.resolve({ rows: [] as Array<{ amount_per_eligible_order_fils: number; rule_name: string }> }),
    ]);

  const m = merchantsRes.rows[0];
  const o = ordersRes.rows[0];
  const c = commRes.rows[0];
  const rateFils = isOwner ? Number(ruleRes.rows[0]?.amount_per_eligible_order_fils ?? DEFAULT_REFERRAL_COMMISSION_FILS) : 0;
  const conversionRate = m.total > 0 ? Math.round((m.registered / m.total) * 1000) / 10 : 0;
  const avgDailyOrders = o.active_order_days > 0 ? Math.round((o.eligible_orders / o.active_order_days) * 10) / 10 : 0;

  return {
    kpis: {
      totalMerchants: m.total,
      newLeads: m.new_leads ?? 0,
      inProgress: m.in_progress ?? 0,
      businessLeads: m.business_leads,
      contacted: m.contacted,
      interested: m.interested,
      registered: m.registered,
      active: m.active,
      suppressed: m.suppressed,
      conversionRatePct: conversionRate,
      totalOrders: o.total_orders,
      eligibleOrders: o.eligible_orders,
      pendingOrders: o.pending_orders,
      cancelledOrders: o.cancelled_orders,
      returnedOrders: o.returned_orders,
      avgDailyEligibleOrders: avgDailyOrders,
      earnedCommissionFils: isOwner ? c.earned_fils : 0,
      paidCommissionFils: isOwner ? c.paid_fils : 0,
      outstandingCommissionFils: isOwner ? c.outstanding_fils : 0,
      projectedFromAllOrdersFils: isOwner ? (o.eligible_orders + o.pending_orders) * rateFils : 0,
      activeRateFils: rateFils,
      activeRuleName: isOwner ? (ruleRes.rows[0]?.rule_name ?? 'Standard AED 5') : '',
      openTasks: tasksRes.rows[0]?.open_tasks ?? 0,
      unreadNotifications: notifRes.rows[0]?.unread_notifications ?? 0,
    },
    byEmirate: byEmirateRes.rows,
    byCategory: byCategoryRes.rows,
    byStage: byStageRes.rows,
    topMerchants: topMerchantsRes.rows,
  };
}

// ============================================================================
// Notifications
// ============================================================================

export async function listNotifications(user: AuthUserContext) {
  await ensurePlatformSchema();
  const { ownerOnlyId } = await resolveMerchantScope(user);

  if (ownerOnlyId) {
    const res = await pool.query(
      `SELECT
         wn.*,
         m.name AS merchant_name,
         m.phone_e164 AS merchant_phone_e164,
         m.phone_raw AS merchant_phone_raw,
         m.emirate AS merchant_emirate,
         m.category AS merchant_category,
         m.email AS merchant_email
       FROM workflow_notifications wn
       JOIN merchants m ON m.id = wn.entity_id AND wn.entity_type = 'merchants'
       WHERE wn.company_id = $1
         AND m.referral_owner_id = $2
       ORDER BY wn.created_at DESC
       LIMIT 60`,
      [user.companyId, ownerOnlyId],
    );
    return res.rows;
  }

  const res = await pool.query(
    `SELECT
       wn.*,
       m.name AS merchant_name,
       m.phone_e164 AS merchant_phone_e164,
       m.phone_raw AS merchant_phone_raw,
       m.emirate AS merchant_emirate,
       m.category AS merchant_category,
       m.email AS merchant_email
     FROM workflow_notifications wn
     LEFT JOIN merchants m
       ON wn.entity_type = 'merchants'
      AND wn.entity_id = m.id
     WHERE wn.company_id = $1
     ORDER BY wn.created_at DESC
     LIMIT 60`,
    [user.companyId],
  );
  return res.rows;
}

export async function markAllNotificationsRead(user: AuthUserContext) {
  await ensurePlatformSchema();
  const { ownerOnlyId } = await resolveMerchantScope(user);
  if (ownerOnlyId) {
    await pool.query(
      `UPDATE workflow_notifications wn
       SET is_read = TRUE
       FROM merchants m
       WHERE wn.company_id = $1
         AND wn.is_read = FALSE
         AND wn.entity_type = 'merchants'
         AND wn.entity_id = m.id
         AND m.referral_owner_id = $2`,
      [user.companyId, ownerOnlyId],
    );
    return { ok: true };
  }
  await pool.query(`UPDATE workflow_notifications SET is_read = TRUE WHERE company_id = $1 AND is_read = FALSE`, [
    user.companyId,
  ]);
  return { ok: true };
}

// ============================================================================
// Smart Business Development Assistant (100% SQL-Backed, Zero Paid LLM Keys!)
// ============================================================================

export async function answerAssistantQuery(user: AuthUserContext, questionRaw: string, lang: 'ar' | 'en') {
  await ensurePlatformSchema();
  const { ownerOnlyId } = await resolveMerchantScope(user);
  const isOwner = user.roleCode === 'owner';
  const q = questionRaw.trim().toLowerCase();
  const ruleId = isOwner ? await ensureDefaultCommissionRule(user.companyId, user.id) : null;
  const ruleRes =
    isOwner && ruleId
      ? await pool.query<{ amount_per_eligible_order_fils: number }>(
          `SELECT amount_per_eligible_order_fils FROM referral_commission_rules WHERE id = $1`,
          [ruleId],
        )
      : { rows: [] as Array<{ amount_per_eligible_order_fils: number }> };
  const rateAed = isOwner
    ? Number(ruleRes.rows[0]?.amount_per_eligible_order_fils ?? DEFAULT_REFERRAL_COMMISSION_FILS) / 100
    : 0;

  // 0. Dynamic delivery pricing query (reads custom rates saved by owner in system_settings)
  if (
    q.includes('price') ||
    q.includes('pricing') ||
    q.includes('rate') ||
    q.includes('vat') ||
    q.includes('delivery fee') ||
    q.includes('سعر') ||
    q.includes('أسعار') ||
    q.includes('اسعار') ||
    q.includes('تسعيرة') ||
    q.includes('ضريبة') ||
    q.includes('كم التوصيل')
  ) {
    const customRates = await getDeliveryZoneRates(user.companyId);
    const hasConfigured = customRates.some((r) => r.totalAed != null);
    if (!hasConfigured) {
      return {
        intent: 'delivery_pricing',
        answer:
          lang === 'ar'
            ? `${BRAND_CONFIG.pricingContactAr}. يمكنك إضافة الأسعار لكل منطقة من لوحة التحكم ← الأسعار والأتمتة.`
            : `${BRAND_CONFIG.pricingContactEn}. You can publish zone prices from Dashboard → Rates & Automation.`,
        records: [],
        draftOutreach: null,
      };
    }
    const zones = customRates.length > 0 ? customRates : DEFAULT_DELIVERY_ZONES.map((z) => ({ ...z, baseAed: null, vatPct: 5, totalAed: null }));
    const summaryLines = zones.map((z) =>
      `• ${lang === 'ar' ? z.titleAr : z.titleEn}: ${formatZoneRateDisplay(z, lang)} (${lang === 'ar' ? z.scheduleAr : z.scheduleEn})`,
    );
    return {
      intent: 'delivery_pricing',
      answer:
        lang === 'ar'
          ? `الأسعار المنشورة حالياً:\n${summaryLines.join('\n')}`
          : `Currently published delivery rates:\n${summaryLines.join('\n')}`,
      records: [],
      draftOutreach: null,
    };
  }

  // 1. Perfumes / Oud / Fragrance query
  if (q.includes('perfume') || q.includes('oud') || q.includes('عطور') || q.includes('عود') || q.includes('بخور')) {
    const rows = ownerOnlyId
      ? await pool.query(
          `SELECT id, name, phone_e164, emirate, city, category, pipeline_stage, priority
           FROM merchants
           WHERE company_id = $1 AND referral_owner_id = $2
             AND (category ILIKE '%perfume%' OR name ILIKE '%oud%' OR name ILIKE '%perfume%' OR name ILIKE '%عطور%' OR name ILIKE '%عود%')
           ORDER BY priority DESC, name ASC LIMIT 25`,
          [user.companyId, ownerOnlyId],
        )
      : await pool.query(
          `SELECT id, name, phone_e164, emirate, city, category, pipeline_stage, priority
           FROM merchants
           WHERE company_id = $1
             AND (category ILIKE '%perfume%' OR name ILIKE '%oud%' OR name ILIKE '%perfume%' OR name ILIKE '%عطور%' OR name ILIKE '%عود%')
           ORDER BY priority DESC, name ASC LIMIT 25`,
          [user.companyId],
        );
    return {
      intent: 'category_perfumes',
      answer:
        lang === 'ar'
          ? `تم العثور على ${rows.rows.length} تاجر في قطاع العطور والعود داخل قاعدة بياناتك الفعلية.`
          : `Found ${rows.rows.length} perfume & oud merchants in your actual database.`,
      records: rows.rows,
      draftOutreach: rows.rows[0]
        ? renderOutreachTemplate({
            tone: 'short_whatsapp',
            language: lang,
            merchantName: rows.rows[0].name,
            city: rows.rows[0].city || rows.rows[0].emirate,
            category: rows.rows[0].category,
          }).body
        : null,
    };
  }

  // 2. Emirate / City query (Sharjah, Dubai, Marina, Abu Dhabi, Ajman, Fujairah, RAK)
  const areaChecks: Array<{ keys: string[]; labelAr: string; labelEn: string; emirate?: string; kw?: string }> = [
    { keys: ['marina', 'مارينا'], labelAr: 'دبي مارينا', labelEn: 'Dubai Marina', kw: 'marina' },
    { keys: ['sharjah', 'الشارقة', 'شارقة'], labelAr: 'الشارقة', labelEn: 'Sharjah', emirate: 'Sharjah' },
    { keys: ['abu dhabi', 'أبوظبي', 'ابوظبي'], labelAr: 'أبوظبي', labelEn: 'Abu Dhabi', emirate: 'Abu Dhabi' },
    { keys: ['ajman', 'عجمان'], labelAr: 'عجمان', labelEn: 'Ajman', emirate: 'Ajman' },
    { keys: ['dubai', 'دبي'], labelAr: 'دبي', labelEn: 'Dubai', emirate: 'Dubai' },
    { keys: ['barsha', 'البرشا'], labelAr: 'البرشا', labelEn: 'Al Barsha', kw: 'barsha' },
  ];
  for (const check of areaChecks) {
    if (check.keys.some((k) => q.includes(k))) {
      const rows = check.emirate
        ? ownerOnlyId
          ? await pool.query(
              `SELECT id, name, phone_e164, emirate, city, neighborhood, category, pipeline_stage
               FROM merchants WHERE company_id = $1 AND emirate = $2 AND referral_owner_id = $3 ORDER BY name ASC LIMIT 30`,
              [user.companyId, check.emirate, ownerOnlyId],
            )
          : await pool.query(
              `SELECT id, name, phone_e164, emirate, city, neighborhood, category, pipeline_stage
               FROM merchants WHERE company_id = $1 AND emirate = $2 ORDER BY name ASC LIMIT 30`,
              [user.companyId, check.emirate],
            )
        : ownerOnlyId
          ? await pool.query(
              `SELECT id, name, phone_e164, emirate, city, neighborhood, category, pipeline_stage
               FROM merchants WHERE company_id = $1 AND referral_owner_id = $3
                 AND (COALESCE(neighborhood,'') ILIKE $2 OR COALESCE(city,'') ILIKE $2 OR COALESCE(address,'') ILIKE $2 OR notes ILIKE $2)
               ORDER BY name ASC LIMIT 30`,
              [user.companyId, `%${check.kw}%`, ownerOnlyId],
            )
          : await pool.query(
              `SELECT id, name, phone_e164, emirate, city, neighborhood, category, pipeline_stage
               FROM merchants WHERE company_id = $1 AND (COALESCE(neighborhood,'') ILIKE $2 OR COALESCE(city,'') ILIKE $2 OR COALESCE(address,'') ILIKE $2 OR notes ILIKE $2)
               ORDER BY name ASC LIMIT 30`,
              [user.companyId, `%${check.kw}%`],
            );
      return {
        intent: 'area_lookup',
        answer:
          rows.rows.length > 0
            ? lang === 'ar'
              ? `يوجد ${rows.rows.length} تاجر مرتبط بمنطقة ${check.labelAr} في بياناتك الحالية.`
              : `Found ${rows.rows.length} merchants associated with ${check.labelEn} in your database.`
            : lang === 'ar'
              ? `لا توجد سجلات موثقة حالياً في منطقة ${check.labelAr}. يمكنك إضافة التجار أو استيرادهم من مركز الاستيراد أو قائمة فرص الاستكشاف.`
              : `No verified records currently exist for ${check.labelEn}. You can add or import merchants via the Import Center or Discovery queue.`,
        records: rows.rows,
        draftOutreach: null,
      };
    }
  }

  // 3. Follow-up / non-responders query
  if (
    q.includes('respond') ||
    q.includes('follow') ||
    q.includes('contact') ||
    q.includes('متابعة') ||
    q.includes('يرد') ||
    q.includes('تواصل')
  ) {
    const rows = ownerOnlyId
      ? await pool.query(
          `SELECT id, name, phone_e164, emirate, category, pipeline_stage, follow_up_date, last_contacted_at
           FROM merchants
           WHERE company_id = $1 AND referral_owner_id = $2 AND is_suppressed = FALSE
             AND pipeline_stage IN ('contact_not_attempted','initial_outreach_sent','follow_up_required','interested')
           ORDER BY follow_up_date ASC NULLS LAST, last_contacted_at ASC NULLS FIRST
           LIMIT 25`,
          [user.companyId, ownerOnlyId],
        )
      : await pool.query(
          `SELECT id, name, phone_e164, emirate, category, pipeline_stage, follow_up_date, last_contacted_at
           FROM merchants
           WHERE company_id = $1 AND is_suppressed = FALSE
             AND pipeline_stage IN ('contact_not_attempted','initial_outreach_sent','follow_up_required','interested')
           ORDER BY follow_up_date ASC NULLS LAST, last_contacted_at ASC NULLS FIRST
           LIMIT 25`,
          [user.companyId],
        );
    return {
      intent: 'followup_queue',
      answer:
        lang === 'ar'
          ? `هؤلاء هم أهم ${rows.rows.length} تاجر جاهزين للتواصل أو المتابعة (تم استبعاد قائمة إلغاء الاشتراك تلقائياً).`
          : `Here are the top ${rows.rows.length} merchants ready for outreach or follow-up (suppressed contacts automatically excluded).`,
      records: rows.rows,
      draftOutreach: rows.rows[0]
        ? renderOutreachTemplate({
            tone: 'follow_up',
            language: lang,
            merchantName: rows.rows[0].name,
            city: rows.rows[0].emirate,
          }).body
        : null,
    };
  }

  // 4. Commission / earnings projection query (STRICTLY OWNER ONLY)
  if (
    q.includes('commission') ||
    q.includes('earn') ||
    q.includes('revenue') ||
    q.includes('عمولة') ||
    q.includes('عمولات') ||
    q.includes('أرباح') ||
    q.includes('دخل')
  ) {
    if (!isOwner) {
      throw new DomainHttpError(
        403,
        'COMMISSIONS_OWNER_ONLY',
        'Forbidden: commission queries and financial totals are restricted to the owner only.',
        'ممنوع: استعلامات وبيانات العمولات مقتصرة على المالك فقط.',
      );
    }
    const stats = await getBiDashboardSummary(user);
    const activeCount = stats.kpis.active || stats.kpis.registered;
    const estEarned = (stats.kpis.earnedCommissionFils / 100).toFixed(2);
    const estPending = (stats.kpis.projectedFromAllOrdersFils / 100).toFixed(2);
    return {
      intent: 'commission_summary',
      answer:
        lang === 'ar'
          ? `حسب قاعدة العمولة النشطة (${rateAed.toFixed(2)} درهم لكل طلب مؤهل):\n• العمولات المسجلة فعلياً: ${estEarned} درهم (${stats.kpis.eligibleOrders} طلب مؤهل)\n• القيمة التقديرية عند تأهيل كافة الطلبات المعلقة (${stats.kpis.pendingOrders} طلب): ${estPending} درهم\n• التجار النشطون/المسجلون حالياً: ${activeCount}\n• مثال تخطيطي: كل تاجر نشط ينفذ 10 طلبات مؤهلة يومياً × 26 يوم عمل = ${(10 * 26 * rateAed).toFixed(0)} درهم شهرياً.\nملاحظة: عمولات الإحالة منفصلة تماماً عن حاسبة تكاليف التوصيل الشخصية.`
          : `Using your active rule (AED ${rateAed.toFixed(2)} per eligible order):\n• Recorded commissions: AED ${estEarned} (${stats.kpis.eligibleOrders} eligible orders)\n• Potential if all pending orders qualify (${stats.kpis.pendingOrders} pending): AED ${estPending}\n• Active/registered merchants: ${activeCount}\n• Planning benchmark: 1 active merchant × 10 eligible orders/day × 26 days = AED ${(10 * 26 * rateAed).toFixed(0)}/month.\nNote: Referral commissions remain strictly separate from the personal delivery cost calculator.`,
      records: stats.topMerchants,
      draftOutreach: null,
    };
  }

  // 5. Top merchants by orders
  if (q.includes('top') || q.includes('best') || q.includes('orders') || q.includes('أفضل') || q.includes('اكثر') || q.includes('طلبات')) {
    const stats = await getBiDashboardSummary(user);
    return {
      intent: 'top_merchants',
      answer:
        lang === 'ar'
          ? `أعلى ${stats.topMerchants.length} تجار حسب عدد الطلبات الفعلية المسجلة في النظام.`
          : `Top ${stats.topMerchants.length} merchants ranked by actual recorded orders in the database.`,
      records: stats.topMerchants,
      draftOutreach: null,
    };
  }

  // Default: Executive live summary
  const stats = await getBiDashboardSummary(user);
  return {
    intent: 'general_summary',
    answer:
      lang === 'ar'
        ? `ملخص ${BRAND_CONFIG.nameAr} الفعلي الآن:\n• إجمالي التجار المسجلين: ${stats.kpis.totalMerchants} (${stats.kpis.businessLeads} حساب تجاري)\n• تجار نشطون: ${stats.kpis.active} | مهتمون: ${stats.kpis.interested}\n• مهام متابعة مفتوحة: ${stats.kpis.openTasks}\n• الشحنات المسجلة: ${stats.kpis.totalOrders}${isOwner ? ` (${stats.kpis.eligibleOrders} مؤهلة للعمولة)\n• العمولات المسجلة: ${(stats.kpis.earnedCommissionFils / 100).toFixed(2)} درهم (بمعدل ${rateAed.toFixed(2)} درهم/طلب)` : ''}\n\nجرّب سؤالي عن: "تجار العطور"، "تجار الشارقة"، "من يحتاج متابعة؟"${isOwner ? '، "ملخص العمولات"' : ''}، أو "أفضل التجار حسب الطلبات".`
        : `Live ${BRAND_CONFIG.nameEn} Snapshot:\n• Total merchants: ${stats.kpis.totalMerchants} (${stats.kpis.businessLeads} business leads)\n• Active: ${stats.kpis.active} | Interested: ${stats.kpis.interested}\n• Open follow-up tasks: ${stats.kpis.openTasks}\n• Recorded orders: ${stats.kpis.totalOrders}${isOwner ? ` (${stats.kpis.eligibleOrders} eligible)\n• Recorded commissions: AED ${(stats.kpis.earnedCommissionFils / 100).toFixed(2)} (at AED ${rateAed.toFixed(2)}/order)` : ''}\n\nTry asking: "perfume stores", "merchants in Sharjah", "who needs follow-up?"${isOwner ? ', "estimate my commission"' : ''}, or "top merchants by orders".`,
    records: stats.topMerchants.slice(0, 5),
    draftOutreach: null,
  };
}
