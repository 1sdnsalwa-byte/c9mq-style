import crypto from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db, pool } from './index.ts';
import { accounts, drivers, permissions, rolePermissions, roles, sessions, userRoles, users } from './schema.ts';
import { maskEmail } from '../lib/privacy.ts';

export interface AuthUserContext {
  id: string;
  email: string;
  name: string;
  locale: 'ar' | 'en';
  companyId: string;
  driverId: string | null;
  roleCode: string;
  roleNameEn: string;
  roleNameAr: string;
  permissions: string[];
}

export class AuthLockoutError extends Error {
  public readonly retryAfterSeconds: number;
  constructor(retryAfterSeconds: number) {
    super(`Too many failed login attempts. Account temporarily locked for ${retryAfterSeconds} seconds.`);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours explicit expiration
const DEFAULT_COMPANY_ID = '00000000-0000-4000-8000-000000000001';
const LOCKOUT_WINDOW_MINUTES = 15;
const LOCKOUT_MAX_ATTEMPTS = 5;
const LOCKOUT_DURATION_MINUTES = 15;

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function hashScryptPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyScryptPassword(password: string, storedHash: string): boolean {
  if (!storedHash || storedHash.startsWith('itejahat_v1_salt:')) {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export interface AuditEventInput {
  companyId?: string | null;
  actorId?: string | null;
  actorRole?: string | null;
  ipAddress?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  reason?: string | null;
  requestId?: string | null;
}

export async function writeAuditLog(event: AuditEventInput, queryRunner: { query: typeof pool.query } = pool): Promise<void> {
  try {
    await queryRunner.query(
      `INSERT INTO audit_logs (
         company_id, actor_id, actor_role, ip_address, action, entity_type, entity_id, before_state, after_state, reason, request_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11)`,
      [
        event.companyId ?? DEFAULT_COMPANY_ID,
        event.actorId ?? null,
        event.actorRole ?? null,
        event.ipAddress ?? null,
        event.action,
        event.entityType,
        event.entityId,
        event.beforeState ? JSON.stringify(event.beforeState) : null,
        event.afterState ? JSON.stringify(event.afterState) : null,
        event.reason ?? null,
        event.requestId ?? null,
      ],
    );
  } catch (err) {
    console.error('Failed to write audit log event:', event.action, err instanceof Error ? err.message : 'unknown');
  }
}

export async function getUserAuthContext(userId: string): Promise<AuthUserContext | null> {
  try {
    const userRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const user = userRows[0];
    if (!user || !user.isActive) return null;

    const roleRows = await db
      .select({
        roleId: roles.id,
        roleCode: roles.code,
        roleNameEn: roles.nameEn,
        roleNameAr: roles.nameAr,
        companyId: userRoles.companyId,
        driverId: userRoles.driverId,
      })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(eq(userRoles.userId, user.id))
      .limit(1);

    const assigned = roleRows[0];
    if (!assigned) return null;

    const companyId = assigned.companyId ?? DEFAULT_COMPANY_ID;
    const roleCode = assigned.roleCode;
    const roleNameEn = assigned.roleNameEn;
    const roleNameAr = assigned.roleNameAr;

    const permRows = await db
      .select({ code: permissions.code })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(eq(rolePermissions.roleId, assigned.roleId));
    const permCodes = permRows.map((p) => p.code);

    let driverId = assigned.driverId ?? null;
    if (!driverId && roleCode === 'driver') {
      const driverRows = await db
        .select({ id: drivers.id })
        .from(drivers)
        .where(and(eq(drivers.userId, user.id), eq(drivers.companyId, companyId)))
        .limit(1);
      driverId = driverRows[0]?.id ?? null;
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      locale: user.locale,
      companyId,
      driverId,
      roleCode,
      roleNameEn,
      roleNameAr,
      permissions: permCodes,
    };
  } catch (error) {
    console.error('Database query failed in getUserAuthContext');
    throw new Error('Failed to load user authorization context.', { cause: error });
  }
}

export async function getOrCreateFirebaseUser(params: {
  uid: string;
  email: string;
  name?: string;
  picture?: string;
  provider?: string;
  phone?: string;
}): Promise<AuthUserContext> {
  try {
    const cleanEmail = params.email.trim().toLowerCase();
    const displayName = params.name?.trim() || cleanEmail.split('@')[0];
    const preExisting = await db.select({ id: users.id }).from(users).where(eq(users.email, cleanEmail)).limit(1);

    const upserted = await db
      .insert(users)
      .values({
        firebaseUid: params.uid,
        email: cleanEmail,
        emailVerified: true,
        name: displayName,
        image: params.picture ?? null,
        locale: 'ar',
      })
      .onConflictDoUpdate({
        target: users.email,
        set: {
          firebaseUid: params.uid,
          emailVerified: true,
          name: displayName,
          image: params.picture ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();

    const user = upserted[0];

    // Only provision default role if user has no role yet; role assignment always derives server-side.
    const existingRoles = await db.select().from(userRoles).where(eq(userRoles.userId, user.id)).limit(1);
    if (existingRoles.length === 0) {
      const ownerBootstrap = process.env.OWNER_BOOTSTRAP_EMAIL?.trim().toLowerCase();
      const targetRoleCode = ownerBootstrap && cleanEmail === ownerBootstrap ? 'owner' : 'driver';
      const roleRow = await db.select().from(roles).where(eq(roles.code, targetRoleCode)).limit(1);
      if (roleRow[0]) {
        await db
          .insert(userRoles)
          .values({
            userId: user.id,
            roleId: roleRow[0].id,
            companyId: DEFAULT_COMPANY_ID,
          })
          .onConflictDoNothing();
      }
    }

    const ctx = await getUserAuthContext(user.id);
    if (!ctx) {
      throw new Error('User account is inactive or lacks a valid role.');
    }
    // Registration / sign-in record for management: who, email, method, date.
    await writeAuditLog({
      companyId: ctx.companyId,
      actorId: ctx.id,
      actorRole: ctx.roleCode,
      action: preExisting.length === 0 ? 'auth.registered' : 'auth.sign_in',
      entityType: 'users',
      entityId: ctx.id,
      afterState: {
        name: displayName,
        email: cleanEmail,
        phone: params.phone ?? null,
        provider: params.provider ?? 'firebase',
        emailVerified: true,
        registeredAt: user.createdAt ?? null,
        signedInAt: new Date().toISOString(),
      },
      reason: preExisting.length === 0 ? 'New account registered via verified sign-in' : 'Verified sign-in',
    }).catch(() => undefined);
    return ctx;
  } catch (error) {
    console.error('Database error in getOrCreateFirebaseUser');
    throw new Error('Failed to synchronize authenticated user with PostgreSQL.', { cause: error });
  }
}

export async function createServerSessionForUser(
  user: AuthUserContext,
  provider: 'firebase' | 'credentials',
  meta: { ipAddress?: string; userAgent?: string; requestId?: string },
): Promise<{ sessionToken: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    userId: user.id,
    token: tokenHash,
    expiresAt,
    ipAddress: meta.ipAddress ?? null,
    userAgent: meta.userAgent ?? null,
  });

  await writeAuditLog({
    companyId: user.companyId,
    actorId: user.id,
    actorRole: user.roleCode,
    ipAddress: meta.ipAddress,
    action: 'auth.login',
    entityType: 'users',
    entityId: user.id,
    afterState: { email: maskEmail(user.email), provider, roleCode: user.roleCode },
    reason: `Authenticated via ${provider}`,
    requestId: meta.requestId,
  });

  return { sessionToken: rawToken, expiresAt };
}

async function checkLockoutKeys(keys: string[]): Promise<number> {
  const res = await pool.query(
    `SELECT key, EXTRACT(EPOCH FROM (locked_until - now()))::int AS remaining_secs
     FROM auth_lockouts
     WHERE key = ANY($1::text[])
       AND locked_until IS NOT NULL
       AND locked_until > now()`,
    [keys],
  );
  if (res.rows.length === 0) return 0;
  return Math.max(...res.rows.map((r) => Number(r.remaining_secs ?? 60)));
}

async function recordFailureForKeys(keys: string[]): Promise<boolean> {
  let triggeredLockout = false;
  for (const key of keys) {
    const res = await pool.query(
      `INSERT INTO auth_lockouts (key, failed_count, window_started_at, locked_until, updated_at)
       VALUES ($1, 1, now(), NULL, now())
       ON CONFLICT (key) DO UPDATE SET
         failed_count = CASE
           WHEN auth_lockouts.window_started_at < now() - ($2 * interval '1 minute') THEN 1
           ELSE auth_lockouts.failed_count + 1
         END,
         window_started_at = CASE
           WHEN auth_lockouts.window_started_at < now() - ($2 * interval '1 minute') THEN now()
           ELSE auth_lockouts.window_started_at
         END,
         locked_until = CASE
           WHEN (
             CASE
               WHEN auth_lockouts.window_started_at < now() - ($2 * interval '1 minute') THEN 1
               ELSE auth_lockouts.failed_count + 1
             END
           ) >= $3 THEN now() + ($4 * interval '1 minute')
           ELSE auth_lockouts.locked_until
         END,
         updated_at = now()
       RETURNING failed_count, (locked_until IS NOT NULL AND locked_until > now()) AS is_locked`,
      [key, LOCKOUT_WINDOW_MINUTES, LOCKOUT_MAX_ATTEMPTS, LOCKOUT_DURATION_MINUTES],
    );
    if (res.rows[0]?.is_locked) {
      triggeredLockout = true;
    }
  }
  return triggeredLockout;
}

export async function authenticateCredentials(
  email: string,
  password: string,
  meta: { ipAddress?: string; userAgent?: string; requestId?: string; skipSessionIfMfa?: (user: AuthUserContext) => Promise<boolean> },
): Promise<
  | { user: AuthUserContext; sessionToken: string; expiresAt: Date; mfaRequired?: false }
  | { user: AuthUserContext; sessionToken: null; expiresAt: null; mfaRequired: true }
  | null
> {
  const cleanEmail = email.trim().toLowerCase();
  const ipKey = `ip:${meta.ipAddress || 'unknown'}`;
  const emailKey = `email:${cleanEmail}`;
  const keys = [emailKey, ipKey];

  const maskedEmail = maskEmail(cleanEmail);
  const remaining = await checkLockoutKeys(keys);
  if (remaining > 0) {
    await writeAuditLog({
      companyId: DEFAULT_COMPANY_ID,
      actorRole: 'anonymous',
      ipAddress: meta.ipAddress,
      action: 'auth.login_failed',
      entityType: 'users',
      entityId: maskedEmail,
      afterState: { email: maskedEmail, reason: 'locked_out', retryAfterSeconds: remaining },
      reason: 'Login attempt blocked by temporary lockout',
      requestId: meta.requestId,
    });
    throw new AuthLockoutError(remaining);
  }

  const userRows = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
  const user = userRows[0];

  if (!user || !user.isActive) {
    const locked = await recordFailureForKeys(keys);
    await writeAuditLog({
      companyId: DEFAULT_COMPANY_ID,
      actorRole: 'anonymous',
      ipAddress: meta.ipAddress,
      action: locked ? 'auth.lockout_triggered' : 'auth.login_failed',
      entityType: 'users',
      entityId: maskedEmail,
      afterState: { email: maskedEmail, reason: 'invalid_credentials_or_inactive' },
      reason: 'Failed login attempt',
      requestId: meta.requestId,
    });
    if (locked) {
      throw new AuthLockoutError(LOCKOUT_DURATION_MINUTES * 60);
    }
    return null;
  }

  const accRows = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.userId, user.id), eq(accounts.providerId, 'credentials')))
    .limit(1);
  const acc = accRows[0];

  if (!acc?.passwordHash || !verifyScryptPassword(password, acc.passwordHash)) {
    const locked = await recordFailureForKeys(keys);
    await writeAuditLog({
      companyId: DEFAULT_COMPANY_ID,
      actorId: user.id,
      actorRole: 'anonymous',
      ipAddress: meta.ipAddress,
      action: locked ? 'auth.lockout_triggered' : 'auth.login_failed',
      entityType: 'users',
      entityId: user.id,
      afterState: { email: maskedEmail, reason: 'invalid_or_disabled_password' },
      reason: 'Failed login attempt',
      requestId: meta.requestId,
    });
    if (locked) {
      throw new AuthLockoutError(LOCKOUT_DURATION_MINUTES * 60);
    }
    return null;
  }

  // Clear lockout counters upon successful authentication
  await pool.query(`DELETE FROM auth_lockouts WHERE key = ANY($1::text[])`, [keys]);

  const ctx = await getUserAuthContext(user.id);
  if (!ctx) return null;

  if (meta.skipSessionIfMfa && (await meta.skipSessionIfMfa(ctx))) {
    return { user: ctx, sessionToken: null, expiresAt: null, mfaRequired: true };
  }

  const { sessionToken, expiresAt } = await createServerSessionForUser(ctx, 'credentials', meta);
  return { user: ctx, sessionToken, expiresAt, mfaRequired: false };
}

export async function getUserBySessionToken(rawToken: string): Promise<AuthUserContext | null> {
  try {
    const tokenHash = hashSessionToken(rawToken);
    const now = new Date();
    const rows = await db
      .select({ userId: sessions.userId })
      .from(sessions)
      .where(and(eq(sessions.token, tokenHash), isNull(sessions.revokedAt), gt(sessions.expiresAt, now)))
      .limit(1);

    if (!rows[0]) return null;
    return await getUserAuthContext(rows[0].userId);
  } catch (error) {
    console.error('Database query failed in getUserBySessionToken');
    throw new Error('Failed to verify session.', { cause: error });
  }
}

export async function revokeSessionToken(
  rawToken: string,
  actor?: AuthUserContext | null,
  meta?: { ipAddress?: string; requestId?: string; reason?: string },
): Promise<void> {
  try {
    const tokenHash = hashSessionToken(rawToken);
    const res = await db
      .update(sessions)
      .set({ revokedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(sessions.token, tokenHash), isNull(sessions.revokedAt)))
      .returning({ userId: sessions.userId, id: sessions.id });

    if (res[0]) {
      await writeAuditLog({
        companyId: actor?.companyId ?? DEFAULT_COMPANY_ID,
        actorId: actor?.id ?? res[0].userId,
        actorRole: actor?.roleCode ?? 'authenticated',
        ipAddress: meta?.ipAddress,
        action: meta?.reason === 'revocation' ? 'auth.session_revoked' : 'auth.logout',
        entityType: 'sessions',
        entityId: res[0].id,
        afterState: { revoked: true, userId: res[0].userId },
        reason: meta?.reason ?? 'User logout',
        requestId: meta?.requestId,
      });
    }
  } catch (error) {
    console.error('Database query failed in revokeSessionToken');
    throw new Error('Failed to revoke session.', { cause: error });
  }
}
