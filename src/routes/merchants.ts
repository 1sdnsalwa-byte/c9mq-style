import express from 'express';
import { z } from 'zod';
import { requireAuth, requirePermission, type AuthRequest } from '../middleware/auth.ts';
import { requireCsrf } from '../middleware/security.ts';
import { DomainHttpError } from '../db/operations.ts';
import { getAccessPolicyForUser } from '../db/team-access.ts';
import {
  addDiscoveryKeyword,
  addDiscoveryOpportunity,
  addMerchantActivity,
  addSuppression,
  answerAssistantQuery,
  commitMerchantImport,
  createMerchant,
  createOutreachDrafts,
  getBiDashboardSummary,
  getCommissionsOverview,
  getDeliveryZoneRates,
  getMerchantDetail,
  listDiscoveryData,
  listImportBatches,
  listMarketingData,
  listMerchants,
  listNotifications,
  listOnboarding,
  markAllNotificationsRead,
  previewMerchantImport,
  promoteOpportunityToMerchant,
  recordOrUpdateMerchantOrder,
  saveDeliveryZoneRates,
  seedDefaultMerchantsData,
  toggleActivityComplete,
  updateCommissionEntryStatus,
  updateCommissionRuleRate,
  updateMarketingMessageStatus,
  updateMerchant,
  updateOrderStatusAndReconcile,
  upsertOnboarding,
} from '../db/merchants.ts';
import {
  PRIVATE_DR0212_SHIPMENTS_OCT22,
  PRIVATE_DR0212_SMS_OCT21,
  PRIVATE_INTL_WHATSAPP_OCT21,
  PRIVATE_NOV_2026_CFG,
  PRIVATE_NOV_2026_DAYS,
} from '../server-data/private-seed-data.ts';

const UuidSchema = z.string().uuid();

const PipelineStageEnum = z.enum([
  'newly_discovered',
  'research_pending',
  'contact_not_attempted',
  'initial_outreach_sent',
  'interested',
  'follow_up_required',
  'meeting_negotiation',
  'registration_in_progress',
  'registered_partner',
  'active_merchant',
  'inactive_merchant',
  'lost_opportunity',
]);

const OnboardingStageEnum = z.enum([
  'lead',
  'interested',
  'docs_requested',
  'submitted',
  'under_review',
  'approved',
  'activated',
]);

const SafeHttpUrlSchema = z
  .string()
  .max(512)
  .refine((v) => !v.trim() || /^https?:\/\//i.test(v.trim()), {
    message: 'URL must start with http:// or https://',
  })
  .optional();

const CreateMerchantSchema = z
  .object({
    name: z.string().trim().min(1).max(255),
    businessName: z.string().max(255).optional(),
    contactPerson: z.string().max(255).optional(),
    phoneRaw: z.string().max(64).optional(),
    phoneType: z.enum(['business', 'personal', 'unknown']).optional(),
    email: z.string().email().max(254).or(z.literal('')).optional(),
    category: z.string().max(120).optional(),
    emirate: z.string().max(64).optional(),
    city: z.string().max(120).optional(),
    neighborhood: z.string().max(120).optional(),
    address: z.string().max(500).optional(),
    website: SafeHttpUrlSchema,
    instagramHandle: z.string().max(160).optional(),
    tiktokHandle: z.string().max(160).optional(),
    estimatedDailyOrders: z.number().int().min(0).max(50000).nullable().optional(),
    existingProvider: z.string().max(120).optional(),
    codRequired: z.boolean().optional(),
    returnsRequired: z.boolean().optional(),
    pipelineStage: PipelineStageEnum.optional(),
    priority: z.enum(['high', 'medium', 'low']).optional(),
    leadSource: z.string().max(160).optional(),
    sourceUrl: SafeHttpUrlSchema,
    consentStatus: z.enum(['opted_in', 'implied_b2b', 'unknown', 'opted_out']).optional(),
    tags: z.array(z.string().max(64)).max(20).optional(),
    notes: z.string().max(2000).optional(),
    followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  })
  .strict();

