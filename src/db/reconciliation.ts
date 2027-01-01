import { pool } from './index.ts';

export interface ReconciliationPeriodSummary {
  period: string;
  ruleNames: string[];
  rentPolicies: string[];
  totalDays: number;
  lockedDays: number;
  workdays: number;
  offDays: number;
  ordersReceived: number;
  ordersDelivered: number;
  ordersReturned: number;
  orderDiscrepancySum: number;
  incomeAed: string;
  rentExpenseAed: string;
  fuelExpenseAed: string;
  otherExpenseAed: string;
  totalExpenseAed: string;
  netProfitAed: string;
  codCollectedAed: string;
  codDepositedAed: string;
  cancelCashAed: string;
  codVarianceAed: string;
}

export interface ReconciliationVarianceRow {
  txDate: string;
  codCollectedAed: string;
  codDepositedAed: string;
  cancelCashAed: string;
  codVarianceAed: string;
  isSummaryBaseline: boolean;
  depositReference: string | null;
  notes: string | null;
}

export interface ReconciliationAuditReport {
  generatedAt: string;
  companyId: string;
  activeTriggersCount: number;
  periods: ReconciliationPeriodSummary[];
  integrityChecks: {
    orphanIncomeEntries: number;
    orphanExpenseEntries: number;
    orphanCodTransactions: number;
    duplicateDailyRecords: number;
    nonzeroOrderDiscrepancies: number;
    nonzeroCodVariances: number;
  };
  codVarianceExplanations: ReconciliationVarianceRow[];
  findings: Array<{
    severity: 'ok' | 'warning' | 'info';
    code: string;
    titleEn: string;
    titleAr: string;
    detailEn: string;
    detailAr: string;
  }>;
}

