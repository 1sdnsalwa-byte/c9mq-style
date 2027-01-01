import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { pool } from './index.ts';
import { DomainHttpError } from './operations.ts';
import { writeAuditLog, type AuthUserContext } from './users.ts';
import {
  buildOtpAuthUri,
  decryptMfaSecret,
  encryptMfaSecret,
  generateBackupCodes,
  generateTotpSecret,
  hashBackupCode,
  normalizeBackupCode,
  verifyTotpCode,
} from '../lib/totp.ts';
import { BRAND_CONFIG } from '../config/brand.ts';

const MFA_SETTING_KEY = 'owner_totp_config';
const SETUP_TTL_MS = 10 * 60 * 1000;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

interface StoredMfaRecord {
  userId: string;
  encryptedSecret: string;
  backupCodeHashes: string[];
  configuredAt: string;
  updatedAt: string;
}

type StoredMfaMap = Record<string, StoredMfaRecord>;

function hashChallengeToken(token: string): string {
  return crypto.createHash('sha256').update(`app-mfa-challenge:${token}`).digest('hex');
}

async function readMfaMap(
  companyId: string,
  client: { query: typeof pool.query } = pool,
): Promise<StoredMfaMap> {
  const res = await client.query<{ setting_value: unknown }>(
    `SELECT setting_value FROM system_settings WHERE company_id = $1 AND setting_key = $2 LIMIT 1`,
    [companyId, MFA_SETTING_KEY],
  );
  const val = res.rows[0]?.setting_value;
  if (!val || typeof val !== 'object' || Array.isArray(val)) return {};
  return val as StoredMfaMap;
}

async function writeMfaMap(
  companyId: string,
  actorId: string,
  map: StoredMfaMap,
  client: { query: typeof pool.query } = pool,
): Promise<void> {
  const existing = await client.query<{ id: string }>(
    `SELECT id FROM system_settings WHERE company_id = $1 AND setting_key = $2 LIMIT 1`,
    [companyId, MFA_SETTING_KEY],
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
      [companyId, MFA_SETTING_KEY, JSON.stringify(map), actorId],
    );
  }
}

export async function isUserMfaEnabled(companyId: string, userId: string): Promise<boolean> {
  const res = await pool.query<{ mfa_enabled: boolean }>(
    `SELECT mfa_enabled FROM users WHERE id = $1 LIMIT 1`,
    [userId],
  );
  if (!res.rows[0]?.mfa_enabled) return false;
  const map = await readMfaMap(companyId);
  return Boolean(map[userId]?.encryptedSecret);
}

export async function getOwnerMfaStatus(actor: AuthUserContext) {
  const map = await readMfaMap(actor.companyId);
  const record = map[actor.id];
  const userRes = await pool.query<{ mfa_enabled: boolean }>(
    `SELECT mfa_enabled FROM users WHERE id = $1 LIMIT 1`,
    [actor.id],
  );
  const enabled = Boolean(userRes.rows[0]?.mfa_enabled && record?.encryptedSecret);
  return {
    enabled,
    configuredAt: enabled ? record?.configuredAt ?? null : null,
    backupCodesRemaining: enabled ? record?.backupCodeHashes?.length ?? 0 : 0,
  };
}

