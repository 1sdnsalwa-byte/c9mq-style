import { useState } from 'react';
import {
  NOVEMBER_2026_DEFAULT_RULE,
  OCTOBER_2026_HISTORICAL_RULE,
  OCTOBER_2026_PDF_HEADLINE,
  OCTOBER_2026_RAW_ROWS,
  formatAed,
  round1,
  toSafeCsv,
  verifyOctober2026,
} from '../../packages/accounting/src/index';
import { COPY, type Lang } from '../i18n';
import { apiFetch, parseJsonSafe } from '../lib/api-client';

interface LiveAuditPeriod {
  period: string;
  ruleNames: string[];
  rentPolicies: string[];
  totalDays: number;
  lockedDays: number;
  workdays: number;
  ordersReceived: number;
  ordersDelivered: number;
  ordersReturned: number;
  orderDiscrepancySum: number;
  incomeAed: string;
  totalExpenseAed: string;
  netProfitAed: string;
  codCollectedAed: string;
  codDepositedAed: string;
  cancelCashAed: string;
  codVarianceAed: string;
}

interface LiveAuditReport {
  generatedAt: string;
  activeTriggersCount: number;
  periods: LiveAuditPeriod[];
  integrityChecks: {
    orphanIncomeEntries: number;
    orphanExpenseEntries: number;
    orphanCodTransactions: number;
    duplicateDailyRecords: number;
    nonzeroOrderDiscrepancies: number;
    nonzeroCodVariances: number;
  };
  codVarianceExplanations: Array<{
    txDate: string;
    codCollectedAed: string;
    codDepositedAed: string;
    codVarianceAed: string;
    isSummaryBaseline: boolean;
    notes: string | null;
  }>;
  findings: Array<{
    severity: 'ok' | 'warning' | 'info';
    code: string;
    titleEn: string;
    titleAr: string;
    detailEn: string;
    detailAr: string;
  }>;
}

interface OverviewTabProps {
  lang: Lang;
}

const CHECK_LABELS: Record<string, { ar: string; en: string; kind: 'count' | 'money' | 'pct' | 'decimal' }> = {
  work: { ar: 'أيام العمل', en: 'Working Days', kind: 'count' },
  cal: { ar: 'الأيام التقويمية', en: 'Calendar Days', kind: 'count' },
  recv: { ar: 'إجمالي المستلمة', en: 'Total Received', kind: 'count' },
  deliv: { ar: 'إجمالي المتوصلة', en: 'Total Delivered', kind: 'count' },
  ret: { ar: 'إجمالي الراجعة', en: 'Total Returned', kind: 'count' },
  split: { ar: 'المتوصلة + الراجعة = المستلمة', en: 'Delivered + Returned = Received', kind: 'count' },
  rate: { ar: 'نسبة التوصيل %', en: 'Delivery Rate %', kind: 'pct' },
  retRate: { ar: 'نسبة الرجوع %', en: 'Return Rate %', kind: 'pct' },
  income: { ar: 'إجمالي الدخل', en: 'Total Income', kind: 'money' },
  rent: { ar: 'إيجار المركبة', en: 'Vehicle Rent', kind: 'money' },
  fuel: { ar: 'البترول', en: 'Fuel Cost', kind: 'money' },
  exp: { ar: 'إجمالي المصروفات', en: 'Total Expenses', kind: 'money' },
  net: { ar: 'صافي الربح', en: 'Net Profit', kind: 'money' },
  margin: { ar: 'هامش الربح %', en: 'Profit Margin %', kind: 'pct' },
  avgRecv: { ar: 'متوسط المستلمة يومياً', en: 'Avg Received / Workday', kind: 'decimal' },
  avgDeliv: { ar: 'متوسط المتوصلة يومياً', en: 'Avg Delivered / Workday', kind: 'decimal' },
  avgNet: { ar: 'متوسط الصافي يومياً', en: 'Avg Net / Workday', kind: 'money' },
  be: { ar: 'نقطة التعادل الشهرية', en: 'Period Break-Even', kind: 'count' },
  profitDays: { ar: 'عدد الأيام الرابحة', en: 'Profitable Days', kind: 'count' },
  lossDays: { ar: 'عدد أيام الخسارة', en: 'Loss Days', kind: 'count' },
  profitSum: { ar: 'مجموع الأيام الرابحة', en: 'Profitable Days Total', kind: 'money' },
  lossSum: { ar: 'مجموع أيام الخسارة', en: 'Loss Days Total', kind: 'money' },
  bestDay: { ar: 'أفضل يوم', en: 'Best Day', kind: 'count' },
  bestNet: { ar: 'صافي أفضل يوم', en: 'Best-Day Net', kind: 'money' },
  worstDay: { ar: 'أضعف يوم', en: 'Worst Day', kind: 'count' },
  worstNet: { ar: 'صافي أضعف يوم', en: 'Worst-Day Net', kind: 'money' },
  rows: { ar: 'أخطاء الصفوف اليومية (31 صفاً)', en: 'Daily Row Mismatches (31 rows)', kind: 'count' },
};

