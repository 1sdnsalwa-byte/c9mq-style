import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { z } from 'zod';
import { extractOctoberFromHtml } from '../tools/extract-october.ts';
import { OCTOBER_2026_HISTORICAL_RULE, verifyOctober2026 } from '../packages/accounting/src/index.ts';
import {
  AuthLockoutError,
  authenticateCredentials,
  createServerSessionForUser,
  SESSION_TTL_MS,
  revokeSessionToken,
  writeAuditLog,
  type AuthUserContext,
} from './db/users.ts';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { getLiveFirebaseAuthorizedDomains } from './lib/firebase-domains-sync.ts';
import { maskEmail } from './lib/privacy.ts';
import { createMerchantsRouter } from './routes/merchants.ts';
import { createOwnerMerchantsRouter } from './routes/owner-merchants.ts';
import { createTeamAndPublicRouter } from './routes/team-public.ts';
import { createAuthTokensRouter } from './routes/auth-tokens.ts';
import { createTeamActivityAndMfaRouter } from './routes/team-activity.ts';
import { createMfaChallenge, isUserMfaEnabled } from './db/mfa.ts';
import { consumeRateLimit } from './db/rate-limit.ts';
import { runAccountingReconciliationAudit } from './db/reconciliation.ts';
import { getAccessPolicyForUser, type RepAccessPolicy } from './db/team-access.ts';
import {
  assignUserRole,
  listCompanyUsersAndRoles,
  revokeAllUserSessions,
  updateRolePermissions,
} from './db/rbac.ts';
import {
  DomainHttpError,
  getAuditHistory,
  getDashboardSummary,
  listDailyRecords,
  transitionDailyWorkStatus,
  upsertDailyWorkEntry,
} from './db/operations.ts';
import {
  requireAuth,
  requirePermission,
  resolveAuthUser,
  SESSION_COOKIE_NAME,
  verifyFirebaseBearerToken,
  type AuthRequest,
} from './middleware/auth.ts';
import {
  clearAppCookie,
  corsTrustedOrigin,
  issueCsrfToken,
  noStoreApiCache,
  requireCsrf,
  securityHeaders,
  setAppCookie,
} from './middleware/security.ts';

export interface ArtifactSpec {
  id: string;
  deliverableNumber: number;
  titleEn: string;
  titleAr: string;
  category: 'architecture' | 'database' | 'accounting' | 'migration' | 'tests';
  relativePath: string;
  mimeType: string;
}

