import express from 'express';
import { z } from 'zod';
import { requireAuth, requirePermission, type AuthRequest } from '../middleware/auth.ts';
import { requireCsrf } from '../middleware/security.ts';
import { DomainHttpError } from '../db/operations.ts';
import {
  acceptTeamInvitation,
  consumePasswordResetToken,
  createPasswordResetToken,
  createTeamInvitation,
  inspectTeamInvitation,
  PASSWORD_RESET_TTL_MINUTES,
} from '../db/auth-tokens.ts';
import { sendPasswordResetEmail } from '../lib/mailer.ts';

const UuidSchema = z.string().uuid();

const ForgotPasswordSchema = z
  .object({
    email: z.string().trim().email().max(254),
  })
  .strict();

const ResetPasswordSchema = z
  .object({
    token: z.string().trim().min(32).max(128),
    password: z.string().min(8).max(128),
  })
  .strict();

const AcceptInviteSchema = z
  .object({
    token: z.string().trim().min(32).max(128),
    password: z.string().min(8).max(128),
  })
  .strict();

import { consumeRateLimit, hashRateLimitSubject } from '../db/rate-limit.ts';

// Persistent PostgreSQL rate limiter for password reset requests (5 / 15 min per IP, 3 / 15 min per email)
const RESET_WINDOW_SECS = 15 * 60;

