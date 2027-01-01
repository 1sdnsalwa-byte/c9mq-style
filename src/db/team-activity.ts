import { pool } from './index.ts';
import { DomainHttpError } from './operations.ts';
import { hashSessionToken, writeAuditLog, type AuthUserContext } from './users.ts';
import { sanitizeSpreadsheetCell } from '../lib/merchant-utils.ts';

export const UAE_TIMEZONE = 'Asia/Dubai';
export const IDLE_STOP_SECONDS = 5 * 60; // 5 minutes: stop counting active time
export const MAX_HEARTBEAT_DELTA_SECONDS = 90; // bounded per-heartbeat increment
export const SESSION_AUTO_CLOSE_SECONDS = 15 * 60; // 15 minutes with no heartbeat closes session without logout

const POLICY_SETTING_KEY = 'sales_rep_access_policy';

export type TeamActivityPeriod = 'daily' | 'weekly' | 'monthly' | 'custom';
export type LightweightEventType = 'whatsapp_opened' | 'call_clicked' | 'message_logged';

export function formatUaeDateKey(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: UAE_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function formatUaeDateTime(date: Date | string | null | undefined): string {
  if (!date) return '';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: UAE_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(d);
}

function getUaeWeekKey(date: Date | string): string {
  const dayKey = formatUaeDateKey(date);
  if (!dayKey) return '';
  const [y, m, d] = dayKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
  const dow = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() - dow + 1); // Monday start
  return utc.toISOString().slice(0, 10);
}

function getUaeMonthKey(date: Date | string): string {
  return formatUaeDateKey(date).slice(0, 7);
}

function resolveDateRange(params: {
  period: TeamActivityPeriod;
  from?: string;
  to?: string;
}): { fromIso: string; toIso: string; fromDate: string; toDate: string } {
  const now = new Date();
  const todayUae = formatUaeDateKey(now);
  const [ty, tm, td] = todayUae.split('-').map(Number);
  // UAE is fixed UTC+4 year-round (no DST)
  const endOfTodayUtcMs = Date.UTC(ty!, (tm ?? 1) - 1, td ?? 1, 19, 59, 59, 999);

  if (params.period === 'custom' && params.from && params.to) {
    const [fy, fm, fd] = params.from.split('-').map(Number);
    const [ey, em, ed] = params.to.split('-').map(Number);
    const fromMs = Date.UTC(fy!, (fm ?? 1) - 1, fd ?? 1, -4, 0, 0, 0);
    const toMs = Date.UTC(ey!, (em ?? 1) - 1, ed ?? 1, 19, 59, 59, 999);
    if (Number.isFinite(fromMs) && Number.isFinite(toMs) && fromMs <= toMs) {
      return {
        fromIso: new Date(fromMs).toISOString(),
        toIso: new Date(toMs).toISOString(),
        fromDate: params.from,
        toDate: params.to,
      };
    }
  }

  let daysBack = 0;
  if (params.period === 'weekly') daysBack = 6;
  else if (params.period === 'monthly') daysBack = 29;
  else if (params.period === 'daily') daysBack = 0;

  const startMs = Date.UTC(ty!, (tm ?? 1) - 1, (td ?? 1) - daysBack, -4, 0, 0, 0);
  const fromDate = formatUaeDateKey(new Date(startMs));
  return {
    fromIso: new Date(startMs).toISOString(),
    toIso: new Date(endOfTodayUtcMs).toISOString(),
    fromDate,
    toDate: todayUae,
  };
}

/**
 * Closes stale sessions that ended without an explicit logout (no heartbeat past threshold).
 * Sets `revoked_at` to the session's last seen timestamp and records an immutable audit log entry.
 */
