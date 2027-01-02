import type { NextFunction, Request, Response } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  getOrCreateFirebaseUser,
  getUserBySessionToken,
  writeAuditLog,
  type AuthUserContext,
} from '../db/users.ts';
import { parseCookieValue } from './security.ts';

export const SESSION_COOKIE_NAME = 'itejahat_session';

export interface AuthRequest extends Request {
  authUser?: AuthUserContext;
  sessionToken?: string;
  requestId?: string;
}

function isStarterTierIamUnavailableError(err: unknown): boolean {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (
    code === 'auth/id-token-revoked' ||
    code === 'auth/id-token-expired' ||
    code === 'auth/argument-error' ||
    msg.includes('auth/id-token-revoked')
  ) {
    return false;
  }
  return (
    code === 'auth/insufficient-permission' ||
    /PERMISSION_DENIED|Could not load the default credentials|Unable to detect a Project Id|Metadata server|insufficient/i.test(msg)
  );
}

export async function verifyFirebaseBearerToken(idToken: string): Promise<AuthUserContext | null> {
  try {
    let decoded;
    try {
      // checkRevoked = true enforces Firebase revocation status when Admin IAM is available
      decoded = await adminAuth.verifyIdToken(idToken, true);
    } catch (err) {
      if (!isStarterTierIamUnavailableError(err)) {
        throw err;
      }
      // On Google-hosted Starter Tier projects without Firebase Auth IAM, verify RS256 signature & claims directly
      decoded = await adminAuth.verifyIdToken(idToken);
    }
    if (!decoded.email || decoded.email_verified === false) return null;
    return await getOrCreateFirebaseUser({
      uid: decoded.uid,
      email: decoded.email,
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
      picture: typeof decoded.picture === 'string' ? decoded.picture : undefined,
      provider: decoded.firebase?.sign_in_provider,
      phone: typeof decoded.phone_number === 'string' ? decoded.phone_number : undefined,
    });
  } catch {
    // Never log raw Firebase ID tokens or detailed credential traces
    console.warn('Firebase ID token verification rejected.');
    return null;
  }
}

export async function resolveAuthUser(req: AuthRequest): Promise<AuthUserContext | null> {
  // Primary: server-side opaque session token stored hashed in PostgreSQL
  const cookieToken = parseCookieValue(req.headers.cookie, SESSION_COOKIE_NAME);
  if (cookieToken) {
    req.sessionToken = cookieToken;
    const sessionUser = await getUserBySessionToken(cookieToken);
    if (sessionUser) {
      return sessionUser;
    }
  }

  // Fallback for initial Firebase token exchange or explicit Bearer token API clients
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const idToken = authHeader.slice('Bearer '.length).trim();
    if (idToken) {
      return await verifyFirebaseBearerToken(idToken);
    }
  }

  return null;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const user = await resolveAuthUser(req);
    if (!user) {
      res.status(401).json({
        error: 'Unauthorized: valid server session required.',
        errorAr: 'غير مصرح: يرجى تسجيل الدخول أولاً.',
      });
      return;
    }
    req.authUser = user;
    next();
  } catch {
    console.error('Authentication middleware failure');
    res.status(500).json({ error: 'Authentication verification failed.' });
  }
};

export const requirePermission = (permissionCode: string) => {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (user.roleCode === 'owner' || user.permissions.includes(permissionCode)) {
      next();
      return;
    }

    await writeAuditLog({
      companyId: user.companyId,
      actorId: user.id,
      actorRole: user.roleCode,
      ipAddress: req.ip,
      action: 'authz.denied',
      entityType: 'permissions',
      entityId: permissionCode,
      afterState: { method: req.method, path: req.originalUrl, roleCode: user.roleCode },
      reason: `Role "${user.roleCode}" attempted action requiring "${permissionCode}"`,
      requestId: req.requestId,
    });

    res.status(403).json({
      error: `Forbidden: role "${user.roleCode}" lacks permission "${permissionCode}".`,
      errorAr: `صلاحية غير كافية: دور "${user.roleNameAr}" لا يملك صلاحية "${permissionCode}".`,
    });
  };
};