function resolveBaseOrigin(req: express.Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function sendError(res: express.Response, err: unknown, fallback: string) {
  const reqId = res.getHeader('X-Request-Id');
  const requestId = typeof reqId === 'string' ? reqId : undefined;
  if (err instanceof DomainHttpError) {
    res.status(err.statusCode).json({ error: err.message, errorAr: err.messageAr, code: err.code, requestId });
    return;
  }
  console.error(fallback, err instanceof Error ? err.message : '');
  res.status(500).json({ error: fallback, requestId });
}

export function createAuthTokensRouter(): express.Router {
  const router = express.Router();

  // Uniform non-enumerating self-service password reset initiation
  router.post('/auth/forgot-password', requireCsrf, async (req: AuthRequest, res) => {
    try {
      const parsed = ForgotPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Please enter a valid email address.',
          errorAr: 'يرجى إدخال بريد إلكتروني صحيح.',
        });
        return;
      }
      const email = parsed.data.email.toLowerCase();
      const ip = req.ip || 'unknown';
      const [ipLimit, emailLimit] = await Promise.all([
        consumeRateLimit({
          scope: 'forgot-pw:ip',
          key: ip,
          windowSeconds: RESET_WINDOW_SECS,
          maxRequests: 5,
        }),
        consumeRateLimit({
          scope: 'forgot-pw:email',
          key: hashRateLimitSubject(email),
          windowSeconds: RESET_WINDOW_SECS,
          maxRequests: 3,
        }),
      ]);
      if (!ipLimit.allowed || !emailLimit.allowed) {
        const retryAfter = Math.max(ipLimit.allowed ? 0 : ipLimit.retryAfterSeconds, emailLimit.allowed ? 0 : emailLimit.retryAfterSeconds, 1);
        res.setHeader('Retry-After', String(retryAfter));
        res.status(429).json({
          error: 'Too many reset requests. Please try again in a few minutes.',
          errorAr: 'تم إرسال عدد كبير من الطلبات. يرجى المحاولة بعد عدة دقائق.',
        });
        return;
      }

      const issued = await createPasswordResetToken(email, {
        ipAddress: req.ip,
        requestId: req.requestId,
      });

      const emailConfigured = Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());

      if (issued.userFound && issued.rawToken) {
        const origin = resolveBaseOrigin(req);
        const resetUrl = `${origin}/?reset=${encodeURIComponent(issued.rawToken)}`;
        await sendPasswordResetEmail({
          to: issued.email,
          recipientName: issued.userName,
          resetUrl,
          expiresMinutes: PASSWORD_RESET_TTL_MINUTES,
        });
      }

      // Always return identical status/message regardless of whether email exists (no account enumeration)
      res.status(200).json({
        ok: true,
        emailDeliveryConfigured: emailConfigured,
        messageAr: emailConfigured
          ? 'إذا كان البريد الإلكتروني مسجلاً ونشطاً، ستصلك رسالة تحتوي على رابط إعادة تعيين كلمة المرور خلال دقائق.'
          : 'تم تسجيل الطلب بأمان، لكن إرسال البريد الآلي غير مفعّل بعد على الخادم. يرجى التواصل مع مالك النظام لإرسال رابط دعوة آمن أو تفعيل إعدادات البريد.',
        messageEn: emailConfigured
          ? 'If that email is registered and active, a single-use password reset link will arrive shortly.'
          : 'Request recorded safely, but automated email delivery is not configured on this server yet. Contact the owner for a secure invite link or configure email settings.',
      });
    } catch (err) {
      sendError(res, err, 'Failed to process password reset request');
    }
  });

  router.post('/auth/reset-password', requireCsrf, async (req: AuthRequest, res) => {
    try {
      const parsed = ResetPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Valid reset token and password (at least 8 characters) are required.',
          errorAr: 'يرجى التأكد من صحة الرابط وأن كلمة المرور تتكون من 8 أحرف على الأقل.',
        });
        return;
      }
      await consumePasswordResetToken(parsed.data.token, parsed.data.password, {
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      res.json({
        ok: true,
        messageAr: 'تم تحديث كلمة المرور بنجاح وإلغاء الجلسات السابقة. يمكنك الآن تسجيل الدخول.',
        messageEn: 'Password updated and previous sessions revoked. You may now sign in.',
      });
    } catch (err) {
      sendError(res, err, 'Failed to reset password');
    }
  });

  // Owner-only passwordless single-use team invitation link generator
  router.post(
    '/team/reps/:id/invite',
    requireCsrf,
    requireAuth,
    requirePermission('users:manage'),
    async (req: AuthRequest, res) => {
      try {
        const idCheck = UuidSchema.safeParse(req.params.id);
        if (!idCheck.success) {
          res.status(400).json({ error: 'Invalid user ID.' });
          return;
        }
        const invite = await createTeamInvitation(req.authUser!, idCheck.data, {
          ipAddress: req.ip,
          requestId: req.requestId,
        });
        const origin = resolveBaseOrigin(req);
        res.status(201).json({
          ok: true,
          invite: {
            userId: invite.userId,
            name: invite.name,
            email: invite.email,
            expiresAt: invite.expiresAt.toISOString(),
            inviteUrl: `${origin}/?invite=${encodeURIComponent(invite.rawToken)}`,
          },
        });
      } catch (err) {
        sendError(res, err, 'Failed to generate secure invitation link');
      }
    },
  );

  // Public inspection of invite validity (returns masked email only)
  router.get('/auth/invite', async (req, res) => {
    try {
      const token = typeof req.query.token === 'string' ? req.query.token : '';
      const info = await inspectTeamInvitation(token);
      if (!info.valid) {
        res.status(404).json({
          valid: false,
          error: 'Invitation link is invalid or expired.',
          errorAr: 'رابط الدعوة غير صالح أو منتهي الصلاحية.',
        });
        return;
      }
      res.json(info);
    } catch (err) {
      sendError(res, err, 'Failed to verify invitation link');
    }
  });

  router.post('/auth/invite/accept', requireCsrf, async (req: AuthRequest, res) => {
    try {
      const parsed = AcceptInviteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Valid invitation token and password (at least 8 characters) are required.',
          errorAr: 'يرجى التأكد من صحة الدعوة وأن كلمة المرور تتكون من 8 أحرف على الأقل.',
        });
        return;
      }
      const out = await acceptTeamInvitation(parsed.data.token, parsed.data.password, {
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      res.json({
        ok: true,
        maskedEmail: out.maskedEmail,
        messageAr: 'تم تفعيل حسابك وتعيين كلمة المرور بنجاح. يمكنك الآن تسجيل الدخول.',
        messageEn: 'Account activated and password set. You may now sign in.',
      });
    } catch (err) {
      sendError(res, err, 'Failed to accept invitation');
    }
  });

  return router;
}