const UpdateMerchantSchema = CreateMerchantSchema.partial().extend({
  verificationStatus: z.enum(['verified', 'needs_review', 'unverified', 'estimated']).optional(),
  isSuppressed: z.boolean().optional(),
});

const ActivitySchema = z
  .object({
    activityType: z.enum(['note', 'call', 'whatsapp', 'sms', 'email', 'meeting', 'task']),
    subject: z.string().trim().min(1).max(255),
    body: z.string().max(2000).optional(),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  })
  .strict();

const ImportRowsSchema = z
  .object({
    filename: z.string().max(255).default('import.csv'),
    sourceType: z.enum(['csv', 'xlsx', 'vcf', 'paste']).default('csv'),
    rows: z.array(z.record(z.string(), z.string())).min(1).max(500),
  })
  .strict();

const OutreachDraftSchema = z
  .object({
    campaignName: z.string().max(255).optional(),
    channel: z.enum(['whatsapp_manual', 'sms', 'email', 'social']),
    language: z.enum(['ar', 'en', 'bi']),
    tone: z.enum([
      'premium_corporate',
      'professional_b2b',
      'friendly_intro',
      'short_whatsapp',
      'partnership_proposal',
      'follow_up',
      'onboarding_invite',
    ]),
    merchantIds: z.array(UuidSchema).min(1).max(100),
    customSubject: z.string().max(255).optional(),
    customBody: z.string().max(3000).optional(),
  })
  .strict();

const OrderSchema = z
  .object({
    merchantId: UuidSchema,
    trackingNo: z.string().trim().min(3).max(120),
    orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    area: z.string().max(160).optional(),
    driverCode: z.string().max(32).optional(),
    codAmountAed: z.number().min(0).max(1000000).optional(),
    orderStatus: z.enum(['eligible', 'pending', 'cancelled', 'returned']),
    sourceRef: z.string().max(160).optional(),
    notes: z.string().max(1000).optional(),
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

const SEED_ALLOWED_ROLES = new Set(['owner', 'system_admin', 'operations_manager']);

const NOTIFICATION_TABS = [
  'bi',
  'intake',
  'merchants',
  'crm',
  'onboarding',
  'marketing',
  'settings',
] as const;

function requireManagedTabAccess(allowedAny: readonly string[]) {
  return async (req: AuthRequest, res: express.Response, next: express.NextFunction) => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized', errorAr: 'غير مصرح.' });
      return;
    }
    if (user.roleCode === 'owner') {
      next();
      return;
    }
    const policy = await getAccessPolicyForUser(user.companyId, user.id, user.roleCode);
    if (!policy || !allowedAny.some((tab) => policy.allowedTabs.includes(tab))) {
      res.status(403).json({
        error: 'Forbidden: this section is not enabled for your account.',
        errorAr: 'ممنوع: هذا القسم غير مفعّل لحسابك.',
      });
      return;
    }
    next();
  };
}

async function requireMarketingSendAccess(
  req: AuthRequest,
  res: express.Response,
  next: express.NextFunction,
) {
  const user = req.authUser;
  if (!user) {
    res.status(401).json({ error: 'Unauthorized', errorAr: 'غير مصرح.' });
    return;
  }
  if (user.roleCode === 'owner') {
    next();
    return;
  }
  const policy = await getAccessPolicyForUser(user.companyId, user.id, user.roleCode);
  if (!policy || !policy.allowedTabs.includes('marketing') || !policy.canSendMarketing) {
    res.status(403).json({
      error: 'Forbidden: marketing outreach is disabled for this account.',
      errorAr: 'ممنوع: صلاحية إرسال رسائل التسويق غير مفعّلة لهذا الحساب.',
    });
    return;
  }
  next();
}

