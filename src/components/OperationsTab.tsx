import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Edit3, History, Lock, Plus, Send, ShieldAlert } from 'lucide-react';
import { COPY, type Lang } from '../i18n';
import { apiFetch, createIdempotencyKey, parseJsonSafe } from '../lib/api-client';
import type { AuthenticatedUser } from './LoginPanel';

interface OperationsTabProps {
  lang: Lang;
  user: AuthenticatedUser;
}

interface DashboardData {
  period: string;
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

interface DailyRecordRow {
  id: string;
  workDate: string;
  driverId: string;
  driverCode: string;
  driverNameEn: string;
  driverNameAr: string;
  ruleVersion: number;
  rentMode: string;
  dayType: 'workday' | 'leave' | 'sick_leave' | 'public_holiday' | 'no_assignment';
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
}

interface AuditLogItem {
  id: number;
  occurredAt: string;
  actorRole: string;
  actorName: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  reason: string | null;
}

const STATUS_LABELS: Record<DailyRecordRow['status'], { ar: string; en: string; cls: string }> = {
  draft: { ar: 'مسودة', en: 'Draft', cls: 'text-[#475467] dark:text-[#9BA9BA]' },
  submitted: { ar: 'مُرسل للمراجعة', en: 'Submitted', cls: 'text-[#A87D28] dark:text-[#D6B36A]' },
  approved: { ar: 'معتمد', en: 'Approved', cls: 'text-[#16855B] dark:text-[#3BCB92]' },
  locked: { ar: 'مقفل', en: 'Locked', cls: 'text-[#16855B] dark:text-[#3BCB92]' },
  archived: { ar: 'مؤرشف', en: 'Archived', cls: 'text-[#667085] dark:text-[#8497AE]' },
};

export function OperationsTab({ lang, user }: OperationsTabProps) {
  const t = COPY[lang];
  const [period, setPeriod] = useState<'2026-11' | '2026-10' | 'all'>('2026-11');
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [records, setRecords] = useState<DailyRecordRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [auditFilterEntityId, setAuditFilterEntityId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const requestSeqRef = useRef(0);
  const periodRef = useRef(period);
  periodRef.current = period;
  const saveIdempotencyKeyRef = useRef<string>(createIdempotencyKey());

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [workDate, setWorkDate] = useState('2026-11-05');
  const [driverId, setDriverId] = useState(user.driverId ?? '00000000-0000-4000-8000-000000000201');
  const [dayType, setDayType] = useState<DailyRecordRow['dayType']>('workday');
  const [ordersReceived, setOrdersReceived] = useState(32);
  const [ordersDelivered, setOrdersDelivered] = useState(26);
  const [ordersReturned, setOrdersReturned] = useState(6);
  const [ordersPending, setOrdersPending] = useState(0);
  const [ordersCancelled, setOrdersCancelled] = useState(0);
  const [codCollectedAed, setCodCollectedAed] = useState('3450.00');
  const [codDepositedAed, setCodDepositedAed] = useState('3450.00');
  const [cancelCashAed, setCancelCashAed] = useState('120.00');
  const [notes, setNotes] = useState('');

  const canWrite = user.roleCode === 'owner' || user.permissions.includes('daily:write_draft');
  const canSubmit = user.roleCode === 'owner' || user.permissions.includes('daily:submit');
  const canApprove = user.roleCode === 'owner' || user.permissions.includes('daily:approve');
  const canLock = user.roleCode === 'owner' || user.permissions.includes('daily:lock');
  const canReadAudit = user.roleCode === 'owner' || user.permissions.includes('audit:read');

  useEffect(() => {
    saveIdempotencyKeyRef.current = createIdempotencyKey();
  }, [
    editingId,
    workDate,
    driverId,
    dayType,
    ordersReceived,
    ordersDelivered,
    ordersReturned,
    ordersPending,
    ordersCancelled,
    codCollectedAed,
    codDepositedAed,
    cancelCashAed,
    notes,
  ]);

  const fetchAll = useCallback(
    async (selectedPeriod: string, entityFilter: string | null) => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      try {
        const auditUrl = entityFilter
          ? `/api/audit-logs?entityId=${encodeURIComponent(entityFilter)}`
          : '/api/audit-logs';
        const [dashRes, recRes, audRes] = await Promise.all([
          fetch(`/api/dashboard?period=${encodeURIComponent(selectedPeriod)}`, { credentials: 'include' }),
          fetch(`/api/daily-records?period=${encodeURIComponent(selectedPeriod)}`, { credentials: 'include' }),
          canReadAudit
            ? fetch(auditUrl, { credentials: 'include' })
            : Promise.resolve(null),
        ]);

        if (seq !== requestSeqRef.current) return;

        if (dashRes.ok) {
          const d = await parseJsonSafe<DashboardData>(dashRes, lang);
          if (seq !== requestSeqRef.current) return;
          setDashboard(d);
          if (d.drivers.length > 0 && !driverId) {
            setDriverId(d.drivers[0].id);
          }
        }
        if (recRes.ok) {
          const r = await parseJsonSafe<{ records: DailyRecordRow[] }>(recRes, lang);
          if (seq !== requestSeqRef.current) return;
          setRecords(r.records);
        }
        if (audRes && audRes.ok) {
          const a = await parseJsonSafe<{ logs: AuditLogItem[] }>(audRes, lang);
          if (seq !== requestSeqRef.current) return;
          setAuditLogs(a.logs);
        } else if (!canReadAudit) {
          setAuditLogs([]);
        }
      } catch (err) {
        if (seq === requestSeqRef.current) {
          setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to load PostgreSQL data' });
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [canReadAudit, driverId],
  );

  useEffect(() => {
    void fetchAll(period, auditFilterEntityId);
  }, [fetchAll, period, auditFilterEntityId]);

  function resetFormToNew() {
    setEditingId(null);
    setWorkDate('2026-11-05');
    setDayType('workday');
    setOrdersReceived(32);
    setOrdersDelivered(26);
    setOrdersReturned(6);
    setOrdersPending(0);
    setOrdersCancelled(0);
    setCodCollectedAed('3450.00');
    setCodDepositedAed('3450.00');
    setCancelCashAed('120.00');
    setNotes('');
  }

  function loadRecordIntoForm(rec: DailyRecordRow) {
    setEditingId(rec.id);
    setWorkDate(rec.workDate);
    setDriverId(rec.driverId);
    setDayType(rec.dayType);
    setOrdersReceived(rec.ordersReceived);
    setOrdersDelivered(rec.ordersDelivered);
    setOrdersReturned(rec.ordersReturned);
    setOrdersPending(rec.ordersPending);
    setOrdersCancelled(rec.ordersCancelled);
    setCodCollectedAed(rec.codCollectedAed);
    setCodDepositedAed(rec.codDepositedAed);
    setCancelCashAed(rec.cancelCashAed);
    setNotes(rec.notes);
    setAuditFilterEntityId(rec.id);
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSaveEntry(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      const targetUrl = editingId ? `/api/daily-records/${encodeURIComponent(editingId)}` : '/api/daily-records';
      const method = editingId ? 'PUT' : 'POST';
      const payload: Record<string, unknown> = {
        workDate,
        dayType,
        ordersReceived: dayType === 'workday' ? ordersReceived : 0,
        ordersDelivered: dayType === 'workday' ? ordersDelivered : 0,
        ordersReturned: dayType === 'workday' ? ordersReturned : 0,
        ordersPending: dayType === 'workday' ? ordersPending : 0,
        ordersCancelled: dayType === 'workday' ? ordersCancelled : 0,
        codCollectedAed: dayType === 'workday' ? codCollectedAed : '0.00',
        codDepositedAed: dayType === 'workday' ? codDepositedAed : '0.00',
        cancelCashAed: dayType === 'workday' ? cancelCashAed : '0.00',
        notes,
      };
      if (user.roleCode !== 'driver') {
        payload.driverId = driverId;
      }

      const res = await apiFetch(targetUrl, {
        method,
        lang,
        headers: { 'Content-Type': 'application/json' },
        idempotencyKey: saveIdempotencyKeyRef.current,
        body: JSON.stringify(payload),
      });
      const data = await parseJsonSafe<{ record: DailyRecordRow }>(res, lang);

      saveIdempotencyKeyRef.current = createIdempotencyKey();
      const saved = data.record;
      setPeriod(saved.workDate.slice(0, 7) === '2026-10' ? '2026-10' : '2026-11');
      setAuditFilterEntityId(saved.id);
      setEditingId(saved.id);
      setFeedback({
        kind: 'ok',
        text:
          lang === 'ar'
            ? `تم حفظ سجل ${saved.workDate} في PostgreSQL بنجاح (صافي الربح الشخصي: ${saved.netResultAed} د.إ · مع عزل COD: ${saved.codCollectedAed} د.إ)`
            : `Saved ${saved.workDate} to PostgreSQL (Personal Net: AED ${saved.netResultAed} · Isolated COD: AED ${saved.codCollectedAed})`,
      });
      await fetchAll(saved.workDate.slice(0, 7) === '2026-10' ? '2026-10' : '2026-11', saved.id);
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  }

  async function handleTransition(recordId: string, action: 'submit' | 'approve' | 'lock') {
    setFeedback(null);
    setBusyRowId(recordId);
    try {
      const res = await apiFetch(`/api/daily-records/${encodeURIComponent(recordId)}/${action}`, {
        method: 'POST',
        lang,
        idempotencyKey: createIdempotencyKey(),
      });
      const data = await parseJsonSafe<{ record: DailyRecordRow }>(res, lang);
      const updated = data.record;
      if (editingId === recordId && updated.status === 'locked') {
        setEditingId(null);
      }
      setAuditFilterEntityId(recordId);
      setFeedback({
        kind: 'ok',
        text:
          lang === 'ar'
            ? `تم تحديث حالة سجل ${updated.workDate} إلى: ${STATUS_LABELS[updated.status].ar}`
            : `Updated ${updated.workDate} status to: ${STATUS_LABELS[updated.status].en}`,
      });
      await fetchAll(periodRef.current, recordId);
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Transition failed' });
    } finally {
      setBusyRowId(null);
    }
  }

  function fmtAed(val: string) {
    const n = Number(val);
    const formatted = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(Math.abs(n));
    const sign = n < 0 ? '-' : '';
    return lang === 'ar' ? `${sign}${formatted} د.إ` : `${sign}AED ${formatted}`;
  }

  const accounted =
    dayType === 'workday' ? ordersDelivered + ordersReturned + ordersPending + ordersCancelled : 0;
  const formDiscrepancy = (dayType === 'workday' ? ordersReceived : 0) - accounted;

  return (
    <div className="space-y-8">
      {/* Period Switcher + Active Role Context */}
      <section className="flex flex-col gap-4 rounded-xl border border-[#D0D5DD] bg-white p-5 dark:border-[#29405B] dark:bg-[#0E1C2E] lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="text-sm font-semibold text-[#101828] dark:text-[#F3EBDD]">
            {lang === 'ar' ? user.roleNameAr : user.roleNameEn} · {user.name}
          </div>
          <div className="text-xs text-[#667085] dark:text-[#8497AE]">
            {lang === 'ar'
              ? 'البيانات المباشرة من PostgreSQL · أكتوبر 2026 يستخدم القاعدة v1 (إيجار كل الأيام) ونوفمبر+ يستخدم القاعدة v2 (إيجار أيام العمل فقط)'
              : 'Live PostgreSQL ledger · October 2026 uses Rule v1 (all calendar days), November+ uses Rule v2 (working days only)'}
          </div>
        </div>

        <div
          role="group"
          aria-label="Period Filter"
          className="inline-flex shrink-0 flex-wrap gap-1 rounded-lg border border-[#D0D5DD] bg-[#EEF2F7] p-1 dark:border-[#29405B] dark:bg-[#07111F]"
        >
          {[
            { key: '2026-11' as const, ar: 'نوفمبر 2026 (التشغيلي)', en: 'Nov 2026 (Live)' },
            { key: '2026-10' as const, ar: 'أكتوبر 2026 (التاريخي)', en: 'Oct 2026 (Historical)' },
            { key: 'all' as const, ar: 'كل الفترات', en: 'All Periods' },
          ].map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPeriod(p.key)}
              className={`min-h-[38px] whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                period === p.key
                  ? 'bg-[#A87D28] text-white dark:bg-[#D6B36A] dark:text-[#07111F]'
                  : 'text-[#475467] hover:text-[#101828] dark:text-[#9BA9BA] dark:hover:text-[#F3EBDD]'
              }`}
            >
              {lang === 'ar' ? p.ar : p.en}
            </button>
          ))}
        </div>
      </section>

      {/* Live PostgreSQL Dashboard KPIs + Isolated Company COD */}
      {dashboard && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E] lg:col-span-8">
            <h2 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">
              {lang === 'ar' ? 'ملخص الربحية الشخصية (من PostgreSQL)' : 'Personal Driver Profitability (PostgreSQL)'}
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-lg border border-[#E6EAF0] bg-[#F5F7FA] p-4 dark:border-[#1C3149] dark:bg-[#13263C]">
                <div className="text-xs text-[#475467] dark:text-[#9BA9BA]">{t.kpiNetProfit}</div>
                <div
                  data-testid="dash-net-profit"
                  className={`font-num mt-1.5 text-xl font-bold ${
                    Number(dashboard.personalProfit.netProfitAed) >= 0
                      ? 'text-[#16855B] dark:text-[#3BCB92]'
                      : 'text-[#D34242] dark:text-[#FF6B6B]'
                  }`}
                >
                  {fmtAed(dashboard.personalProfit.netProfitAed)}
                </div>
                <div className="mt-1 text-xs text-[#667085] dark:text-[#8497AE]">
                  {lang === 'ar'
                    ? `هامش ${dashboard.personalProfit.marginPct}% · بدون COD`
                    : `Margin ${dashboard.personalProfit.marginPct}% · Excludes COD`}
                </div>
              </div>

              <div className="rounded-lg border border-[#E6EAF0] bg-[#F5F7FA] p-4 dark:border-[#1C3149] dark:bg-[#13263C]">
                <div className="text-xs text-[#475467] dark:text-[#9BA9BA]">{t.kpiIncome}</div>
                <div data-testid="dash-income" className="font-num mt-1.5 text-xl font-bold text-[#101828] dark:text-[#F3EBDD]">
                  {fmtAed(dashboard.personalProfit.incomeAed)}
                </div>
                <div className="mt-1 text-xs text-[#667085] dark:text-[#8497AE]">
                  {dashboard.counts.workingDays} {lang === 'ar' ? 'يوم عمل' : 'workdays'} · {dashboard.counts.leaveDays}{' '}
                  {lang === 'ar' ? 'إجازة' : 'leave'}
                </div>
              </div>

              <div className="rounded-lg border border-[#E6EAF0] bg-[#F5F7FA] p-4 dark:border-[#1C3149] dark:bg-[#13263C]">
                <div className="text-xs text-[#475467] dark:text-[#9BA9BA]">{t.kpiExpenses}</div>
                <div data-testid="dash-expenses" className="font-num mt-1.5 text-xl font-bold text-[#101828] dark:text-[#F3EBDD]">
                  {fmtAed(dashboard.personalProfit.expensesAed)}
                </div>
                <div className="mt-1 text-xs text-[#667085] dark:text-[#8497AE]">
                  {t.kpiRent}: {fmtAed(dashboard.personalProfit.rentAed)} · {t.kpiFuel}: {fmtAed(dashboard.personalProfit.fuelAed)}
                </div>
              </div>

              <div className="rounded-lg border border-[#E6EAF0] bg-[#F5F7FA] p-4 dark:border-[#1C3149] dark:bg-[#13263C]">
                <div className="text-xs text-[#475467] dark:text-[#9BA9BA]">{t.kpiDeliveryRate}</div>
                <div data-testid="dash-delivery-rate" className="font-num mt-1.5 text-xl font-bold text-[#101828] dark:text-[#F3EBDD]">
                  {dashboard.orders.deliveryRatePct}%
                </div>
                <div className="mt-1 text-xs text-[#667085] dark:text-[#8497AE]">
                  {dashboard.orders.delivered} / {dashboard.orders.received} ({dashboard.orders.returned}{' '}
                  {lang === 'ar' ? 'راجع' : 'ret'})
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E] lg:col-span-4">
            <h2 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">{t.codSectionTitle}</h2>
            <p className="mt-1 text-xs text-[#667085] dark:text-[#8497AE]">{t.codIsolationText}</p>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between border-b border-[#E6EAF0] pb-2 dark:border-[#1C3149]">
                <dt className="text-[#475467] dark:text-[#9BA9BA]">{t.codCollectedLabel}</dt>
                <dd data-testid="dash-cod-collected" className="font-num font-bold text-[#101828] dark:text-[#F3EBDD]">
                  {fmtAed(dashboard.companyCodIsolated.codCollectedAed)}
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-[#E6EAF0] pb-2 dark:border-[#1C3149]">
                <dt className="text-[#475467] dark:text-[#9BA9BA]">{t.codDepositedLabel}</dt>
                <dd className="font-num font-semibold text-[#101828] dark:text-[#F3EBDD]">
                  {fmtAed(dashboard.companyCodIsolated.codDepositedAed)}
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-[#E6EAF0] pb-2 dark:border-[#1C3149]">
                <dt className="text-[#475467] dark:text-[#9BA9BA]">{t.codVarianceLabel}</dt>
                <dd className="font-num font-semibold text-[#A87D28] dark:text-[#D6B36A]">
                  {fmtAed(dashboard.companyCodIsolated.codVarianceAed)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#475467] dark:text-[#9BA9BA]">{t.cancelCashLabel}</dt>
                <dd data-testid="dash-cancel-cash" className="font-num font-semibold text-[#101828] dark:text-[#F3EBDD]">
                  {fmtAed(dashboard.companyCodIsolated.cancelCashAed)}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      )}

      {/* Daily Work Entry Form (Create / Edit) */}
      {canWrite && (
        <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">
                {editingId
                  ? lang === 'ar'
                    ? `تعديل سجل يوم ${workDate}`
                    : `Edit Daily Work Entry (${workDate})`
                  : lang === 'ar'
                    ? 'إدخال سجل عمل يومي جديد'
                    : 'New Daily Work Entry'}
              </h2>
              <p className="mt-0.5 text-xs text-[#667085] dark:text-[#8497AE]">
                {lang === 'ar'
                  ? 'يحسب الدخل (10 د.إ/طلب) والإيجار والبترول تلقائياً حسب القاعدة الفعالة لتاريخ اليوم، ويُبقي COD معزولاً عن الربح.'
                  : 'Automatically resolves effective financial rule for the selected date and isolates COD from personal profit.'}
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetFormToNew}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs font-semibold text-[#101828] hover:border-[#A87D28] dark:border-[#29405B] dark:text-[#F3EBDD]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{lang === 'ar' ? 'سجل جديد' : 'New Entry'}</span>
              </button>
            )}
          </div>

          <form onSubmit={handleSaveEntry} className="mt-5 space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                <span>{t.colDate}</span>
                <input
                  type="date"
                  name="workDate"
                  required
                  dir="ltr"
                  disabled={Boolean(editingId)}
                  value={workDate}
                  onChange={(e) => setWorkDate(e.target.value)}
                  className="font-num mt-1 min-h-[44px] w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] disabled:opacity-60 dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                />
              </label>

              <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                <span>{lang === 'ar' ? 'المندوب' : 'Driver'}</span>
                <select
                  name="driverId"
                  disabled={Boolean(editingId) || user.roleCode === 'driver'}
                  value={driverId}
                  onChange={(e) => setDriverId(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] disabled:opacity-60 dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                >
                  {(dashboard?.drivers ?? []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} — {lang === 'ar' ? d.nameAr : d.nameEn}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                <span>{t.colType}</span>
                <select
                  name="dayType"
                  value={dayType}
                  onChange={(e) => setDayType(e.target.value as DailyRecordRow['dayType'])}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                >
                  <option value="workday">{t.dayWork}</option>
                  <option value="leave">{t.dayLeave}</option>
                  <option value="sick_leave">{t.daySick}</option>
                  <option value="public_holiday">{t.dayHoliday}</option>
                  <option value="no_assignment">{t.dayNoAssign}</option>
                </select>
              </label>

              <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                <span>{lang === 'ar' ? 'ملاحظات تشغيلية' : 'Operational Notes'}</span>
                <input
                  type="text"
                  name="notes"
                  placeholder={lang === 'ar' ? 'خط السير أو ملاحظة اليوم' : 'Route or shift notes'}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                />
              </label>
            </div>

            {dayType === 'workday' && (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-8">
                <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                  <span>{t.colRecv}</span>
                  <input
                    type="number"
                    name="ordersReceived"
                    min={0}
                    value={ordersReceived}
                    onChange={(e) => setOrdersReceived(Number(e.target.value) || 0)}
                    className="font-num mt-1 min-h-[44px] w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                  />
                </label>

                <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                  <span>{t.colDeliv}</span>
                  <input
                    type="number"
                    name="ordersDelivered"
                    min={0}
                    value={ordersDelivered}
                    onChange={(e) => setOrdersDelivered(Number(e.target.value) || 0)}
                    className="font-num mt-1 min-h-[44px] w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                  />
                </label>

                <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                  <span>{t.colRet}</span>
                  <input
                    type="number"
                    name="ordersReturned"
                    min={0}
                    value={ordersReturned}
                    onChange={(e) => setOrdersReturned(Number(e.target.value) || 0)}
                    className="font-num mt-1 min-h-[44px] w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                  />
                </label>

                <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                  <span>{lang === 'ar' ? 'مؤجلة' : 'Pending'}</span>
                  <input
                    type="number"
                    name="ordersPending"
                    min={0}
                    value={ordersPending}
                    onChange={(e) => setOrdersPending(Number(e.target.value) || 0)}
                    className="font-num mt-1 min-h-[44px] w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                  />
                </label>

                <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                  <span>{lang === 'ar' ? 'ملغاة' : 'Cancelled'}</span>
                  <input
                    type="number"
                    name="ordersCancelled"
                    min={0}
                    value={ordersCancelled}
                    onChange={(e) => setOrdersCancelled(Number(e.target.value) || 0)}
                    className="font-num mt-1 min-h-[44px] w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                  />
                </label>

                <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                  <span>{t.codCollectedLabel}</span>
                  <input
                    type="text"
                    name="codCollectedAed"
                    dir="ltr"
                    value={codCollectedAed}
                    onChange={(e) => setCodCollectedAed(e.target.value)}
                    className="font-num mt-1 min-h-[44px] w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                  />
                </label>

                <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                  <span>{t.codDepositedLabel}</span>
                  <input
                    type="text"
                    name="codDepositedAed"
                    dir="ltr"
                    value={codDepositedAed}
                    onChange={(e) => setCodDepositedAed(e.target.value)}
                    className="font-num mt-1 min-h-[44px] w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                  />
                </label>

                <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                  <span>{t.cancelCashLabel}</span>
                  <input
                    type="text"
                    name="cancelCashAed"
                    dir="ltr"
                    value={cancelCashAed}
                    onChange={(e) => setCancelCashAed(e.target.value)}
                    className="font-num mt-1 min-h-[44px] w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                  />
                </label>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E6EAF0] pt-4 dark:border-[#1C3149]">
              <div className="text-xs text-[#475467] dark:text-[#9BA9BA]">
                {lang === 'ar' ? 'الموزع:' : 'Accounted:'}{' '}
                <strong className="font-num text-[#101828] dark:text-[#F3EBDD]">{accounted}</strong> ·{' '}
                {lang === 'ar' ? 'الفرق:' : 'Discrepancy:'}{' '}
                <strong
                  className={`font-num ${
                    formDiscrepancy === 0 ? 'text-[#16855B] dark:text-[#3BCB92]' : 'text-[#D34242] dark:text-[#FF6B6B]'
                  }`}
                >
                  {formDiscrepancy}
                </strong>
              </div>

              <button
                type="submit"
                disabled={saving}
                data-testid="save-daily-btn"
                className="min-h-[44px] whitespace-nowrap rounded-lg bg-[#A87D28] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:brightness-110 disabled:opacity-60 dark:bg-[#D6B36A] dark:text-[#07111F]"
              >
                {saving
                  ? lang === 'ar'
                    ? 'جاري الحفظ...'
                    : 'Saving...'
                  : editingId
                    ? lang === 'ar'
                      ? 'حفظ التعديلات في PostgreSQL'
                      : 'Update Record in PostgreSQL'
                    : lang === 'ar'
                      ? 'إنشاء وحفظ في PostgreSQL'
                      : 'Save Daily Record to PostgreSQL'}
              </button>
            </div>
          </form>

          {feedback && (
            <div
              role="status"
              data-testid="ops-feedback"
              className={`mt-4 flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-semibold ${
                feedback.kind === 'ok'
                  ? 'border-[#16855B]/40 bg-[#16855B]/10 text-[#16855B] dark:text-[#3BCB92]'
                  : 'border-[#D34242]/50 bg-[#D34242]/10 text-[#D34242] dark:text-[#FF6B6B]'
              }`}
            >
              {feedback.kind === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <ShieldAlert className="h-4 w-4 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}
        </section>
      )}

      {/* Daily Records Ledger Table */}
      <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">
            {lang === 'ar' ? `السجلات التشغيلية المحفوظة (${records.length})` : `Persisted Daily Records (${records.length})`}
          </h2>
          {auditFilterEntityId && (
            <button
              type="button"
              onClick={() => setAuditFilterEntityId(null)}
              className="min-h-[36px] whitespace-nowrap rounded-lg border border-[#D0D5DD] px-3 py-1 text-xs font-medium text-[#475467] hover:border-[#A87D28] dark:border-[#29405B] dark:text-[#9BA9BA]"
            >
              {lang === 'ar' ? 'عرض كل سجل التدقيق' : 'Show All Audit Logs'}
            </button>
          )}
        </div>

        {loading && records.length === 0 ? (
          <div className="mt-4 py-8 text-center text-sm text-[#667085] dark:text-[#8497AE]">
            {lang === 'ar' ? 'جاري تحميل السجلات من PostgreSQL...' : 'Loading records from PostgreSQL...'}
          </div>
        ) : records.length === 0 ? (
          <div className="mt-4 rounded-lg border border-[#E6EAF0] bg-[#F5F7FA] p-6 text-center text-sm text-[#475467] dark:border-[#1C3149] dark:bg-[#13263C] dark:text-[#9BA9BA]">
            {lang === 'ar'
              ? 'لا توجد سجلات لهذه الفترة بعد. استخدم النموذج أعلاه لإنشاء سجل عمل يومي وحفظه في PostgreSQL.'
              : 'No records found for this period yet. Use the form above to create and persist a daily work record.'}
          </div>
        ) : (
          <div className="mt-4 max-h-[480px] overflow-auto rounded-lg border border-[#E6EAF0] dark:border-[#1C3149]">
            <table className="w-full border-collapse text-xs sm:text-sm">
              <thead className="sticky top-0 bg-[#EEF2F7] text-[#475467] dark:bg-[#13263C] dark:text-[#9BA9BA]">
                <tr>
                  <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t.colDate}</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t.colType}</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t.colRecv}</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t.colDeliv}</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t.colIncome}</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t.kpiExpenses}</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-end font-semibold">{t.colNet}</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-end font-semibold">COD</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">{t.verifyColStatus}</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">
                    {lang === 'ar' ? 'الإجراءات' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EAF0] dark:divide-[#1C3149]">
                {records.map((rec) => {
                  const st = STATUS_LABELS[rec.status];
                  const isBusy = busyRowId === rec.id;
                  return (
                    <tr key={rec.id} data-testid={`row-${rec.workDate}`} className="hover:bg-[#F5F7FA] dark:hover:bg-[#13263C]/60">
                      <td className="font-num whitespace-nowrap px-3 py-2.5 font-medium text-[#101828] dark:text-[#F3EBDD]">
                        {rec.workDate}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[#475467] dark:text-[#9BA9BA]">
                        {rec.dayType === 'workday' ? t.dayWork : t.dayLeave}
                      </td>
                      <td className="font-num whitespace-nowrap px-3 py-2.5 text-end">{rec.ordersReceived}</td>
                      <td className="font-num whitespace-nowrap px-3 py-2.5 text-end">{rec.ordersDelivered}</td>
                      <td className="font-num whitespace-nowrap px-3 py-2.5 text-end">{fmtAed(rec.incomeAed)}</td>
                      <td className="font-num whitespace-nowrap px-3 py-2.5 text-end">{fmtAed(rec.expensesAed)}</td>
                      <td
                        className={`font-num whitespace-nowrap px-3 py-2.5 text-end font-semibold ${
                          Number(rec.netResultAed) >= 0
                            ? 'text-[#16855B] dark:text-[#3BCB92]'
                            : 'text-[#D34242] dark:text-[#FF6B6B]'
                        }`}
                      >
                        {fmtAed(rec.netResultAed)}
                      </td>
                      <td className="font-num whitespace-nowrap px-3 py-2.5 text-end text-[#667085] dark:text-[#8497AE]">
                        {fmtAed(rec.codCollectedAed)}
                      </td>
                      <td className={`whitespace-nowrap px-3 py-2.5 text-xs font-semibold ${st.cls}`}>
                        {lang === 'ar' ? st.ar : st.en}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          {canWrite && (rec.status === 'draft' || rec.status === 'submitted') && (
                            <button
                              type="button"
                              onClick={() => loadRecordIntoForm(rec)}
                              data-testid={`edit-${rec.workDate}`}
                              className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-md border border-[#D0D5DD] px-2.5 py-1 text-xs font-medium text-[#101828] hover:border-[#A87D28] dark:border-[#29405B] dark:text-[#F3EBDD]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>{lang === 'ar' ? 'تعديل' : 'Edit'}</span>
                            </button>
                          )}

                          {canSubmit && rec.status === 'draft' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleTransition(rec.id, 'submit')}
                              data-testid={`submit-${rec.workDate}`}
                              className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-md bg-[#A87D28] px-2.5 py-1 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60 dark:bg-[#D6B36A] dark:text-[#07111F]"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>{lang === 'ar' ? 'إرسال' : 'Submit'}</span>
                            </button>
                          )}

                          {canApprove && rec.status === 'submitted' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleTransition(rec.id, 'approve')}
                              data-testid={`approve-${rec.workDate}`}
                              className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-md bg-[#16855B] px-2.5 py-1 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60 dark:bg-[#3BCB92] dark:text-[#07111F]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>{lang === 'ar' ? 'اعتماد' : 'Approve'}</span>
                            </button>
                          )}

                          {canLock && rec.status === 'approved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleTransition(rec.id, 'lock')}
                              data-testid={`lock-${rec.workDate}`}
                              className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-md border border-[#16855B] px-2.5 py-1 text-xs font-semibold text-[#16855B] hover:bg-[#16855B]/10 disabled:opacity-60 dark:border-[#3BCB92] dark:text-[#3BCB92]"
                            >
                              <Lock className="h-3.5 w-3.5" />
                              <span>{lang === 'ar' ? 'قفل' : 'Lock'}</span>
                            </button>
                          )}

                          {canReadAudit && (
                            <button
                              type="button"
                              onClick={() => setAuditFilterEntityId(rec.id)}
                              className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-md border border-[#D0D5DD] px-2.5 py-1 text-xs font-medium text-[#475467] hover:border-[#A87D28] dark:border-[#29405B] dark:text-[#9BA9BA]"
                            >
                              <History className="h-3.5 w-3.5" />
                              <span>{lang === 'ar' ? 'التدقيق' : 'Audit'}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Immutable Audit History Panel */}
      {canReadAudit && (
        <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E]">
          <h2 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">
            {lang === 'ar' ? 'سجل التدقيق غير القابل للتعديل (PostgreSQL audit_logs)' : 'Immutable Audit History (PostgreSQL audit_logs)'}
          </h2>
          <div className="mt-4 divide-y divide-[#E6EAF0] dark:divide-[#1C3149]">
            {auditLogs.length === 0 ? (
              <div className="py-4 text-sm text-[#667085] dark:text-[#8497AE]">
                {lang === 'ar' ? 'لا توجد حركات تدقيق مسجلة بعد.' : 'No audit events recorded yet.'}
              </div>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="font-code font-semibold text-[#A87D28] dark:text-[#D6B36A]">{log.action}</span>
                      <span className="text-[#475467] dark:text-[#9BA9BA]">
                        · {log.actorName} ({log.actorRole})
                      </span>
                    </div>
                    <span className="font-code text-[#667085] dark:text-[#8497AE]">
                      {new Date(log.occurredAt).toLocaleString(lang === 'ar' ? 'ar-AE' : 'en-GB')}
                    </span>
                  </div>
                  {log.afterState && (
                    <pre
                      dir="ltr"
                      className="font-code mt-2 overflow-x-auto rounded-lg border border-[#E6EAF0] bg-[#F5F7FA] p-2.5 text-[11px] text-[#101828] dark:border-[#1C3149] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                    >
                      {log.beforeState ? `before: ${JSON.stringify(log.beforeState)}\nafter:  ${JSON.stringify(log.afterState)}` : JSON.stringify(log.afterState)}
                    </pre>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
