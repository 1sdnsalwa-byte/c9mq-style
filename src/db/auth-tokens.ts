import crypto from 'node:crypto';
import { pool } from './index.ts';
import { hashScryptPassword, writeAuditLog, type AuthUserContext } from './users.ts';
import { DomainHttpError } from './operations.ts';
import { maskEmail } from '../lib/privacy.ts';

const DEFAULT_COMPANY_ID = '00000000-0000-4000-8000-000000000001';
const PWD_RESET_PREFIX = 'pwd_reset:';
const TEAM_INVITE_PREFIX = 'team_invite:';
export const PASSWORD_RESET_TTL_MINUTES = 30;
export const TEAM_INVITE_TTL_HOURS = 48;

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function generateRawToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

function validateRawTokenFormat(rawToken: string): boolean {
  return /^[a-f0-9]{64}$/i.test(rawToken.trim());
}

export async function createPasswordResetToken(
  emailInput: string,
  meta: { ipAddress?: string; requestId?: string },
): Promise<{ userFound: boolean; email: string; userName: string; rawToken: string | null; expiresAt: Date | null }> {
  const email = emailInput.trim().toLowerCase();
  const masked = maskEmail(email);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const userRes = await client.query<{ id: string; name: string; is_active: boolean; company_id: string | null }>(
      `SELECT u.id, u.name, u.is_active, ur.company_id
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       WHERE u.email = $1
       LIMIT 1`,
      [email],
    );
    const user = userRes.rows[0];

    if (!user || !user.is_active) {
      await writeAuditLog(
        {
          companyId: DEFAULT_COMPANY_ID,
          actorRole: 'anonymous',
          ipAddress: meta.ipAddress,
          action: 'auth.password_reset_requested',
          entityType: 'verifications',
          entityId: masked,
          afterState: { email: masked, accountMatched: false },
          reason: 'Self-service password reset requested (non-enumerating response)',
          requestId: meta.requestId,
        },
        client,
      );
      await client.query('COMMIT');
      return { userFound: false, email, userName: '', rawToken: null, expiresAt: null };
    }

    const rawToken = generateRawToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000);
    const identifier = `${PWD_RESET_PREFIX}${email}`;

    await client.query(`DELETE FROM verifications WHERE identifier = $1`, [identifier]);
    await client.query(
      `INSERT INTO verifications (identifier, value, expires_at)
       VALUES ($1, $2, $3)`,
      [identifier, tokenHash, expiresAt],
    );

    await writeAuditLog(
      {
        companyId: user.company_id ?? DEFAULT_COMPANY_ID,
        actorId: user.id,
        actorRole: 'anonymous',
        ipAddress: meta.ipAddress,
        action: 'auth.password_reset_requested',
        entityType: 'users',
        entityId: user.id,
        afterState: { email: masked, expiresAt: expiresAt.toISOString(), accountMatched: true },
        reason: 'Issued hashed single-use password reset token',
        requestId: meta.requestId,
      },
      client,
    );

    await client.query('COMMIT');
    return { userFound: true, email, userName: user.name, rawToken, expiresAt };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function consumePasswordResetToken(
  rawToken: string,
  newPassword: string,
  meta: { ipAddress?: string; requestId?: string },
): Promise<{ ok: true }> {
  const cleanToken = rawToken.trim();
  if (!validateRawTokenFormat(cleanToken)) {
    throw new DomainHttpError(
      400,
      'INVALID_RESET_TOKEN',
      'Reset link is invalid or expired.',
      'رابط إعادة التعيين غير صالح أو منتهي الصلاحية.',
    );
  }
  const tokenHash = hashToken(cleanToken);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const vRes = await client.query<{ id: string; identifier: string }>(
      `SELECT id, identifier
       FROM verifications
       WHERE value = $1
         AND identifier LIKE $2
         AND expires_at > now()
       LIMIT 1
       FOR UPDATE`,
      [tokenHash, `${PWD_RESET_PREFIX}%`],
    );
    const verification = vRes.rows[0];
    if (!verification) {
      throw new DomainHttpError(
        400,
        'INVALID_RESET_TOKEN',
        'Reset link is invalid, already used, or expired.',
        'رابط إعادة التعيين غير صالح أو تم استخدامه مسبقاً أو انتهت صلاحيته.',
      );
    }

    const email = verification.identifier.slice(PWD_RESET_PREFIX.length).trim().toLowerCase();

    // Atomic single-use consumption
    await client.query(`DELETE FROM verifications WHERE id = $1`, [verification.id]);

    const userRes = await client.query<{ id: string; is_active: boolean; company_id: string | null }>(
      `SELECT u.id, u.is_active, ur.company_id
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       WHERE u.email = $1
       LIMIT 1`,
      [email],
    );
    const user = userRes.rows[0];
    if (!user || !user.is_active) {
      throw new DomainHttpError(
        400,
        'ACCOUNT_INACTIVE',
        'Account is unavailable or disabled.',
        'الحساب غير متاح أو موقوف.',
      );
    }

    const passwordHash = hashScryptPassword(newPassword);
    await client.query(
      `DELETE FROM accounts WHERE user_id = $1 AND provider_id = 'credentials' AND account_id <> $2`,
      [user.id, email],
    );
    await client.query(
      `INSERT INTO accounts (user_id, provider_id, account_id, password_hash, updated_at)
       VALUES ($1, 'credentials', $2, $3, now())
       ON CONFLICT (provider_id, account_id) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         password_hash = EXCLUDED.password_hash,
         updated_at = now()`,
      [user.id, email, passwordHash],
    );

    // Clear lockouts & revoke ALL existing sessions immediately
    await client.query(`DELETE FROM auth_lockouts WHERE key = $1`, [`email:${email}`]);
    await client.query(
      `UPDATE sessions SET revoked_at = now(), updated_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
      [user.id],
    );

    await writeAuditLog(
      {
        companyId: user.company_id ?? DEFAULT_COMPANY_ID,
        actorId: user.id,
        actorRole: 'self_service',
        ipAddress: meta.ipAddress,
        action: 'auth.password_reset_completed',
        entityType: 'users',
        entityId: user.id,
        afterState: { email: maskEmail(email), sessionsRevoked: true },
        reason: 'Password updated via single-use reset token and active sessions revoked',
        requestId: meta.requestId,
      },
      client,
    );

    await client.query('COMMIT');
    return { ok: true };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function createTeamInvitation(
  actor: AuthUserContext,
  targetUserId: string,
  meta: { ipAddress?: string; requestId?: string },
): Promise<{ userId: string; email: string; name: string; rawToken: string; expiresAt: Date }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const targetRes = await client.query<{ id: string; email: string; name: string; role_code: string }>(
      `SELECT u.id, u.email, u.name, r.code AS role_code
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
        'Owner account cannot receive a managed invite link.',
        'لا يمكن إنشاء رابط دعوة مقيد لحساب المالك.',
      );
    }

    const rawToken = generateRawToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + TEAM_INVITE_TTL_HOURS * 60 * 60 * 1000);
    const identifier = `${TEAM_INVITE_PREFIX}${targetUserId}`;

    await client.query(`DELETE FROM verifications WHERE identifier = $1`, [identifier]);
    await client.query(
      `INSERT INTO verifications (identifier, value, expires_at)
       VALUES ($1, $2, $3)`,
      [identifier, tokenHash, expiresAt],
    );

    await writeAuditLog(
      {
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta.ipAddress,
        action: 'team.invite_created',
        entityType: 'users',
        entityId: targetUserId,
        afterState: { email: maskEmail(target.email), expiresAt: expiresAt.toISOString() },
        reason: 'Owner generated passwordless single-use team invitation link',
        requestId: meta.requestId,
      },
      client,
    );

    await client.query('COMMIT');
    return { userId: target.id, email: target.email, name: target.name, rawToken, expiresAt };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function inspectTeamInvitation(
  rawToken: string,
): Promise<{ valid: boolean; maskedEmail?: string; name?: string; expiresAt?: string }> {
  const cleanToken = rawToken.trim();
  if (!validateRawTokenFormat(cleanToken)) {
    return { valid: false };
  }
  const tokenHash = hashToken(cleanToken);
  const res = await pool.query<{ identifier: string; expires_at: string }>(
    `SELECT identifier, expires_at::text
     FROM verifications
     WHERE value = $1
       AND identifier LIKE $2
       AND expires_at > now()
     LIMIT 1`,
    [tokenHash, `${TEAM_INVITE_PREFIX}%`],
  );
  const row = res.rows[0];
  if (!row) return { valid: false };

  const userId = row.identifier.slice(TEAM_INVITE_PREFIX.length).trim();
  const userRes = await pool.query<{ email: string; name: string }>(
    `SELECT email, name FROM users WHERE id = $1 LIMIT 1`,
    [userId],
  );
  const user = userRes.rows[0];
  if (!user) return { valid: false };

  return {
    valid: true,
    maskedEmail: maskEmail(user.email),
    name: user.name,
    expiresAt: row.expires_at,
  };
}