export async function closeStaleSessions(options?: {
  idleCloseSeconds?: number;
  companyId?: string;
}): Promise<number> {
  const closeAfter = Math.max(60, Math.floor(options?.idleCloseSeconds ?? SESSION_AUTO_CLOSE_SECONDS));
  const params: unknown[] = [closeAfter];
  let companyClause = '';
  if (options?.companyId) {
    params.push(options.companyId);
    companyClause = `AND EXISTS (
      SELECT 1 FROM user_roles ur WHERE ur.user_id = s.user_id AND ur.company_id = $2
    )`;
  }

  const res = await pool.query<{
    id: string;
    user_id: string;
    last_seen: string;
    created_at: string;
    role_code: string | null;
    company_id: string | null;
  }>(
    `UPDATE sessions s
     SET revoked_at = COALESCE(s.updated_at, s.created_at)
     WHERE s.revoked_at IS NULL
       AND (
         s.expires_at <= now()
         OR GREATEST(COALESCE(s.updated_at, s.created_at), s.created_at) <= now() - ($1 * interval '1 second')
       )
       ${companyClause}
     RETURNING
       s.id,
       s.user_id,
       GREATEST(COALESCE(s.updated_at, s.created_at), s.created_at) AS last_seen,
       s.created_at,
       (SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = s.user_id LIMIT 1) AS role_code,
       (SELECT ur.company_id FROM user_roles ur WHERE ur.user_id = s.user_id LIMIT 1) AS company_id`,
    params,
  );

  for (const row of res.rows) {
    await writeAuditLog({
      companyId: row.company_id ?? options?.companyId ?? null,
      actorId: row.user_id,
      actorRole: row.role_code ?? 'authenticated',
      action: 'activity.session_auto_closed',
      entityType: 'sessions',
      entityId: row.id,
      afterState: {
        endedWithoutLogout: true,
        reason: 'no_heartbeat_timeout',
        startedAt: row.created_at,
        closedAt: row.last_seen,
      },
      reason: 'Session automatically closed after inactivity/no heartbeat',
    }).catch(() => {});
  }

  return res.rows.length;
}

/**
 * Records an in-app session heartbeat.
 * - Counts active duration only when `idle === false` AND time since previous heartbeat <= 5 min.
 * - Never logs passwords, tokens, keystrokes, message contents, or external browsing.
 */
export async function recordSessionHeartbeat(
  rawSessionToken: string | null,
  user: AuthUserContext,
  payload: { idle: boolean; idleSeconds?: number; page?: string },
  meta: { ipAddress?: string; requestId?: string },
): Promise<{ ok: boolean; sessionId: string | null; activeSecondsTotal: number; countedDelta: number; isIdle: boolean }> {
  if (!rawSessionToken) {
    return { ok: false, sessionId: null, activeSecondsTotal: 0, countedDelta: 0, isIdle: true };
  }

  const tokenHash = hashSessionToken(rawSessionToken);
  const sessRes = await pool.query<{
    id: string;
    created_at: string;
    updated_at: string;
    revoked_at: string | null;
    expires_at: string;
  }>(
    `SELECT id, created_at, updated_at, revoked_at, expires_at
     FROM sessions
     WHERE token = $1 AND user_id = $2
     LIMIT 1`,
    [tokenHash, user.id],
  );
  const session = sessRes.rows[0];
  if (!session || session.revoked_at || new Date(session.expires_at).getTime() <= Date.now()) {
    throw new DomainHttpError(401, 'SESSION_CLOSED', 'Session is no longer active.', 'انتهت صلاحية الجلسة.');
  }

  const lastHbRes = await pool.query<{
    occurred_at: string;
    after_state: { activeSecondsTotal?: number; lastActiveAt?: string } | null;
  }>(
    `SELECT occurred_at, after_state
     FROM audit_logs
     WHERE entity_type = 'sessions'
       AND entity_id = $1
       AND action = 'activity.heartbeat'
     ORDER BY occurred_at DESC, id DESC
     LIMIT 1`,
    [session.id],
  );

  const nowMs = Date.now();
  const prevRow = lastHbRes.rows[0];
  const prevTotal = Number(prevRow?.after_state?.activeSecondsTotal ?? 0);
  const prevSeenMs = prevRow?.occurred_at
    ? new Date(prevRow.occurred_at).getTime()
    : new Date(session.updated_at || session.created_at).getTime();

  const elapsedSec = Math.max(0, Math.round((nowMs - prevSeenMs) / 1000));
  const clientIdle = Boolean(payload.idle) || (payload.idleSeconds ?? 0) >= IDLE_STOP_SECONDS;
  const serverIdle = elapsedSec > IDLE_STOP_SECONDS;
  const isIdle = clientIdle || serverIdle;

  const countedDelta = isIdle ? 0 : Math.min(elapsedSec, MAX_HEARTBEAT_DELTA_SECONDS);
  const nextTotal = prevTotal + countedDelta;

  const safePage =
    typeof payload.page === 'string' && /^[a-z0-9_-]{1,40}$/i.test(payload.page) ? payload.page : undefined;

  // Keep session heartbeat timestamp fresh (prevents premature auto-close while active in-app)
  await pool.query(`UPDATE sessions SET updated_at = now() WHERE id = $1`, [session.id]);

  // Write immutable heartbeat entry for active increments or idle transitions
  await writeAuditLog({
    companyId: user.companyId,
    actorId: user.id,
    actorRole: user.roleCode,
    ipAddress: meta.ipAddress,
    action: 'activity.heartbeat',
    entityType: 'sessions',
    entityId: session.id,
    afterState: {
      activeSecondsDelta: countedDelta,
      activeSecondsTotal: nextTotal,
      isIdle,
      lastActiveAt: isIdle ? (prevRow?.after_state?.lastActiveAt ?? session.updated_at) : new Date(nowMs).toISOString(),
      ...(safePage ? { page: safePage } : {}),
    },
    reason: isIdle ? 'Idle heartbeat (stopped counting)' : 'Active in-app heartbeat',
    requestId: meta.requestId,
  });

  return {
    ok: true,
    sessionId: session.id,
    activeSecondsTotal: nextTotal,
    countedDelta,
    isIdle,
  };
}

