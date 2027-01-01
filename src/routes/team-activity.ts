import express from 'express';
import { z } from 'zod';
import { requireAuth, SESSION_COOKIE_NAME, type AuthRequest } from '../middleware/auth.ts';
import { requireCsrf } from '../middleware/security.ts';
import { DomainHttpError } from '../db/operations.ts';
import { consumeRateLimit } from '../db/rate-limit.ts';
import { createServerSessionForUser, getUserAuthContext, type AuthUserContext } from '../db/users.ts';
import {
  confirmAndEnableOwnerMfa,
  consumeAndVerifyMfaChallenge,
  disableOwnerMfa,
  getOwnerMfaStatus,
  regenerateOwnerBackupCodes,
  startOwnerMfaSetup,
} from '../db/mfa.ts';
import {
  buildTeamActivityCsv,
  getTeamActivitySummary,
  recordLightweightActivityEvent,
  recordSessionHeartbeat,
  type TeamActivityPeriod,
} from '../db/team-activity.ts';

const HeartbeatSchema = z
  .object({
    idle: z.boolean().default(false),
    idleSeconds: z.number().int().min(0).max(86400).optional(),
    page: z.string().trim().max(40).optional(),
  })
  .strict();

const ActivityEventSchema = z
  .object({
    eventType: z.enum(['whatsapp_opened', 'call_clicked', 'message_logged']),
    merchantId: z.string().uuid().optional(),
    merchantName: z.string().trim().max(120).optional(),
    channel: z.string().trim().max(32).optional(),
    page: z.string().trim().max(40).optional(),
  })
  .strict();

const MfaEnableSchema = z
  .object({
    setupToken: z.string().trim().min(16).max(128),
    code: z.string().trim().min(6).max(16),
  })
  .strict();

const MfaCodeSchema = z
  .object({
    code: z.string().trim().min(6).max(16),
  })
  .strict();

const MfaVerifyChallengeSchema = z
  .object({
    challengeToken: z.string().trim().min(16).max(128),
    code: z.string().trim().min(6).max(16),
  })
  .strict();

function readRawCookie(req: express.Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

function sendError(res: express.Response, err: unknown, fallback: string) {
  const reqId = res.getHeader('X-Request-Id');
  const requestId = typeof reqId === 'string' ? reqId : undefined;
  if (err instanceof DomainHttpError) {
    res.status(err.statusCode).json({
      error: err.message,
      errorAr: err.messageAr,
      code: err.code,
      requestId,
    });
    return;
  }
  console.error(fallback, err instanceof Error ? err.message : '');
  res.status(500).json({ error: fallback, requestId });
}

/**
 * Strict default-deny owner-only guard.
 * Rejects every non-owner role (including system_admin, operations_manager, accountant,
 * fleet_manager, supervisor, driver, auditor, and all sales reps).
 */
export function requireOwnerOnly(
  req: AuthRequest,
  res: express.Response,
  next: express.NextFunction,
) {
  if (!req.authUser) {
    res.status(401).json({
      error: 'Authentication required.',
      errorAr: 'يرجى تسجيل الدخول أولاً.',
    });
    return;
  }
  if (req.authUser.roleCode !== 'owner') {
    res.status(403).json({
      error: 'Forbidden: Owner role required.',
      errorAr: 'ممنوع: هذه الصفحة والبيانات متاحة لحساب المالك فقط.',
      code: 'OWNER_ONLY',
    });
    return;
  }
  next();
}

function parseFilters(req: express.Request) {
  const rawPeriod = typeof req.query.period === 'string' ? req.query.period : 'monthly';
  const period: TeamActivityPeriod = ['daily', 'weekly', 'monthly', 'custom'].includes(rawPeriod)
    ? (rawPeriod as TeamActivityPeriod)
    : 'monthly';
  const from = typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from) ? req.query.from : undefined;
  const to = typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to) ? req.query.to : undefined;
  const repId = typeof req.query.repId === 'string' && /^[0-9a-f-]{36}$/i.test(req.query.repId) ? req.query.repId : undefined;
  const activityType = typeof req.query.activityType === 'string' ? req.query.activityType.trim().slice(0, 64) : undefined;
  const rawInactive = Number(req.query.inactiveDays);
  const inactiveDays = Number.isFinite(rawInactive) && rawInactive >= 1 && rawInactive <= 90 ? Math.floor(rawInactive) : 3;
  return { period, from, to, repId, activityType, inactiveDays };
}

