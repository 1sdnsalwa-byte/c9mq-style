import express from 'express';
import { z } from 'zod';
import { requireAuth, requirePermission, type AuthRequest } from '../middleware/auth.ts';
import { requireCsrf } from '../middleware/security.ts';
import { DomainHttpError } from '../db/operations.ts';
import {
  createPublicOrderRequest,
  createSalesRepAccount,
  listTeamMembersWithPolicy,
  registerPublicMerchant,
  resetSalesRepPassword,
  updateSalesRepAccess,
} from '../db/team-access.ts';

import { consumeRateLimit } from '../db/rate-limit.ts';
import { BRAND_CONFIG } from '../config/brand.ts';

const UuidSchema = z.string().uuid();

// Persistent PostgreSQL per-IP rate limiter for public merchant registration (5 req / 15 min)
const PUBLIC_RATE_LIMIT_WINDOW_SECS = 15 * 60;
const PUBLIC_RATE_LIMIT_MAX = 5;

const PublicRegisterSchema = z
  .object({
    businessName: z.string().trim().min(2).max(200),
    contactPerson: z.string().trim().max(150).optional(),
    phoneRaw: z.string().trim().min(7).max(40),
    email: z.string().trim().email().max(254).or(z.literal('')).optional(),
    category: z.string().trim().min(2).max(120),
    emirate: z.string().trim().min(2).max(64),
    city: z.string().trim().max(120).optional(),
    socialOrWebsite: z.string().trim().max(300).optional(),
    estimatedDailyOrders: z.number().int().min(0).max(50000).nullable().optional(),
    codRequired: z.boolean().default(true),
    returnsRequired: z.boolean().default(true),
    notes: z.string().trim().max(1200).optional(),
    consentAccepted: z.literal(true, {
      message: 'Contact consent is required.',
    }),
    websiteUrlConfirm: z.string().max(200).optional(), // honeypot
  })
  .strict();

const CreateRepSchema = z
  .object({
    name: z.string().trim().min(2).max(150),
    email: z.string().trim().email().max(254),
    password: z.string().min(8).max(128),
    allowedTabs: z.array(z.string().max(40)).max(20),
    viewAllLeads: z.boolean().default(false),
    canSendMarketing: z.boolean().default(true),
  })
  .strict();

const UpdateRepSchema = z
  .object({
    name: z.string().trim().min(2).max(150).optional(),
    isActive: z.boolean().optional(),
    allowedTabs: z.array(z.string().max(40)).max(20).optional(),
    viewAllLeads: z.boolean().optional(),
    canSendMarketing: z.boolean().optional(),
  })
  .strict();

const ResetPassSchema = z
  .object({
    password: z.string().min(8).max(128),
  })
  .strict();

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

