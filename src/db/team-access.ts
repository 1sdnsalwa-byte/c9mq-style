import crypto from 'node:crypto';
import { pool } from './index.ts';
import { hashScryptPassword, writeAuditLog, type AuthUserContext } from './users.ts';
import { DomainHttpError } from './operations.ts';
import { normalizeUaePhone } from '../lib/merchant-utils.ts';
import { BRAND_CONFIG } from '../config/brand.ts';

const DEFAULT_COMPANY_ID = '00000000-0000-4000-8000-000000000001';
const POLICY_SETTING_KEY = 'sales_rep_access_policy';

export const ALL_CONTROLLABLE_TABS = [
  'bi',
  'intake',
  'academy',
  'brandkit',
  'merchants',
  'crm',
  'discovery',
  'marketing',
  'onboarding',
  'commissions',
  'map',
  'assistant',
  'calculator',
  'settings',
  'team',
] as const;

export type ControllableTabKey = (typeof ALL_CONTROLLABLE_TABS)[number];

export const DEFAULT_SALES_REP_TABS: ControllableTabKey[] = [
  'intake',
  'academy',
  'brandkit',
  'merchants',
  'marketing',
  'map',
];

export interface RepAccessPolicy {
  allowedTabs: string[];
  viewAllLeads: boolean;
  canSendMarketing: boolean;
  updatedAt?: string;
}

type PolicyMap = Record<string, RepAccessPolicy>;

async function readPolicyMap(companyId: string, client: { query: typeof pool.query } = pool): Promise<PolicyMap> {
  const res = await client.query<{ setting_value: unknown }>(
    `SELECT setting_value FROM system_settings WHERE company_id = $1 AND setting_key = $2 LIMIT 1`,
    [companyId, POLICY_SETTING_KEY],
  );
  const val = res.rows[0]?.setting_value;
  if (!val || typeof val !== 'object' || Array.isArray(val)) return {};
  return val as PolicyMap;
}

async function writePolicyMap(
  companyId: string,
  actorId: string,
  map: PolicyMap,
  client: { query: typeof pool.query } = pool,
): Promise<void> {
  const existing = await client.query<{ id: string }>(
    `SELECT id FROM system_settings WHERE company_id = $1 AND setting_key = $2 LIMIT 1`,
    [companyId, POLICY_SETTING_KEY],
  );
  if (existing.rows[0]) {
    await client.query(
      `UPDATE system_settings SET setting_value = $1::jsonb, updated_by = $2, updated_at = now() WHERE id = $3`,
      [JSON.stringify(map), actorId, existing.rows[0].id],
    );
  } else {
    await client.query(
      `INSERT INTO system_settings (company_id, setting_key, setting_value, updated_by)
       VALUES ($1, $2, $3::jsonb, $4)`,
      [companyId, POLICY_SETTING_KEY, JSON.stringify(map), actorId],
    );
  }
}

export async function getAccessPolicyForUser(
  companyId: string,
  userId: string,
  roleCode: string,
): Promise<RepAccessPolicy | null> {
  if (roleCode === 'owner') {
    return {
      allowedTabs: [...ALL_CONTROLLABLE_TABS],
      viewAllLeads: true,
      canSendMarketing: true,
    };
  }
  const map = await readPolicyMap(companyId);
  return map[userId] ?? null;
}

export function sanitizeAllowedTabs(tabs: string[]): string[] {
  const allowed = new Set<string>(ALL_CONTROLLABLE_TABS);
  const filtered = tabs.filter((t) => allowed.has(t) && t !== 'team' && t !== 'commissions' && t !== 'team_activity');
  return Array.from(new Set(filtered));
}

export async function listTeamMembersWithPolicy(actor: AuthUserContext) {
  const [usersRes, policyMap] = await Promise.all([
    pool.query<{
      id: string;
      email: string;
      name: string;
      is_active: boolean;
      role_code: string;
      role_name_ar: string;
      role_name_en: string;
      has_password: boolean;
      created_at: string;
    }>(
      `SELECT
         u.id,
         u.email,
         u.name,
         u.is_active,
         r.code AS role_code,
         r.name_ar AS role_name_ar,
         r.name_en AS role_name_en,
         EXISTS (
           SELECT 1 FROM accounts a
           WHERE a.user_id = u.id
             AND a.provider_id = 'credentials'
             AND a.password_hash IS NOT NULL
             AND a.password_hash <> ''
         ) AS has_password,
         u.created_at
       FROM user_roles ur
       JOIN users u ON u.id = ur.user_id
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.company_id = $1
       ORDER BY (r.code = 'owner') DESC, u.created_at DESC`,
      [actor.companyId],
    ),
    readPolicyMap(actor.companyId),
  ]);

  return usersRes.rows.map((u) => {
    const policy =
      u.role_code === 'owner'
        ? {
            allowedTabs: [...ALL_CONTROLLABLE_TABS],
            viewAllLeads: true,
            canSendMarketing: true,
          }
        : policyMap[u.id] ?? null;

    return {
      id: u.id,
      email: u.email,
      name: u.name,
      isActive: u.is_active,
      roleCode: u.role_code,
      roleNameAr: u.role_name_ar,
      roleNameEn: u.role_name_en,
      hasPassword: u.has_password,
      isManagedRep: Boolean(policyMap[u.id]),
      accessPolicy: policy,
      createdAt: u.created_at,
    };
  });
}