const ARTIFACT_CATALOG: readonly ArtifactSpec[] = [
  {
    id: 'adr-001',
    deliverableNumber: 1,
    titleEn: 'Architecture Decision Record (ADR-001)',
    titleAr: 'سجل القرارات المعمارية (ADR-001)',
    category: 'architecture',
    relativePath: 'docs/ADR-001.md',
    mimeType: 'text/markdown; charset=utf-8',
  },
  {
    id: 'auth-arch',
    deliverableNumber: 1,
    titleEn: 'Authentication & Session Architecture (AUTH-ARCHITECTURE)',
    titleAr: 'معمارية المصادقة والجلسات (AUTH-ARCHITECTURE)',
    category: 'architecture',
    relativePath: 'docs/AUTH-ARCHITECTURE.md',
    mimeType: 'text/markdown; charset=utf-8',
  },
  {
    id: 'schema-0001',
    deliverableNumber: 2,
    titleEn: 'PostgreSQL Enterprise Schema & Triggers (0001)',
    titleAr: 'مخطط PostgreSQL المؤسسي والمشغلات (0001)',
    category: 'database',
    relativePath: 'packages/db/migrations/0001_enterprise_schema.sql',
    mimeType: 'application/sql; charset=utf-8',
  },
  {
    id: 'rbac-rules-0002',
    deliverableNumber: 2,
    titleEn: 'RBAC Matrix & Effective-Dated Rules Migration (0002)',
    titleAr: 'مصفوفة الصلاحيات والقواعد المؤرخة (0002)',
    category: 'database',
    relativePath: 'packages/db/migrations/0002_rbac_and_effective_rules.sql',
    mimeType: 'application/sql; charset=utf-8',
  },
  {
    id: 'phase2-guards-0003',
    deliverableNumber: 2,
    titleEn: 'Phase 2 Auth Linkage & Over-Allocation Guard (0003)',
    titleAr: 'ترحيل المرحلة الثانية وقيود الحماية (0003)',
    category: 'database',
    relativePath: 'packages/db/migrations/0003_phase2_auth_and_guards.sql',
    mimeType: 'application/sql; charset=utf-8',
  },
  {
    id: 'security-0004',
    deliverableNumber: 2,
    titleEn: 'Security Stabilization Migration (0004)',
    titleAr: 'ترحيل الاستقرار الأمني (0004)',
    category: 'database',
    relativePath: 'packages/db/migrations/0004_security_stabilization.sql',
    mimeType: 'application/sql; charset=utf-8',
  },
  {
    id: 'drizzle-schema',
    deliverableNumber: 3,
    titleEn: 'Drizzle ORM Schema',
    titleAr: 'تعريف جداول Drizzle ORM',
    category: 'database',
    relativePath: 'packages/db/src/schema.ts',
    mimeType: 'text/typescript; charset=utf-8',
  },
  {
    id: 'drizzle-relations',
    deliverableNumber: 3,
    titleEn: 'Drizzle ORM Relations',
    titleAr: 'علاقات Drizzle ORM',
    category: 'database',
    relativePath: 'packages/db/src/relations.ts',
    mimeType: 'text/typescript; charset=utf-8',
  },
  {
    id: 'accounting-money',
    deliverableNumber: 4,
    titleEn: 'Integer-Fils Arithmetic & CSV Sanitizer',
    titleAr: 'حسابات الفلس الصحيحة وتعقيم CSV/Excel',
    category: 'accounting',
    relativePath: 'packages/accounting/src/money.ts',
    mimeType: 'text/typescript; charset=utf-8',
  },
  {
    id: 'accounting-rules',
    deliverableNumber: 5,
    titleEn: 'Effective-Dated Financial Rules Engine',
    titleAr: 'محرك القواعد المالية المؤرخة بالتاريخ',
    category: 'accounting',
    relativePath: 'packages/accounting/src/rules.ts',
    mimeType: 'text/typescript; charset=utf-8',
  },
  {
    id: 'accounting-orders',
    deliverableNumber: 6,
    titleEn: 'Order Reconciliation Invariants',
    titleAr: 'شروط مطابقة الطلبات',
    category: 'accounting',
    relativePath: 'packages/accounting/src/orders.ts',
    mimeType: 'text/typescript; charset=utf-8',
  },
  {
    id: 'accounting-cod',
    deliverableNumber: 7,
    titleEn: 'COD & Cancel Cash Reconciliation Invariants',
    titleAr: 'شروط عزل ومطابقة COD والنقد الملغي',
    category: 'accounting',
    relativePath: 'packages/accounting/src/cod.ts',
    mimeType: 'text/typescript; charset=utf-8',
  },
  {
    id: 'accounting-debts',
    deliverableNumber: 8,
    titleEn: 'Immutable Debt Transaction Engine',
    titleAr: 'محرك حركات الديون غير القابل للحذف',
    category: 'accounting',
    relativePath: 'packages/accounting/src/debts.ts',
    mimeType: 'text/typescript; charset=utf-8',
  },
  {
    id: 'accounting-closing',
    deliverableNumber: 9,
    titleEn: 'Period Closing & Reopening Guards',
    titleAr: 'ضوابط إقفال وإعادة فتح الفترات المحاسبية',
    category: 'accounting',
    relativePath: 'packages/accounting/src/closing.ts',
    mimeType: 'text/typescript; charset=utf-8',
  },
  {
    id: 'accounting-audit',
    deliverableNumber: 10,
    titleEn: 'Immutable Audit Log Diff Builder',
    titleAr: 'منشئ سجل التدقيق غير القابل للتعديل',
    category: 'accounting',
    relativePath: 'packages/accounting/src/audit.ts',
    mimeType: 'text/typescript; charset=utf-8',
  },
  {
    id: 'october-data',
    deliverableNumber: 11,
    titleEn: 'October 2026 Dataset & 27-Invariant Verifier',
    titleAr: 'بيانات أكتوبر 2026 والتحقق من 27 مؤشراً',
    category: 'migration',
    relativePath: 'packages/accounting/src/october-data.ts',
    mimeType: 'text/typescript; charset=utf-8',
  },
  {
    id: 'extract-october',
    deliverableNumber: 11,
    titleEn: 'October 2026 HTML Extraction Utility',
    titleAr: 'أداة استخراج وترحيل أكتوبر 2026',
    category: 'migration',
    relativePath: 'tools/extract-october.ts',
    mimeType: 'text/typescript; charset=utf-8',
  },
  {
    id: 'seed-october',
    deliverableNumber: 12,
    titleEn: 'October 2026 Historical Seed (All-Calendar-Day Rent)',
    titleAr: 'بذرة أكتوبر 2026 التاريخية (إيجار كل الأيام)',
    category: 'migration',
    relativePath: 'packages/db/seeds/0001_october_2026_historical.sql',
    mimeType: 'application/sql; charset=utf-8',
  },
  {
    id: 'seed-november',
    deliverableNumber: 13,
    titleEn: 'November 2026 Working-Day Rent Verification SQL',
    titleAr: 'تحقق قاعدة نوفمبر 2026 (إيجار أيام العمل فقط)',
    category: 'migration',
    relativePath: 'packages/db/seeds/0002_november_2026_default_rule.sql',
    mimeType: 'application/sql; charset=utf-8',
  },
  {
    id: 'tests-accounting',
    deliverableNumber: 14,
    titleEn: 'Unit & Accounting Invariant Tests (Vitest)',
    titleAr: 'اختبارات الوحدة والشروط المحاسبية (Vitest)',
    category: 'tests',
    relativePath: 'tests/accounting.test.ts',
    mimeType: 'text/typescript; charset=utf-8',
  },
  {
    id: 'tests-db',
    deliverableNumber: 15,
    titleEn: 'Database Integration & Trigger Tests',
    titleAr: 'اختبارات تكامل قاعدة البيانات والمشغلات',
    category: 'tests',
    relativePath: 'tests/db-integration.test.ts',
    mimeType: 'text/typescript; charset=utf-8',
  },
  {
    id: 'erd-doc',
    deliverableNumber: 16,
    titleEn: 'Entity Relationship Diagram (ERD)',
    titleAr: 'مخطط علاقات قاعدة البيانات (ERD)',
    category: 'architecture',
    relativePath: 'docs/ERD.md',
    mimeType: 'text/markdown; charset=utf-8',
  },
  {
    id: 'phase1-readme',
    deliverableNumber: 17,
    titleEn: 'Bilingual Phase 1 README (AR / EN)',
    titleAr: 'دليل المرحلة الأولى ثنائي اللغة (عربي / إنجليزي)',
    category: 'architecture',
    relativePath: 'docs/PHASE1-README.md',
    mimeType: 'text/markdown; charset=utf-8',
  },
];