function requireCommissionOwnerOnly(
  req: AuthRequest,
  res: express.Response,
  next: express.NextFunction,
) {
  const user = req.authUser;
  if (!user) {
    res.status(401).json({ error: 'Unauthorized', errorAr: 'غير مصرح.' });
    return;
  }
  if (user.roleCode !== 'owner') {
    res.status(403).json({
      error: 'Forbidden: commissions data and actions are restricted to the owner only.',
      errorAr: 'ممنوع: بيانات وإجراءات العمولات مقتصرة على المالك فقط.',
    });
    return;
  }
  next();
}

function requireSeedAccess(req: AuthRequest, res: express.Response, next: express.NextFunction) {
  const user = req.authUser;
  if (!user || !SEED_ALLOWED_ROLES.has(user.roleCode)) {
    res.status(403).json({
      error: 'Forbidden: only Owner or Operations Manager can run initial data import.',
      errorAr: 'ممنوع: المالك أو مدير العمليات فقط يمكنه تشغيل الاستيراد الأولي.',
    });
    return;
  }
  next();
}

const DeliveryZoneRateSchema = z.object({
  id: z.string().trim().min(1).max(64),
  titleAr: z.string().trim().min(1).max(160),
  titleEn: z.string().trim().min(1).max(160),
  scheduleAr: z.string().trim().max(120).default('حسب التنسيق'),
  scheduleEn: z.string().trim().max(120).default('By coordination'),
  areasAr: z.array(z.string().trim().max(80)).max(40).default([]),
  areasEn: z.array(z.string().trim().max(80)).max(40).default([]),
  baseAed: z.number().min(0).max(5000).nullable().default(null),
  vatPct: z.number().min(0).max(50).default(5),
  totalAed: z.number().min(0).max(5000).nullable().default(null),
  customNoteAr: z.string().trim().max(300).optional(),
  customNoteEn: z.string().trim().max(300).optional(),
});

