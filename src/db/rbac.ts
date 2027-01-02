import { pool } from './index.ts';
import { writeAuditLog, type AuthUserContext } from './users.ts';
import { DomainHttpError } from './operations.ts';
import { maskEmail } from '../lib/privacy.ts';

const PRIVILEGED_PERMISSION_CODES = new Set([
  'users:manage',
  'closing:reopen',
  'backup:manage',
  'daily:reopen',
]);

export async function listCompanyUsersAndRoles(actor: AuthUserContext) {
  const res = await pool.query(
    `SELECT
       u.id,
       u.email,
       u.name,
       u.is_active,
       u.email_verified,
       u.created_at AS registered_at,
       u.updated_at AS last_seen_at,
       CASE WHEN u.firebase_uid IS NOT NULL THEN 'google_or_email_code' ELSE 'email_password' END AS sign_in_method,
       r.code AS role_code,
       r.name_en AS role_name_en,
       r.name_ar AS role_name_ar,
       ur.driver_id
     FROM user_roles ur
     JOIN users u ON u.id = ur.user_id
     JOIN roles r ON r.id = ur.role_id
     WHERE ur.company_id = $1
     ORDER BY u.created_at DESC`,
    [actor.companyId],
  );
  return res.rows.map((r) => ({ ...r, email: maskEmail(String(r.email ?? '')) }));
}