export async function createSalesRepAccount(
  actor: AuthUserContext,
  input: {
    name: string;
    email: string;
    password: string;
    allowedTabs: string[];
    viewAllLeads: boolean;
    canSendMarketing: boolean;
  },
  meta: { ipAddress?: string; requestId?: string },
) {
  const email = input.email.trim().toLowerCase();
  const safeTabs = sanitizeAllowedTabs(
    input.allowedTabs.length > 0 ? input.allowedTabs : DEFAULT_SALES_REP_TABS,
  );
  const passwordHash = hashScryptPassword(input.password);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Assign least-privilege read-only financial role ('auditor') for new sales reps so they can NEVER alter accounting tables
    const roleRes = await client.query<{ id: string }>(`SELECT id FROM roles WHERE code = 'auditor' LIMIT 1`);
    if (!roleRes.rows[0]) {
      throw new DomainHttpError(500, 'ROLE_MISSING', 'Base role configuration missing.', 'تعذر تهيئة صلاحية المندوب.');
    }

    const existing = await client.query<{ id: string; role_code: string | null }>(
      `SELECT u.id, r.code AS role_code
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id AND ur.company_id = $2
       LEFT JOIN roles r ON r.id = ur.role_id
       WHERE u.email = $1
       LIMIT 1`,
      [email, actor.companyId],
    );

    let userId: string;
    let activatedExisting = false;

    if (existing.rows[0]) {
      if (existing.rows[0].role_code === 'owner') {
        throw new DomainHttpError(
          403,
          'OWNER_PROTECTED',
          'Owner account cannot be modified or restricted here.',
          'لا يمكن تعديل أو تقييد حساب المالك من هنا.',
        );
      }
      activatedExisting = true;
      userId = existing.rows[0].id;
      await client.query(
        `UPDATE users SET name = $1, is_active = TRUE, email_verified = TRUE, updated_at = now() WHERE id = $2`,
        [input.name.trim(), userId],
      );
      if (!existing.rows[0].role_code) {
        await client.query(
          `INSERT INTO user_roles (user_id, role_id, company_id, assigned_by)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id, role_id, company_id) DO NOTHING`,
          [userId, roleRes.rows[0].id, actor.companyId, actor.id],
        );
      }
      // Replace any existing credentials account for this user so the new email/password pair works cleanly
      await client.query(
        `DELETE FROM accounts WHERE user_id = $1 AND provider_id = 'credentials' AND account_id <> $2`,
        [userId, email],
      );
      await client.query(
        `INSERT INTO accounts (user_id, provider_id, account_id, password_hash, updated_at)
         VALUES ($1, 'credentials', $2, $3, now())
         ON CONFLICT (provider_id, account_id) DO UPDATE SET
           user_id = EXCLUDED.user_id,
           password_hash = EXCLUDED.password_hash,
           updated_at = now()`,
        [userId, email, passwordHash],
      );
      // Revoke stale sessions when activating/resetting credentials
      await client.query(
        `UPDATE sessions SET revoked_at = now(), updated_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId],
      );
    } else {
      const userRes = await client.query<{ id: string }>(
        `INSERT INTO users (email, name, email_verified, is_active, locale)
         VALUES ($1, $2, TRUE, TRUE, 'ar')
         RETURNING id`,
        [email, input.name.trim()],
      );
      userId = userRes.rows[0].id;

      await client.query(
        `INSERT INTO user_roles (user_id, role_id, company_id, assigned_by)
         VALUES ($1, $2, $3, $4)`,
        [userId, roleRes.rows[0].id, actor.companyId, actor.id],
      );

      await client.query(
        `INSERT INTO accounts (user_id, provider_id, account_id, password_hash)
         VALUES ($1, 'credentials', $2, $3)`,
        [userId, email, passwordHash],
      );
    }

    const policyMap = await readPolicyMap(actor.companyId, client);
    const policy: RepAccessPolicy = {
      allowedTabs: safeTabs,
      viewAllLeads: Boolean(input.viewAllLeads),
      canSendMarketing: Boolean(input.canSendMarketing),
      updatedAt: new Date().toISOString(),
    };
    policyMap[userId] = policy;
    await writePolicyMap(actor.companyId, actor.id, policyMap, client);

    await writeAuditLog(
      {
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta.ipAddress,
        action: activatedExisting ? 'team.rep_activated' : 'team.rep_created',
        entityType: 'users',
        entityId: userId,
        afterState: {
          name: input.name.trim(),
          activatedExisting,
          allowedTabs: safeTabs,
          viewAllLeads: policy.viewAllLeads,
          canSendMarketing: policy.canSendMarketing,
        },
        reason: activatedExisting
          ? 'Owner activated existing email with credentials and sales rep permissions'
          : 'Owner provisioned remote sales representative account',
        requestId: meta.requestId,
      },
      client,
    );

    await client.query('COMMIT');
    return {
      id: userId,
      email,
      name: input.name.trim(),
      isActive: true,
      hasPassword: true,
      activatedExisting,
      accessPolicy: policy,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function updateSalesRepAccess(
  actor: AuthUserContext,
  targetUserId: string,
  patch: {
    name?: string;
    isActive?: boolean;
    allowedTabs?: string[];
    viewAllLeads?: boolean;
    canSendMarketing?: boolean;
  },
  meta: { ipAddress?: string; requestId?: string },
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const targetRes = await client.query<{ id: string; role_code: string; is_active: boolean; name: string }>(
      `SELECT u.id, r.code AS role_code, u.is_active, u.name
       FROM user_roles ur
       JOIN users u ON u.id = ur.user_id
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.company_id = $1 AND u.id = $2
       LIMIT 1`,
      [actor.companyId, targetUserId],
    );
    const target = targetRes.rows[0];
    if (!target) {
      throw new DomainHttpError(404, 'USER_NOT_FOUND', 'Team member not found.', 'المستخدم غير موجود.');
    }
    if (target.role_code === 'owner') {
      throw new DomainHttpError(
        403,
        'OWNER_PROTECTED',
        'Owner account permissions cannot be restricted here.',
        'لا يمكن تقييد صلاحيات حساب المالك من هنا.',
      );
    }

    if (typeof patch.name === 'string' && patch.name.trim()) {
      await client.query(`UPDATE users SET name = $1 WHERE id = $2`, [patch.name.trim(), targetUserId]);
    }
    if (typeof patch.isActive === 'boolean') {
      await client.query(`UPDATE users SET is_active = $1 WHERE id = $2`, [patch.isActive, targetUserId]);
      if (!patch.isActive) {
        await client.query(
          `UPDATE sessions SET revoked_at = now(), updated_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
          [targetUserId],
        );
      }
    }

    const policyMap = await readPolicyMap(actor.companyId, client);
    const prev = policyMap[targetUserId] ?? {
      allowedTabs: DEFAULT_SALES_REP_TABS,
      viewAllLeads: false,
      canSendMarketing: true,
    };
    const next: RepAccessPolicy = {
      allowedTabs: patch.allowedTabs ? sanitizeAllowedTabs(patch.allowedTabs) : prev.allowedTabs,
      viewAllLeads: patch.viewAllLeads ?? prev.viewAllLeads,
      canSendMarketing: patch.canSendMarketing ?? prev.canSendMarketing,
      updatedAt: new Date().toISOString(),
    };
    policyMap[targetUserId] = next;
    await writePolicyMap(actor.companyId, actor.id, policyMap, client);

    await writeAuditLog(
      {
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta.ipAddress,
        action: 'team.rep_updated',
        entityType: 'users',
        entityId: targetUserId,
        beforeState: { isActive: target.is_active, ...prev },
        afterState: { isActive: patch.isActive ?? target.is_active, ...next },
        reason: 'Updated sales rep visibility permissions',
        requestId: meta.requestId,
      },
      client,
    );

    await client.query('COMMIT');
    return { id: targetUserId, isActive: patch.isActive ?? target.is_active, accessPolicy: next };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function resetSalesRepPassword(
  actor: AuthUserContext,
  targetUserId: string,
  newPassword: string,
  meta: { ipAddress?: string; requestId?: string },
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const targetRes = await client.query<{ id: string; email: string; role_code: string }>(
      `SELECT u.id, u.email, r.code AS role_code
       FROM user_roles ur
       JOIN users u ON u.id = ur.user_id
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.company_id = $1 AND u.id = $2
       LIMIT 1`,
      [actor.companyId, targetUserId],
    );
    const target = targetRes.rows[0];
    if (!target) {
      throw new DomainHttpError(404, 'USER_NOT_FOUND', 'Team member not found.', 'المستخدم غير موجود.');
    }
    if (target.role_code === 'owner' && actor.roleCode !== 'owner') {
      throw new DomainHttpError(403, 'OWNER_PROTECTED', 'Forbidden.', 'غير مصرح.');
    }

    const email = target.email.trim().toLowerCase();
    const hash = hashScryptPassword(newPassword);
    await client.query(
      `DELETE FROM accounts WHERE user_id = $1 AND provider_id = 'credentials' AND account_id <> $2`,
      [targetUserId, email],
    );
    await client.query(
      `INSERT INTO accounts (user_id, provider_id, account_id, password_hash, updated_at)
       VALUES ($1, 'credentials', $2, $3, now())
       ON CONFLICT (provider_id, account_id) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         password_hash = EXCLUDED.password_hash,
         updated_at = now()`,
      [targetUserId, email, hash],
    );
    await client.query(
      `UPDATE sessions SET revoked_at = now(), updated_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
      [targetUserId],
    );

    await writeAuditLog(
      {
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta.ipAddress,
        action: 'team.rep_password_reset',
        entityType: 'users',
        entityId: targetUserId,
        reason: 'Owner set/reset individual credentials password',
        requestId: meta.requestId,
      },
      client,
    );

    await client.query('COMMIT');
    return { ok: true, hasPassword: true };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function registerPublicMerchant(input: {
  businessName: string;
  contactPerson?: string;
  phoneRaw: string;
  email?: string;
  category: string;
  emirate: string;
  city?: string;
  socialOrWebsite?: string;
  estimatedDailyOrders?: number | null;
  codRequired: boolean;
  returnsRequired: boolean;
  notes?: string;
}) {
  const refCode = `${BRAND_CONFIG.referencePrefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const normalizedPhone = normalizeUaePhone(input.phoneRaw);
  const phoneE164 = normalizedPhone.e164;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const detailsLinesAr = [
      `المرجع: ${refCode}`,
      `المتجر: ${input.businessName.trim()}`,
      input.contactPerson?.trim() ? `المسؤول: ${input.contactPerson.trim()}` : '',
      `الهاتف / واتساب: ${input.phoneRaw.trim()}`,
      input.email?.trim() ? `البريد: ${input.email.trim()}` : '',
      `القطاع: ${input.category.trim()} | الإمارة: ${input.emirate.trim()}${input.city?.trim() ? ` (${input.city.trim()})` : ''}`,
      input.socialOrWebsite?.trim() ? `الموقع / إنستغرام: ${input.socialOrWebsite.trim()}` : '',
      input.estimatedDailyOrders != null ? `الطلبات اليومية المتوقعة: ${input.estimatedDailyOrders}` : '',
      `الدفع عند الاستلام (COD): ${input.codRequired ? 'نعم' : 'لا'} | المرتجعات: ${input.returnsRequired ? 'نعم' : 'لا'}`,
      input.notes?.trim() ? `الطلب / الملاحظات: ${input.notes.trim()}` : '',
    ].filter(Boolean);

    const detailsLinesEn = [
      `Ref: ${refCode}`,
      `Store: ${input.businessName.trim()}`,
      input.contactPerson?.trim() ? `Contact: ${input.contactPerson.trim()}` : '',
      `Phone / WhatsApp: ${input.phoneRaw.trim()}`,
      input.email?.trim() ? `Email: ${input.email.trim()}` : '',
      `Sector: ${input.category.trim()} | Emirate: ${input.emirate.trim()}${input.city?.trim() ? ` (${input.city.trim()})` : ''}`,
      input.socialOrWebsite?.trim() ? `Website / IG: ${input.socialOrWebsite.trim()}` : '',
      input.estimatedDailyOrders != null ? `Est. Daily Orders: ${input.estimatedDailyOrders}` : '',
      `COD: ${input.codRequired ? 'Yes' : 'No'} | Returns: ${input.returnsRequired ? 'Yes' : 'No'}`,
      input.notes?.trim() ? `Notes: ${input.notes.trim()}` : '',
    ].filter(Boolean);

    // Never enumerate existing phone numbers publicly — if already registered, log a subtle notification only
    if (phoneE164) {
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM merchants WHERE company_id = $1 AND phone_e164 = $2 LIMIT 1`,
        [DEFAULT_COMPANY_ID, phoneE164],
      );
      if (existing.rows[0]) {
        await client.query(
          `INSERT INTO workflow_notifications (
             company_id, trigger_type, title_ar, title_en, message_ar, message_en, severity, entity_type, entity_id
           ) VALUES ($1,'public_merchant_repeat',$2,$3,$4,$5,'info','merchants',$6)`,
          [
            DEFAULT_COMPANY_ID,
            `طلب تسجيل متكرر من الموقع: ${input.businessName.trim()}`,
            `Repeat website inquiry: ${input.businessName.trim()}`,
            detailsLinesAr.join('\n'),
            detailsLinesEn.join('\n'),
            existing.rows[0].id,
          ],
        );
        await client.query('COMMIT');
        return { ok: true, referenceCode: refCode };
      }
    }

    const social = input.socialOrWebsite?.trim() || '';
    const website = /^https?:\/\//i.test(social) ? social : null;
    const instagram = !website && social ? social : null;

    const inserted = await client.query<{ id: string }>(
      `INSERT INTO merchants (
         company_id, name, business_name, contact_person, phone_raw, phone_e164, phone_type,
         email, category, category_confidence, emirate, city, website, instagram_handle,
         estimated_daily_orders, cod_required, returns_required, pipeline_stage, priority,
         lead_source, verification_status, consent_status, notes
       ) VALUES (
         $1,$2,$3,$4,$5,$6,'business',
         $7,$8,'verified',$9,$10,$11,$12,
         $13,$14,$15,'newly_discovered','high',
         'public_website','unverified','opted_in',$16
       ) RETURNING id`,
      [
        DEFAULT_COMPANY_ID,
        input.businessName.trim(),
        input.businessName.trim(),
        input.contactPerson?.trim() || null,
        input.phoneRaw.trim(),
        phoneE164,
        input.email?.trim() || null,
        input.category.trim(),
        input.emirate.trim(),
        input.city?.trim() || null,
        website,
        instagram,
        input.estimatedDailyOrders ?? null,
        Boolean(input.codRequired),
        Boolean(input.returnsRequired),
        `[Public Website Ref: ${refCode}]\n${input.notes?.trim() || ''}`.trim().slice(0, 1950),
      ],
    );

    const merchantId = inserted.rows[0].id;

    await client.query(
      `INSERT INTO workflow_notifications (
         company_id, trigger_type, title_ar, title_en, message_ar, message_en, severity, entity_type, entity_id
       ) VALUES ($1,'public_merchant_signup',$2,$3,$4,$5,'success','merchants',$6)`,
      [
        DEFAULT_COMPANY_ID,
        `طلب تاجر جديد من الموقع: ${input.businessName.trim()}`,
        `New Website Merchant Request: ${input.businessName.trim()}`,
        detailsLinesAr.join('\n'),
        detailsLinesEn.join('\n'),
        merchantId,
      ],
    );

    await client.query('COMMIT');
    return { ok: true, referenceCode: refCode };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function createPublicOrderRequest(input: {
  store: string;
  phone: string;
  destination: string;
  codAmount?: string;
  notes?: string;
}) {
  const refCode = `ORD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const messageAr = [
    `المرجع: ${refCode}`,
    `المتجر: ${input.store.trim()}`,
    `الهاتف / واتساب: ${input.phone.trim()}`,
    `منطقة التوصيل: ${input.destination.trim()}`,
    `مبلغ الدفع عند الاستلام: ${(input.codAmount || '0').trim()}`,
    input.notes?.trim() ? `ملاحظات الطلب: ${input.notes.trim()}` : '',
    'سجّل عبر مساعدة ليلى في الموقع',
  ].filter(Boolean).join('\n');
  const messageEn = [
    `Ref: ${refCode}`,
    `Store: ${input.store.trim()}`,
    `Phone / WhatsApp: ${input.phone.trim()}`,
    `Destination: ${input.destination.trim()}`,
    `COD amount: ${(input.codAmount || '0').trim()}`,
    input.notes?.trim() ? `Order notes: ${input.notes.trim()}` : '',
    'Recorded via Layla assistant on the website',
  ].filter(Boolean).join('\n');
  await pool.query(
    `INSERT INTO workflow_notifications
       (company_id, trigger_type, title_ar, title_en, message_ar, message_en, severity, entity_type)
     VALUES ($1,'public_order_request',$2,$3,$4,$5,'info','order_requests')`,
    [
      DEFAULT_COMPANY_ID,
      `طلب توصيل جديد من ${input.store.trim()} (${refCode})`,
      `New delivery order from ${input.store.trim()} (${refCode})`,
      messageAr,
      messageEn,
    ],
  );
  return { referenceCode: refCode };
}