export function createMerchantsRouter(): express.Router {
  const router = express.Router();

  // Larger JSON body limit strictly for Excel/CSV merchant import batches (up to 1.5MB)
  router.use('/merchants/import', express.json({ limit: '1536kb' }));

  // Public delivery zone rates (read-only; empty array when unconfigured -> UI shows "السعر حسب المنطقة، تواصل معنا")
  router.get('/public/delivery-rates', async (_req, res) => {
    try {
      const rates = await getDeliveryZoneRates();
      res.json({ rates });
    } catch (err) {
      sendError(res, err, 'Failed to load delivery rates');
    }
  });

  // Owner-only delivery zone pricing update (persisted in PostgreSQL system_settings)
  router.put(
    '/settings/delivery-rates',
    requireCsrf,
    requireAuth,
    requireCommissionOwnerOnly,
    async (req: AuthRequest, res) => {
      try {
        const parsed = z.object({ rates: z.array(DeliveryZoneRateSchema).max(20) }).strict().safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Invalid delivery rates payload.',
            errorAr: 'بيانات أسعار المناطق غير صالحة.',
          });
          return;
        }
        const saved = await saveDeliveryZoneRates(req.authUser!, parsed.data.rates);
        res.json({ rates: saved });
      } catch (err) {
        sendError(res, err, 'Failed to save delivery rates');
      }
    },
  );

  // One-time idempotent default data import (owner / system_admin / operations_manager)
  router.post('/platform/seed-defaults', requireCsrf, requireAuth, requireSeedAccess, async (req: AuthRequest, res) => {
    try {
      const result = await seedDefaultMerchantsData(req.authUser!);
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Failed to seed default merchants data');
    }
  });

  // Executive BI Dashboard (100% real PostgreSQL aggregates, default-deny policy enforced)
  router.get(
    '/bi/summary',
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['bi']),
    async (req: AuthRequest, res) => {
    try {
      const data = await getBiDashboardSummary(req.authUser!);
      res.json(data);
    } catch (err) {
      sendError(res, err, 'Failed to load BI summary');
    }
  });

  // Notifications (default-deny policy + per-rep merchant scoping)
  router.get(
    '/notifications',
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(NOTIFICATION_TABS),
    async (req: AuthRequest, res) => {
    try {
      const notifications = await listNotifications(req.authUser!);
      res.json({ notifications });
    } catch (err) {
      sendError(res, err, 'Failed to load notifications');
    }
  });

  router.post(
    '/notifications/read-all',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(NOTIFICATION_TABS),
    async (req: AuthRequest, res) => {
    try {
      const out = await markAllNotificationsRead(req.authUser!);
      res.json(out);
    } catch (err) {
      sendError(res, err, 'Failed to mark notifications read');
    }
  });

  // Merchants CRUD
  router.get(
    '/merchants',
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['merchants', 'intake', 'crm', 'marketing', 'onboarding', 'map']),
    async (req: AuthRequest, res) => {
    try {
      const merchants = await listMerchants(req.authUser!, {
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        emirate: typeof req.query.emirate === 'string' ? req.query.emirate : undefined,
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        stage: typeof req.query.stage === 'string' ? req.query.stage : undefined,
        phoneType: typeof req.query.phoneType === 'string' ? req.query.phoneType : undefined,
        priority: typeof req.query.priority === 'string' ? req.query.priority : undefined,
        onlyVerified: req.query.onlyVerified === '1',
        onlySuppressed: req.query.onlySuppressed === '1',
      });
      res.json({ merchants });
    } catch (err) {
      sendError(res, err, 'Failed to load merchants');
    }
  });

  router.get(
    '/merchants/import/batches',
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['merchants']),
    async (req: AuthRequest, res) => {
    try {
      const batches = await listImportBatches(req.authUser!);
      res.json({ batches });
    } catch (err) {
      sendError(res, err, 'Failed to load import batches');
    }
  });

  router.post(
    '/merchants/import/preview',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['merchants']),
    async (req: AuthRequest, res) => {
    try {
      const parsed = ImportRowsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid import payload.' });
        return;
      }
      const preview = await previewMerchantImport(req.authUser!, parsed.data.rows);
      res.json(preview);
    } catch (err) {
      sendError(res, err, 'Failed to preview import');
    }
  });

  router.post(
    '/merchants/import/commit',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['merchants']),
    async (req: AuthRequest, res) => {
    try {
      const parsed = ImportRowsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid import payload.' });
        return;
      }
      const result = await commitMerchantImport(
        req.authUser!,
        parsed.data.filename,
        parsed.data.sourceType,
        parsed.data.rows,
      );
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Failed to commit merchant import');
    }
  });

  router.get(
    '/merchants/:id',
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['merchants', 'intake', 'crm', 'marketing', 'onboarding', 'map']),
    async (req: AuthRequest, res) => {
    try {
      const idParse = UuidSchema.safeParse(req.params.id);
      if (!idParse.success) {
        res.status(400).json({ error: 'Invalid merchant ID.' });
        return;
      }
      const detail = await getMerchantDetail(req.authUser!, idParse.data);
      res.json(detail);
    } catch (err) {
      sendError(res, err, 'Failed to load merchant detail');
    }
  });

  router.post(
    '/merchants',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['merchants', 'intake', 'crm']),
    async (req: AuthRequest, res) => {
    try {
      const parsed = CreateMerchantSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid merchant payload.' });
        return;
      }
      const merchant = await createMerchant(req.authUser!, parsed.data);
      res.status(201).json({ merchant });
    } catch (err) {
      sendError(res, err, 'Failed to create merchant');
    }
  });

  router.patch(
    '/merchants/:id',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['merchants', 'intake', 'crm', 'onboarding']),
    async (req: AuthRequest, res) => {
    try {
      const idParse = UuidSchema.safeParse(req.params.id);
      if (!idParse.success) {
        res.status(400).json({ error: 'Invalid merchant ID.' });
        return;
      }
      const parsed = UpdateMerchantSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid merchant update.' });
        return;
      }
      const merchant = await updateMerchant(req.authUser!, idParse.data, parsed.data);
      res.json({ merchant });
    } catch (err) {
      sendError(res, err, 'Failed to update merchant');
    }
  });

  router.post(
    '/merchants/:id/activities',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['merchants', 'intake', 'crm', 'onboarding']),
    async (req: AuthRequest, res) => {
    try {
      const idParse = UuidSchema.safeParse(req.params.id);
      if (!idParse.success) {
        res.status(400).json({ error: 'Invalid merchant ID.' });
        return;
      }
      const parsed = ActivitySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid activity payload.' });
        return;
      }
      const activity = await addMerchantActivity(req.authUser!, idParse.data, parsed.data);
      res.status(201).json({ activity });
    } catch (err) {
      sendError(res, err, 'Failed to log activity');
    }
  });

  router.patch(
    '/crm/activities/:id',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['crm', 'merchants', 'intake', 'onboarding']),
    async (req: AuthRequest, res) => {
    try {
      const idParse = UuidSchema.safeParse(req.params.id);
      if (!idParse.success) {
        res.status(400).json({ error: 'Invalid activity ID.' });
        return;
      }
      const bodyParse = z.object({ completed: z.boolean() }).strict().safeParse(req.body);
      if (!bodyParse.success) {
        res.status(400).json({ error: 'Invalid task status payload.' });
        return;
      }
      const activity = await toggleActivityComplete(req.authUser!, idParse.data, bodyParse.data.completed);
      res.json({ activity });
    } catch (err) {
      sendError(res, err, 'Failed to update task status');
    }
  });

  // Onboarding
  router.get('/onboarding', requireAuth, requirePermission('dashboard:read'), requireManagedTabAccess(['onboarding']), async (req: AuthRequest, res) => {
    try {
      const items = await listOnboarding(req.authUser!);
      res.json({ items });
    } catch (err) {
      sendError(res, err, 'Failed to load onboarding list');
    }
  });

  router.put(
    '/onboarding/:merchantId',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['onboarding']),
    async (req: AuthRequest, res) => {
    try {
      const idParse = UuidSchema.safeParse(req.params.merchantId);
      if (!idParse.success) {
        res.status(400).json({ error: 'Invalid merchant ID.' });
        return;
      }
      const schema = z.object({
        stage: OnboardingStageEnum,
        legalBusinessName: z.string().max(255).optional(),
        tradeLicenseNo: z.string().max(120).optional(),
        pickupAddress: z.string().max(500).optional(),
        pickupEmirate: z.string().max(64).optional(),
        expectedDailyVolume: z.number().int().min(0).max(50000).nullable().optional(),
        codSettlementBank: z.string().max(160).optional(),
        returnsPolicyNote: z.string().max(1000).optional(),
        operationalNotes: z.string().max(1000).optional(),
        checklist: z.array(z.object({
          key: z.string().max(64),
          labelAr: z.string().max(200),
          labelEn: z.string().max(200),
          done: z.boolean(),
        })).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid onboarding payload.' });
        return;
      }
      const record = await upsertOnboarding(req.authUser!, idParse.data, parsed.data);
      res.json({ record });
    } catch (err) {
      sendError(res, err, 'Failed to update onboarding record');
    }
  });

  // Discovery & Market Intelligence
  router.get('/discovery', requireAuth, requirePermission('dashboard:read'), requireManagedTabAccess(['discovery']), async (req: AuthRequest, res) => {
    try {
      const data = await listDiscoveryData(req.authUser!);
      res.json(data);
    } catch (err) {
      sendError(res, err, 'Failed to load discovery data');
    }
  });

  router.post(
    '/discovery/keywords',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['discovery']),
    async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        keyword: z.string().trim().min(2).max(160),
        category: z.string().trim().min(1).max(120),
        targetEmirate: z.string().trim().min(1).max(64),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid keyword payload.' });
        return;
      }
      const keyword = await addDiscoveryKeyword(req.authUser!, parsed.data);
      res.status(201).json({ keyword });
    } catch (err) {
      sendError(res, err, 'Failed to add keyword monitor');
    }
  });

  router.post(
    '/discovery/opportunities',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['discovery']),
    async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        businessName: z.string().trim().min(2).max(255),
        category: z.string().trim().min(1).max(120),
        emirate: z.string().trim().min(1).max(64),
        city: z.string().max(120).optional(),
        neighborhood: z.string().max(120).optional(),
        channelType: z.string().max(64).optional(),
        verifiedFacts: z.string().max(1500).optional(),
        estimatedOpportunity: z.string().max(1500).optional(),
        deliverySignals: z.array(z.string().max(120)).max(15).optional(),
        sourceUrl: SafeHttpUrlSchema,
        sourceLabel: z.string().trim().min(1).max(160),
        publicPhone: z.string().max(64).optional(),
        website: SafeHttpUrlSchema,
        instagramHandle: z.string().max(160).optional(),
        confidenceLevel: z.enum(['verified', 'estimated', 'research_needed']).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid opportunity payload.' });
        return;
      }
      const opportunity = await addDiscoveryOpportunity(req.authUser!, parsed.data);
      res.status(201).json({ opportunity });
    } catch (err) {
      sendError(res, err, 'Failed to add discovery opportunity');
    }
  });

  router.post(
    '/discovery/opportunities/:id/promote',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['discovery']),
    async (req: AuthRequest, res) => {
    try {
      const idParse = UuidSchema.safeParse(req.params.id);
      if (!idParse.success) {
        res.status(400).json({ error: 'Invalid opportunity ID.' });
        return;
      }
      const result = await promoteOpportunityToMerchant(req.authUser!, idParse.data);
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Failed to promote opportunity');
    }
  });

  // Marketing, Consent & Suppression
  router.get(
    '/marketing',
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['marketing']),
    async (req: AuthRequest, res) => {
    try {
      const data = await listMarketingData(req.authUser!);
      res.json(data);
    } catch (err) {
      sendError(res, err, 'Failed to load marketing data');
    }
  });

  router.post(
    '/marketing/suppressions',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireMarketingSendAccess,
    async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        contactValue: z.string().trim().min(3).max(254),
        channel: z.enum(['all', 'whatsapp', 'sms', 'email']).default('all'),
        reason: z.string().trim().min(2).max(500).default('Requested opt-out'),
      }).strict();
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid suppression entry.' });
        return;
      }
      const entry = await addSuppression(req.authUser!, parsed.data);
      res.status(201).json({ entry });
    } catch (err) {
      sendError(res, err, 'Failed to add suppression entry');
    }
  });

  router.post(
    '/marketing/drafts',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireMarketingSendAccess,
    async (req: AuthRequest, res) => {
    try {
      const parsed = OutreachDraftSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid outreach draft payload.' });
        return;
      }
      const out = await createOutreachDrafts(req.authUser!, parsed.data);
      res.status(201).json(out);
    } catch (err) {
      sendError(res, err, 'Failed to create outreach drafts');
    }
  });

  router.patch(
    '/marketing/messages/:id',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireMarketingSendAccess,
    async (req: AuthRequest, res) => {
    try {
      const idParse = UuidSchema.safeParse(req.params.id);
      if (!idParse.success) {
        res.status(400).json({ error: 'Invalid message ID.' });
        return;
      }
      const schema = z.object({
        approvalStatus: z.enum(['approved', 'rejected']).optional(),
        sendStatus: z.enum(['opened_manual', 'sent', 'skipped']).optional(),
      }).strict();
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid message status update.' });
        return;
      }
      const message = await updateMarketingMessageStatus(req.authUser!, idParse.data, parsed.data);
      res.json({ message });
    } catch (err) {
      sendError(res, err, 'Failed to update outreach message');
    }
  });

  // Referral Commissions (STRICTLY OWNER ONLY — read, write, rules, orders, and ledger)
  router.get(
    '/commissions',
    requireAuth,
    requireCommissionOwnerOnly,
    async (req: AuthRequest, res) => {
      try {
        const data = await getCommissionsOverview(req.authUser!);
        res.json(data);
      } catch (err) {
        sendError(res, err, 'Failed to load commissions overview');
      }
    },
  );

  router.post('/commissions/rules', requireCsrf, requireAuth, requireCommissionOwnerOnly, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        ruleName: z.string().trim().min(2).max(160),
        amountAed: z.number().min(0).max(1000),
        effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        eligibilityNote: z.string().max(500).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid commission rule payload.' });
        return;
      }
      const rule = await updateCommissionRuleRate(req.authUser!, parsed.data);
      res.status(201).json({ rule });
    } catch (err) {
      sendError(res, err, 'Failed to update commission rule');
    }
  });

  router.post('/commissions/orders', requireCsrf, requireAuth, requireCommissionOwnerOnly, async (req: AuthRequest, res) => {
    try {
      const parsed = OrderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid order payload.' });
        return;
      }
      const out = await recordOrUpdateMerchantOrder(req.authUser!, parsed.data);
      res.status(201).json(out);
    } catch (err) {
      sendError(res, err, 'Failed to record order');
    }
  });

  router.patch('/commissions/orders/:id', requireCsrf, requireAuth, requireCommissionOwnerOnly, async (req: AuthRequest, res) => {
    try {
      const idParse = UuidSchema.safeParse(req.params.id);
      if (!idParse.success) {
        res.status(400).json({ error: 'Invalid order ID.' });
        return;
      }
      const statusParse = z.enum(['eligible', 'pending', 'cancelled', 'returned']).safeParse(req.body?.orderStatus);
      if (!statusParse.success) {
        res.status(400).json({ error: 'Invalid order status.' });
        return;
      }
      const out = await updateOrderStatusAndReconcile(req.authUser!, idParse.data, statusParse.data);
      res.json(out);
    } catch (err) {
      sendError(res, err, 'Failed to reconcile order');
    }
  });

  router.patch('/commissions/ledger/:id', requireCsrf, requireAuth, requireCommissionOwnerOnly, async (req: AuthRequest, res) => {
    try {
      const idParse = UuidSchema.safeParse(req.params.id);
      if (!idParse.success) {
        res.status(400).json({ error: 'Invalid ledger entry ID.' });
        return;
      }
      const schema = z.object({
        status: z.enum(['approved', 'paid', 'reversed']),
        payoutReference: z.string().max(120).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid ledger update.' });
        return;
      }
      const entry = await updateCommissionEntryStatus(
        req.authUser!,
        idParse.data,
        parsed.data.status,
        parsed.data.payoutReference,
      );
      res.json({ entry });
    } catch (err) {
      sendError(res, err, 'Failed to update commission ledger entry');
    }
  });

  // Smart Business Development Assistant (Zero paid LLM keys — real SQL queries!)
  router.post(
    '/assistant/query',
    requireCsrf,
    requireAuth,
    requirePermission('dashboard:read'),
    requireManagedTabAccess(['assistant']),
    async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        question: z.string().trim().min(1).max(1000),
        lang: z.enum(['ar', 'en']).default('ar'),
      }).strict();
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid question payload.' });
        return;
      }
      const out = await answerAssistantQuery(req.authUser!, parsed.data.question, parsed.data.lang);
      res.json(out);
    } catch (err) {
      sendError(res, err, 'Assistant query failed');
    }
  });

  // Server-only operational datasets — strictly OWNER ONLY (even if a rep has 'calculator' tab)
  router.get('/platform-tools/datasets', requireAuth, requirePermission('reports:read'), async (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (user.roleCode !== 'owner') {
      res.status(403).json({
        error: 'Forbidden: operational manifests and customer contact datasets are restricted to the owner only.',
        errorAr: 'ممنوع: بيانات الشحنات وأرقام العملاء مقتصرة على المالك فقط.',
      });
      return;
    }
    res.json({
      dr0212Shipments: PRIVATE_DR0212_SHIPMENTS_OCT22,
      smsOct21: PRIVATE_DR0212_SMS_OCT21,
      intlWhatsappOct21: PRIVATE_INTL_WHATSAPP_OCT21,
      nov2026Cfg: PRIVATE_NOV_2026_CFG,
      nov2026Days: PRIVATE_NOV_2026_DAYS,
    });
  });

  return router;
}