export async function acceptTeamInvitation(
  rawToken: string,
  chosenPassword: string,
  meta: { ipAddress?: string; requestId?: string },
): Promise<{ ok: true; maskedEmail: string }> {
  const cleanToken = rawToken.trim();
  if (!validateRawTokenFormat(cleanToken)) {
    throw new DomainHttpError(
      400,
      'INVALID_INVITE_TOKEN',
      'Invitation link is invalid or expired.',
      'رابط الدعوة غير صالح أو منتهي الصلاحية.',
    );
  }
  const tokenHash = hashToken(cleanToken);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const vRes = await client.query<{ id: string; identifier: string }>(
      `SELECT id, identifier
       FROM verifications
       WHERE value = $1
         AND identifier LIKE $2
         AND expires_at > now()
       LIMIT 1
       FOR UPDATE`,
      [tokenHash, `${TEAM_INVITE_PREFIX}%`],
    );
    const verification = vRes.rows[0];
    if (!verification) {
      throw new DomainHttpError(
        400,
        'INVALID_INVITE_TOKEN',
        'Invitation link is invalid, already used, or expired.',
        'رابط الدعوة غير صالح أو تم استخدامه مسبقاً أو انتهت صلاحيته.',
      );
    }

    const userId = verification.identifier.slice(TEAM_INVITE_PREFIX.length).trim();
    await client.query(`DELETE FROM verifications WHERE id = $1`, [verification.id]);

    const userRes = await client.query<{ id: string; email: string; company_id: string | null }>(
      `SELECT u.id, u.email, ur.company_id
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       WHERE u.id = $1
       LIMIT 1`,
      [userId],
    );
    const user = userRes.rows[0];
    if (!user) {
      throw new DomainHttpError(404, 'USER_NOT_FOUND', 'Invited account not found.', 'الحساب المدعو غير موجود.');
    }

    const email = user.email.trim().toLowerCase();
    const passwordHash = hashScryptPassword(chosenPassword);

    await client.query(
      `UPDATE users SET is_active = TRUE, email_verified = TRUE, updated_at = now() WHERE id = $1`,
      [user.id],
    );
    await client.query(
      `DELETE FROM accounts WHERE user_id = $1 AND provider_id = 'credentials' AND account_id <> $2`,
      [user.id, email],
    );
    await client.query(
      `INSERT INTO accounts (user_id, provider_id, account_id, password_hash, updated_at)
       VALUES ($1, 'credentials', $2, $3, now())
       ON CONFLICT (provider_id, account_id) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         password_hash = EXCLUDED.password_hash,
         updated_at = now()`,
      [user.id, email, passwordHash],
    );
    await client.query(`DELETE FROM auth_lockouts WHERE key = $1`, [`email:${email}`]);
    await client.query(
      `UPDATE sessions SET revoked_at = now(), updated_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
      [user.id],
    );

    const maskedEmail = maskEmail(email);
    await writeAuditLog(
      {
        companyId: user.company_id ?? DEFAULT_COMPANY_ID,
        actorId: user.id,
        actorRole: 'invited_user',
        ipAddress: meta.ipAddress,
        action: 'team.invite_accepted',
        entityType: 'users',
        entityId: user.id,
        afterState: { email: maskedEmail, activated: true },
        reason: 'Invited team member chose their own password and activated account',
        requestId: meta.requestId,
      },
      client,
    );

    await client.query('COMMIT');
    return { ok: true, maskedEmail };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