export async function runAccountingReconciliationAudit(companyId: string): Promise<ReconciliationAuditReport> {
  const [periodsRes, checksRes, varianceRowsRes, triggersRes] = await Promise.all([
    pool.query<{
      period: string;
      rule_names: string[] | null;
      rent_policies: string[] | null;
      total_days: string;
      locked_days: string;
      workdays: string;
      off_days: string;
      orders_received: string;
      orders_delivered: string;
      orders_returned: string;
      order_discrepancy_sum: string;
      income_aed: string;
      rent_aed: string;
      fuel_aed: string;
      other_aed: string;
      total_expense_aed: string;
      cod_collected_aed: string;
      cod_deposited_aed: string;
      cancel_cash_aed: string;
      cod_variance_aed: string;
    }>(
      `WITH daily AS (
         SELECT
           to_char(d.work_date, 'YYYY-MM') AS period,
           COUNT(*)::int AS total_days,
           COUNT(*) FILTER (WHERE d.status = 'locked')::int AS locked_days,
           COUNT(*) FILTER (WHERE d.day_type = 'workday')::int AS workdays,
           COUNT(*) FILTER (WHERE d.day_type <> 'workday')::int AS off_days,
           ARRAY_REMOVE(ARRAY_AGG(DISTINCT r.rule_name), NULL) AS rule_names,
           ARRAY_REMOVE(ARRAY_AGG(DISTINCT r.rent_mode::text), NULL) AS rent_policies
         FROM daily_work_records d
         LEFT JOIN effective_dated_financial_rules r ON r.id = d.rule_id
         WHERE d.company_id = $1
         GROUP BY 1
       ),
       metrics AS (
         SELECT
           to_char(d.work_date, 'YYYY-MM') AS period,
           COALESCE(SUM(m.orders_received), 0)::int AS orders_received,
           COALESCE(SUM(m.orders_delivered), 0)::int AS orders_delivered,
           COALESCE(SUM(m.orders_returned), 0)::int AS orders_returned,
           COALESCE(SUM(m.discrepancy), 0)::int AS order_discrepancy_sum
         FROM delivery_metrics m
         JOIN daily_work_records d ON d.id = m.daily_work_record_id
         WHERE d.company_id = $1
         GROUP BY 1
       ),
       inc AS (
         SELECT
           to_char(i.entry_date, 'YYYY-MM') AS period,
           COALESCE(SUM(i.amount), 0)::numeric(14,2) AS income_aed
         FROM income_entries i
         WHERE i.company_id = $1
         GROUP BY 1
       ),
       exp AS (
         SELECT
           to_char(e.entry_date, 'YYYY-MM') AS period,
           COALESCE(SUM(e.amount) FILTER (WHERE c.code = 'RENT'), 0)::numeric(14,2) AS rent_aed,
           COALESCE(SUM(e.amount) FILTER (WHERE c.code = 'FUEL'), 0)::numeric(14,2) AS fuel_aed,
           COALESCE(SUM(e.amount) FILTER (WHERE c.code NOT IN ('RENT', 'FUEL')), 0)::numeric(14,2) AS other_aed,
           COALESCE(SUM(e.amount), 0)::numeric(14,2) AS total_expense_aed
         FROM expense_entries e
         JOIN expense_categories c ON c.id = e.category_id
         WHERE e.company_id = $1
         GROUP BY 1
       ),
       cod AS (
         SELECT
           to_char(t.tx_date, 'YYYY-MM') AS period,
           COALESCE(SUM(t.cod_collected), 0)::numeric(14,2) AS cod_collected_aed,
           COALESCE(SUM(t.cod_deposited), 0)::numeric(14,2) AS cod_deposited_aed,
           COALESCE(SUM(t.cancel_cash), 0)::numeric(14,2) AS cancel_cash_aed,
           COALESCE(SUM(t.cod_variance), 0)::numeric(14,2) AS cod_variance_aed
         FROM cod_transactions t
         WHERE t.company_id = $1
         GROUP BY 1
       )
       SELECT
         d.period,
         d.rule_names,
         d.rent_policies,
         d.total_days::text,
         d.locked_days::text,
         d.workdays::text,
         d.off_days::text,
         COALESCE(m.orders_received, 0)::text AS orders_received,
         COALESCE(m.orders_delivered, 0)::text AS orders_delivered,
         COALESCE(m.orders_returned, 0)::text AS orders_returned,
         COALESCE(m.order_discrepancy_sum, 0)::text AS order_discrepancy_sum,
         COALESCE(inc.income_aed, 0)::numeric(14,2)::text AS income_aed,
         COALESCE(exp.rent_aed, 0)::numeric(14,2)::text AS rent_aed,
         COALESCE(exp.fuel_aed, 0)::numeric(14,2)::text AS fuel_aed,
         COALESCE(exp.other_aed, 0)::numeric(14,2)::text AS other_aed,
         COALESCE(exp.total_expense_aed, 0)::numeric(14,2)::text AS total_expense_aed,
         COALESCE(cod.cod_collected_aed, 0)::numeric(14,2)::text AS cod_collected_aed,
         COALESCE(cod.cod_deposited_aed, 0)::numeric(14,2)::text AS cod_deposited_aed,
         COALESCE(cod.cancel_cash_aed, 0)::numeric(14,2)::text AS cancel_cash_aed,
         COALESCE(cod.cod_variance_aed, 0)::numeric(14,2)::text AS cod_variance_aed
       FROM daily d
       LEFT JOIN metrics m ON m.period = d.period
       LEFT JOIN inc ON inc.period = d.period
       LEFT JOIN exp ON exp.period = d.period
       LEFT JOIN cod ON cod.period = d.period
       ORDER BY d.period ASC`,
      [companyId],
    ),
    pool.query<{
      orphan_income: string;
      orphan_expenses: string;
      orphan_cod: string;
      duplicate_daily: string;
      nonzero_order_disc: string;
      nonzero_cod_var: string;
    }>(
      `SELECT
         (SELECT COUNT(*)::text FROM income_entries i WHERE i.company_id = $1 AND i.daily_work_record_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM daily_work_records d WHERE d.id = i.daily_work_record_id)) AS orphan_income,
         (SELECT COUNT(*)::text FROM expense_entries e WHERE e.company_id = $1 AND e.daily_work_record_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM daily_work_records d WHERE d.id = e.daily_work_record_id)) AS orphan_expenses,
         (SELECT COUNT(*)::text FROM cod_transactions c WHERE c.company_id = $1 AND c.daily_work_record_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM daily_work_records d WHERE d.id = c.daily_work_record_id)) AS orphan_cod,
         (SELECT COUNT(*)::text FROM (SELECT driver_id, work_date FROM daily_work_records WHERE company_id = $1 GROUP BY driver_id, work_date HAVING COUNT(*) > 1) dup) AS duplicate_daily,
         (SELECT COUNT(*)::text FROM delivery_metrics m JOIN daily_work_records d ON d.id = m.daily_work_record_id WHERE d.company_id = $1 AND m.discrepancy <> 0) AS nonzero_order_disc,
         (SELECT COUNT(*)::text FROM cod_transactions WHERE company_id = $1 AND cod_variance <> 0) AS nonzero_cod_var`,
      [companyId],
    ),
    pool.query<{
      tx_date: string;
      cod_collected: string;
      cod_deposited: string;
      cancel_cash: string;
      cod_variance: string;
      is_summary_baseline: boolean;
      deposit_reference: string | null;
      notes: string | null;
    }>(
      `SELECT
         tx_date::text,
         cod_collected::numeric(14,2)::text,
         cod_deposited::numeric(14,2)::text,
         cancel_cash::numeric(14,2)::text,
         cod_variance::numeric(14,2)::text,
         is_summary_baseline,
         deposit_reference,
         notes
       FROM cod_transactions
       WHERE company_id = $1 AND cod_variance <> 0
       ORDER BY tx_date ASC
       LIMIT 50`,
      [companyId],
    ),
    pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM information_schema.triggers WHERE trigger_schema = 'public'`,
    ),
  ]);

  const periods: ReconciliationPeriodSummary[] = periodsRes.rows.map((r) => {
    const incomeCents = Math.round(Number(r.income_aed) * 100);
    const expenseCents = Math.round(Number(r.total_expense_aed) * 100);
    const netAed = ((incomeCents - expenseCents) / 100).toFixed(2);
    return {
      period: r.period,
      ruleNames: r.rule_names ?? [],
      rentPolicies: r.rent_policies ?? [],
      totalDays: Number(r.total_days),
      lockedDays: Number(r.locked_days),
      workdays: Number(r.workdays),
      offDays: Number(r.off_days),
      ordersReceived: Number(r.orders_received),
      ordersDelivered: Number(r.orders_delivered),
      ordersReturned: Number(r.orders_returned),
      orderDiscrepancySum: Number(r.order_discrepancy_sum),
      incomeAed: r.income_aed,
      rentExpenseAed: r.rent_aed,
      fuelExpenseAed: r.fuel_aed,
      otherExpenseAed: r.other_aed,
      totalExpenseAed: r.total_expense_aed,
      netProfitAed: netAed,
      codCollectedAed: r.cod_collected_aed,
      codDepositedAed: r.cod_deposited_aed,
      cancelCashAed: r.cancel_cash_aed,
      codVarianceAed: r.cod_variance_aed,
    };
  });

  const c = checksRes.rows[0];
  const integrityChecks = {
    orphanIncomeEntries: Number(c?.orphan_income ?? 0),
    orphanExpenseEntries: Number(c?.orphan_expenses ?? 0),
    orphanCodTransactions: Number(c?.orphan_cod ?? 0),
    duplicateDailyRecords: Number(c?.duplicate_daily ?? 0),
    nonzeroOrderDiscrepancies: Number(c?.nonzero_order_disc ?? 0),
    nonzeroCodVariances: Number(c?.nonzero_cod_var ?? 0),
  };

  const codVarianceExplanations: ReconciliationVarianceRow[] = varianceRowsRes.rows.map((v) => ({
    txDate: v.tx_date,
    codCollectedAed: v.cod_collected,
    codDepositedAed: v.cod_deposited,
    cancelCashAed: v.cancel_cash,
    codVarianceAed: v.cod_variance,
    isSummaryBaseline: v.is_summary_baseline,
    depositReference: v.deposit_reference,
    notes: v.notes,
  }));

  const findings: ReconciliationAuditReport['findings'] = [];
  const totalOrphans =
    integrityChecks.orphanIncomeEntries +
    integrityChecks.orphanExpenseEntries +
    integrityChecks.orphanCodTransactions;

  if (totalOrphans === 0 && integrityChecks.duplicateDailyRecords === 0) {
    findings.push({
      severity: 'ok',
      code: 'LEDGER_REFERENTIAL_INTEGRITY_OK',
      titleEn: 'Ledger links and daily uniqueness verified',
      titleAr: 'سلامة الروابط المحاسبية وعدم تكرار السجلات اليومية',
      detailEn: 'Zero orphan income, expense, or COD rows and zero duplicate driver/date records.',
      detailAr: 'صفر سجلات يتيمة في الإيرادات أو المصروفات أو COD وصفر تكرار في السجلات اليومية.',
    });
  } else {
    findings.push({
      severity: 'warning',
      code: 'LEDGER_REFERENTIAL_ANOMALY',
      titleEn: 'Referential integrity anomalies detected',
      titleAr: 'تم رصد عدم اتساق في روابط السجلات',
      detailEn: `Orphans: ${totalOrphans}, Duplicates: ${integrityChecks.duplicateDailyRecords}.`,
      detailAr: `سجلات يتيمة: ${totalOrphans}، تكرار يومي: ${integrityChecks.duplicateDailyRecords}.`,
    });
  }

  if (integrityChecks.nonzeroOrderDiscrepancies === 0) {
    findings.push({
      severity: 'ok',
      code: 'ORDERS_RECONCILED',
      titleEn: 'All order counts reconcile exactly',
      titleAr: 'مطابقة تامة لجميع أعداد الطلبات',
      detailEn: 'Zero order discrepancies across all recorded delivery metrics.',
      detailAr: 'صفر فروقات في أعداد الطلبات المستلمة والمسلمة والمرتجعة.',
    });
  }

  if (integrityChecks.nonzeroCodVariances > 0) {
    const baselineRows = codVarianceExplanations.filter((v) => v.isSummaryBaseline).length;
    findings.push({
      severity: baselineRows === codVarianceExplanations.length ? 'info' : 'warning',
      code: 'COD_BASELINE_VARIANCE_EXPLAINED',
      titleEn: `${integrityChecks.nonzeroCodVariances} COD variance row(s) flagged for review`,
      titleAr: `تم رصد ${integrityChecks.nonzeroCodVariances} سجل فرق تحصيل COD للمراجعة`,
      detailEn:
        baselineRows === codVarianceExplanations.length
          ? 'Historical summary baseline preserved without fabricating unverified bank deposit references.'
          : 'Unmatched COD collections exist without recorded bank deposit references.',
      detailAr:
        baselineRows === codVarianceExplanations.length
          ? 'سجل الملخص التاريخي محفوظ بدون اختلاق مراجع إيداع بنكية غير موثقة.'
          : 'توجد مبالغ تحصيل COD دون مراجع إيداع بنكية مطابقة.',
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    companyId,
    activeTriggersCount: Number(triggersRes.rows[0]?.cnt ?? 0),
    periods,
    integrityChecks,
    codVarianceExplanations,
    findings,
  };
}