const UuidSchema = z.string().uuid();
const PeriodSchema = z.enum(['2026-10', '2026-11', 'all']).or(z.string().regex(/^\d{4}-\d{2}$/)).default('all');
const MoneyStringSchema = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/);

const DailyEntrySchema = z
  .object({
    workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    driverId: z.string().uuid().optional(),
    dayType: z.enum(['workday', 'leave', 'sick_leave', 'public_holiday', 'no_assignment']),
    ordersReceived: z.number().int().min(0).max(5000),
    ordersDelivered: z.number().int().min(0).max(5000),
    ordersReturned: z.number().int().min(0).max(5000),
    ordersPending: z.number().int().min(0).max(5000).default(0),
    ordersCancelled: z.number().int().min(0).max(5000).default(0),
    codCollectedAed: MoneyStringSchema.default('0.00'),
    codDepositedAed: MoneyStringSchema.default('0.00'),
    cancelCashAed: MoneyStringSchema.default('0.00'),
    notes: z.string().max(1000).default(''),
  })
  .strict();

const LoginSchema = z
  .object({
    email: z.string().email().max(254),
    password: z.string().min(8).max(256),
  })
  .strict();

const RoleAssignSchema = z
  .object({
    roleCode: z.enum([
      'owner',
      'system_admin',
      'operations_manager',
      'accountant',
      'fleet_manager',
      'supervisor',
      'driver',
      'auditor',
    ]),
    driverId: z.string().uuid().nullable().optional(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

const RolePermissionsSchema = z
  .object({
    permissionCodes: z.array(z.string().min(3).max(80)).max(64),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

const RevokeSessionsSchema = z
  .object({
    reason: z.string().trim().min(3).max(500).default('Administrative session revocation'),
  })
  .strict();

const FORBIDDEN_AUTH_OVERRIDE_KEYS = ['companyId', 'roleCode', 'role', 'userId', 'permissions', 'status', 'ruleId'];

function getIdempotencyKey(req: express.Request): string | undefined {
  const raw = req.headers['idempotency-key'];
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!/^[A-Za-z0-9_.:-]{8,128}$/.test(trimmed)) {
    throw new DomainHttpError(
      400,
      'INVALID_IDEMPOTENCY_KEY',
      'Idempotency-Key header must be 8-128 alphanumeric/dash characters.',
      'صيغة مفتاح منع التكرار غير صالحة.',
    );
  }
  return trimmed;
}

function setSessionCookie(req: express.Request, res: express.Response, sessionToken: string, expiresAt: Date) {
  setAppCookie(req, res, SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    path: '/',
    maxAgeMs: SESSION_TTL_MS,
    expires: expiresAt,
  });
}

async function toPublicUserDto(
  user: AuthUserContext | null,
): Promise<(AuthUserContext & { accessPolicy?: RepAccessPolicy | null }) | null> {
  if (!user) return null;
  let accessPolicy: RepAccessPolicy | null = null;
  try {
    accessPolicy = await getAccessPolicyForUser(user.companyId, user.id, user.roleCode);
  } catch {
    accessPolicy = null;
  }
  return {
    ...user,
    email: maskEmail(user.email),
    accessPolicy,
  };
}

function sendDomainError(res: express.Response, err: unknown, fallbackMessage: string) {
  const requestId = res.getHeader('X-Request-Id');
  const reqIdStr = typeof requestId === 'string' ? requestId : undefined;
  if (err instanceof DomainHttpError) {
    res.status(err.statusCode).json({ error: err.message, errorAr: err.messageAr, code: err.code, requestId: reqIdStr });
    return;
  }
  if (err instanceof AuthLockoutError) {
    res.setHeader('Retry-After', String(err.retryAfterSeconds));
    res.status(429).json({
      error: err.message,
      errorAr: `تم حظر تسجيل الدخول مؤقتاً بسبب تكرار المحاولات الفاشلة (${err.retryAfterSeconds} ثانية).`,
      code: 'AUTH_LOCKED_OUT',
      requestId: reqIdStr,
    });
    return;
  }
  console.error(fallbackMessage);
  res.status(500).json({ error: fallbackMessage, requestId: reqIdStr });
}

export function createApiApp(): express.Express {
  const app = express();
  const rootDir = process.cwd();

  void getLiveFirebaseAuthorizedDomains({
    apiKey: firebaseConfig.apiKey,
    authDomain: firebaseConfig.authDomain,
  });

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeaders);

  // Assign per-request correlation ID
  app.use((req: AuthRequest, res, next) => {
    req.requestId = crypto.randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    next();
  });

  // Allow up to 1.5MB strictly for CSV/XLSX merchant import batches; keep 64kb limit elsewhere
  app.use('/api/merchants/import', express.json({ limit: '1536kb' }));
  app.use('/api/owner/merchants/import', express.json({ limit: '1536kb' }));
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/merchants/import')) return next();
    if (req.path.startsWith('/api/owner/merchants/import')) return next();
    return express.json({ limit: '64kb' })(req, res, next);
  });
  app.use(express.urlencoded({ extended: false, limit: '32kb' }));

  // Handle oversized/malformed JSON cleanly without leaking stack traces
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    const e = err as { type?: string; status?: number };
    if (e?.type === 'entity.too.large' || e?.status === 413) {
      res.status(413).json({ error: 'Payload too large.', errorAr: 'حجم البيانات يتجاوز الحد المسموح.' });
      return;
    }
    if (e?.type === 'entity.parse.failed' || e?.status === 400) {
      res.status(400).json({ error: 'Malformed JSON body.', errorAr: 'صيغة JSON غير صالحة.' });
      return;
    }
    next(err);
  });

  app.get('/favicon.ico', (_req, res) => {
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#111318"/><rect x="1.5" y="1.5" width="29" height="29" rx="6.5" fill="none" stroke="#C8A24A" stroke-width="1.5"/><path d="M8 21l4.5-10h4.2L12.2 21H8zm7.2 0l4.5-10h4.3L19.5 21h-4.3z" fill="#C8A24A"/><path d="M7 23.5h18" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round"/></svg>`,
    );
  });

  // Apply strict trusted-origin CORS and no-store caching to all /api routes
  app.use('/api', corsTrustedOrigin, noStoreApiCache);
  app.use('/api', createMerchantsRouter());
  app.use('/api', createOwnerMerchantsRouter());
  app.use('/api', createTeamAndPublicRouter());
  app.use('/api', createAuthTokensRouter());
  app.use('/api', createTeamActivityAndMfaRouter(setSessionCookie, toPublicUserDto, issueCsrfToken));

  app.get('/api/health', (_req, res) => {
    const verification = verifyOctober2026(OCTOBER_2026_HISTORICAL_RULE);
    res.json({
      status: 'ok',
      phase: 2,
      verificationPassed: verification.allPassed,
      checksCount: verification.checks.length,
    });
  });

  // CSRF initialization endpoint (sets strict cookie and returns token)
  app.get('/api/auth/csrf', (req, res) => {
    const csrfToken = issueCsrfToken(req, res);
    res.json({ csrfToken });
  });

  // ============================================================================
  // Authentication Endpoints (Firebase Identity Provider + PostgreSQL Sessions)
  // ============================================================================

  app.get('/api/auth/me', async (req: AuthRequest, res) => {
    try {
      const csrfToken = issueCsrfToken(req, res);
      const user = await resolveAuthUser(req);
      const firebaseAuthorizedDomains = await getLiveFirebaseAuthorizedDomains({
        apiKey: firebaseConfig.apiKey,
        authDomain: firebaseConfig.authDomain,
      });
      res.json({
        authenticated: Boolean(user),
        user: await toPublicUserDto(user),
        csrfToken,
        firebaseAuthorizedDomains,
      });
    } catch (err) {
      sendDomainError(res, err, 'Failed to resolve authentication state');
    }
  });

  const FIREBASE_RL_WINDOW_SECS = 15 * 60;
  const FIREBASE_RL_MAX = 20;

  app.post('/api/auth/firebase', requireCsrf, async (req: AuthRequest, res) => {
    try {
      const rl = await consumeRateLimit({
        scope: 'firebase-auth:ip',
        key: req.ip || 'unknown',
        windowSeconds: FIREBASE_RL_WINDOW_SECS,
        maxRequests: FIREBASE_RL_MAX,
      });
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSeconds));
        res.status(429).json({
          error: 'Too many authentication attempts. Please try again later.',
          errorAr: 'تم إرسال عدد كبير من محاولات الدخول. يرجى المحاولة لاحقاً.',
          code: 'AUTH_RATE_LIMITED',
          requestId: req.requestId,
        });
        return;
      }
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          error: 'Missing Firebase ID token.',
          errorAr: 'رمز التحقق مفقود.',
          requestId: req.requestId,
        });
        return;
      }
      const idToken = authHeader.slice('Bearer '.length).trim();
      const user = await verifyFirebaseBearerToken(idToken);
      if (!user) {
        await writeAuditLog({
          actorRole: 'anonymous',
          ipAddress: req.ip,
          action: 'auth.login_failed',
          entityType: 'users',
          entityId: 'firebase_token',
          afterState: { provider: 'firebase', reason: 'invalid_or_revoked_token' },
          reason: 'Firebase ID token rejected server-side',
          requestId: req.requestId,
        });
        res.status(401).json({
          error: 'Invalid or revoked Firebase ID token.',
          errorAr: 'رمز دخول Google غير صالح أو ملغى.',
          requestId: req.requestId,
        });
        return;
      }

      if (await isUserMfaEnabled(user.companyId, user.id)) {
        const challenge = await createMfaChallenge(user.id, user.companyId, 'firebase');
        res.json({
          authenticated: false,
          mfaRequired: true,
          challengeToken: challenge.challengeToken,
          expiresInSeconds: challenge.expiresInSeconds,
          csrfToken: issueCsrfToken(req, res),
        });
        return;
      }

      const { sessionToken, expiresAt } = await createServerSessionForUser(user, 'firebase', {
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? undefined,
        requestId: req.requestId,
      });

      setSessionCookie(req, res, sessionToken, expiresAt);
      const csrfToken = issueCsrfToken(req, res);
      res.json({ authenticated: true, user: await toPublicUserDto(user), csrfToken });
    } catch (err) {
      sendDomainError(res, err, 'Firebase authentication failed');
    }
  });

  app.post('/api/auth/login', requireCsrf, async (req: AuthRequest, res) => {
    try {
      const parsed = LoginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid credentials format.',
          errorAr: 'صيغة البريد أو كلمة المرور غير صالحة.',
          requestId: req.requestId,
        });
        return;
      }

      const result = await authenticateCredentials(parsed.data.email, parsed.data.password, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? undefined,
        requestId: req.requestId,
        skipSessionIfMfa: (user) => isUserMfaEnabled(user.companyId, user.id),
      });

      if (!result) {
        res.status(401).json({
          error: 'Invalid email or password.',
          errorAr: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
          requestId: req.requestId,
        });
        return;
      }

      if (result.mfaRequired) {
        const challenge = await createMfaChallenge(result.user.id, result.user.companyId, 'credentials');
        res.json({
          authenticated: false,
          mfaRequired: true,
          challengeToken: challenge.challengeToken,
          expiresInSeconds: challenge.expiresInSeconds,
          csrfToken: issueCsrfToken(req, res),
        });
        return;
      }

      setSessionCookie(req, res, result.sessionToken, result.expiresAt);
      const csrfToken = issueCsrfToken(req, res);
      res.json({ authenticated: true, user: await toPublicUserDto(result.user), csrfToken });
    } catch (err) {
      sendDomainError(res, err, 'Login failed');
    }
  });

  app.post('/api/auth/logout', requireCsrf, async (req: AuthRequest, res) => {
    try {
      const user = await resolveAuthUser(req);
      if (req.sessionToken) {
        await revokeSessionToken(req.sessionToken, user, {
          ipAddress: req.ip,
          requestId: req.requestId,
          reason: 'User logout',
        });
      }
      clearAppCookie(req, res, SESSION_COOKIE_NAME, { httpOnly: true, path: '/' });
      res.json({ ok: true, wasAuthenticated: Boolean(user) });
    } catch (err) {
      sendDomainError(res, err, 'Logout failed');
    }
  });

  // ============================================================================
  // RBAC Administration & Session Revocation Endpoints (Owner-Protected)
  // ============================================================================

  app.get('/api/admin/users', requireAuth, requirePermission('users:manage'), async (req: AuthRequest, res) => {
    try {
      const users = await listCompanyUsersAndRoles(req.authUser!);
      res.json({ users });
    } catch (err) {
      sendDomainError(res, err, 'Failed to list company users');
    }
  });

  app.post(
    '/api/admin/users/:id/role',
    requireCsrf,
    requireAuth,
    requirePermission('users:manage'),
    async (req: AuthRequest, res) => {
      try {
        const targetId = UuidSchema.safeParse(req.params.id);
        if (!targetId.success) {
          res.status(400).json({ error: 'Invalid user ID format.' });
          return;
        }
        const parsed = RoleAssignSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid role assignment payload' });
          return;
        }
        const result = await assignUserRole(
          req.authUser!,
          {
            targetUserId: targetId.data,
            roleCode: parsed.data.roleCode,
            driverId: parsed.data.driverId,
            reason: parsed.data.reason,
          },
          { ipAddress: req.ip, requestId: req.requestId },
        );
        res.json(result);
      } catch (err) {
        sendDomainError(res, err, 'Failed to assign user role');
      }
    },
  );

  app.put(
    '/api/admin/roles/:code/permissions',
    requireCsrf,
    requireAuth,
    requirePermission('users:manage'),
    async (req: AuthRequest, res) => {
      try {
        const parsed = RolePermissionsSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid permissions payload' });
          return;
        }
        const result = await updateRolePermissions(
          req.authUser!,
          {
            roleCode: String(req.params.code),
            permissionCodes: parsed.data.permissionCodes,
            reason: parsed.data.reason,
          },
          { ipAddress: req.ip, requestId: req.requestId },
        );
        res.json(result);
      } catch (err) {
        sendDomainError(res, err, 'Failed to update role permissions');
      }
    },
  );

  app.post(
    '/api/admin/users/:id/revoke-sessions',
    requireCsrf,
    requireAuth,
    requirePermission('users:manage'),
    async (req: AuthRequest, res) => {
      try {
        const targetId = UuidSchema.safeParse(req.params.id);
        if (!targetId.success) {
          res.status(400).json({ error: 'Invalid user ID format.' });
          return;
        }
        const parsed = RevokeSessionsSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid revocation payload.' });
          return;
        }
        const result = await revokeAllUserSessions(req.authUser!, targetId.data, parsed.data.reason, {
          ipAddress: req.ip,
          requestId: req.requestId,
        });
        res.json(result);
      } catch (err) {
        sendDomainError(res, err, 'Failed to revoke user sessions');
      }
    },
  );

  // ============================================================================
  // Phase 2 Operational Vertical Slice Endpoints (Session-Scoped & Transactional)
  // ============================================================================

  // Enforce managed sales rep visibility boundaries on legacy accounting, audit & artifact routes
  async function requireCalculatorAccessForManagedRep(
    req: AuthRequest,
    res: express.Response,
    next: express.NextFunction,
  ) {
    const user = req.authUser;
    if (!user || user.roleCode === 'owner') {
      next();
      return;
    }
    const policy = await getAccessPolicyForUser(user.companyId, user.id, user.roleCode);
    if (policy && !policy.allowedTabs.includes('calculator')) {
      res.status(403).json({
        error: 'Forbidden: accounting and audit data is restricted for this sales representative account.',
        errorAr: 'ممنوع: بيانات الحسابات وسجل التدقيق مقيدة لحساب مندوب المبيعات.',
      });
      return;
    }
    next();
  }

  app.get('/api/dashboard', requireAuth, requirePermission('dashboard:read'), requireCalculatorAccessForManagedRep, async (req: AuthRequest, res) => {
    try {
      const periodParse = PeriodSchema.safeParse(typeof req.query.period === 'string' ? req.query.period : 'all');
      if (!periodParse.success) {
        res.status(400).json({ error: 'Invalid period parameter.' });
        return;
      }
      const summary = await getDashboardSummary(req.authUser!, periodParse.data);
      res.json(summary);
    } catch (err) {
      sendDomainError(res, err, 'Failed to load dashboard');
    }
  });

  app.get('/api/daily-records', requireAuth, requirePermission('daily:read'), requireCalculatorAccessForManagedRep, async (req: AuthRequest, res) => {
    try {
      const periodParse = PeriodSchema.safeParse(typeof req.query.period === 'string' ? req.query.period : 'all');
      if (!periodParse.success) {
        res.status(400).json({ error: 'Invalid period parameter.' });
        return;
      }
      const records = await listDailyRecords(req.authUser!, periodParse.data);
      res.json({ records });
    } catch (err) {
      sendDomainError(res, err, 'Failed to load daily records');
    }
  });

  async function rejectPrivilegeTampering(req: AuthRequest, res: express.Response): Promise<boolean> {
    if (!req.body || typeof req.body !== 'object') return false;
    const found = FORBIDDEN_AUTH_OVERRIDE_KEYS.filter((k) => k in req.body);
    if (found.length === 0) return false;
    await writeAuditLog({
      companyId: req.authUser?.companyId,
      actorId: req.authUser?.id,
      actorRole: req.authUser?.roleCode,
      ipAddress: req.ip,
      action: 'authz.denied',
      entityType: 'daily_work_records',
      entityId: req.params.id ? String(req.params.id) : 'create',
      afterState: { forbiddenKeys: found },
      reason: 'Client attempted to inject authorization or ledger control fields',
      requestId: req.requestId,
    });
    res.status(403).json({
      error: `Forbidden: client cannot supply protected fields (${found.join(', ')}).`,
      errorAr: 'ممنوع: لا يمكن إرسال حقول الصلاحيات أو الشركة من العميل.',
    });
    return true;
  }

  app.post(
    '/api/daily-records',
    requireCsrf,
    requireAuth,
    requirePermission('daily:write_draft'),
    async (req: AuthRequest, res) => {
      try {
        if (await rejectPrivilegeTampering(req, res)) return;
        const parsed = DailyEntrySchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input payload' });
          return;
        }
        const idempotencyKey = getIdempotencyKey(req);
        const result = await upsertDailyWorkEntry(req.authUser!, parsed.data, {
          idempotencyKey,
          endpoint: 'POST /api/daily-records',
          ipAddress: req.ip,
          requestId: req.requestId,
        });
        if (result.replayed) {
          res.setHeader('X-Idempotent-Replay', 'true');
        }
        res.status(result.statusCode).json({ record: result.record, replayed: result.replayed });
      } catch (err) {
        sendDomainError(res, err, 'Failed to create daily record');
      }
    },
  );

  app.put(
    '/api/daily-records/:id',
    requireCsrf,
    requireAuth,
    requirePermission('daily:write_draft'),
    async (req: AuthRequest, res) => {
      try {
        const idParse = UuidSchema.safeParse(req.params.id);
        if (!idParse.success) {
          res.status(400).json({ error: 'Invalid daily record ID format.' });
          return;
        }
        if (await rejectPrivilegeTampering(req, res)) return;
        const parsed = DailyEntrySchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input payload' });
          return;
        }
        const idempotencyKey = getIdempotencyKey(req);
        const result = await upsertDailyWorkEntry(
          req.authUser!,
          { ...parsed.data, id: idParse.data },
          {
            idempotencyKey,
            endpoint: `PUT /api/daily-records/${idParse.data}`,
            ipAddress: req.ip,
            requestId: req.requestId,
          },
        );
        if (result.replayed) {
          res.setHeader('X-Idempotent-Replay', 'true');
        }
        res.status(200).json({ record: result.record, replayed: result.replayed });
      } catch (err) {
        sendDomainError(res, err, 'Failed to update daily record');
      }
    },
  );

  app.post(
    '/api/daily-records/:id/submit',
    requireCsrf,
    requireAuth,
    requirePermission('daily:submit'),
    async (req: AuthRequest, res) => {
      try {
        const idParse = UuidSchema.safeParse(req.params.id);
        if (!idParse.success) {
          res.status(400).json({ error: 'Invalid daily record ID format.' });
          return;
        }
        const idempotencyKey = getIdempotencyKey(req);
        const result = await transitionDailyWorkStatus(req.authUser!, idParse.data, 'submitted', {
          idempotencyKey,
          endpoint: `POST /api/daily-records/${idParse.data}/submit`,
          ipAddress: req.ip,
          requestId: req.requestId,
        });
        if (result.replayed) res.setHeader('X-Idempotent-Replay', 'true');
        res.json({ record: result.record, replayed: result.replayed });
      } catch (err) {
        sendDomainError(res, err, 'Failed to submit daily record');
      }
    },
  );

  app.post(
    '/api/daily-records/:id/approve',
    requireCsrf,
    requireAuth,
    requirePermission('daily:approve'),
    async (req: AuthRequest, res) => {
      try {
        const idParse = UuidSchema.safeParse(req.params.id);
        if (!idParse.success) {
          res.status(400).json({ error: 'Invalid daily record ID format.' });
          return;
        }
        const idempotencyKey = getIdempotencyKey(req);
        const result = await transitionDailyWorkStatus(req.authUser!, idParse.data, 'approved', {
          idempotencyKey,
          endpoint: `POST /api/daily-records/${idParse.data}/approve`,
          ipAddress: req.ip,
          requestId: req.requestId,
        });
        if (result.replayed) res.setHeader('X-Idempotent-Replay', 'true');
        res.json({ record: result.record, replayed: result.replayed });
      } catch (err) {
        sendDomainError(res, err, 'Failed to approve daily record');
      }
    },
  );

  app.post(
    '/api/daily-records/:id/lock',
    requireCsrf,
    requireAuth,
    requirePermission('daily:lock'),
    async (req: AuthRequest, res) => {
      try {
        const idParse = UuidSchema.safeParse(req.params.id);
        if (!idParse.success) {
          res.status(400).json({ error: 'Invalid daily record ID format.' });
          return;
        }
        const idempotencyKey = getIdempotencyKey(req);
        const result = await transitionDailyWorkStatus(req.authUser!, idParse.data, 'locked', {
          idempotencyKey,
          endpoint: `POST /api/daily-records/${idParse.data}/lock`,
          ipAddress: req.ip,
          requestId: req.requestId,
        });
        if (result.replayed) res.setHeader('X-Idempotent-Replay', 'true');
        res.json({ record: result.record, replayed: result.replayed });
      } catch (err) {
        sendDomainError(res, err, 'Failed to lock daily record');
      }
    },
  );

  app.get('/api/audit-logs', requireAuth, requirePermission('audit:read'), requireCalculatorAccessForManagedRep, async (req: AuthRequest, res) => {
    try {
      const entityId = typeof req.query.entityId === 'string' && req.query.entityId ? req.query.entityId : undefined;
      if (entityId && !/^[A-Za-z0-9_.:-]{1,128}$/.test(entityId)) {
        res.status(400).json({ error: 'Invalid entityId parameter.' });
        return;
      }
      const logs = await getAuditHistory(req.authUser!, entityId);
      res.json({ logs });
    } catch (err) {
      sendDomainError(res, err, 'Failed to load audit logs');
    }
  });

  app.get('/api/reconciliation/audit', requireAuth, requirePermission('audit:read'), requireCalculatorAccessForManagedRep, async (req: AuthRequest, res) => {
    try {
      const report = await runAccountingReconciliationAudit(req.authUser!.companyId);
      res.json(report);
    } catch (err) {
      sendDomainError(res, err, 'Failed to run accounting reconciliation audit');
    }
  });

  // ============================================================================
  // Phase 1 Artifacts & October 2026 Extraction Endpoints (Auth-Gated)
  // ============================================================================

  app.get('/api/artifacts', requireAuth, requirePermission('reports:read'), requireCalculatorAccessForManagedRep, (_req, res) => {
    const items = ARTIFACT_CATALOG.map((item) => {
      const fullPath = path.resolve(rootDir, item.relativePath);
      const confined = fullPath.startsWith(rootDir + path.sep);
      const exists = confined && fs.existsSync(fullPath);
      const sizeBytes = exists ? fs.statSync(fullPath).size : 0;
      return { ...item, exists, sizeBytes };
    });
    res.json({ artifacts: items });
  });

  app.get('/api/artifacts/file', requireAuth, requirePermission('reports:read'), requireCalculatorAccessForManagedRep, (req, res) => {
    const id = String(req.query.id ?? '');
    const download = req.query.download === '1';
    const spec = ARTIFACT_CATALOG.find((a) => a.id === id);
    if (!spec) {
      res.status(404).json({ error: 'Artifact not found' });
      return;
    }
    const fullPath = path.resolve(rootDir, spec.relativePath);
    if (!fullPath.startsWith(rootDir + path.sep) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'File missing on disk' });
      return;
    }
    const content = fs.readFileSync(fullPath, 'utf8');
    if (download) {
      res.setHeader('Content-Type', spec.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${path.basename(spec.relativePath)}"`);
      res.send(content);
      return;
    }
    res.json({ ...spec, content });
  });

  app.get('/api/artifacts/bundle.zip', requireAuth, requirePermission('reports:read'), requireCalculatorAccessForManagedRep, async (_req, res) => {
    const zip = new JSZip();
    for (const spec of ARTIFACT_CATALOG) {
      const fullPath = path.resolve(rootDir, spec.relativePath);
      if (fullPath.startsWith(rootDir + path.sep) && fs.existsSync(fullPath)) {
        zip.file(spec.relativePath, fs.readFileSync(fullPath, 'utf8'));
      }
    }
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="itejahat-phase1-deliverables.zip"');
    res.send(buffer);
  });

  app.get('/api/october-extract', requireAuth, requirePermission('reports:read'), requireCalculatorAccessForManagedRep, (_req, res) => {
    try {
      const htmlPath = path.resolve(
        rootDir,
        'packages/accounting/fixtures/Itejahat_Delivery_Performance_Intelligence_5a47176f.html',
      );
      const bundle = extractOctoberFromHtml(htmlPath);
      res.json(bundle);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Extraction failed' });
    }
  });

  return app;
}