/**
 * Records strictly metadata-only in-app interaction events.
 * WhatsApp button clicks are explicitly labeled "WhatsApp opened" (never "sent").
 */
export async function recordLightweightActivityEvent(
  user: AuthUserContext,
  payload: {
    eventType: LightweightEventType;
    merchantId?: string;
    merchantName?: string;
    channel?: string;
    page?: string;
  },
  meta: { ipAddress?: string; requestId?: string },
) {
  const labelMap: Record<LightweightEventType, { en: string; ar: string }> = {
    whatsapp_opened: { en: 'WhatsApp opened', ar: 'تم فتح واتساب' },
    call_clicked: { en: 'Call logged', ar: 'اتصال مسجّل' },
    message_logged: { en: 'Message logged', ar: 'رسالة مسجّلة' },
  };
  const label = labelMap[payload.eventType];
  const safeChannel =
    typeof payload.channel === 'string' && /^[a-z0-9_-]{1,32}$/i.test(payload.channel)
      ? payload.channel
      : payload.eventType === 'whatsapp_opened'
        ? 'whatsapp'
        : payload.eventType === 'call_clicked'
          ? 'phone'
          : 'message';
  const safePage =
    typeof payload.page === 'string' && /^[a-z0-9_-]{1,40}$/i.test(payload.page) ? payload.page : undefined;
  const safeMerchantName = payload.merchantName?.trim().slice(0, 120) || undefined;

  await writeAuditLog({
    companyId: user.companyId,
    actorId: user.id,
    actorRole: user.roleCode,
    ipAddress: meta.ipAddress,
    action: `activity.${payload.eventType}`,
    entityType: payload.merchantId ? 'merchants' : 'in_app',
    entityId: payload.merchantId || user.id,
    afterState: {
      eventType: payload.eventType,
      label: label.en,
      labelAr: label.ar,
      channel: safeChannel,
      ...(payload.merchantId ? { merchantId: payload.merchantId } : {}),
      ...(safeMerchantName ? { merchantName: safeMerchantName } : {}),
      ...(safePage ? { page: safePage } : {}),
    },
    reason: label.en,
    requestId: meta.requestId,
  });

  return { ok: true, label: label.en, labelAr: label.ar };
}

function assertOwner(actor: AuthUserContext) {
  if (actor.roleCode !== 'owner') {
    throw new DomainHttpError(
      403,
      'OWNER_ONLY',
      'Forbidden: Team Activity is restricted exclusively to the owner role.',
      'ممنوع: لوحة نشاط الفريق متاحة للمالك فقط.',
    );
  }
}

export interface TeamActivityFilters {
  period?: TeamActivityPeriod;
  from?: string;
  to?: string;
  repId?: string;
  activityType?: string;
  inactiveDays?: number;
}

const DISPLAY_EVENT_LABELS: Record<string, { en: string; ar: string }> = {
  'auth.login': { en: 'Signed in', ar: 'تسجيل دخول' },
  'auth.logout': { en: 'Signed out', ar: 'تسجيل خروج' },
  'activity.session_auto_closed': { en: 'Session ended (timeout)', ar: 'إغلاق جلسة تلقائياً' },
  'merchant.created': { en: 'Merchant added', ar: 'إضافة تاجر' },
  'merchant.claimed': { en: 'Merchant claimed', ar: 'استلام تاجر' },
  'merchant.updated': { en: 'Merchant edited', ar: 'تعديل تاجر' },
  'activity.whatsapp_opened': { en: 'WhatsApp opened', ar: 'تم فتح واتساب' },
  'activity.call_clicked': { en: 'Call logged', ar: 'اتصال مسجّل' },
  'activity.message_logged': { en: 'Message logged', ar: 'رسالة مسجّلة' },
  'activity.followup_completed': { en: 'Follow-up completed', ar: 'إتمام متابعة' },
  'mfa.enabled': { en: '2-Step verification enabled', ar: 'تفعيل التحقق بخطوتين' },
  'mfa.disabled': { en: '2-Step verification disabled', ar: 'تعطيل التحقق بخطوتين' },
  'mfa.verified': { en: '2-Step verification passed', ar: 'نجاح التحقق بخطوتين' },
  'mfa.backup_code_used': { en: 'Backup code used', ar: 'استخدام رمز استرداد' },
};

