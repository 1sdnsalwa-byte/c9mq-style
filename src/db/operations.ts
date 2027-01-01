import crypto from 'node:crypto';
import { pool } from './index.ts';
import { writeAuditLog, type AuthUserContext } from './users.ts';
import { maskEmail } from '../lib/privacy.ts';
import {
  aedToFils,
  buildAuditEntry,
  computeDailyAccounting,
  filsToAedString,
  reconcileCodTransaction,
  reconcileOrders,
  type DayType,
  type FinancialRule,
} from '../../packages/accounting/src/index.ts';

export class DomainHttpError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly messageAr: string;
  constructor(statusCode: number, code: string, message: string, messageAr: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.messageAr = messageAr;
  }
}

export interface DailyWorkEntryPayload {
  id?: string;
  workDate: string;
  driverId?: string;
  dayType: DayType;
  ordersReceived: number;
  ordersDelivered: number;
  ordersReturned: number;
  ordersPending: number;
  ordersCancelled: number;
  codCollectedAed: string;
  codDepositedAed: string;
  cancelCashAed: string;
  notes: string;
}

export interface DailyRecordView {
  id: string;
  workDate: string;
  driverId: string;
  driverCode: string;
  driverNameEn: string;
  driverNameAr: string;
  ruleId: string;
  ruleVersion: number;
  ruleName: string;
  rentMode: string;
  dayType: DayType;
  status: 'draft' | 'submitted' | 'approved' | 'locked' | 'archived';
  ordersReceived: number;
  ordersDelivered: number;
  ordersReturned: number;
  ordersPending: number;
  ordersCancelled: number;
  accountedTotal: number;
  discrepancy: number;
  incomeAed: string;
  rentAed: string;
  fuelAed: string;
  expensesAed: string;
  netResultAed: string;
  codCollectedAed: string;
  codDepositedAed: string;
  codVarianceAed: string;
  cancelCashAed: string;
  notes: string;
  submittedAt: string | null;
  approvedAt: string | null;
  lockedAt: string | null;
  updatedAt: string;
}

export interface DashboardResponse {
  period: string;
  scopedToDriverId: string | null;
  counts: {
    calendarDays: number;
    workingDays: number;
    leaveDays: number;
    draftCount: number;
    submittedCount: number;
    approvedCount: number;
    lockedCount: number;
  };
  orders: {
    received: number;
    delivered: number;
    returned: number;
    deliveryRatePct: number;
  };
  personalProfit: {
    incomeAed: string;
    rentAed: string;
    fuelAed: string;
    otherExpensesAed: string;
    expensesAed: string;
    netProfitAed: string;
    marginPct: number;
  };
  companyCodIsolated: {
    codCollectedAed: string;
    codDepositedAed: string;
    codVarianceAed: string;
    cancelCashAed: string;
    includedInPersonalProfit: false;
  };
  drivers: Array<{ id: string; code: string; nameEn: string; nameAr: string }>;
  rules: Array<{
    id: string;
    version: number;
    ruleName: string;
    effectiveFrom: string;
    effectiveTo: string | null;
    rentMode: string;
    rentPerDayAed: string;
    fuelPerWorkdayAed: string;
    perDeliveredAed: string;
    orderReconcileMode: string;
  }>;
}