export async function startOwnerMfaSetup(actor: AuthUserContext) {
  if (actor.roleCode !== 'owner') {
    throw new DomainHttpError(403, 'OWNER_ONLY', 'Owner role required.', 'هذا الإجراء للمالك فقط.');
  }
  const secret = generateTotpSecret(20);
  const otpauthUri = buildOtpAuthUri({ secret, email: actor.email, issuer: BRAND_CONFIG.nameEn });
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 1 });
  const setupToken = crypto.randomBytes(24).toString('hex');
  const identifier = `mfa_setup:${hashChallengeToken(setupToken)}`;
  const expiresAt = new Date(Date.now() + SETUP_TTL_MS);

  // Clean up any previous pending setup for this owner
  await pool.query(`DELETE FROM verifications WHERE identifier LIKE 'mfa_setup:%' AND expires_at < now()`);
  await pool.query(
    `INSERT INTO verifications (identifier, value, expires_at) VALUES ($1, $2, $3)`,
    [
      identifier,
      JSON.stringify({
        userId: actor.id,
        companyId: actor.companyId,
        encryptedSecret: encryptMfaSecret(secret),
      }),
      expiresAt,
    ],
  );

  return {
    setupToken,
    secret,
    otpauthUri,
    qrDataUrl,
    expiresInSeconds: Math.floor(SETUP_TTL_MS / 1000),
  };
}

export async function confirmAndEnableOwnerMfa(
  actor: AuthUserContext,
  setupToken: string,
  code: string,
  meta: { ipAddress?: string; requestId?: string },
) {
  if (actor.roleCode !== 'owner') {
    throw new DomainHttpError(403, 'OWNER_ONLY', 'Owner role required.', 'هذا الإجراء للمالك فقط.');
  }
  const identifier = `mfa_setup:${hashChallengeToken(setupToken)}`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const rowRes = await client.query<{ id: string; value: string; expires_at: Date }>(
      `SELECT id, value, expires_at FROM verifications WHERE identifier = $1 LIMIT 1 FOR UPDATE`,
      [identifier],
    );
    const row = rowRes.rows[0];
    if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
      throw new DomainHttpError(
        400,
        'MFA_SETUP_EXPIRED',
        'Setup session expired. Please generate a new QR code.',
        'انتهت صلاحية جلسة الإعداد. يرجى إنشاء رمز QR جديد.',
      );
    }

    const payload = JSON.parse(row.value) as { userId: string; companyId: string; encryptedSecret: string };
    if (payload.userId !== actor.id || payload.companyId !== actor.companyId) {
      throw new DomainHttpError(403, 'FORBIDDEN', 'Setup token does not belong to this account.', 'رمز الإعداد غير صالح.');
    }

    const secret = decryptMfaSecret(payload.encryptedSecret);
    if (!verifyTotpCode(secret, code)) {
      throw new DomainHttpError(
        400,
        'INVALID_MFA_CODE',
        'Invalid 6-digit verification code. Check your authenticator app time and retry.',
        'رمز التحقق غير صحيح. تأكد من التطبيق والوقت ثم أعد المحاولة.',
      );
    }

    const backupCodes = generateBackupCodes(8);
    const nowIso = new Date().toISOString();
    const map = await readMfaMap(actor.companyId, client);
    map[actor.id] = {
      userId: actor.id,
      encryptedSecret: payload.encryptedSecret,
      backupCodeHashes: backupCodes.map(hashBackupCode),
      configuredAt: nowIso,
      updatedAt: nowIso,
    };
    await writeMfaMap(actor.companyId, actor.id, map, client);
    await client.query(`UPDATE users SET mfa_enabled = TRUE, updated_at = now() WHERE id = $1`, [actor.id]);
    await client.query(`DELETE FROM verifications WHERE id = $1`, [row.id]);

    await writeAuditLog(
      {
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta.ipAddress,
        action: 'mfa.enabled',
        entityType: 'users',
        entityId: actor.id,
        afterState: { mfaEnabled: true, backupCodesCount: backupCodes.length },
        reason: 'Owner enabled TOTP two-step verification',
        requestId: meta.requestId,
      },
      client,
    );

    await client.query('COMMIT');
    return {
      enabled: true,
      configuredAt: nowIso,
      backupCodes,
      backupCodesRemaining: backupCodes.length,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function verifyCodeForStoredMfa(
  companyId: string,
  userId: string,
  rawCode: string,
  client: { query: typeof pool.query } = pool,
): Promise<{ ok: boolean; usedBackupCode: boolean; remainingBackups: number }> {
  const map = await readMfaMap(companyId, client);
  const record = map[userId];
  if (!record?.encryptedSecret) {
    return { ok: false, usedBackupCode: false, remainingBackups: 0 };
  }

  const secret = decryptMfaSecret(record.encryptedSecret);
  if (verifyTotpCode(secret, rawCode)) {
    return { ok: true, usedBackupCode: false, remainingBackups: record.backupCodeHashes.length };
  }

  // Fallback: single-use backup recovery code
  const normalized = normalizeBackupCode(rawCode);
  if (normalized.length === 8) {
    const targetHash = hashBackupCode(rawCode);
    const idx = record.backupCodeHashes.findIndex((stored) => {
      const a = Buffer.from(stored, 'hex');
      const b = Buffer.from(targetHash, 'hex');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    });
    if (idx !== -1) {
      const remaining = record.backupCodeHashes.filter((_, i) => i !== idx);
      map[userId] = {
        ...record,
        backupCodeHashes: remaining,
        updatedAt: new Date().toISOString(),
      };
      await writeMfaMap(companyId, userId, map, client);
      return { ok: true, usedBackupCode: true, remainingBackups: remaining.length };
    }
  }

  return { ok: false, usedBackupCode: false, remainingBackups: record.backupCodeHashes.length };
}

export async function createMfaChallenge(
  userId: string,
  companyId: string,
  provider: 'firebase' | 'credentials',
): Promise<{ challengeToken: string; expiresInSeconds: number }> {
  const challengeToken = crypto.randomBytes(24).toString('hex');
  const identifier = `mfa_challenge:${hashChallengeToken(challengeToken)}`;
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);

  await pool.query(`DELETE FROM verifications WHERE identifier LIKE 'mfa_challenge:%' AND expires_at < now()`);
  await pool.query(
    `INSERT INTO verifications (identifier, value, expires_at) VALUES ($1, $2, $3)`,
    [
      identifier,
      JSON.stringify({ userId, companyId, provider, createdAt: new Date().toISOString() }),
      expiresAt,
    ],
  );

  return { challengeToken, expiresInSeconds: Math.floor(CHALLENGE_TTL_MS / 1000) };
}