export async function getTeamActivitySummary(actor: AuthUserContext, filters: TeamActivityFilters = {}) {
  assertOwner(actor);

  // Close stale sessions that ended without logout before building snapshot
  await closeStaleSessions({ companyId: actor.companyId }).catch(() => {});

  const period: TeamActivityPeriod = filters.period ?? 'monthly';
  const inactiveDays = Math.min(90, Math.max(1, Math.floor(filters.inactiveDays ?? 3)));
  const range = resolveDateRange({ period, from: filters.from, to: filters.to });
  const repFilterId = filters.repId && /^[0-9a-f-]{36}$/i.test(filters.repId) ? filters.repId : null;
  const activityTypeFilter = filters.activityType?.trim() || null;

  const [
    usersRes,
    policyRes,
    allLoginStatsRes,
    sessionsRes,
    heartbeatTotalsRes,
    auditEventsRes,
    merchantActivitiesRes,
    ordersRes,
    commissionsRes,
  ] = await Promise.all([
    pool.query<{
      id: string;
      name: string;
      email: string;
      is_active: boolean;
      role_code: string;
      role_name_ar: string;
      role_name_en: string;
      created_at: string;
    }>(
      `SELECT u.id, u.name, u.email, u.is_active, r.code AS role_code, r.name_ar AS role_name_ar, r.name_en AS role_name_en, u.created_at
       FROM user_roles ur
       JOIN users u ON u.id = ur.user_id
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.company_id = $1
       ORDER BY (r.code = 'owner') DESC, u.created_at DESC`,
      [actor.companyId],
    ),
    pool.query<{ setting_value: unknown }>(
      `SELECT setting_value FROM system_settings WHERE company_id = $1 AND setting_key = $2 LIMIT 1`,
      [actor.companyId, POLICY_SETTING_KEY],
    ),
    pool.query<{
      user_id: string;
      first_login_at: string | null;
      last_login_at: string | null;
      total_logins: string;
    }>(
      `SELECT s.user_id, MIN(s.created_at) AS first_login_at, MAX(s.created_at) AS last_login_at, COUNT(*)::text AS total_logins
       FROM sessions s
       JOIN user_roles ur ON ur.user_id = s.user_id AND ur.company_id = $1
       GROUP BY s.user_id`,
      [actor.companyId],
    ),
    pool.query<{
      id: string;
      user_id: string;
      user_name: string;
      role_code: string;
      created_at: string;
      updated_at: string;
      revoked_at: string | null;
      expires_at: string;
      ip_address: string | null;
    }>(
      `SELECT s.id, s.user_id, u.name AS user_name, r.code AS role_code,
              s.created_at, s.updated_at, s.revoked_at, s.expires_at, s.ip_address
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN user_roles ur ON ur.user_id = s.user_id AND ur.company_id = $1
       JOIN roles r ON r.id = ur.role_id
       WHERE s.created_at >= $2::timestamptz AND s.created_at <= $3::timestamptz
         ${repFilterId ? 'AND s.user_id = $4::uuid' : ''}
       ORDER BY s.created_at DESC
       LIMIT 300`,
      repFilterId ? [actor.companyId, range.fromIso, range.toIso, repFilterId] : [actor.companyId, range.fromIso, range.toIso],
    ),
    pool.query<{
      session_id: string;
      active_seconds: string;
      last_hb_at: string;
      has_auto_close: boolean;
      has_logout: boolean;
    }>(
      `SELECT
         entity_id AS session_id,
         MAX(COALESCE((after_state->>'activeSecondsTotal')::int, 0)) FILTER (WHERE action = 'activity.heartbeat')::text AS active_seconds,
         MAX(occurred_at) FILTER (WHERE action = 'activity.heartbeat') AS last_hb_at,
         BOOL_OR(action = 'activity.session_auto_closed') AS has_auto_close,
         BOOL_OR(action = 'auth.logout') AS has_logout
       FROM audit_logs
       WHERE company_id = $1
         AND entity_type = 'sessions'
         AND action IN ('activity.heartbeat', 'activity.session_auto_closed', 'auth.logout')
       GROUP BY entity_id`,
      [actor.companyId],
    ),
    pool.query<{
      id: string;
      occurred_at: string;
      actor_id: string | null;
      actor_role: string | null;
      action: string;
      entity_type: string;
      entity_id: string;
      after_state: Record<string, unknown> | null;
      reason: string | null;
    }>(
      `SELECT id::text, occurred_at, actor_id, actor_role, action, entity_type, entity_id, after_state, reason
       FROM audit_logs
       WHERE company_id = $1
         AND occurred_at >= $2::timestamptz AND occurred_at <= $3::timestamptz
         AND action IN (
           'auth.login', 'auth.logout', 'activity.session_auto_closed',
           'merchant.created', 'merchant.claimed', 'merchant.updated',
           'activity.whatsapp_opened', 'activity.call_clicked', 'activity.message_logged',
           'activity.followup_completed',
           'mfa.enabled', 'mfa.disabled', 'mfa.verified', 'mfa.backup_code_used'
         )
         ${repFilterId ? 'AND actor_id = $4::uuid' : ''}
       ORDER BY occurred_at DESC, id DESC
       LIMIT 400`,
      repFilterId ? [actor.companyId, range.fromIso, range.toIso, repFilterId] : [actor.companyId, range.fromIso, range.toIso],
    ),
    pool.query<{
      id: string;
      actor_id: string | null;
      merchant_id: string;
      merchant_name: string;
      activity_type: string;
      subject: string;
      completed: boolean;
      completed_at: string | null;
      created_at: string;
    }>(
      `SELECT a.id, a.actor_id, a.merchant_id, m.name AS merchant_name, a.activity_type, a.subject, a.completed, a.completed_at, a.created_at
       FROM merchant_activities a
       JOIN merchants m ON m.id = a.merchant_id
       WHERE a.company_id = $1
         AND (
           (a.created_at >= $2::timestamptz AND a.created_at <= $3::timestamptz)
           OR (a.completed_at >= $2::timestamptz AND a.completed_at <= $3::timestamptz)
         )
         ${repFilterId ? 'AND a.actor_id = $4::uuid' : ''}
       ORDER BY COALESCE(a.completed_at, a.created_at) DESC
       LIMIT 400`,
      repFilterId ? [actor.companyId, range.fromIso, range.toIso, repFilterId] : [actor.companyId, range.fromIso, range.toIso],
    ),
    pool.query<{
      referral_owner_id: string | null;
      delivered_orders: string;
    }>(
      `SELECT m.referral_owner_id, COUNT(*)::text AS delivered_orders
       FROM merchant_orders mo
       JOIN merchants m ON m.id = mo.merchant_id
       WHERE mo.company_id = $1
         AND mo.order_status = 'eligible'
         AND mo.order_date >= $2::date AND mo.order_date <= $3::date
       GROUP BY m.referral_owner_id`,
      [actor.companyId, range.fromDate, range.toDate],
    ),
    pool.query<{
      referral_owner_id: string | null;
      commission_fils: string;
    }>(
      `SELECT referral_owner_id, COALESCE(SUM(amount_fils), 0)::text AS commission_fils
       FROM referral_commission_ledger
       WHERE company_id = $1
         AND status <> 'reversed'
         AND created_at >= $2::timestamptz AND created_at <= $3::timestamptz
       GROUP BY referral_owner_id`,
      [actor.companyId, range.fromIso, range.toIso],
    ),
  ]);

  const policyMap = (
    policyRes.rows[0]?.setting_value && typeof policyRes.rows[0].setting_value === 'object'
      ? policyRes.rows[0].setting_value
      : {}
  ) as Record<string, unknown>;

  const loginStatsByUser = new Map(
    allLoginStatsRes.rows.map((r) => [
      r.user_id,
      {
        firstLoginAt: r.first_login_at,
        lastLoginAt: r.last_login_at,
        totalLogins: Number(r.total_logins),
      },
    ]),
  );

  const hbBySession = new Map(
    heartbeatTotalsRes.rows.map((r) => [
      r.session_id,
      {
        activeSeconds: Number(r.active_seconds ?? 0),
        lastHbAt: r.last_hb_at,
        hasAutoClose: Boolean(r.has_auto_close),
        hasLogout: Boolean(r.has_logout),
      },
    ]),
  );

  const deliveredByRep = new Map(
    ordersRes.rows
      .filter((r) => r.referral_owner_id)
      .map((r) => [r.referral_owner_id!, Number(r.delivered_orders)]),
  );

  const commissionByRep = new Map(
    commissionsRes.rows
      .filter((r) => r.referral_owner_id)
      .map((r) => [r.referral_owner_id!, Number(r.commission_fils)]),
  );

  // Build normalized sessions list
  const sessions = sessionsRes.rows.map((s) => {
    const hb = hbBySession.get(s.id);
    const startMs = new Date(s.created_at).getTime();
    const endRaw = s.revoked_at ?? hb?.lastHbAt ?? null;
    const endMs = endRaw ? new Date(endRaw).getTime() : Date.now();
    const wallSeconds = Math.max(0, Math.round((endMs - startMs) / 1000));
    const activeSeconds = hb?.activeSeconds ?? 0;
    const endedWithoutLogout = Boolean(s.revoked_at && !hb?.hasLogout && hb?.hasAutoClose);
    const status = !s.revoked_at
      ? 'active'
      : endedWithoutLogout
        ? 'auto_closed'
        : 'closed_logout';

    return {
      id: s.id,
      userId: s.user_id,
      userName: s.user_name,
      roleCode: s.role_code,
      startedAt: s.created_at,
      startedAtUae: formatUaeDateTime(s.created_at),
      endedAt: s.revoked_at,
      endedAtUae: s.revoked_at ? formatUaeDateTime(s.revoked_at) : null,
      activeSeconds,
      wallSeconds,
      status,
      endedWithoutLogout,
      ipAddress: s.ip_address,
    };
  });

  // Per-rep aggregation
  interface RepCounter {
    sessionsCount: number;
    totalActiveSeconds: number;
    merchantsAddedIds: Set<string>;
    merchantsClaimed: number;
    merchantsEdited: number;
    followUpsCompleted: number;
    callsLogged: number;
    messagesLogged: number;
    whatsappOpened: number;
    lastActivityAt: string | null;
  }

  const counters = new Map<string, RepCounter>();
  const ensureCounter = (userId: string): RepCounter => {
    let c = counters.get(userId);
    if (!c) {
      c = {
        sessionsCount: 0,
        totalActiveSeconds: 0,
        merchantsAddedIds: new Set<string>(),
        merchantsClaimed: 0,
        merchantsEdited: 0,
        followUpsCompleted: 0,
        callsLogged: 0,
        messagesLogged: 0,
        whatsappOpened: 0,
        lastActivityAt: null,
      };
      counters.set(userId, c);
    }
    return c;
  };

  const bumpLastActivity = (c: RepCounter, iso: string | null | undefined) => {
    if (!iso) return;
    if (!c.lastActivityAt || new Date(iso).getTime() > new Date(c.lastActivityAt).getTime()) {
      c.lastActivityAt = iso;
    }
  };

  for (const s of sessions) {
    const c = ensureCounter(s.userId);
    c.sessionsCount += 1;
    c.totalActiveSeconds += s.activeSeconds;
    bumpLastActivity(c, s.endedAt ?? s.startedAt);
  }

  // Strictly sanitized event list (NEVER exposes password, token, body, or message content!)
  const userNameMap = new Map(usersRes.rows.map((u) => [u.id, u.name]));
  const events: Array<{
    id: string;
    source: 'audit' | 'crm';
    occurredAt: string;
    occurredAtUae: string;
    actorId: string | null;
    actorName: string;
    actorRole: string;
    eventType: string;
    labelEn: string;
    labelAr: string;
    targetName: string | null;
    merchantId: string | null;
  }> = [];

  for (const ev of auditEventsRes.rows) {
    const meta = ev.after_state ?? {};
    const labelInfo = DISPLAY_EVENT_LABELS[ev.action] ?? { en: ev.action, ar: ev.action };
    if (ev.actor_id) {
      const c = ensureCounter(ev.actor_id);
      bumpLastActivity(c, ev.occurred_at);
      if (ev.action === 'merchant.created' && ev.entity_id) c.merchantsAddedIds.add(ev.entity_id);
      else if (ev.action === 'merchant.claimed') c.merchantsClaimed += 1;
      else if (ev.action === 'merchant.updated') c.merchantsEdited += 1;
      else if (ev.action === 'activity.call_clicked') c.callsLogged += 1;
      else if (ev.action === 'activity.message_logged') c.messagesLogged += 1;
      else if (ev.action === 'activity.whatsapp_opened') c.whatsappOpened += 1;
    }

    const safeTargetName =
      typeof meta.merchantName === 'string' ? meta.merchantName.slice(0, 120) : null;
    const safeMerchantId =
      typeof meta.merchantId === 'string'
        ? meta.merchantId
        : ev.entity_type === 'merchants'
          ? ev.entity_id
          : null;

    events.push({
      id: `aud-${ev.id}`,
      source: 'audit',
      occurredAt: ev.occurred_at,
      occurredAtUae: formatUaeDateTime(ev.occurred_at),
      actorId: ev.actor_id,
      actorName: ev.actor_id ? userNameMap.get(ev.actor_id) ?? 'Unknown' : 'System',
      actorRole: ev.actor_role ?? 'unknown',
      eventType: ev.action,
      labelEn: labelInfo.en,
      labelAr: labelInfo.ar,
      targetName: safeTargetName,
      merchantId: safeMerchantId,
    });
  }

  for (const act of merchantActivitiesRes.rows) {
    if (!act.actor_id) continue;
    const c = ensureCounter(act.actor_id);
    const ts = act.completed && act.completed_at ? act.completed_at : act.created_at;
    bumpLastActivity(c, ts);

    if (act.subject === 'Merchant created') {
      c.merchantsAddedIds.add(act.merchant_id);
    }
    if (act.completed && act.completed_at) {
      c.followUpsCompleted += 1;
    }
    if (act.activity_type === 'call') c.callsLogged += 1;
    else if (act.activity_type === 'whatsapp') c.whatsappOpened += 1; // Always labeled "WhatsApp opened"
    else if (act.activity_type === 'sms' || act.activity_type === 'email') c.messagesLogged += 1;

    // Never include `body` (message content) in activity log view
    const mapped =
      act.activity_type === 'whatsapp'
        ? { type: 'activity.whatsapp_opened', en: 'WhatsApp opened', ar: 'تم فتح واتساب' }
        : act.activity_type === 'call'
          ? { type: 'activity.call_clicked', en: 'Call logged', ar: 'اتصال مسجّل' }
          : act.activity_type === 'sms' || act.activity_type === 'email'
            ? { type: 'activity.message_logged', en: 'Message logged', ar: 'رسالة مسجّلة' }
            : act.completed
              ? { type: 'activity.followup_completed', en: 'Follow-up completed', ar: 'إتمام متابعة' }
              : null;

    if (mapped) {
      events.push({
        id: `crm-${act.id}`,
        source: 'crm',
        occurredAt: ts,
        occurredAtUae: formatUaeDateTime(ts),
        actorId: act.actor_id,
        actorName: userNameMap.get(act.actor_id) ?? 'Unknown',
        actorRole: 'rep',
        eventType: mapped.type,
        labelEn: mapped.en,
        labelAr: mapped.ar,
        targetName: act.merchant_name,
        merchantId: act.merchant_id,
      });
    }
  }

  events.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  const filteredEvents = activityTypeFilter
    ? events.filter((e) => e.eventType === activityTypeFilter)
    : events;

  const inactiveCutoffMs = Date.now() - inactiveDays * 86400 * 1000;

  const reps = usersRes.rows
    .filter((u) => !repFilterId || u.id === repFilterId)
    .map((u) => {
      const loginStats = loginStatsByUser.get(u.id);
      const c = counters.get(u.id);
      const firstLoginAt = loginStats?.firstLoginAt ?? null;
      const lastLoginAt = loginStats?.lastLoginAt ?? null;
      const neverLoggedIn = !firstLoginAt;
      const lastSeenIso = c?.lastActivityAt ?? lastLoginAt;
      const isInactive =
        u.role_code !== 'owner' &&
        (neverLoggedIn || !lastSeenIso || new Date(lastSeenIso).getTime() < inactiveCutoffMs);
      const commissionFils = commissionByRep.get(u.id) ?? 0;

      return {
        userId: u.id,
        name: u.name,
        email: u.email,
        isActive: u.is_active,
        roleCode: u.role_code,
        roleNameAr: u.role_name_ar,
        roleNameEn: u.role_name_en,
        isManagedRep: Boolean(policyMap[u.id]),
        accountCreatedAt: u.created_at,
        accountCreatedAtUae: formatUaeDateTime(u.created_at),
        firstLoginAt,
        firstLoginAtUae: firstLoginAt ? formatUaeDateTime(firstLoginAt) : null,
        lastLoginAt,
        lastLoginAtUae: lastLoginAt ? formatUaeDateTime(lastLoginAt) : null,
        neverLoggedIn,
        totalLogins: loginStats?.totalLogins ?? 0,
        sessionsCount: c?.sessionsCount ?? 0,
        totalActiveSeconds: c?.totalActiveSeconds ?? 0,
        merchantsAdded: c?.merchantsAddedIds.size ?? 0,
        merchantsClaimed: c?.merchantsClaimed ?? 0,
        merchantsEdited: c?.merchantsEdited ?? 0,
        followUpsCompleted: c?.followUpsCompleted ?? 0,
        callsLogged: c?.callsLogged ?? 0,
        messagesLogged: c?.messagesLogged ?? 0,
        whatsappOpened: c?.whatsappOpened ?? 0,
        deliveredOrders: deliveredByRep.get(u.id) ?? 0,
        commissionFils,
        commissionAed: Number((commissionFils / 100).toFixed(2)),
        lastActivityAt: lastSeenIso,
        lastActivityAtUae: lastSeenIso ? formatUaeDateTime(lastSeenIso) : null,
        isInactive,
      };
    });

  const inactiveReps = reps.filter((r) => r.isInactive);

  // Build daily / weekly / monthly rollups in UAE timezone
  const bucketMap = new Map<
    string,
    { key: string; sessions: number; activeSeconds: number; merchantsActions: number; contactsAndWhatsapp: number; followUps: number }
  >();
  const getBucketKey = (iso: string) =>
    period === 'weekly' ? getUaeWeekKey(iso) : period === 'monthly' ? getUaeMonthKey(iso) : formatUaeDateKey(iso);

  const ensureBucket = (key: string) => {
    let b = bucketMap.get(key);
    if (!b) {
      b = { key, sessions: 0, activeSeconds: 0, merchantsActions: 0, contactsAndWhatsapp: 0, followUps: 0 };
      bucketMap.set(key, b);
    }
    return b;
  };

  for (const s of sessions) {
    const b = ensureBucket(getBucketKey(s.startedAt));
    b.sessions += 1;
    b.activeSeconds += s.activeSeconds;
  }
  for (const e of filteredEvents) {
    const b = ensureBucket(getBucketKey(e.occurredAt));
    if (['merchant.created', 'merchant.claimed', 'merchant.updated'].includes(e.eventType)) {
      b.merchantsActions += 1;
    } else if (['activity.whatsapp_opened', 'activity.call_clicked', 'activity.message_logged'].includes(e.eventType)) {
      b.contactsAndWhatsapp += 1;
    } else if (e.eventType === 'activity.followup_completed') {
      b.followUps += 1;
    }
  }

  const buckets = Array.from(bucketMap.values()).sort((a, b) => a.key.localeCompare(b.key));

  const kpis = {
    totalReps: reps.filter((r) => r.roleCode !== 'owner').length,
    neverLoggedInCount: reps.filter((r) => r.roleCode !== 'owner' && r.neverLoggedIn).length,
    inactiveRepsCount: inactiveReps.length,
    totalActiveSeconds: reps.reduce((acc, r) => acc + r.totalActiveSeconds, 0),
    totalSessions: sessions.length,
    totalMerchantsAdded: reps.reduce((acc, r) => acc + r.merchantsAdded, 0),
    totalFollowUpsCompleted: reps.reduce((acc, r) => acc + r.followUpsCompleted, 0),
    totalWhatsappOpened: reps.reduce((acc, r) => acc + r.whatsappOpened, 0),
    totalCallsLogged: reps.reduce((acc, r) => acc + r.callsLogged, 0),
    totalDeliveredOrders: reps.reduce((acc, r) => acc + r.deliveredOrders, 0),
    totalCommissionAed: Number((reps.reduce((acc, r) => acc + r.commissionFils, 0) / 100).toFixed(2)),
  };

  return {
    timezone: UAE_TIMEZONE,
    period,
    range,
    inactiveDays,
    readOnly: true,
    generatedAt: new Date().toISOString(),
    generatedAtUae: formatUaeDateTime(new Date()),
    kpis,
    reps,
    inactiveReps,
    buckets,
    sessions,
    events: filteredEvents.slice(0, 250),
  };
}