export async function assignUserRole(
  actor: AuthUserContext,
  params: {
    targetUserId: string;
    roleCode: string;
    driverId?: string | null;
    reason: string;
  },
  meta: { ipAddress?: string; requestId?: string },
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Load current role of target user inside actor's company
    const currentRes = await client.query(
      `SELECT ur.id, r.code AS role_code, ur.driver_id, u.email
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id AND ur.company_id = $2
       LEFT JOIN roles r ON r.id = ur.role_id
       WHERE u.id = $1
       FOR UPDATE OF u`,
      [params.targetUserId, actor.companyId],
    );
    const current = currentRes.rows[0];
    if (!current) {
      throw new DomainHttpError(404, 'USER_NOT_FOUND', 'Target user does not exist.', 'المستخدم المستهدف غير موجود.');
    }

    const currentRoleCode = current.role_code ? String(current.role_code) : null;

    // Owner Protection Rule 1: Only Owner can assign the Owner role
    if (params.roleCode === 'owner' && actor.roleCode !== 'owner') {
      await writeAuditLog({
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta.ipAddress,
        action: 'authz.denied',
        entityType: 'user_roles',
        entityId: params.targetUserId,
        beforeState: { roleCode: currentRoleCode },
        afterState: { attemptedRoleCode: params.roleCode },
        reason: 'Non-owner attempted to assign owner role',
        requestId: meta.requestId,
      });
      throw new DomainHttpError(
        403,
        'OWNER_PROTECTION_VIOLATION',
        'Forbidden: only an Owner can assign the Owner role.',
        'ممنوع: المالك فقط يمكنه منح صلاحية المالك.',
      );
    }

    // Owner Protection Rule 2: System Administrator / non-Owner cannot replace or demote an Owner
    if (currentRoleCode === 'owner' && actor.roleCode !== 'owner') {
      await writeAuditLog({
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta.ipAddress,
        action: 'authz.denied',
        entityType: 'user_roles',
        entityId: params.targetUserId,
        beforeState: { roleCode: 'owner' },
        afterState: { attemptedRoleCode: params.roleCode },
        reason: 'Non-owner attempted to demote or replace an Owner account',
        requestId: meta.requestId,
      });
      throw new DomainHttpError(
        403,
        'OWNER_PROTECTION_VIOLATION',
        'Forbidden: System Administrator cannot replace, demote, or modify an Owner.',
        'ممنوع: لا يمكن لمدير النظام استبدال أو خفض صلاحية حساب المالك.',
      );
    }

    // Owner Protection Rule 3: Prevent removing the last active Owner in the company
    if (currentRoleCode === 'owner' && params.roleCode !== 'owner') {
      const ownersRes = await client.query(
        `SELECT count(*)::int AS cnt
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
         JOIN users u ON u.id = ur.user_id
         WHERE ur.company_id = $1 AND r.code = 'owner' AND u.is_active = true`,
        [actor.companyId],
      );
      if (Number(ownersRes.rows[0]?.cnt ?? 0) <= 1) {
        throw new DomainHttpError(
          409,
          'LAST_OWNER_PROTECTED',
          'Cannot demote the last active Owner of the company.',
          'لا يمكن خفض صلاحية آخر مالك نشط للشركة.',
        );
      }
    }

    const roleRes = await client.query(`SELECT id, code FROM roles WHERE code = $1`, [params.roleCode]);
    if (!roleRes.rows[0]) {
      throw new DomainHttpError(400, 'INVALID_ROLE', 'Requested role does not exist.', 'الدور المطلوب غير موجود.');
    }

    if (params.driverId) {
      const drvRes = await client.query(
        `SELECT id FROM drivers WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL`,
        [params.driverId, actor.companyId],
      );
      if (drvRes.rows.length === 0) {
        throw new DomainHttpError(404, 'DRIVER_NOT_FOUND', 'Driver does not belong to this company.', 'المندوب غير تابع لهذه الشركة.');
      }
    }

    await client.query(`DELETE FROM user_roles WHERE user_id = $1 AND company_id = $2`, [
      params.targetUserId,
      actor.companyId,
    ]);
    await client.query(
      `INSERT INTO user_roles (user_id, role_id, company_id, driver_id, assigned_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [params.targetUserId, roleRes.rows[0].id, actor.companyId, params.driverId ?? null, actor.id],
    );

    // Revoke existing sessions for target user when role changes
    await client.query(
      `UPDATE sessions SET revoked_at = now(), updated_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
      [params.targetUserId],
    );

    await writeAuditLog(
      {
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta.ipAddress,
        action: 'rbac.role_assigned',
        entityType: 'user_roles',
        entityId: params.targetUserId,
        beforeState: { roleCode: currentRoleCode, driverId: current.driver_id ?? null },
        afterState: { roleCode: params.roleCode, driverId: params.driverId ?? null },
        reason: params.reason,
        requestId: meta.requestId,
      },
      client,
    );

    await client.query('COMMIT');
    return { userId: params.targetUserId, roleCode: params.roleCode, driverId: params.driverId ?? null };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function updateRolePermissions(
  actor: AuthUserContext,
  params: {
    roleCode: string;
    permissionCodes: string[];
    reason: string;
  },
  meta: { ipAddress?: string; requestId?: string },
) {
  if (params.roleCode === 'owner' && actor.roleCode !== 'owner') {
    await writeAuditLog({
      companyId: actor.companyId,
      actorId: actor.id,
      actorRole: actor.roleCode,
      ipAddress: meta.ipAddress,
      action: 'authz.denied',
      entityType: 'role_permissions',
      entityId: params.roleCode,
      afterState: { attemptedPermissions: params.permissionCodes },
      reason: 'Non-owner attempted to alter Owner role permissions',
      requestId: meta.requestId,
    });
    throw new DomainHttpError(
      403,
      'OWNER_PROTECTION_VIOLATION',
      'Forbidden: only an Owner can modify Owner role permissions.',
      'ممنوع: المالك فقط يمكنه تعديل صلاحيات دور المالك.',
    );
  }

  if (actor.roleCode !== 'owner') {
    const forbiddenGrants = params.permissionCodes.filter((c) => PRIVILEGED_PERMISSION_CODES.has(c));
    if (forbiddenGrants.length > 0 || params.roleCode === 'system_admin') {
      await writeAuditLog({
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta.ipAddress,
        action: 'authz.denied',
        entityType: 'role_permissions',
        entityId: params.roleCode,
        afterState: { attemptedPermissions: params.permissionCodes },
        reason: 'Non-owner attempted privileged permission escalation',
        requestId: meta.requestId,
      });
      throw new DomainHttpError(
        403,
        'PRIVILEGE_ESCALATION_BLOCKED',
        'Forbidden: only an Owner can modify privileged administrative or closing permissions.',
        'ممنوع: المالك فقط يمكنه تعديل الصلاحيات الحساسة.',
      );
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const roleRes = await client.query(`SELECT id, code FROM roles WHERE code = $1 FOR UPDATE`, [params.roleCode]);
    const role = roleRes.rows[0];
    if (!role) {
      throw new DomainHttpError(404, 'ROLE_NOT_FOUND', 'Role not found.', 'الدور غير موجود.');
    }

    const beforeRes = await client.query(
      `SELECT p.code
       FROM role_permissions rp
       JOIN permissions p ON p.id = rp.permission_id
       WHERE rp.role_id = $1
       ORDER BY p.code ASC`,
      [role.id],
    );
    const beforeCodes = beforeRes.rows.map((r) => String(r.code));

    const permsRes = await client.query(
      `SELECT id, code FROM permissions WHERE code = ANY($1::text[])`,
      [params.permissionCodes],
    );
    if (permsRes.rows.length !== new Set(params.permissionCodes).size) {
      throw new DomainHttpError(400, 'INVALID_PERMISSION', 'One or more permission codes are invalid.', 'رمز صلاحية غير صالح.');
    }

    await client.query(`DELETE FROM role_permissions WHERE role_id = $1`, [role.id]);
    for (const p of permsRes.rows) {
      await client.query(`INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2)`, [role.id, p.id]);
    }

    await writeAuditLog(
      {
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta.ipAddress,
        action: 'rbac.permission_changed',
        entityType: 'role_permissions',
        entityId: params.roleCode,
        beforeState: { permissions: beforeCodes },
        afterState: { permissions: [...params.permissionCodes].sort() },
        reason: params.reason,
        requestId: meta.requestId,
      },
      client,
    );

    await client.query('COMMIT');
    return { roleCode: params.roleCode, permissions: [...params.permissionCodes].sort() };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function revokeAllUserSessions(
  actor: AuthUserContext,
  targetUserId: string,
  reason: string,
  meta: { ipAddress?: string; requestId?: string },
) {
  const roleRes = await pool.query(
    `SELECT r.code AS role_code
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = $1 AND ur.company_id = $2
     LIMIT 1`,
    [targetUserId, actor.companyId],
  );
  if (roleRes.rows.length === 0) {
    throw new DomainHttpError(404, 'USER_NOT_FOUND', 'User not found in company.', 'المستخدم غير موجود في الشركة.');
  }

  const targetRole = String(roleRes.rows[0].role_code);
  if (targetRole === 'owner' && actor.roleCode !== 'owner') {
    await writeAuditLog({
      companyId: actor.companyId,
      actorId: actor.id,
      actorRole: actor.roleCode,
      ipAddress: meta.ipAddress,
      action: 'authz.denied',
      entityType: 'sessions',
      entityId: targetUserId,
      reason: 'Non-owner attempted to revoke an Owner session',
      requestId: meta.requestId,
    });
    throw new DomainHttpError(
      403,
      'OWNER_PROTECTION_VIOLATION',
      'Forbidden: cannot revoke Owner sessions.',
      'ممنوع: لا يمكن إلغاء جلسات المالك.',
    );
  }

  const revokedRes = await pool.query(
    `UPDATE sessions
     SET revoked_at = now(), updated_at = now()
     WHERE user_id = $1 AND revoked_at IS NULL
     RETURNING id`,
    [targetUserId],
  );

  await writeAuditLog({
    companyId: actor.companyId,
    actorId: actor.id,
    actorRole: actor.roleCode,
    ipAddress: meta.ipAddress,
    action: 'auth.session_revoked',
    entityType: 'users',
    entityId: targetUserId,
    afterState: { revokedCount: revokedRes.rows.length },
    reason,
    requestId: meta.requestId,
  });

  return { targetUserId, revokedCount: revokedRes.rows.length };
}