export function createTeamAndPublicRouter(): express.Router {
  const router = express.Router();

  // Public unauthenticated merchant self-registration (rate-limited + honeypot)
  router.post('/public/merchant-register', async (req: AuthRequest, res) => {
    try {
      const clientIp = req.ip || 'unknown';
      const rateLimit = await consumeRateLimit({
        scope: 'public-register:ip',
        key: clientIp,
        windowSeconds: PUBLIC_RATE_LIMIT_WINDOW_SECS,
        maxRequests: PUBLIC_RATE_LIMIT_MAX,
      });
      if (!rateLimit.allowed) {
        res.setHeader('Retry-After', String(rateLimit.retryAfterSeconds));
        res.status(429).json({
          error: 'Too many registration requests. Please try again shortly.',
          errorAr: 'تم إرسال عدد كبير من الطلبات. يرجى المحاولة بعد قليل.',
        });
        return;
      }
      const parsed = PublicRegisterSchema.safeParse(req.body);
      if (!parsed.success) {
        const consentIssue = parsed.error.issues.some((i) => i.path.includes('consentAccepted'));
        res.status(400).json({
          error: consentIssue
            ? 'Please confirm your consent to be contacted.'
            : 'Please check your business name and phone number.',
          errorAr: consentIssue
            ? 'يرجى الموافقة على مربع الإذن بالتواصل قبل إرسال الطلب.'
            : 'يرجى التأكد من إدخال اسم المتجر ورقم الهاتف بشكل صحيح.',
        });
        return;
      }
      // Honeypot trap for bots
      if (parsed.data.websiteUrlConfirm && parsed.data.websiteUrlConfirm.trim().length > 0) {
        res.json({
          ok: true,
          referenceCode: `${BRAND_CONFIG.referencePrefix}-SUBMITTED`,
          messageAr: 'تم استلام طلبكم بنجاح.',
          messageEn: 'Your registration request has been received.',
        });
        return;
      }

      const out = await registerPublicMerchant(parsed.data);
      res.status(201).json({
        ...out,
        messageAr: `تم تسجيل طلبكم بنجاح برقم مرجع ${out.referenceCode}. سيتواصل معكم فريق ${BRAND_CONFIG.nameAr} قريباً.`,
        messageEn: `Registration received (Ref: ${out.referenceCode}). Our ${BRAND_CONFIG.nameEn} team will contact you shortly.`,
      });
    } catch (err) {
      sendError(res, err, 'Failed to submit registration');
    }
  });


  // Public order request recorded by Layla assistant (rate-limited + honeypot)
  router.post('/public/order-request', async (req: AuthRequest, res) => {
    try {
      const rateLimit = await consumeRateLimit({
        scope: 'public-order:ip',
        key: req.ip || 'unknown',
        windowSeconds: PUBLIC_RATE_LIMIT_WINDOW_SECS,
        maxRequests: PUBLIC_RATE_LIMIT_MAX,
      });
      if (!rateLimit.allowed) {
        res.status(429).json({ error: 'Too many requests.', errorAr: 'طلبات كثيرة، حاول بعد قليل.' });
        return;
      }
      const parsed = z.object({
        store: z.string().trim().min(2).max(200),
        phone: z.string().trim().min(7).max(40),
        destination: z.string().trim().min(2).max(160),
        codAmount: z.string().trim().max(40).optional(),
        notes: z.string().trim().max(1200).optional(),
        consentAccepted: z.literal(true),
        websiteUrlConfirm: z.string().max(200).optional(),
      }).strict().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Check order details.', errorAr: 'تأكد من بيانات الطلب.' });
        return;
      }
      if (parsed.data.websiteUrlConfirm?.trim()) {
        res.json({ ok: true, referenceCode: 'ORD-SUBMITTED' });
        return;
      }
      const out = await createPublicOrderRequest(parsed.data);
      res.status(201).json({ ok: true, ...out });
    } catch (err) {
      sendError(res, err, 'Failed to record order request');
    }
  });

  // Owner / Admin Team Management Routes
  router.get('/team/reps', requireAuth, requirePermission('users:manage'), async (req: AuthRequest, res) => {
    try {
      const members = await listTeamMembersWithPolicy(req.authUser!);
      res.json({ members });
    } catch (err) {
      sendError(res, err, 'Failed to load team members');
    }
  });

  router.post('/team/reps', requireCsrf, requireAuth, requirePermission('users:manage'), async (req: AuthRequest, res) => {
    try {
      const parsed = CreateRepSchema.safeParse(req.body);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        const field = firstIssue?.path?.[0];
        let errorAr = 'يرجى التأكد من الاسم والبريد الإلكتروني وكلمة المرور (8 أحرف على الأقل).';
        let errorEn = firstIssue?.message ?? 'Invalid sales rep details.';
        if (field === 'name') {
          errorAr = 'يرجى إدخال الاسم الكامل (حرفان على الأقل).';
          errorEn = 'Please enter a full name (at least 2 characters).';
        } else if (field === 'email') {
          errorAr = 'يرجى إدخال بريد إلكتروني صحيح.';
          errorEn = 'Please enter a valid email address.';
        } else if (field === 'password') {
          errorAr = 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.';
          errorEn = 'Password must be at least 8 characters.';
        }
        res.status(400).json({ error: errorEn, errorAr });
        return;
      }
      const created = await createSalesRepAccount(req.authUser!, parsed.data, {
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      res.status(created.activatedExisting ? 200 : 201).json({ member: created });
    } catch (err) {
      sendError(res, err, 'Failed to create sales rep account');
    }
  });

  router.patch('/team/reps/:id', requireCsrf, requireAuth, requirePermission('users:manage'), async (req: AuthRequest, res) => {
    try {
      const idCheck = UuidSchema.safeParse(req.params.id);
      if (!idCheck.success) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }
      const parsed = UpdateRepSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid update payload.' });
        return;
      }
      const updated = await updateSalesRepAccess(req.authUser!, idCheck.data, parsed.data, {
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      res.json({ member: updated });
    } catch (err) {
      sendError(res, err, 'Failed to update sales rep access');
    }
  });

  router.post(
    '/team/reps/:id/reset-password',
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
        const parsed = ResetPassSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: 'Password must be at least 8 characters.',
            errorAr: 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.',
          });
          return;
        }
        const out = await resetSalesRepPassword(req.authUser!, idCheck.data, parsed.data.password, {
          ipAddress: req.ip,
          requestId: req.requestId,
        });
        res.json(out);
      } catch (err) {
        sendError(res, err, 'Failed to reset password');
      }
    },
  );

  return router;
}