export function buildTeamActivityCsv(data: Awaited<ReturnType<typeof getTeamActivitySummary>>): string {
  const headers = [
    'Name',
    'Email',
    'Role',
    'Account_Created_UAE',
    'First_Login_UAE',
    'Last_Login_UAE',
    'Never_Logged_In',
    'Sessions',
    'Active_Minutes',
    'Merchants_Added',
    'Merchants_Claimed',
    'Merchants_Edited',
    'FollowUps_Completed',
    'Calls_Logged',
    'Messages_Logged',
    'WhatsApp_Opened',
    'Delivered_Orders',
    'Commission_AED',
    'Inactive',
  ];
  const lines = [headers.join(',')];
  for (const r of data.reps) {
    const row = [
      r.name,
      r.email,
      r.roleCode,
      r.accountCreatedAtUae,
      r.firstLoginAtUae ?? '',
      r.lastLoginAtUae ?? '',
      r.neverLoggedIn ? 'YES' : 'NO',
      r.sessionsCount,
      (r.totalActiveSeconds / 60).toFixed(1),
      r.merchantsAdded,
      r.merchantsClaimed,
      r.merchantsEdited,
      r.followUpsCompleted,
      r.callsLogged,
      r.messagesLogged,
      r.whatsappOpened,
      r.deliveredOrders,
      r.commissionAed.toFixed(2),
      r.isInactive ? 'YES' : 'NO',
    ].map((cell) => {
      const safe = sanitizeSpreadsheetCell(cell);
      return `"${safe.replace(/"/g, '""')}"`;
    });
    lines.push(row.join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}