export async function consumeAndVerifyMfaChallenge(
  challengeToken: string,
  code: string,
  meta: { ipAddress?: string; requestId?: string },
): Promise<{ userId: string; companyId: string; provider: 'firebase' | 'credentials'; usedBackupCode: boolean }> {
  const identifier = `mfa_challenge:${hashChallengeToken(challengeToken)}`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const rowRes = await client.query<{ id: string; value: string; expires_at: Date }>(
      `SELECT id, value, expires_at FROM verifications WHERE identifier = $1 LIMIT 1 FOR UPDATE`,
      [identifier],
    );
    const row = rowRes.rows[0];
    if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
      throw new DomainHttpError(
        401,
        'MFA_CHALLENGE_EXPIRED',
        'Verification step expired. Please sign in again.',
        'انتهت صلاحية جلسة التحقق. يرجى تسجيل الدخول مرة أخرى.',
      );
    }

    const payload = JSON.parse(row.value) as {
      userId: string;
      companyId: string;
      provider: 'firebase' | 'credentials';
    };

    const verification = await verifyCodeForStoredMfa(payload.companyId, payload.userId, code, client);
    if (!verification.ok) {
      await writeAuditLog(
        {
          companyId: payload.companyId,
          actorId: payload.userId,
          actorRole: 'owner',
          ipAddress: meta.ipAddress,
          action: 'mfa.verify_failed',
          entityType: 'users',
          entityId: payload.userId,
          reason: 'Invalid TOTP or backup code during login',
          requestId: meta.requestId,
        },
        client,
      );
      await client.query('COMMIT');
      throw new DomainHttpError(
        401,
        'INVALID_MFA_CODE',
        'Invalid verification code.',
        'رمز التحقق غير صحيح.',
      );
    }

    // Consume challenge atomically so it cannot be replayed
    await client.query(`DELETE FROM verifications WHERE id = $1`, [row.id]);
    await writeAuditLog(
      {
        companyId: payload.companyId,
        actorId: payload.userId,
        actorRole: 'owner',
        ipAddress: meta.ipAddress,
        action: verification.usedBackupCode ? 'mfa.backup_code_used' : 'mfa.verified',
        entityType: 'users',
        entityId: payload.userId,
        afterState: { usedBackupCode: verification.usedBackupCode, remainingBackups: verification.remainingBackups },
        reason: 'Two-step verification completed',
        requestId: meta.requestId,
      },
      client,
    );

    await client.query('COMMIT');
    return {
      userId: payload.userId,
      companyId: payload.companyId,
      provider: payload.provider,
      usedBackupCode: verification.usedBackupCode,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function disableOwnerMfa(
  actor: AuthUserContext,
  code: string,
  meta: { ipAddress?: string; requestId?: string },
) {
  if (actor.roleCode !== 'owner') {
    throw new DomainHttpError(403, 'OWNER_ONLY', 'Owner role required.', 'هذا الإجراء للمالك فقط.');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const check = await verifyCodeForStoredMfa(actor.companyId, actor.id, code, client);
    if (!check.ok) {
      throw new DomainHttpError(
        400,
        'INVALID_MFA_CODE',
        'Enter a valid current 6-digit code or backup code to disable two-step verification.',
        'أدخل رمز تحقق صحيح لتعطيل التحقق بخطوتين.',
      );
    }
    const map = await readMfaMap(actor.companyId, client);
    delete map[actor.id];
    await writeMfaMap(actor.companyId, actor.id, map, client);
    await client.query(`UPDATE users SET mfa_enabled = FALSE, updated_at = now() WHERE id = $1`, [actor.id]);

    await writeAuditLog(
      {
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta.ipAddress,
        action: 'mfa.disabled',
        entityType: 'users',
        entityId: actor.id,
        afterState: { mfaEnabled: false },
        reason: 'Owner disabled TOTP two-step verification',
        requestId: meta.requestId,
      },
      client,
    );

    await client.query('COMMIT');
    return { enabled: false };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function regenerateOwnerBackupCodes(
  actor: AuthUserContext,
  code: string,
  meta: { ipAddress?: string; requestId?: string },
) {
  if (actor.roleCode !== 'owner') {
    throw new DomainHttpError(403, 'OWNER_ONLY', 'Owner role required.', 'هذا الإجراء للمالك فقط.');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const map = await readMfaMap(actor.companyId, client);
    const record = map[actor.id];
    if (!record?.encryptedSecret) {
      throw new DomainHttpError(400, 'MFA_NOT_ENABLED', 'Two-step verification is not enabled.', 'التحقق بخطوتين غير مفعل.');
    }
    const secret = decryptMfaSecret(record.encryptedSecret);
    if (!verifyTotpCode(secret, code)) {
      throw new DomainHttpError(400, 'INVALID_MFA_CODE', 'Invalid 6-digit verification code.', 'رمز التحقق غير صحيح.');
    }
    const backupCodes = generateBackupCodes(8);
    map[actor.id] = {
      ...record,
      backupCodeHashes: backupCodes.map(hashBackupCode),
      updatedAt: new Date().toISOString(),
    };
    await writeMfaMap(actor.companyId, actor.id, map, client);
    await writeAuditLog(
      {
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta.ipAddress,
        action: 'mfa.backup_codes_regenerated',
        entityType: 'users',
        entityId: actor.id,
        afterState: { backupCodesCount: backupCodes.length },
        reason: 'Owner regenerated MFA backup recovery codes',
        requestId: meta.requestId,
      },
      client,
    );
    await client.query('COMMIT');
    return { backupCodes, backupCodesRemaining: backupCodes.length };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