export function createTeamActivityAndMfaRouter(
  setSessionCookie: (req: express.Request, res: express.Response, rawToken: string, expiresAt: Date) => void,
  toPublicUserDto: (user: AuthUserContext | null) => Promise<unknown>,
  issueCsrfToken: (req: express.Request, res: express.Response) => string,
): express.Router {
  const router = express.Router();

  // ============================================================================
  // Authenticated In-App Activity Heartbeat & Metadata-Only Event Logging
  // ============================================================================

  router.post('/activity/heartbeat', requireCsrf, requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = HeartbeatSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid heartbeat payload.' });
        return;
      }
      const rawToken = readRawCookie(req, SESSION_COOKIE_NAME);
      const out = await recordSessionHeartbeat(rawToken, req.authUser!, parsed.data, {
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      res.json(out);
    } catch (err) {
      sendError(res, err, 'Failed to record session heartbeat');
    }
  });

  router.post('/activity/event', requireCsrf, requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = ActivityEventSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid event payload. Message contents, passwords, and tokens are not accepted.',
          errorAr: 'بيانات الحدث غير صالحة. لا يُقبل إرسال محتوى الرسائل أو كلمات المرور أو الرموز.',
        });
        return;
      }
      const out = await recordLightweightActivityEvent(req.authUser!, parsed.data, {
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      res.status(201).json(out);
    } catch (err) {
      sendError(res, err, 'Failed to record activity event');
    }
  });

  // ============================================================================
  // Owner-Only Read-Only Team Activity Dashboard & Export (Default Deny)
  // ============================================================================

  router.get('/team-activity/summary', requireAuth, requireOwnerOnly, async (req: AuthRequest, res) => {
    try {
      const data = await getTeamActivitySummary(req.authUser!, parseFilters(req));
      res.json(data);
    } catch (err) {
      sendError(res, err, 'Failed to load team activity summary');
    }
  });

  router.get('/team-activity/sessions', requireAuth, requireOwnerOnly, async (req: AuthRequest, res) => {
    try {
      const data = await getTeamActivitySummary(req.authUser!, parseFilters(req));
      res.json({ timezone: data.timezone, range: data.range, sessions: data.sessions, readOnly: true });
    } catch (err) {
      sendError(res, err, 'Failed to load team sessions');
    }
  });

  router.get('/team-activity/events', requireAuth, requireOwnerOnly, async (req: AuthRequest, res) => {
    try {
      const data = await getTeamActivitySummary(req.authUser!, parseFilters(req));
      res.json({ timezone: data.timezone, range: data.range, events: data.events, readOnly: true });
    } catch (err) {
      sendError(res, err, 'Failed to load team activity events');
    }
  });

  router.get('/team-activity/export', requireAuth, requireOwnerOnly, async (req: AuthRequest, res) => {
    try {
      const data = await getTeamActivitySummary(req.authUser!, parseFilters(req));
      const csv = buildTeamActivityCsv(data);
      const filename = `team-activity-${data.range.fromDate}-to-${data.range.toDate}.csv`;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(csv);
    } catch (err) {
      sendError(res, err, 'Failed to export team activity');
    }
  });

  // Strict read-only enforcement on all /api/team-activity/* mutation attempts
  router.all(/^\/team-activity(\/.*)?$/, requireAuth, requireOwnerOnly, (_req, res) => {
    res.status(405).json({
      error: 'Team activity logs are strictly read-only and cannot be modified or deleted.',
      errorAr: 'سجلات نشاط الفريق للعرض فقط ولا يمكن تعديلها أو حذفها من التطبيق.',
      code: 'READ_ONLY_LOGS',
    });
  });

  // ============================================================================
  // Owner Two-Step Verification (TOTP) Endpoints
  // ============================================================================

  router.post('/auth/mfa/verify', requireCsrf, async (req: AuthRequest, res) => {
    try {
      const rl = await consumeRateLimit({
        scope: 'mfa-verify:ip',
        key: req.ip || 'unknown',
        windowSeconds: 10 * 60,
        maxRequests: 10,
      });
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSeconds));
        res.status(429).json({
          error: 'Too many verification attempts. Please wait and try again.',
          errorAr: 'محاولات تحقق كثيرة جداً. يرجى الانتظار والمحاولة لاحقاً.',
        });
        return;
      }

      const parsed = MfaVerifyChallengeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid verification request.', errorAr: 'بيانات التحقق غير صالحة.' });
        return;
      }

      const verified = await consumeAndVerifyMfaChallenge(parsed.data.challengeToken, parsed.data.code, {
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      const user = await getUserAuthContext(verified.userId);
      if (!user) {
        res.status(401).json({ error: 'Account is no longer active.', errorAr: 'الحساب غير نشط.' });
        return;
      }

      const { sessionToken, expiresAt } = await createServerSessionForUser(user, verified.provider, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? undefined,
        requestId: req.requestId,
      });
      setSessionCookie(req, res, sessionToken, expiresAt);
      const csrfToken = issueCsrfToken(req, res);
      res.json({
        authenticated: true,
        user: await toPublicUserDto(user),
        csrfToken,
        usedBackupCode: verified.usedBackupCode,
      });
    } catch (err) {
      sendError(res, err, 'Two-step verification failed');
    }
  });

  router.get('/auth/mfa/status', requireAuth, requireOwnerOnly, async (req: AuthRequest, res) => {
    try {
      res.json(await getOwnerMfaStatus(req.authUser!));
    } catch (err) {
      sendError(res, err, 'Failed to load two-step verification status');
    }
  });

  router.post('/auth/mfa/setup', requireCsrf, requireAuth, requireOwnerOnly, async (req: AuthRequest, res) => {
    try {
      res.json(await startOwnerMfaSetup(req.authUser!));
    } catch (err) {
      sendError(res, err, 'Failed to initialize two-step verification');
    }
  });

  router.post('/auth/mfa/enable', requireCsrf, requireAuth, requireOwnerOnly, async (req: AuthRequest, res) => {
    try {
      const parsed = MfaEnableSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter the 6-digit code from your authenticator app.', errorAr: 'أدخل رمز التحقق المكون من 6 أرقام.' });
        return;
      }
      const out = await confirmAndEnableOwnerMfa(req.authUser!, parsed.data.setupToken, parsed.data.code, {
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      res.json(out);
    } catch (err) {
      sendError(res, err, 'Failed to enable two-step verification');
    }
  });

  router.post('/auth/mfa/disable', requireCsrf, requireAuth, requireOwnerOnly, async (req: AuthRequest, res) => {
    try {
      const parsed = MfaCodeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Verification code required.', errorAr: 'رمز التحقق مطلوب.' });
        return;
      }
      res.json(
        await disableOwnerMfa(req.authUser!, parsed.data.code, {
          ipAddress: req.ip,
          requestId: req.requestId,
        }),
      );
    } catch (err) {
      sendError(res, err, 'Failed to disable two-step verification');
    }
  });

  router.post('/auth/mfa/regenerate-backups', requireCsrf, requireAuth, requireOwnerOnly, async (req: AuthRequest, res) => {
    try {
      const parsed = MfaCodeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Verification code required.', errorAr: 'رمز التحقق مطلوب.' });
        return;
      }
      res.json(
        await regenerateOwnerBackupCodes(req.authUser!, parsed.data.code, {
          ipAddress: req.ip,
          requestId: req.requestId,
        }),
      );
    } catch (err) {
      sendError(res, err, 'Failed to regenerate backup codes');
    }
  });

  return router;
}
