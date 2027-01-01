import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { writeAuditLog } from '../db/users.ts';
import { getCachedLiveFirebaseDomains } from '../lib/firebase-domains-sync.ts';

export const CSRF_COOKIE_NAME = 'itejahat_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

export function isProductionRequest(req: Request): boolean {
  const rawProto = req.headers['x-forwarded-proto'];
  const firstProto = (Array.isArray(rawProto) ? rawProto[0] : rawProto)
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();
  return process.env.NODE_ENV === 'production' || req.secure || firstProto === 'https';
}

export interface AppCookieOptions {
  httpOnly: boolean;
  path?: string;
  maxAgeMs?: number;
  expires?: Date;
}

/**
 * Emits cookies compatible with both standalone HTTPS tabs and embedded cross-site iframes
 * (SameSite=None; Secure; Partitioned on HTTPS) while remaining testable over plain local HTTP
 * (SameSite=Lax).
 */
export function setAppCookie(
  req: Request,
  res: Response,
  name: string,
  value: string,
  options: AppCookieOptions,
): void {
  const secure = isProductionRequest(req);
  const parts: string[] = [`${name}=${encodeURIComponent(value)}`];
  if (typeof options.maxAgeMs === 'number') {
    parts.push(`Max-Age=${Math.floor(options.maxAgeMs / 1000)}`);
  }
  parts.push(`Path=${options.path ?? '/'}`);
  if (options.expires) {
    parts.push(`Expires=${options.expires.toUTCString()}`);
  } else if (typeof options.maxAgeMs === 'number') {
    parts.push(`Expires=${new Date(Date.now() + options.maxAgeMs).toUTCString()}`);
  }
  if (options.httpOnly) {
    parts.push('HttpOnly');
  }
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearAppCookie(
  req: Request,
  res: Response,
  name: string,
  options: { httpOnly: boolean; path?: string },
): void {
  setAppCookie(req, res, name, '', {
    httpOnly: options.httpOnly,
    path: options.path ?? '/',
    maxAgeMs: 0,
    expires: new Date(0),
  });
}

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function buildCspPolicy(): string {
  const isProd = process.env.NODE_ENV === 'production';
  const scriptSrc = isProd
    ? `'self' https://apis.google.com https://www.gstatic.com`
    : `'self' 'unsafe-inline' https://apis.google.com https://www.gstatic.com`;
  const connectSrc = isProd
    ? `'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://apis.google.com https://*.firebaseio.com https://*.firebaseapp.com`
    : `'self' ws: wss: https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://apis.google.com https://*.firebaseio.com https://*.firebaseapp.com`;
  return [
    `default-src 'self'`,
    `script-src ${scriptSrc}`,
    `style-src 'self' 'unsafe-inline'`,
    `font-src 'self' data:`,
    `img-src 'self' data: https:`,
    `media-src 'self'`,
    `connect-src ${connectSrc}`,
    `frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://apis.google.com`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'self' https://aistudio.google.com https://*.aistudio.google.com https://*.googleusercontent.com https://*.ai.studio`,
  ].join('; ');
}

export function securityHeaders(req: Request, res: Response, next: NextFunction) {
  res.setHeader('Content-Security-Policy', buildCspPolicy());
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  if (isProductionRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

export function noStoreApiCache(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
}

export function issueCsrfToken(req: Request, res: Response): string {
  const existing = parseCookieValue(req.headers.cookie, CSRF_COOKIE_NAME);
  if (existing && /^[a-f0-9]{64}$/.test(existing)) {
    return existing;
  }
  const token = crypto.randomBytes(32).toString('hex');
  setAppCookie(req, res, CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    path: '/',
    maxAgeMs: 8 * 60 * 60 * 1000,
  });
  return token;
}

function getTrustedHostsAndOrigins(req: Request): { hosts: Set<string>; origins: Set<string> } {
  const hosts = new Set<string>();
  const origins = new Set<string>();

  const fwdHostHeader = req.headers['x-forwarded-host'];
  const rawFwdHost = Array.isArray(fwdHostHeader) ? fwdHostHeader[0] : fwdHostHeader;
  if (typeof rawFwdHost === 'string' && rawFwdHost.trim()) {
    hosts.add(rawFwdHost.split(',')[0].trim());
  }
  if (req.headers.host) {
    hosts.add(req.headers.host.trim());
  }

  const candidateUrls: string[] = [];
  if (process.env.APP_URL) {
    candidateUrls.push(process.env.APP_URL);
    if (process.env.APP_URL.startsWith('https://ais-dev-')) {
      candidateUrls.push(process.env.APP_URL.replace('https://ais-dev-', 'https://ais-pre-'));
    }
  }
  if (process.env.SHARED_APP_URL) {
    candidateUrls.push(process.env.SHARED_APP_URL);
  }
  if (process.env.ALLOWED_ORIGINS) {
    for (const part of process.env.ALLOWED_ORIGINS.split(',')) {
      const trimmed = part.trim();
      if (trimmed) candidateUrls.push(trimmed);
    }
  }

  for (const domain of getCachedLiveFirebaseDomains()) {
    if (domain && domain !== 'localhost' && domain !== '127.0.0.1') {
      hosts.add(domain);
      origins.add(`https://${domain}`);
    }
  }

  for (const raw of candidateUrls) {
    try {
      origins.add(new URL(raw).origin);
    } catch {
      // Ignore malformed origin config entry
    }
  }

  return { hosts, origins };
}

function isAllowedOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsedOrigin = new URL(origin);
    const { hosts, origins } = getTrustedHostsAndOrigins(req);
    if (hosts.has(parsedOrigin.host)) {
      return true;
    }
    if (origins.has(parsedOrigin.origin)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function corsTrustedOrigin(req: Request, res: Response, next: NextFunction) {
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');
  if (origin && isAllowedOrigin(req)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-CSRF-Token, Idempotency-Key',
    );
  }
  if (req.method.toUpperCase() === 'OPTIONS') {
    if (origin && !isAllowedOrigin(req)) {
      res.status(403).json({ error: 'Forbidden: untrusted CORS origin.' });
      return;
    }
    res.status(204).end();
    return;
  }
  next();
}

export async function requireCsrf(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  if (!isAllowedOrigin(req)) {
    await writeAuditLog({
      actorRole: 'anonymous',
      ipAddress: req.ip,
      action: 'authz.denied',
      entityType: 'csrf',
      entityId: req.originalUrl,
      afterState: { reason: 'origin_mismatch' },
      reason: 'Blocked cross-origin mutation attempt',
    });
    res.status(403).json({
      error: 'Forbidden: cross-origin mutation blocked by CSRF policy.',
      errorAr: 'ممنوع: تم رفض الطلب بواسطة حماية CSRF.',
      code: 'CSRF_ORIGIN_MISMATCH',
    });
    return;
  }

  const cookieToken = parseCookieValue(req.headers.cookie, CSRF_COOKIE_NAME);
  const headerVal = req.headers[CSRF_HEADER_NAME];
  const headerToken = typeof headerVal === 'string' ? headerVal.trim() : '';

  if (!cookieToken || !headerToken || cookieToken.length !== headerToken.length) {
    await writeAuditLog({
      actorRole: 'anonymous',
      ipAddress: req.ip,
      action: 'authz.denied',
      entityType: 'csrf',
      entityId: req.originalUrl,
      afterState: { reason: 'missing_or_length_mismatch_csrf_token' },
      reason: 'Missing or invalid CSRF token on mutation request',
    });
    res.status(403).json({
      error: 'Forbidden: missing or invalid CSRF token.',
      errorAr: 'ممنوع: رمز الحماية CSRF مفقود أو غير صالح.',
      code: 'CSRF_VALIDATION_FAILED',
    });
    return;
  }

  const a = Buffer.from(cookieToken, 'utf8');
  const b = Buffer.from(headerToken, 'utf8');
  if (!crypto.timingSafeEqual(a, b)) {
    await writeAuditLog({
      actorRole: 'anonymous',
      ipAddress: req.ip,
      action: 'authz.denied',
      entityType: 'csrf',
      entityId: req.originalUrl,
      afterState: { reason: 'csrf_token_mismatch' },
      reason: 'CSRF token mismatch on mutation request',
    });
    res.status(403).json({
      error: 'Forbidden: CSRF token mismatch.',
      errorAr: 'ممنوع: عدم تطابق رمز الحماية CSRF.',
      code: 'CSRF_VALIDATION_FAILED',
    });
    return;
  }

  next();
}