function hashIdempotencyRequest(payload: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

function rowToFinancialRule(r: Record<string, unknown>): FinancialRule {
  return {
    id: String(r.id),
    companyId: String(r.company_id),
    clientId: r.client_id ? String(r.client_id) : null,
    version: Number(r.version),
    ruleName: String(r.rule_name),
    effectiveFrom: String(r.effective_from),
    effectiveTo: r.effective_to ? String(r.effective_to) : null,
    currency: 'AED',
    commissionMode: r.commission_mode as FinancialRule['commissionMode'],
    perDeliveredFils: aedToFils(String(r.per_delivered_amount)),
    fixedDailyFils: aedToFils(String(r.fixed_daily_amount)),
    tiers: [],
    fuelPerWorkdayFils: aedToFils(String(r.fuel_per_workday)),
    rentMode: r.rent_mode as FinancialRule['rentMode'],
    rentPerDayFils: aedToFils(String(r.rent_per_day)),
    rentCustomDates: [],
    cancelCashPolicy: r.cancel_cash_policy as FinancialRule['cancelCashPolicy'],
    orderReconcileMode: r.order_reconcile_mode as FinancialRule['orderReconcileMode'],
    targets: {
      deliveryRatePct: Number(r.target_delivery_rate ?? 80),
      returnRatePct: Number(r.target_return_rate ?? 20),
      dailyDelivered: Number(r.target_daily_delivered ?? 25),
      dailyNetFils: aedToFils(String(r.target_daily_net ?? '110.00')),
      profitMarginPct: Number(r.target_profit_margin ?? 40),
    },
    gradeRules: {
      excellent: { minRatePct: 85, minMarginPct: 45 },
      strong: { minRatePct: 75, minMarginPct: 35 },
      stable: { minRatePct: 65, minNetFils: 0 },
    },
    changeReason: String(r.change_reason ?? ''),
  };
}

function resolveSessionDriverScope(actor: AuthUserContext): string | null {
  if (actor.roleCode === 'driver') {
    if (!actor.driverId) {
      throw new DomainHttpError(
        403,
        'DRIVER_PROFILE_UNLINKED',
        'Forbidden: driver account is not linked to a driver profile.',
        'غير مصرح: حساب المندوب غير مرتبط بملف مندوب نشط.',
      );
    }
    return actor.driverId;
  }
  return null;
}

export async function getDashboardSummary(actor: AuthUserContext, period = 'all'): Promise<DashboardResponse> {
  try {
    const scopedDriverId = resolveSessionDriverScope(actor);
    let start = '2000-01-01';
    let end = '2099-12-31';
    if (/^\d{4}-\d{2}$/.test(period)) {
      const [y, m] = period.split('-').map(Number);
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      start = `${period}-01`;
      end = `${period}-${String(lastDay).padStart(2, '0')}`;
    }

    const driverFilterDwr = scopedDriverId ? `AND dwr.driver_id = $4` : '';
    const driverFilterInc = scopedDriverId ? `AND driver_id = $4` : '';
    const driverFilterExp = scopedDriverId ? `AND e.driver_id = $4` : '';
    const driverFilterExpPlain = scopedDriverId ? `AND driver_id = $4` : '';
    const driverFilterCod = scopedDriverId ? `AND driver_id = $4` : '';
    const scopeParams = scopedDriverId ? [actor.companyId, start, end, scopedDriverId] : [actor.companyId, start, end];
    const driverListParams = scopedDriverId ? [actor.companyId, scopedDriverId] : [actor.companyId];

    const [statsRes, finRes, codRes, driversRes, rulesRes] = await Promise.all([
      pool.query(
        `SELECT
          COUNT(*)::int AS calendar_days,
          COUNT(*) FILTER (WHERE dwr.day_type = 'workday')::int AS working_days,
          COUNT(*) FILTER (WHERE dwr.day_type <> 'workday')::int AS leave_days,
          COUNT(*) FILTER (WHERE dwr.status = 'draft')::int AS draft_count,
          COUNT(*) FILTER (WHERE dwr.status = 'submitted')::int AS submitted_count,
          COUNT(*) FILTER (WHERE dwr.status = 'approved')::int AS approved_count,
          COUNT(*) FILTER (WHERE dwr.status = 'locked')::int AS locked_count,
          COALESCE(SUM(dm.orders_received), 0)::int AS received,
          COALESCE(SUM(dm.orders_delivered), 0)::int AS delivered,
          COALESCE(SUM(dm.orders_returned), 0)::int AS returned
        FROM daily_work_records dwr
        LEFT JOIN delivery_metrics dm ON dm.daily_work_record_id = dwr.id
        WHERE dwr.company_id = $1 AND dwr.work_date BETWEEN $2 AND $3 ${driverFilterDwr}`,
        scopeParams,
      ),
      pool.query(
        `SELECT
          COALESCE((SELECT SUM(amount) FROM income_entries WHERE company_id = $1 AND entry_date BETWEEN $2 AND $3 ${driverFilterInc}), 0)::text AS income,
          COALESCE((SELECT SUM(e.amount) FROM expense_entries e JOIN expense_categories c ON c.id = e.category_id WHERE e.company_id = $1 AND e.entry_date BETWEEN $2 AND $3 AND c.code = 'RENT' ${driverFilterExp}), 0)::text AS rent,
          COALESCE((SELECT SUM(e.amount) FROM expense_entries e JOIN expense_categories c ON c.id = e.category_id WHERE e.company_id = $1 AND e.entry_date BETWEEN $2 AND $3 AND c.code = 'FUEL' ${driverFilterExp}), 0)::text AS fuel,
          COALESCE((SELECT SUM(amount) FROM expense_entries WHERE company_id = $1 AND entry_date BETWEEN $2 AND $3 ${driverFilterExpPlain}), 0)::text AS expenses`,
        scopeParams,
      ),
      pool.query(
        `SELECT
          COALESCE(SUM(cod_collected), 0)::text AS cod_collected,
          COALESCE(SUM(cod_deposited), 0)::text AS cod_deposited,
          COALESCE(SUM(cod_variance), 0)::text AS cod_variance,
          COALESCE(SUM(cancel_cash), 0)::text AS cancel_cash
        FROM cod_transactions
        WHERE company_id = $1 AND tx_date BETWEEN $2 AND $3 ${driverFilterCod}`,
        scopeParams,
      ),
      pool.query(
        `SELECT id, employee_code, name_en, name_ar
         FROM drivers
         WHERE company_id = $1 AND deleted_at IS NULL ${scopedDriverId ? 'AND id = $2' : ''}
         ORDER BY employee_code ASC`,
        driverListParams,
      ),
      pool.query(
        `SELECT id, version, rule_name, effective_from::text, effective_to::text,
                rent_mode, rent_per_day::text, fuel_per_workday::text, per_delivered_amount::text, order_reconcile_mode
         FROM effective_dated_financial_rules
         WHERE company_id = $1
         ORDER BY version ASC`,
        [actor.companyId],
      ),
    ]);

    const s = statsRes.rows[0];
    const f = finRes.rows[0];
    const c = codRes.rows[0];

    const incomeFils = aedToFils(String(f.income));
    const rentFils = aedToFils(String(f.rent));
    const fuelFils = aedToFils(String(f.fuel));
    const expensesFils = aedToFils(String(f.expenses));
    const otherExpensesFils = expensesFils - rentFils - fuelFils;
    const netProfitFils = incomeFils - expensesFils;

    const received = Number(s.received);
    const delivered = Number(s.delivered);
    const deliveryRatePct = received > 0 ? Math.round((delivered / received) * 1000) / 10 : 0;
    const marginPct = incomeFils > 0 ? Math.round((netProfitFils / incomeFils) * 1000) / 10 : 0;

    return {
      period,
      scopedToDriverId: scopedDriverId,
      counts: {
        calendarDays: Number(s.calendar_days),
        workingDays: Number(s.working_days),
        leaveDays: Number(s.leave_days),
        draftCount: Number(s.draft_count),
        submittedCount: Number(s.submitted_count),
        approvedCount: Number(s.approved_count),
        lockedCount: Number(s.locked_count),
      },
      orders: {
        received,
        delivered,
        returned: Number(s.returned),
        deliveryRatePct,
      },
      personalProfit: {
        incomeAed: filsToAedString(incomeFils),
        rentAed: filsToAedString(rentFils),
        fuelAed: filsToAedString(fuelFils),
        otherExpensesAed: filsToAedString(otherExpensesFils),
        expensesAed: filsToAedString(expensesFils),
        netProfitAed: filsToAedString(netProfitFils),
        marginPct,
      },
      companyCodIsolated: {
        codCollectedAed: filsToAedString(aedToFils(String(c.cod_collected))),
        codDepositedAed: filsToAedString(aedToFils(String(c.cod_deposited))),
        codVarianceAed: filsToAedString(aedToFils(String(c.cod_variance))),
        cancelCashAed: filsToAedString(aedToFils(String(c.cancel_cash))),
        includedInPersonalProfit: false,
      },
      drivers: driversRes.rows.map((d) => ({
        id: String(d.id),
        code: String(d.employee_code),
        nameEn: String(d.name_en),
        nameAr: String(d.name_ar),
      })),
      rules: rulesRes.rows.map((r) => ({
        id: String(r.id),
        version: Number(r.version),
        ruleName: String(r.rule_name),
        effectiveFrom: String(r.effective_from),
        effectiveTo: r.effective_to ? String(r.effective_to) : null,
        rentMode: String(r.rent_mode),
        rentPerDayAed: String(r.rent_per_day),
        fuelPerWorkdayAed: String(r.fuel_per_workday),
        perDeliveredAed: String(r.per_delivered_amount),
        orderReconcileMode: String(r.order_reconcile_mode),
      })),
    };
  } catch (error) {
    if (error instanceof DomainHttpError) throw error;
    console.error('Database query failed in getDashboardSummary');
    throw new Error('Failed to load dashboard metrics from PostgreSQL.', { cause: error });
  }
}

export async function listDailyRecords(actor: AuthUserContext, period = 'all'): Promise<DailyRecordView[]> {
  try {
    const scopedDriverId = resolveSessionDriverScope(actor);
    let start = '2000-01-01';
    let end = '2099-12-31';
    if (/^\d{4}-\d{2}$/.test(period)) {
      const [y, m] = period.split('-').map(Number);
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      start = `${period}-01`;
      end = `${period}-${String(lastDay).padStart(2, '0')}`;
    }

    const params = scopedDriverId ? [actor.companyId, start, end, scopedDriverId] : [actor.companyId, start, end];
    const driverClause = scopedDriverId ? `AND dwr.driver_id = $4` : '';

    const res = await pool.query(
      `SELECT
        dwr.id,
        dwr.work_date::text AS work_date,
        dwr.driver_id,
        dr.employee_code AS driver_code,
        dr.name_en AS driver_name_en,
        dr.name_ar AS driver_name_ar,
        dwr.rule_id,
        r.version AS rule_version,
        r.rule_name,
        r.rent_mode,
        dwr.day_type,
        dwr.status,
        COALESCE(dwr.notes, '') AS notes,
        dwr.submitted_at,
        dwr.approved_at,
        dwr.locked_at,
        dwr.updated_at,
        COALESCE(dm.orders_received, 0)::int AS orders_received,
        COALESCE(dm.orders_delivered, 0)::int AS orders_delivered,
        COALESCE(dm.orders_returned, 0)::int AS orders_returned,
        COALESCE(dm.orders_pending, 0)::int AS orders_pending,
        COALESCE(dm.orders_cancelled, 0)::int AS orders_cancelled,
        COALESCE(dm.accounted_total, 0)::int AS accounted_total,
        COALESCE(dm.discrepancy, 0)::int AS discrepancy,
        COALESCE((SELECT SUM(ie.amount) FROM income_entries ie WHERE ie.daily_work_record_id = dwr.id), 0)::text AS income_aed,
        COALESCE((SELECT SUM(ee.amount) FROM expense_entries ee JOIN expense_categories ec ON ec.id = ee.category_id WHERE ee.daily_work_record_id = dwr.id AND ec.code = 'RENT'), 0)::text AS rent_aed,
        COALESCE((SELECT SUM(ee.amount) FROM expense_entries ee JOIN expense_categories ec ON ec.id = ee.category_id WHERE ee.daily_work_record_id = dwr.id AND ec.code = 'FUEL'), 0)::text AS fuel_aed,
        COALESCE((SELECT SUM(ee.amount) FROM expense_entries ee WHERE ee.daily_work_record_id = dwr.id), 0)::text AS expenses_aed,
        COALESCE((SELECT SUM(ct.cod_collected) FROM cod_transactions ct WHERE ct.daily_work_record_id = dwr.id), 0)::text AS cod_collected_aed,
        COALESCE((SELECT SUM(ct.cod_deposited) FROM cod_transactions ct WHERE ct.daily_work_record_id = dwr.id), 0)::text AS cod_deposited_aed,
        COALESCE((SELECT SUM(ct.cod_variance) FROM cod_transactions ct WHERE ct.daily_work_record_id = dwr.id), 0)::text AS cod_variance_aed,
        COALESCE((SELECT SUM(ct.cancel_cash) FROM cod_transactions ct WHERE ct.daily_work_record_id = dwr.id), 0)::text AS cancel_cash_aed
      FROM daily_work_records dwr
      JOIN drivers dr ON dr.id = dwr.driver_id
      JOIN effective_dated_financial_rules r ON r.id = dwr.rule_id
      LEFT JOIN delivery_metrics dm ON dm.daily_work_record_id = dwr.id
      WHERE dwr.company_id = $1 AND dwr.work_date BETWEEN $2 AND $3 ${driverClause}
      ORDER BY dwr.work_date DESC, dr.employee_code ASC`,
      params,
    );

    return res.rows.map((row) => {
      const incFils = aedToFils(String(row.income_aed));
      const expFils = aedToFils(String(row.expenses_aed));
      return {
        id: String(row.id),
        workDate: String(row.work_date),
        driverId: String(row.driver_id),
        driverCode: String(row.driver_code),
        driverNameEn: String(row.driver_name_en),
        driverNameAr: String(row.driver_name_ar),
        ruleId: String(row.rule_id),
        ruleVersion: Number(row.rule_version),
        ruleName: String(row.rule_name),
        rentMode: String(row.rent_mode),
        dayType: row.day_type as DayType,
        status: row.status as DailyRecordView['status'],
        ordersReceived: Number(row.orders_received),
        ordersDelivered: Number(row.orders_delivered),
        ordersReturned: Number(row.orders_returned),
        ordersPending: Number(row.orders_pending),
        ordersCancelled: Number(row.orders_cancelled),
        accountedTotal: Number(row.accounted_total),
        discrepancy: Number(row.discrepancy),
        incomeAed: filsToAedString(incFils),
        rentAed: filsToAedString(aedToFils(String(row.rent_aed))),
        fuelAed: filsToAedString(aedToFils(String(row.fuel_aed))),
        expensesAed: filsToAedString(expFils),
        netResultAed: filsToAedString(incFils - expFils),
        codCollectedAed: filsToAedString(aedToFils(String(row.cod_collected_aed))),
        codDepositedAed: filsToAedString(aedToFils(String(row.cod_deposited_aed))),
        codVarianceAed: filsToAedString(aedToFils(String(row.cod_variance_aed))),
        cancelCashAed: filsToAedString(aedToFils(String(row.cancel_cash_aed))),
        notes: String(row.notes ?? ''),
        submittedAt: row.submitted_at ? new Date(row.submitted_at as string).toISOString() : null,
        approvedAt: row.approved_at ? new Date(row.approved_at as string).toISOString() : null,
        lockedAt: row.locked_at ? new Date(row.locked_at as string).toISOString() : null,
        updatedAt: new Date(row.updated_at as string).toISOString(),
      };
    });
  } catch (error) {
    if (error instanceof DomainHttpError) throw error;
    console.error('Database query failed in listDailyRecords');
    throw new Error('Failed to fetch daily work records.', { cause: error });
  }
}

export async function upsertDailyWorkEntry(
  actor: AuthUserContext,
  payload: DailyWorkEntryPayload,
  meta?: { idempotencyKey?: string; endpoint?: string; ipAddress?: string; requestId?: string },
): Promise<{ record: DailyRecordView; replayed: boolean; statusCode: number }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.workDate)) {
    throw new DomainHttpError(400, 'INVALID_DATE', 'workDate must be YYYY-MM-DD', 'تاريخ العمل يجب أن يكون بصيغة YYYY-MM-DD');
  }

  // Enforce server-session driver scoping: drivers can NEVER create or modify another driver's record
  let effectiveDriverId: string;
  if (actor.roleCode === 'driver') {
    const ownDriverId = resolveSessionDriverScope(actor)!;
    if (payload.driverId && payload.driverId !== ownDriverId) {
      await writeAuditLog({
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta?.ipAddress,
        action: 'authz.denied',
        entityType: 'daily_work_records',
        entityId: payload.id ?? payload.workDate,
        afterState: { attemptedDriverId: payload.driverId, sessionDriverId: ownDriverId },
        reason: 'Driver attempted to write record for another driver',
        requestId: meta?.requestId,
      });
      throw new DomainHttpError(
        403,
        'DRIVER_ISOLATION_VIOLATION',
        'Forbidden: drivers can access and submit only their own personal records.',
        'ممنوع: يمكن للمندوب الوصول إلى سجلاته الشخصية فقط.',
      );
    }
    effectiveDriverId = ownDriverId;
  } else {
    if (!payload.driverId) {
      throw new DomainHttpError(400, 'DRIVER_REQUIRED', 'driverId is required.', 'معرف المندوب مطلوب.');
    }
    effectiveDriverId = payload.driverId;
  }

  const codCollectedFils = aedToFils(payload.codCollectedAed || '0');
  const codDepositedFils = aedToFils(payload.codDepositedAed || '0');
  const cancelCashFils = aedToFils(payload.cancelCashAed || '0');

  const codCheck = reconcileCodTransaction({
    txDate: payload.workDate,
    codExpectedFils: codCollectedFils,
    codCollectedFils,
    codDepositedFils,
    cancelCashFils,
    codAdjustmentFils: 0,
  });
  if (!codCheck.valid) {
    throw new DomainHttpError(400, 'INVALID_COD', codCheck.errors[0], 'مبلغ إيداع COD لا يمكن أن يتجاوز التحصيل');
  }

  const endpoint = meta?.endpoint ?? (payload.id ? `PUT /api/daily-records/${payload.id}` : 'POST /api/daily-records');
  const requestHash = hashIdempotencyRequest({ ...payload, driverId: effectiveDriverId });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 0. Check transactional idempotency key if supplied
    if (meta?.idempotencyKey) {
      const idemRes = await client.query(
        `SELECT request_hash, response_status, response_body
         FROM idempotency_keys
         WHERE company_id = $1 AND user_id = $2 AND endpoint = $3 AND idempotency_key = $4
         FOR UPDATE`,
        [actor.companyId, actor.id, endpoint, meta.idempotencyKey],
      );
      if (idemRes.rows[0]) {
        const existingIdem = idemRes.rows[0];
        if (String(existingIdem.request_hash) !== requestHash) {
          throw new DomainHttpError(
            409,
            'IDEMPOTENCY_KEY_CONFLICT',
            'Idempotency-Key was already used with a different payload.',
            'مفتاح منع التكرار مستخدم مسبقاً ببيانات مختلفة.',
          );
        }
        await client.query('COMMIT');
        const body = existingIdem.response_body as { record: DailyRecordView };
        return { record: body.record, replayed: true, statusCode: Number(existingIdem.response_status) };
      }
    }

    // 1. Verify driver belongs strictly to actor.companyId
    const driverCheck = await client.query(
      `SELECT id FROM drivers WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL`,
      [effectiveDriverId, actor.companyId],
    );
    if (driverCheck.rows.length === 0) {
      throw new DomainHttpError(
        404,
        'DRIVER_NOT_FOUND',
        'Driver does not exist in authenticated company.',
        'المندوب غير موجود ضمن الشركة المصرح بها.',
      );
    }

    // 2. Resolve effective financial rule for workDate
    const ruleRes = await client.query(
      `SELECT * FROM effective_dated_financial_rules
       WHERE company_id = $1
         AND effective_from <= $2::date
         AND (effective_to IS NULL OR effective_to >= $2::date)
       ORDER BY (client_id IS NOT NULL) DESC, version DESC
       LIMIT 1`,
      [actor.companyId, payload.workDate],
    );
    if (ruleRes.rows.length === 0) {
      throw new DomainHttpError(
        400,
        'RULE_NOT_FOUND',
        `No effective financial rule covers ${payload.workDate}`,
        `لا توجد قاعدة مالية سارية تغطي تاريخ ${payload.workDate}`,
      );
    }
    const rule = rowToFinancialRule(ruleRes.rows[0]);

    // 3. Validate order reconciliation using active rule mode
    const orderRecon = reconcileOrders(
      {
        ordersReceived: payload.ordersReceived,
        ordersDelivered: payload.ordersDelivered,
        ordersReturned: payload.ordersReturned,
        ordersPending: payload.ordersPending,
        ordersCancelled: payload.ordersCancelled,
      },
      rule.orderReconcileMode,
    );
    if (!orderRecon.valid) {
      throw new DomainHttpError(400, 'ORDER_RECON_FAILED', orderRecon.errors[0], `خطأ مطابقة الطلبات: ${orderRecon.errors[0]}`);
    }

    // 4. Check existing record by id or (company, driver, workDate)
    const existingRes = payload.id
      ? await client.query(
          `SELECT dwr.*, dwr.work_date::text AS work_date_text, dm.orders_received, dm.orders_delivered, dm.orders_returned, dm.orders_pending, dm.orders_cancelled
           FROM daily_work_records dwr
           LEFT JOIN delivery_metrics dm ON dm.daily_work_record_id = dwr.id
           WHERE dwr.id = $1 AND dwr.company_id = $2
           FOR UPDATE OF dwr`,
          [payload.id, actor.companyId],
        )
      : await client.query(
          `SELECT dwr.*, dwr.work_date::text AS work_date_text, dm.orders_received, dm.orders_delivered, dm.orders_returned, dm.orders_pending, dm.orders_cancelled
           FROM daily_work_records dwr
           LEFT JOIN delivery_metrics dm ON dm.daily_work_record_id = dwr.id
           WHERE dwr.company_id = $1 AND dwr.driver_id = $2 AND dwr.work_date = $3::date
           FOR UPDATE OF dwr`,
          [actor.companyId, effectiveDriverId, payload.workDate],
        );

    const existing = existingRes.rows[0];
    if (payload.id && !existing) {
      throw new DomainHttpError(404, 'NOT_FOUND', 'Daily record not found.', 'السجل اليومي غير موجود.');
    }
    if (existing && actor.roleCode === 'driver' && String(existing.driver_id) !== effectiveDriverId) {
      await writeAuditLog({
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta?.ipAddress,
        action: 'authz.denied',
        entityType: 'daily_work_records',
        entityId: String(existing.id),
        reason: 'Driver attempted to modify another driver record by ID',
        requestId: meta?.requestId,
      });
      throw new DomainHttpError(403, 'DRIVER_ISOLATION_VIOLATION', 'Forbidden: cannot modify another driver record.', 'ممنوع: لا يمكنك تعديل سجل مندوب آخر.');
    }
    if (existing && (existing.status === 'locked' || existing.status === 'archived')) {
      throw new DomainHttpError(
        409,
        'RECORD_LOCKED',
        `Daily record for ${existing.work_date_text} is locked and cannot be edited.`,
        `سجل يوم ${existing.work_date_text} مقفل ولا يمكن تعديله بعد القفل.`,
      );
    }
    if (existing && existing.status === 'approved' && actor.roleCode === 'driver') {
      throw new DomainHttpError(403, 'FORBIDDEN_EDIT_APPROVED', 'Approved records cannot be modified by driver.', 'لا يمكن للمندوب تعديل سجل معتمد.');
    }

    // 5. Compute pure integer-fils accounting result
    const computed = computeDailyAccounting(
      {
        workDate: payload.workDate,
        dayType: payload.dayType,
        ordersReceived: payload.ordersReceived,
        ordersDelivered: payload.ordersDelivered,
        ordersReturned: payload.ordersReturned,
      },
      rule,
    );

    const catRes = await client.query(
      `SELECT id, code FROM expense_categories WHERE company_id = $1 AND code IN ('RENT', 'FUEL')`,
      [actor.companyId],
    );
    const catMap = new Map(catRes.rows.map((r) => [String(r.code), String(r.id)]));
    const rentCatId = catMap.get('RENT');
    const fuelCatId = catMap.get('FUEL');
    if (!rentCatId || !fuelCatId) {
      throw new Error('System expense categories RENT/FUEL are missing.');
    }

    let dwrId: string;
    const isUpdate = Boolean(existing);

    if (existing) {
      dwrId = String(existing.id);
      await client.query(
        `UPDATE daily_work_records
         SET day_type = $1, rule_id = $2, notes = $3, updated_by = $4, updated_at = now()
         WHERE id = $5`,
        [payload.dayType, rule.id, payload.notes, actor.id, dwrId],
      );

      await client.query(
        `INSERT INTO delivery_metrics (
           daily_work_record_id, orders_received, orders_assigned, orders_delivered, orders_returned, orders_pending, orders_cancelled
         ) VALUES ($1, $2, $2, $3, $4, $5, $6)
         ON CONFLICT (daily_work_record_id) DO UPDATE SET
           orders_received = EXCLUDED.orders_received,
           orders_assigned = EXCLUDED.orders_assigned,
           orders_delivered = EXCLUDED.orders_delivered,
           orders_returned = EXCLUDED.orders_returned,
           orders_pending = EXCLUDED.orders_pending,
           orders_cancelled = EXCLUDED.orders_cancelled,
           updated_at = now()`,
        [
          dwrId,
          payload.ordersReceived,
          payload.ordersDelivered,
          payload.ordersReturned,
          payload.ordersPending,
          payload.ordersCancelled,
        ],
      );
    } else {
      const insDwr = await client.query(
        `INSERT INTO daily_work_records (
           company_id, work_date, driver_id, rule_id, day_type, status, notes, source_type, created_by, updated_by
         ) VALUES ($1, $2::date, $3, $4, $5, 'draft', $6, 'manual', $7, $7)
         RETURNING id`,
        [actor.companyId, payload.workDate, effectiveDriverId, rule.id, payload.dayType, payload.notes, actor.id],
      );
      dwrId = String(insDwr.rows[0].id);

      await client.query(
        `INSERT INTO delivery_metrics (
           daily_work_record_id, orders_received, orders_assigned, orders_delivered, orders_returned, orders_pending, orders_cancelled
         ) VALUES ($1, $2, $2, $3, $4, $5, $6)`,
        [
          dwrId,
          payload.ordersReceived,
          payload.ordersDelivered,
          payload.ordersReturned,
          payload.ordersPending,
          payload.ordersCancelled,
        ],
      );
    }

    // 6. Upsert linked operational ledger entries (never DELETE due to trg_no_delete_*)
    const incomeAed = filsToAedString(computed.totalIncomeFils);
    const existingIncome = await client.query(
      `SELECT id FROM income_entries WHERE daily_work_record_id = $1 AND reverses_entry_id IS NULL LIMIT 1`,
      [dwrId],
    );
    if (existingIncome.rows[0]) {
      await client.query(
        `UPDATE income_entries
         SET amount = $1::numeric(14,2), description = $2, updated_by = $3, updated_at = now()
         WHERE id = $4`,
        [incomeAed, `Daily commission (${payload.ordersDelivered} delivered)`, actor.id, existingIncome.rows[0].id],
      );
    } else {
      await client.query(
        `INSERT INTO income_entries (
           company_id, driver_id, daily_work_record_id, entry_date, income_type, amount, description, approval_status, created_by, updated_by
         ) VALUES ($1, $2, $3, $4::date, 'commission_expected', $5::numeric(14,2), $6, 'pending', $7, $7)`,
        [
          actor.companyId,
          effectiveDriverId,
          dwrId,
          payload.workDate,
          incomeAed,
          `Daily commission (${payload.ordersDelivered} delivered)`,
          actor.id,
        ],
      );
    }

    const rentAed = filsToAedString(computed.rentFils);
    const existingRent = await client.query(
      `SELECT id FROM expense_entries WHERE daily_work_record_id = $1 AND category_id = $2 AND reverses_entry_id IS NULL LIMIT 1`,
      [dwrId, rentCatId],
    );
    if (existingRent.rows[0]) {
      await client.query(
        `UPDATE expense_entries
         SET amount = $1::numeric(14,2), description = $2, updated_by = $3, updated_at = now()
         WHERE id = $4`,
        [rentAed, `Vehicle rent (Rule v${rule.version}: ${rule.rentMode})`, actor.id, existingRent.rows[0].id],
      );
    } else {
      await client.query(
        `INSERT INTO expense_entries (
           company_id, driver_id, daily_work_record_id, category_id, entry_date, amount,
           payment_method, payer, description, payment_status, approval_status, created_by, updated_by
         ) VALUES ($1, $2, $3, $4, $5::date, $6::numeric(14,2), 'salary_offset', 'driver', $7, 'paid', 'pending', $8, $8)`,
        [
          actor.companyId,
          effectiveDriverId,
          dwrId,
          rentCatId,
          payload.workDate,
          rentAed,
          `Vehicle rent (Rule v${rule.version}: ${rule.rentMode})`,
          actor.id,
        ],
      );
    }

    const fuelAed = filsToAedString(computed.fuelFils);
    const existingFuel = await client.query(
      `SELECT id FROM expense_entries WHERE daily_work_record_id = $1 AND category_id = $2 AND reverses_entry_id IS NULL LIMIT 1`,
      [dwrId, fuelCatId],
    );
    if (existingFuel.rows[0]) {
      await client.query(
        `UPDATE expense_entries
         SET amount = $1::numeric(14,2), description = $2, updated_by = $3, updated_at = now()
         WHERE id = $4`,
        [fuelAed, `Daily fuel allocation (${payload.dayType})`, actor.id, existingFuel.rows[0].id],
      );
    } else {
      await client.query(
        `INSERT INTO expense_entries (
           company_id, driver_id, daily_work_record_id, category_id, entry_date, amount,
           payment_method, payer, description, payment_status, approval_status, created_by, updated_by
         ) VALUES ($1, $2, $3, $4, $5::date, $6::numeric(14,2), 'cash', 'driver', $7, 'paid', 'pending', $8, $8)`,
        [
          actor.companyId,
          effectiveDriverId,
          dwrId,
          fuelCatId,
          payload.workDate,
          fuelAed,
          `Daily fuel allocation (${payload.dayType})`,
          actor.id,
        ],
      );
    }

    // 7. Physically isolated COD & Cancel Cash ledger row
    const codCollectedAed = filsToAedString(codCollectedFils);
    const codDepositedAed = filsToAedString(codDepositedFils);
    const cancelCashAed = filsToAedString(cancelCashFils);
    const codStatus = codCheck.status === 'adjusted' ? 'adjusted' : codCheck.status;
    const existingCod = await client.query(
      `SELECT id FROM cod_transactions WHERE daily_work_record_id = $1 AND reverses_tx_id IS NULL LIMIT 1`,
      [dwrId],
    );
    if (existingCod.rows[0]) {
      await client.query(
        `UPDATE cod_transactions
         SET cod_expected = $1::numeric(14,2), cod_collected = $1::numeric(14,2),
             cod_deposited = $2::numeric(14,2), cancel_cash = $3::numeric(14,2),
             reconciliation_status = $4, updated_by = $5, updated_at = now()
         WHERE id = $6`,
        [codCollectedAed, codDepositedAed, cancelCashAed, codStatus, actor.id, existingCod.rows[0].id],
      );
    } else if (codCollectedFils > 0 || codDepositedFils > 0 || cancelCashFils > 0) {
      await client.query(
        `INSERT INTO cod_transactions (
           company_id, driver_id, daily_work_record_id, tx_date,
           cod_expected, cod_collected, cod_deposited, cancel_cash, reconciliation_status, created_by, updated_by
         ) VALUES ($1, $2, $3, $4::date, $5::numeric(14,2), $5::numeric(14,2), $6::numeric(14,2), $7::numeric(14,2), $8, $9, $9)`,
        [
          actor.companyId,
          effectiveDriverId,
          dwrId,
          payload.workDate,
          codCollectedAed,
          codDepositedAed,
          cancelCashAed,
          codStatus,
          actor.id,
        ],
      );
    }

    // 8. Append immutable audit log entry inside same transaction
    const beforeState = existing
      ? {
          workDate: String(existing.work_date_text),
          dayType: existing.day_type,
          status: existing.status,
          ordersReceived: Number(existing.orders_received ?? 0),
          ordersDelivered: Number(existing.orders_delivered ?? 0),
          ordersReturned: Number(existing.orders_returned ?? 0),
          ordersPending: Number(existing.orders_pending ?? 0),
          ordersCancelled: Number(existing.orders_cancelled ?? 0),
          notes: existing.notes ?? '',
        }
      : null;

    const afterState = {
      workDate: payload.workDate,
      dayType: payload.dayType,
      status: existing?.status ?? 'draft',
      ordersReceived: payload.ordersReceived,
      ordersDelivered: payload.ordersDelivered,
      ordersReturned: payload.ordersReturned,
      ordersPending: payload.ordersPending,
      ordersCancelled: payload.ordersCancelled,
      incomeAed,
      expensesAed: filsToAedString(computed.totalExpensesFils),
      netResultAed: filsToAedString(computed.netResultFils),
      codCollectedAed,
      cancelCashAed,
      notes: payload.notes,
    };

    const auditEntry = buildAuditEntry({
      companyId: actor.companyId,
      actorId: actor.id,
      actorRole: actor.roleCode,
      action: isUpdate ? 'daily_work.updated' : 'daily_work.created',
      entityType: 'daily_work_records',
      entityId: dwrId,
      beforeState,
      afterState,
      reason: isUpdate ? 'Operational update' : 'Initial entry',
    });

    await client.query(
      `INSERT INTO audit_logs (
         company_id, actor_id, actor_role, ip_address, action, entity_type, entity_id, before_state, after_state, reason, request_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11)`,
      [
        auditEntry.companyId,
        auditEntry.actorId,
        auditEntry.actorRole,
        meta?.ipAddress ?? null,
        auditEntry.action,
        auditEntry.entityType,
        auditEntry.entityId,
        auditEntry.beforeState ? JSON.stringify(auditEntry.beforeState) : null,
        JSON.stringify(auditEntry.afterState),
        auditEntry.reason,
        meta?.requestId ?? null,
      ],
    );

    // Fetch saved record inside same transaction snapshot before storing idempotency response
    const savedRes = await client.query(
      `SELECT
        dwr.id,
        dwr.work_date::text AS work_date,
        dwr.driver_id,
        dr.employee_code AS driver_code,
        dr.name_en AS driver_name_en,
        dr.name_ar AS driver_name_ar,
        dwr.rule_id,
        r.version AS rule_version,
        r.rule_name,
        r.rent_mode,
        dwr.day_type,
        dwr.status,
        COALESCE(dwr.notes, '') AS notes,
        dwr.submitted_at,
        dwr.approved_at,
        dwr.locked_at,
        dwr.updated_at,
        COALESCE(dm.orders_received, 0)::int AS orders_received,
        COALESCE(dm.orders_delivered, 0)::int AS orders_delivered,
        COALESCE(dm.orders_returned, 0)::int AS orders_returned,
        COALESCE(dm.orders_pending, 0)::int AS orders_pending,
        COALESCE(dm.orders_cancelled, 0)::int AS orders_cancelled,
        COALESCE(dm.accounted_total, 0)::int AS accounted_total,
        COALESCE(dm.discrepancy, 0)::int AS discrepancy,
        COALESCE((SELECT SUM(ie.amount) FROM income_entries ie WHERE ie.daily_work_record_id = dwr.id), 0)::text AS income_aed,
        COALESCE((SELECT SUM(ee.amount) FROM expense_entries ee JOIN expense_categories ec ON ec.id = ee.category_id WHERE ee.daily_work_record_id = dwr.id AND ec.code = 'RENT'), 0)::text AS rent_aed,
        COALESCE((SELECT SUM(ee.amount) FROM expense_entries ee JOIN expense_categories ec ON ec.id = ee.category_id WHERE ee.daily_work_record_id = dwr.id AND ec.code = 'FUEL'), 0)::text AS fuel_aed,
        COALESCE((SELECT SUM(ee.amount) FROM expense_entries ee WHERE ee.daily_work_record_id = dwr.id), 0)::text AS expenses_aed,
        COALESCE((SELECT SUM(ct.cod_collected) FROM cod_transactions ct WHERE ct.daily_work_record_id = dwr.id), 0)::text AS cod_collected_aed,
        COALESCE((SELECT SUM(ct.cod_deposited) FROM cod_transactions ct WHERE ct.daily_work_record_id = dwr.id), 0)::text AS cod_deposited_aed,
        COALESCE((SELECT SUM(ct.cod_variance) FROM cod_transactions ct WHERE ct.daily_work_record_id = dwr.id), 0)::text AS cod_variance_aed,
        COALESCE((SELECT SUM(ct.cancel_cash) FROM cod_transactions ct WHERE ct.daily_work_record_id = dwr.id), 0)::text AS cancel_cash_aed
      FROM daily_work_records dwr
      JOIN drivers dr ON dr.id = dwr.driver_id
      JOIN effective_dated_financial_rules r ON r.id = dwr.rule_id
      LEFT JOIN delivery_metrics dm ON dm.daily_work_record_id = dwr.id
      WHERE dwr.id = $1`,
      [dwrId],
    );
    const row = savedRes.rows[0];
    const incFils = aedToFils(String(row.income_aed));
    const expFils = aedToFils(String(row.expenses_aed));
    const saved: DailyRecordView = {
      id: String(row.id),
      workDate: String(row.work_date),
      driverId: String(row.driver_id),
      driverCode: String(row.driver_code),
      driverNameEn: String(row.driver_name_en),
      driverNameAr: String(row.driver_name_ar),
      ruleId: String(row.rule_id),
      ruleVersion: Number(row.rule_version),
      ruleName: String(row.rule_name),
      rentMode: String(row.rent_mode),
      dayType: row.day_type as DayType,
      status: row.status as DailyRecordView['status'],
      ordersReceived: Number(row.orders_received),
      ordersDelivered: Number(row.orders_delivered),
      ordersReturned: Number(row.orders_returned),
      ordersPending: Number(row.orders_pending),
      ordersCancelled: Number(row.orders_cancelled),
      accountedTotal: Number(row.accounted_total),
      discrepancy: Number(row.discrepancy),
      incomeAed: filsToAedString(incFils),
      rentAed: filsToAedString(aedToFils(String(row.rent_aed))),
      fuelAed: filsToAedString(aedToFils(String(row.fuel_aed))),
      expensesAed: filsToAedString(expFils),
      netResultAed: filsToAedString(incFils - expFils),
      codCollectedAed: filsToAedString(aedToFils(String(row.cod_collected_aed))),
      codDepositedAed: filsToAedString(aedToFils(String(row.cod_deposited_aed))),
      codVarianceAed: filsToAedString(aedToFils(String(row.cod_variance_aed))),
      cancelCashAed: filsToAedString(aedToFils(String(row.cancel_cash_aed))),
      notes: String(row.notes ?? ''),
      submittedAt: row.submitted_at ? new Date(row.submitted_at as string).toISOString() : null,
      approvedAt: row.approved_at ? new Date(row.approved_at as string).toISOString() : null,
      lockedAt: row.locked_at ? new Date(row.locked_at as string).toISOString() : null,
      updatedAt: new Date(row.updated_at as string).toISOString(),
    };

    const statusCode = isUpdate ? 200 : 201;
    if (meta?.idempotencyKey) {
      await client.query(
        `INSERT INTO idempotency_keys (company_id, user_id, endpoint, idempotency_key, request_hash, response_status, response_body)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
        [actor.companyId, actor.id, endpoint, meta.idempotencyKey, requestHash, statusCode, JSON.stringify({ record: saved })],
      );
    }

    await client.query('COMMIT');
    return { record: saved, replayed: false, statusCode };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error instanceof DomainHttpError) throw error;
    const pgErr = error as { code?: string; message?: string };
    if (pgErr?.message?.includes('CLOSED')) {
      throw new DomainHttpError(409, 'PERIOD_CLOSED', pgErr.message, 'الفترة المحاسبية مقفلة ولا تسمح بالتعديل.');
    }
    if (pgErr?.message?.includes('chk_delivery_no_over_allocation')) {
      throw new DomainHttpError(
        400,
        'ORDER_OVER_ALLOCATION',
        'Order over-allocation rejected by PostgreSQL constraint.',
        'رفضت قاعدة البيانات التوزيع الزائد للطلبات عن المستلم.',
      );
    }
    console.error('Database transaction failed in upsertDailyWorkEntry');
    throw new Error('Failed to persist daily work entry.', { cause: error });
  } finally {
    client.release();
  }
}

export async function transitionDailyWorkStatus(
  actor: AuthUserContext,
  recordId: string,
  targetStatus: 'submitted' | 'approved' | 'locked',
  meta?: { reason?: string; idempotencyKey?: string; endpoint?: string; ipAddress?: string; requestId?: string },
): Promise<{ record: DailyRecordView; replayed: boolean }> {
  const endpoint = meta?.endpoint ?? `POST /api/daily-records/${recordId}/${targetStatus}`;
  const requestHash = hashIdempotencyRequest({ recordId, targetStatus, reason: meta?.reason ?? null });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (meta?.idempotencyKey) {
      const idemRes = await client.query(
        `SELECT request_hash, response_body
         FROM idempotency_keys
         WHERE company_id = $1 AND user_id = $2 AND endpoint = $3 AND idempotency_key = $4
         FOR UPDATE`,
        [actor.companyId, actor.id, endpoint, meta.idempotencyKey],
      );
      if (idemRes.rows[0]) {
        if (String(idemRes.rows[0].request_hash) !== requestHash) {
          throw new DomainHttpError(
            409,
            'IDEMPOTENCY_KEY_CONFLICT',
            'Idempotency-Key was already used for a different workflow request.',
            'مفتاح منع التكرار مستخدم مسبقاً لعملية مختلفة.',
          );
        }
        await client.query('COMMIT');
        const body = idemRes.rows[0].response_body as { record: DailyRecordView };
        return { record: body.record, replayed: true };
      }
    }

    const recRes = await client.query(
      `SELECT dwr.*, dwr.work_date::text AS work_date_text
       FROM daily_work_records dwr
       WHERE dwr.id = $1 AND dwr.company_id = $2
       FOR UPDATE OF dwr`,
      [recordId, actor.companyId],
    );
    const rec = recRes.rows[0];
    if (!rec) {
      throw new DomainHttpError(404, 'NOT_FOUND', 'Daily record not found.', 'السجل اليومي غير موجود.');
    }

    if (actor.roleCode === 'driver' && String(rec.driver_id) !== resolveSessionDriverScope(actor)) {
      await writeAuditLog({
        companyId: actor.companyId,
        actorId: actor.id,
        actorRole: actor.roleCode,
        ipAddress: meta?.ipAddress,
        action: 'authz.denied',
        entityType: 'daily_work_records',
        entityId: recordId,
        reason: 'Driver attempted workflow transition on another driver record',
        requestId: meta?.requestId,
      });
      throw new DomainHttpError(403, 'DRIVER_ISOLATION_VIOLATION', 'Forbidden: cannot transition another driver record.', 'ممنوع: لا يمكنك تغيير حالة سجل مندوب آخر.');
    }

    const currentStatus = String(rec.status);
    const allowedMap: Record<string, string> = {
      submitted: 'draft',
      approved: 'submitted',
      locked: 'approved',
    };
    if (allowedMap[targetStatus] !== currentStatus) {
      throw new DomainHttpError(
        409,
        'INVALID_TRANSITION',
        `Cannot transition daily record from "${currentStatus}" to "${targetStatus}".`,
        `لا يمكن الانتقال من حالة "${currentStatus}" إلى "${targetStatus}".`,
      );
    }

    if (targetStatus === 'submitted') {
      await client.query(
        `UPDATE daily_work_records
         SET status = 'submitted', submitted_by = $1, submitted_at = now(), updated_by = $1, updated_at = now()
         WHERE id = $2`,
        [actor.id, recordId],
      );
    } else if (targetStatus === 'approved') {
      await client.query(
        `UPDATE daily_work_records
         SET status = 'approved', approved_by = $1, approved_at = now(), updated_by = $1, updated_at = now()
         WHERE id = $2`,
        [actor.id, recordId],
      );
      await client.query(
        `UPDATE income_entries SET approval_status = 'approved', updated_by = $1, updated_at = now() WHERE daily_work_record_id = $2`,
        [actor.id, recordId],
      );
      await client.query(
        `UPDATE expense_entries SET approval_status = 'approved', updated_by = $1, updated_at = now() WHERE daily_work_record_id = $2`,
        [actor.id, recordId],
      );
    } else if (targetStatus === 'locked') {
      await client.query(
        `UPDATE daily_work_records
         SET status = 'locked', locked_by = $1, locked_at = now(), updated_by = $1, updated_at = now()
         WHERE id = $2`,
        [actor.id, recordId],
      );
    }

    await client.query(
      `INSERT INTO approvals (company_id, entity_type, entity_id, action, actor_id, reason)
       VALUES ($1, 'daily_work_records', $2, $3, $4, $5)`,
      [actor.companyId, recordId, targetStatus, actor.id, meta?.reason ?? `Status transitioned to ${targetStatus}`],
    );

    await client.query(
      `INSERT INTO audit_logs (
         company_id, actor_id, actor_role, ip_address, action, entity_type, entity_id, before_state, after_state, reason, request_id
       ) VALUES ($1, $2, $3, $4, $5, 'daily_work_records', $6, $7::jsonb, $8::jsonb, $9, $10)`,
      [
        actor.companyId,
        actor.id,
        actor.roleCode,
        meta?.ipAddress ?? null,
        `daily_work.${targetStatus}`,
        recordId,
        JSON.stringify({ status: currentStatus }),
        JSON.stringify({ status: targetStatus }),
        meta?.reason ?? `Transitioned ${currentStatus} -> ${targetStatus}`,
        meta?.requestId ?? null,
      ],
    );

    const workMonth = String(rec.work_date_text).slice(0, 7);
    const updatedList = await listDailyRecords(actor, workMonth);
    const updatedFromPool = updatedList.find((r) => r.id === recordId);

    // Query within same client so status reflects uncommitted update
    const updatedRes = await client.query(
      `SELECT dwr.status, dwr.submitted_at, dwr.approved_at, dwr.locked_at, dwr.updated_at FROM daily_work_records dwr WHERE dwr.id = $1`,
      [recordId],
    );
    const baseRow = updatedFromPool ?? (await listDailyRecords(actor, 'all')).find((r) => r.id === recordId);
    if (!baseRow) throw new Error('Transitioned record missing.');
    const u = updatedRes.rows[0];
    const updated: DailyRecordView = {
      ...baseRow,
      status: u.status as DailyRecordView['status'],
      submittedAt: u.submitted_at ? new Date(u.submitted_at as string).toISOString() : null,
      approvedAt: u.approved_at ? new Date(u.approved_at as string).toISOString() : null,
      lockedAt: u.locked_at ? new Date(u.locked_at as string).toISOString() : null,
      updatedAt: new Date(u.updated_at as string).toISOString(),
    };

    if (meta?.idempotencyKey) {
      await client.query(
        `INSERT INTO idempotency_keys (company_id, user_id, endpoint, idempotency_key, request_hash, response_status, response_body)
         VALUES ($1, $2, $3, $4, $5, 200, $6::jsonb)`,
        [actor.companyId, actor.id, endpoint, meta.idempotencyKey, requestHash, JSON.stringify({ record: updated })],
      );
    }

    await client.query('COMMIT');
    return { record: updated, replayed: false };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error instanceof DomainHttpError) throw error;
    console.error('Database transaction failed in transitionDailyWorkStatus');
    throw new Error('Failed to transition daily record status.', { cause: error });
  } finally {
    client.release();
  }
}

export async function getAuditHistory(actor: AuthUserContext, entityId?: string) {
  if (actor.roleCode !== 'owner' && !actor.permissions.includes('audit:read')) {
    await writeAuditLog({
      companyId: actor.companyId,
      actorId: actor.id,
      actorRole: actor.roleCode,
      action: 'authz.denied',
      entityType: 'audit_logs',
      entityId: entityId ?? 'global',
      reason: 'Missing audit:read permission',
    });
    throw new DomainHttpError(
      403,
      'FORBIDDEN_AUDIT_READ',
      'Forbidden: missing audit:read permission.',
      'ممنوع: لا تملك صلاحية قراءة سجل التدقيق.',
    );
  }

  try {
    const params: unknown[] = [actor.companyId];
    const entityClause = entityId ? `AND al.entity_id = $2` : '';
    if (entityId) params.push(entityId);

    const res = await pool.query(
      `SELECT
        al.id,
        al.occurred_at,
        al.actor_role,
        al.action,
        al.entity_type,
        al.entity_id,
        al.before_state,
        al.after_state,
        al.reason,
        COALESCE(u.name, 'System') AS actor_name,
        COALESCE(u.email, '') AS actor_email
      FROM audit_logs al
      LEFT JOIN users u ON u.id = al.actor_id
      WHERE al.company_id = $1 ${entityClause}
      ORDER BY al.occurred_at DESC, al.id DESC
      LIMIT 40`,
      params,
    );

    return res.rows.map((r) => ({
      id: Number(r.id),
      occurredAt: new Date(r.occurred_at as string).toISOString(),
      actorRole: r.actor_role ? String(r.actor_role) : 'system',
      actorName: String(r.actor_name),
      actorEmail: maskEmail(String(r.actor_email)),
      action: String(r.action),
      entityType: String(r.entity_type),
      entityId: String(r.entity_id),
      beforeState: r.before_state as Record<string, unknown> | null,
      afterState: r.after_state as Record<string, unknown> | null,
      reason: r.reason ? String(r.reason) : null,
    }));
  } catch (error) {
    if (error instanceof DomainHttpError) throw error;
    console.error('Database query failed in getAuditHistory');
    throw new Error('Failed to load audit history.', { cause: error });
  }
}