export function OverviewTab({ lang }: OverviewTabProps) {
  const t = COPY[lang];
  const [ruleMode, setRuleMode] = useState<'v1' | 'v2'>('v1');
  const [auditReport, setAuditReport] = useState<LiveAuditReport | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const activeRule = ruleMode === 'v1' ? OCTOBER_2026_HISTORICAL_RULE : NOVEMBER_2026_DEFAULT_RULE;
  const verification = verifyOctober2026(activeRule);
  const { summary, days, checks } = verification;

  async function handleRunLiveAudit() {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const res = await apiFetch('/api/reconciliation/audit', { lang });
      const data = await parseJsonSafe<LiveAuditReport>(res, lang);
      setAuditReport(data);
    } catch (err) {
      setAuditError(
        err instanceof Error
          ? err.message
          : lang === 'ar'
            ? 'تعذر تشغيل تدقيق المطابقة المباشر.'
            : 'Failed to run live reconciliation audit.',
      );
    } finally {
      setAuditLoading(false);
    }
  }

  function formatCheckVal(val: number, kind: 'count' | 'money' | 'pct' | 'decimal') {
    if (kind === 'money') return formatAed(val, lang);
    if (kind === 'pct') return `${val.toFixed(1)}%`;
    if (kind === 'decimal') return val.toFixed(1);
    return String(val);
  }

  function handleExportCsv() {
    const headers = [
      t.colDate,
      t.colType,
      t.colRecv,
      t.colDeliv,
      t.colRet,
      t.colRate,
      t.colIncome,
      t.colRent,
      t.colFuel,
      t.colNet,
    ];
    const rows = OCTOBER_2026_RAW_ROWS.map((raw, idx) => {
      const d = days[idx];
      return [
        raw.workDate,
        raw.isWorkday ? t.dayWork : t.dayLeave,
        raw.received,
        raw.delivered,
        raw.returned,
        d.deliveryRatePct != null ? round1(d.deliveryRatePct) : '',
        d.totalIncomeFils / 100,
        d.rentFils / 100,
        d.fuelFils / 100,
        d.netResultFils / 100,
      ];
    });
    const csv = toSafeCsv(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `itejahat-oct-2026-${ruleMode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-8">
      {/* Rule Switcher & Policy Comparison */}
      <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-[#101828] dark:text-[#F3EBDD]">
              {t.ruleSwitchLabel}
            </h2>
            <p className="text-sm text-[#475467] dark:text-[#9BA9BA]">{t.ruleDiffBanner}</p>
          </div>
          <div
            role="group"
            aria-label={t.ruleSwitchLabel}
            className="inline-flex shrink-0 flex-wrap gap-1 rounded-lg border border-[#D0D5DD] bg-[#EEF2F7] p-1 dark:border-[#29405B] dark:bg-[#07111F]"
          >
            <button
              type="button"
              onClick={() => setRuleMode('v1')}
              className={`whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                ruleMode === 'v1'
                  ? 'bg-[#A87D28] text-white dark:bg-[#D6B36A] dark:text-[#07111F]'
                  : 'text-[#475467] hover:text-[#101828] dark:text-[#9BA9BA] dark:hover:text-[#F3EBDD]'
              }`}
            >
              {t.ruleV1Btn}
            </button>
            <button
              type="button"
              onClick={() => setRuleMode('v2')}
              className={`whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                ruleMode === 'v2'
                  ? 'bg-[#A87D28] text-white dark:bg-[#D6B36A] dark:text-[#07111F]'
                  : 'text-[#475467] hover:text-[#101828] dark:text-[#9BA9BA] dark:hover:text-[#F3EBDD]'
              }`}
            >
              {t.ruleV2Btn}
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-[#E6EAF0] bg-[#F5F7FA] p-4 dark:border-[#1C3149] dark:bg-[#13263C]">
            <div className="text-xs font-medium text-[#475467] dark:text-[#9BA9BA]">{t.kpiNetProfit}</div>
            <div className="font-num mt-1.5 text-2xl font-bold text-[#16855B] dark:text-[#3BCB92]">
              {formatAed(summary.netProfitFils, lang, true)}
            </div>
            <div className="mt-1 text-xs text-[#667085] dark:text-[#8497AE]">
              {lang === 'ar' ? `هامش ${round1(summary.profitMarginPct ?? 0)}%` : `Margin ${round1(summary.profitMarginPct ?? 0)}%`}
              {' · '}
              {activeRule.rentMode}
            </div>
          </div>

          <div className="rounded-lg border border-[#E6EAF0] bg-[#F5F7FA] p-4 dark:border-[#1C3149] dark:bg-[#13263C]">
            <div className="text-xs font-medium text-[#475467] dark:text-[#9BA9BA]">{t.kpiIncome}</div>
            <div className="font-num mt-1.5 text-2xl font-bold text-[#101828] dark:text-[#F3EBDD]">
              {formatAed(summary.totalIncomeFils, lang, true)}
            </div>
            <div className="mt-1 text-xs text-[#667085] dark:text-[#8497AE]">
              {summary.ordersDelivered} × {formatAed(activeRule.perDeliveredFils, lang)}
            </div>
          </div>

          <div className="rounded-lg border border-[#E6EAF0] bg-[#F5F7FA] p-4 dark:border-[#1C3149] dark:bg-[#13263C]">
            <div className="text-xs font-medium text-[#475467] dark:text-[#9BA9BA]">{t.kpiExpenses}</div>
            <div className="font-num mt-1.5 text-2xl font-bold text-[#101828] dark:text-[#F3EBDD]">
              {formatAed(summary.totalExpensesFils, lang, true)}
            </div>
            <div className="mt-1 text-xs text-[#667085] dark:text-[#8497AE]">
              {t.kpiRent}: {formatAed(summary.totalRentFils, lang)} · {t.kpiFuel}: {formatAed(summary.totalFuelFils, lang)}
            </div>
          </div>

          <div className="rounded-lg border border-[#E6EAF0] bg-[#F5F7FA] p-4 dark:border-[#1C3149] dark:bg-[#13263C]">
            <div className="text-xs font-medium text-[#475467] dark:text-[#9BA9BA]">{t.kpiBreakEven}</div>
            <div className="font-num mt-1.5 text-2xl font-bold text-[#101828] dark:text-[#F3EBDD]">
              {summary.periodBreakEvenShipments} / {summary.dailyOperatingBreakEvenShipments}
            </div>
            <div className="mt-1 text-xs text-[#667085] dark:text-[#8497AE]">
              {lang === 'ar'
                ? 'تعادل شهري / تعادل تشغيلي يومي'
                : 'Monthly full-cost / Daily operating'}
            </div>
          </div>
        </div>
      </section>

      {/* COD Physical Isolation Notice */}
      <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E]">
        <h3 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">{t.codSectionTitle}</h3>
        <p className="mt-1 text-sm text-[#475467] dark:text-[#9BA9BA]">{t.codIsolationText}</p>
        <div className="mt-4 flex flex-wrap gap-8 text-sm">
          <div>
            <span className="text-[#667085] dark:text-[#8497AE]">{t.codCollectedLabel}: </span>
            <strong className="font-num text-[#101828] dark:text-[#F3EBDD]">
              {formatAed(OCTOBER_2026_PDF_HEADLINE.codCollectedFils, lang, true)}
            </strong>
          </div>
          <div>
            <span className="text-[#667085] dark:text-[#8497AE]">{t.cancelCashLabel}: </span>
            <strong className="font-num text-[#101828] dark:text-[#F3EBDD]">
              {formatAed(OCTOBER_2026_PDF_HEADLINE.cancelCashFils, lang, true)}
            </strong>
          </div>
        </div>
      </section>

      {/* 27-Point Reconciliation Table */}
      <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E]">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">{t.verifyTitle}</h3>
            <p className="mt-0.5 text-sm text-[#475467] dark:text-[#9BA9BA]">
              {ruleMode === 'v1'
                ? t.verifyPassSummary
                : lang === 'ar'
                  ? 'يعرض هذا العرض مقارنة الأرقام التاريخية (v1) مع القاعدة الجديدة (v2) حيث يتغير الإيجار والصافي فقط.'
                  : 'Comparing historical PDF baseline (v1) against working-day rental policy (v2): only rent, expenses, net, margin, and break-even differ.'}
            </p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-lg border border-[#E6EAF0] dark:border-[#1C3149]">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-[#EEF2F7] text-[#475467] dark:bg-[#13263C] dark:text-[#9BA9BA]">
              <tr>
                <th className="px-4 py-2.5 text-start font-semibold">{t.verifyColCheck}</th>
                <th className="px-4 py-2.5 text-end font-semibold">{t.verifyColExpected}</th>
                <th className="px-4 py-2.5 text-end font-semibold">{t.verifyColActual}</th>
                <th className="px-4 py-2.5 text-start font-semibold">{t.verifyColStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EAF0] dark:divide-[#1C3149]">
              {checks.map((chk) => {
                const meta = CHECK_LABELS[chk.id] ?? { ar: chk.id, en: chk.id, kind: 'count' as const };
                return (
                  <tr key={chk.id} className="hover:bg-[#F5F7FA] dark:hover:bg-[#13263C]/60">
                    <td className="px-4 py-2.5 font-medium text-[#101828] dark:text-[#F3EBDD]">
                      {lang === 'ar' ? meta.ar : meta.en}
                    </td>
                    <td className="font-num px-4 py-2.5 text-end text-[#475467] dark:text-[#9BA9BA]">
                      {formatCheckVal(chk.expected, meta.kind)}
                    </td>
                    <td className="font-num px-4 py-2.5 text-end font-semibold text-[#101828] dark:text-[#F3EBDD]">
                      {formatCheckVal(chk.actual, meta.kind)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`text-xs font-semibold ${
                          chk.ok ? 'text-[#16855B] dark:text-[#3BCB92]' : 'text-[#A86B0A] dark:text-[#F6C85F]'
                        }`}
                      >
                        {chk.ok ? t.statusMatch : t.statusMismatch}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 31-Day Extracted Operations Grid */}
      <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h3 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">{t.dailyTableTitle}</h3>
          <button
            type="button"
            onClick={handleExportCsv}
            className="whitespace-nowrap rounded-lg border border-[#D0D5DD] bg-[#EEF2F7] px-4 py-2 text-xs font-semibold text-[#101828] transition-colors hover:border-[#A87D28] dark:border-[#29405B] dark:bg-[#13263C] dark:text-[#F3EBDD] dark:hover:border-[#D6B36A]"
          >
            {t.exportSafeCsv}
          </button>
        </div>

        <div className="mt-4 max-h-[460px] overflow-auto rounded-lg border border-[#E6EAF0] dark:border-[#1C3149]">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 bg-[#EEF2F7] text-[#475467] dark:bg-[#13263C] dark:text-[#9BA9BA]">
              <tr>
                <th className="px-3 py-2.5 text-start font-semibold">{t.colDate}</th>
                <th className="px-3 py-2.5 text-start font-semibold">{t.colType}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{t.colRecv}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{t.colDeliv}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{t.colRet}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{t.colRate}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{t.colIncome}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{t.colRent}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{t.colFuel}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{t.colNet}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EAF0] dark:divide-[#1C3149]">
              {OCTOBER_2026_RAW_ROWS.map((raw, idx) => {
                const d = days[idx];
                return (
                  <tr key={raw.workDate} className="hover:bg-[#F5F7FA] dark:hover:bg-[#13263C]/60">
                    <td className="font-num px-3 py-2 text-[#101828] dark:text-[#F3EBDD]">{raw.workDate}</td>
                    <td className="px-3 py-2 text-[#475467] dark:text-[#9BA9BA]">
                      {raw.isWorkday ? t.dayWork : t.dayLeave}
                    </td>
                    <td className="font-num px-3 py-2 text-end">{raw.isWorkday ? raw.received : '—'}</td>
                    <td className="font-num px-3 py-2 text-end">{raw.isWorkday ? raw.delivered : '—'}</td>
                    <td className="font-num px-3 py-2 text-end">{raw.isWorkday ? raw.returned : '—'}</td>
                    <td className="font-num px-3 py-2 text-end">
                      {d.deliveryRatePct != null ? `${round1(d.deliveryRatePct).toFixed(1)}%` : '—'}
                    </td>
                    <td className="font-num px-3 py-2 text-end">{formatAed(d.totalIncomeFils, lang)}</td>
                    <td className="font-num px-3 py-2 text-end">{formatAed(d.rentFils, lang)}</td>
                    <td className="font-num px-3 py-2 text-end">{formatAed(d.fuelFils, lang)}</td>
                    <td
                      className={`font-num px-3 py-2 text-end font-semibold ${
                        d.netResultFils > 0
                          ? 'text-[#16855B] dark:text-[#3BCB92]'
                          : d.netResultFils < 0
                            ? 'text-[#D34242] dark:text-[#FF6B6B]'
                            : 'text-[#475467] dark:text-[#9BA9BA]'
                      }`}
                    >
                      {formatAed(d.netResultFils, lang)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live PostgreSQL Reconciliation Audit Panel */}
      <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">
              {lang === 'ar'
                ? 'تدقيق المطابقة المباشر من قاعدة البيانات (قراءة فقط)'
                : 'Live PostgreSQL Reconciliation Audit (Read-Only)'}
            </h3>
            <p className="mt-0.5 text-xs text-[#475467] dark:text-[#9BA9BA]">
              {lang === 'ar'
                ? 'يتحقق من صحة الأرصدة والسجلات اليتيمة وتكرار اليوميات وفروقات تحصيل COD دون تعديل أي بيانات تاريخية.'
                : 'Verifies period totals, orphan records, daily uniqueness, and COD variances without modifying historical data.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRunLiveAudit()}
            disabled={auditLoading}
            className="whitespace-nowrap rounded-lg bg-[#D4202A] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#B81922] disabled:opacity-60"
          >
            {auditLoading
              ? lang === 'ar'
                ? 'جاري الفحص...'
                : 'Auditing...'
              : lang === 'ar'
                ? 'تشغيل تدقيق المطابقة'
                : 'Run Live Audit'}
          </button>
        </div>

        {auditError && (
          <div className="mt-4 rounded-lg border border-[#D4202A]/50 bg-[#D4202A]/10 px-3 py-2 text-xs font-semibold text-[#8F1017] dark:text-[#FF8A8E]">
            {auditError}
          </div>
        )}

        {auditReport && (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {auditReport.findings.map((f) => (
                <div
                  key={f.code}
                  className={`rounded-lg border px-3 py-2.5 text-xs ${
                    f.severity === 'ok'
                      ? 'border-[#16855B]/40 bg-[#16855B]/10 text-[#146B37] dark:text-[#6EE7A0]'
                      : f.severity === 'info'
                        ? 'border-[#1D6CF2]/35 bg-[#1D6CF2]/10 text-[#0B1F3A] dark:text-[#BFDBFE]'
                        : 'border-[#A86B0A]/40 bg-[#A86B0A]/10 text-[#7A4E07] dark:text-[#F6C85F]'
                  }`}
                >
                  <div className="font-bold">{lang === 'ar' ? f.titleAr : f.titleEn}</div>
                  <div className="mt-0.5 opacity-90">{lang === 'ar' ? f.detailAr : f.detailEn}</div>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto rounded-lg border border-[#E6EAF0] dark:border-[#1C3149]">
              <table className="w-full border-collapse text-xs">
                <thead className="bg-[#EEF2F7] text-[#475467] dark:bg-[#13263C] dark:text-[#9BA9BA]">
                  <tr>
                    <th className="px-3 py-2 text-start font-semibold">{lang === 'ar' ? 'الفترة' : 'Period'}</th>
                    <th className="px-3 py-2 text-start font-semibold">{lang === 'ar' ? 'السياسة' : 'Policy'}</th>
                    <th className="px-3 py-2 text-end font-semibold">{lang === 'ar' ? 'الأيام / مقفل' : 'Days / Locked'}</th>
                    <th className="px-3 py-2 text-end font-semibold">{lang === 'ar' ? 'الدخل' : 'Income'}</th>
                    <th className="px-3 py-2 text-end font-semibold">{lang === 'ar' ? 'المصروفات' : 'Expenses'}</th>
                    <th className="px-3 py-2 text-end font-semibold">{lang === 'ar' ? 'الصافي' : 'Net'}</th>
                    <th className="px-3 py-2 text-end font-semibold">{lang === 'ar' ? 'فرق COD' : 'COD Var'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EAF0] dark:divide-[#1C3149]">
                  {auditReport.periods.map((p) => (
                    <tr key={p.period}>
                      <td className="font-num px-3 py-2 font-semibold">{p.period}</td>
                      <td className="px-3 py-2">{p.rentPolicies.join(', ') || '—'}</td>
                      <td className="font-num px-3 py-2 text-end">
                        {p.totalDays} / {p.lockedDays}
                      </td>
                      <td className="font-num px-3 py-2 text-end">{p.incomeAed}</td>
                      <td className="font-num px-3 py-2 text-end">{p.totalExpenseAed}</td>
                      <td className="font-num px-3 py-2 text-end font-bold text-[#16855B] dark:text-[#3BCB92]">
                        {p.netProfitAed}
                      </td>
                      <td className="font-num px-3 py-2 text-end">{p.codVarianceAed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {auditReport.codVarianceExplanations.length > 0 && (
              <div className="space-y-1.5 rounded-lg border border-[#E6EAF0] bg-[#F5F7FA] p-3 text-xs dark:border-[#1C3149] dark:bg-[#13263C]">
                <div className="font-bold text-[#101828] dark:text-[#F3EBDD]">
                  {lang === 'ar' ? 'ملاحظات فروقات COD:' : 'COD Variance Notes:'}
                </div>
                {auditReport.codVarianceExplanations.map((v) => (
                  <div key={v.txDate} className="text-[#475467] dark:text-[#9BA9BA]">
                    <span className="font-num font-semibold">{v.txDate}</span> ·{' '}
                    <span className="font-num">{v.codVarianceAed} AED</span>
                    {v.notes ? ` — ${v.notes}` : ''}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
