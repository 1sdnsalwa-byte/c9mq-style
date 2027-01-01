import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, Database, RefreshCw, Sparkles, TrendingUp, Users } from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';
import { BRAND_CONFIG } from '../../config/brand';
import { PIPELINE_STAGES } from '../../lib/merchant-utils';
import type { Lang } from '../../i18n';
import { formatAedNum, type BiSummaryResponse } from './types';

interface BiDashboardTabProps {
  lang: Lang;
  isOwner?: boolean;
  onNavigate: (tab: string) => void;
  onDataChanged?: () => void;
}

const CHART_COLORS = ['#111318', '#C8A24A', '#374151', '#DFBE70', '#64748B', '#9A7828', '#4B5563', '#1FA855'];

export function BiDashboardTab({ lang, isOwner = false, onNavigate, onDataChanged }: BiDashboardTabProps) {
  const [data, setData] = useState<BiSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadSummary() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/bi/summary', { lang });
      const json = await parseJsonSafe<BiSummaryResponse>(res, lang);
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : lang === 'ar' ? 'تعذر تحميل لوحة القيادة' : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSummary();
  }, []);

  async function handleSeedRealData() {
    setSeeding(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch('/api/platform/seed-defaults', { method: 'POST', lang });
      const json = await parseJsonSafe<{
        alreadySeeded: boolean;
        merchantsInserted: number;
        ordersInserted: number;
      }>(res, lang);
      if (json.alreadySeeded) {
        setMessage(
          lang === 'ar'
            ? 'البيانات مستوردة مسبقاً في قاعدة البيانات.'
            : 'Default merchant datasets are already imported.',
        );
      } else {
        setMessage(
          lang === 'ar'
            ? `تم استيراد ${json.merchantsInserted} تاجراً و ${json.ordersInserted} شحنة بنجاح.`
            : `Successfully imported ${json.merchantsInserted} merchants and ${json.ordersInserted} shipments.`,
        );
      }
      await loadSummary();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Seed failed');
    } finally {
      setSeeding(false);
    }
  }

  const stageLabelMap = new Map(
    PIPELINE_STAGES.map((s) => [s.code, lang === 'ar' ? s.labelAr : s.labelEn]),
  );

  const stageChartData = (data?.byStage ?? []).map((item) => ({
    name: stageLabelMap.get(item.stage) ?? item.stage,
    count: item.count,
  }));

  const newLeadsCount = data?.kpis.newLeads ?? Math.max(0, (data?.kpis.totalMerchants ?? 0) - (data?.kpis.contacted ?? 0) - (data?.kpis.active ?? 0));
  const inProgressCount = data?.kpis.inProgress ?? ((data?.kpis.contacted ?? 0) + (data?.kpis.interested ?? 0) + (data?.kpis.registered ?? 0));

  return (
    <div className="space-y-6">
      {/* Executive Charcoal & Gold Header Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[#C8A24A]/35 bg-[#111318] text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -end-24 -top-24 h-64 w-64 rounded-full bg-[#C8A24A]/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 start-16 h-56 w-56 rounded-full bg-white/5 blur-3xl"
        />
        <div className="relative z-10 flex flex-col gap-5 p-6 lg:flex-row lg:items-center lg:justify-between lg:p-8">
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-bold tracking-wide text-[#DFBE70]">
              {lang === 'ar'
                ? `${BRAND_CONFIG.nameAr} · ${BRAND_CONFIG.workspaceSubAr}`
                : `${BRAND_CONFIG.nameEn} · ${BRAND_CONFIG.workspaceSubEn}`}
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight text-white lg:text-3xl">
              {lang === 'ar'
                ? 'لوحة الإدارة التنفيذية لنمو التجار والشراكات'
                : 'Executive Overview for Partner Growth & Operations'}
            </h2>
            <p className="text-sm leading-relaxed text-white/80">
              {lang === 'ar'
                ? 'متابعة لحظية لشبكة التجار ومسار التواصل والتفعيل في دولة الإمارات، مع فصل كامل عن حاسبة التوصيل والعمليات اليومية.'
                : 'Real-time visibility across UAE merchant leads, outreach progress, and active partners — separate from the daily delivery ledger.'}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {isOwner && data && data.kpis.totalMerchants === 0 && (
              <button
                type="button"
                onClick={() => void handleSeedRealData()}
                disabled={seeding}
                className="inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#C8A24A] px-4 text-xs font-bold text-[#111318] transition-colors hover:bg-[#DFBE70] disabled:opacity-60"
              >
                <Database className="h-4 w-4" />
                <span>
                  {seeding
                    ? lang === 'ar' ? 'جاري الاستيراد...' : 'Importing...'
                    : lang === 'ar' ? 'استيراد بيانات التجار الأولية' : 'Import Starter Merchant Data'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadSummary()}
              className="inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{lang === 'ar' ? 'تحديث المؤشرات' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('calculator')}
              className="inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#C8A24A]/50 bg-[#181B22] px-3.5 text-xs font-semibold text-[#DFBE70] transition-colors hover:bg-[#242934]"
            >
              <span>{lang === 'ar' ? 'حاسبة التوصيل والأسعار' : 'Rates & Operations'}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div role="alert" className="rounded-lg border border-[#C81D25] bg-[#C81D25]/10 px-4 py-3 text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-lg border border-[#1FA855] bg-[#1FA855]/10 px-4 py-3 text-xs font-semibold text-[#146B37] dark:text-[#6EE7A0]">
          {message}
        </div>
      )}

      {/* Primary Status Funnel Cards (Required: تجار جدد / قيد التواصل / مفعّلون) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#E5E3DD] bg-white p-5 dark:border-[#242934] dark:bg-[#181B22]">
          <div className="text-xs font-bold text-[#6B7280] dark:text-[#9CA3AF]">
            {lang === 'ar' ? 'تجار جدد' : 'New Merchants'}
          </div>
          <div className="font-num mt-2 text-3xl font-extrabold text-[#111318] dark:text-white">
            {loading ? '—' : String(newLeadsCount)}
          </div>
          <div className="mt-1.5 h-1 w-12 rounded-full bg-[#C8A24A]" />
          <div className="mt-2 text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
            {lang === 'ar' ? 'طلبات وتجار بانتظار التواصل الأول' : 'Leads awaiting first outreach'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#C8A24A]/45 bg-[#111318] p-5 text-white">
          <div className="text-xs font-bold text-[#DFBE70]">
            {lang === 'ar' ? 'قيد التواصل' : 'In Progress'}
          </div>
          <div className="font-num mt-2 text-3xl font-extrabold text-white">
            {loading ? '—' : String(inProgressCount)}
          </div>
          <div className="mt-1.5 h-1 w-12 rounded-full bg-[#DFBE70]" />
          <div className="mt-2 text-[11px] text-white/75">
            {lang === 'ar' ? 'تم التواصل معهم أو في مرحلة التفاوض والتسجيل' : 'Contacted, interested, or onboarding'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#1FA855]/35 bg-white p-5 dark:border-[#1FA855]/30 dark:bg-[#181B22]">
          <div className="text-xs font-bold text-[#146B37] dark:text-[#6EE7A0]">
            {lang === 'ar' ? 'مفعّلون' : 'Activated'}
          </div>
          <div className="font-num mt-2 text-3xl font-extrabold text-[#1FA855]">
            {loading ? '—' : String(data?.kpis.active ?? 0)}
          </div>
          <div className="mt-1.5 h-1 w-12 rounded-full bg-[#1FA855]" />
          <div className="mt-2 text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
            {lang === 'ar' ? `معدل التحويل ${data?.kpis.conversionRatePct ?? 0}%` : `Conversion rate ${data?.kpis.conversionRatePct ?? 0}%`}
          </div>
        </div>
      </section>

      {/* Empty DB Call-To-Action */}
      {!loading && data && data.kpis.totalMerchants === 0 && (
        <section className="rounded-xl border border-dashed border-[#C8A24A]/60 bg-white p-8 text-center dark:border-[#C8A24A]/40 dark:bg-[#181B22]">
          <Users className="mx-auto mb-3 h-9 w-9 text-[#C8A24A]" />
          <h3 className="text-base font-bold text-[#111318] dark:text-white">
            {lang === 'ar' ? 'قاعدة التجار فارغة حالياً' : 'Your Merchant Database Is Currently Empty'}
          </h3>
          <p className="mx-auto mt-1 max-w-xl text-sm text-[#6B7280] dark:text-[#9CA3AF]">
            {lang === 'ar'
              ? 'ستظهر طلبات التجار الجدد الواردة من الموقع العام هنا فوراً. كما يمكن للمالك إضافة تجار يدوياً أو استيراد البيانات الأولية.'
              : 'New merchant requests from the public website will appear here immediately. Owners can also add merchants manually or import starter records.'}
          </p>
          {isOwner && (
            <button
              type="button"
              onClick={() => void handleSeedRealData()}
              disabled={seeding}
              className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#111318] px-5 text-sm font-bold text-[#DFBE70] hover:bg-[#1F2430] disabled:opacity-60"
            >
              <Database className="h-4 w-4" />
              <span>{lang === 'ar' ? 'استيراد البيانات الأولية الآن' : 'Import Starter Data Now'}</span>
            </button>
          )}
        </section>
      )}

      {/* Secondary KPI Grid */}
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <KpiCard
          label={lang === 'ar' ? 'إجمالي السجلات' : 'Total Merchants'}
          value={loading ? '—' : String(data?.kpis.totalMerchants ?? 0)}
          sub={lang === 'ar' ? `${data?.kpis.businessLeads ?? 0} مصنف كحساب تجاري` : `${data?.kpis.businessLeads ?? 0} business leads`}
        />
        <KpiCard
          label={lang === 'ar' ? 'مهام المتابعة المفتوحة' : 'Open Follow-Up Tasks'}
          value={loading ? '—' : String(data?.kpis.openTasks ?? 0)}
          sub={lang === 'ar' ? `${data?.kpis.suppressed ?? 0} في قائمة إلغاء الاشتراك` : `${data?.kpis.suppressed ?? 0} opted out / suppressed`}
        />
        <KpiCard
          label={lang === 'ar' ? 'إجمالي الطلبات المسجلة' : 'Recorded Orders'}
          value={loading ? '—' : String(data?.kpis.totalOrders ?? 0)}
          sub={lang === 'ar' ? `${data?.kpis.eligibleOrders ?? 0} مؤهل · ${data?.kpis.pendingOrders ?? 0} معلق` : `${data?.kpis.eligibleOrders ?? 0} eligible · ${data?.kpis.pendingOrders ?? 0} pending`}
        />
        <KpiCard
          label={lang === 'ar' ? 'متوسط الطلبات اليومي المؤهل' : 'Avg Daily Eligible Orders'}
          value={loading ? '—' : String(data?.kpis.avgDailyEligibleOrders ?? 0)}
          sub={lang === 'ar' ? 'مبني على الطلبات المؤهلة فعلياً' : 'Based on recorded eligible orders'}
        />
        {isOwner && (
          <>
            <KpiCard
              label={lang === 'ar' ? 'العمولات المسجلة (منفصلة)' : 'Earned Commissions'}
              value={loading ? '—' : formatAedNum(data?.kpis.earnedCommissionFils ?? 0)}
              sub={lang === 'ar' ? `المعدل النشط: ${formatAedNum(data?.kpis.activeRateFils ?? 500)}/طلب` : `Rate: ${formatAedNum(data?.kpis.activeRateFils ?? 500)}/order`}
              highlight
            />
            <KpiCard
              label={lang === 'ar' ? 'العمولات المدفوعة / المستحقة' : 'Paid / Outstanding'}
              value={loading ? '—' : formatAedNum(data?.kpis.paidCommissionFils ?? 0)}
              sub={lang === 'ar' ? `مستحق: ${formatAedNum(data?.kpis.outstandingCommissionFils ?? 0)}` : `Outstanding: ${formatAedNum(data?.kpis.outstandingCommissionFils ?? 0)}`}
            />
          </>
        )}
      </section>

      {/* Interactive Recharts Row */}
      {data && data.kpis.totalMerchants > 0 && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-[#E5E3DD] bg-white p-5 dark:border-[#242934] dark:bg-[#181B22] lg:col-span-6">
            <h3 className="mb-4 text-sm font-bold text-[#111318] dark:text-white">
              {lang === 'ar' ? 'توزيع التجار حسب الإمارة' : 'Merchants by UAE Emirate'}
            </h3>
            <div className="h-[260px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.byEmirate} margin={{ top: 8, right: 12, left: 0, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.18)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} angle={-18} textAnchor="end" height={50} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} fill="#C8A24A" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-[#E5E3DD] bg-white p-5 dark:border-[#242934] dark:bg-[#181B22] lg:col-span-6">
            <h3 className="mb-4 text-sm font-bold text-[#111318] dark:text-white">
              {lang === 'ar' ? 'توزيع الأنشطة التجارية' : 'Merchant Categories Breakdown'}
            </h3>
            <div className="h-[260px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.byCategory.slice(0, 7)}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={88}
                    paddingAngle={2}
                  >
                    {data.byCategory.slice(0, 7).map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
              {data.byCategory.slice(0, 7).map((cat, idx) => (
                <span key={cat.name} className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }} />
                  <span>{cat.name} ({cat.count})</span>
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#E5E3DD] bg-white p-5 dark:border-[#242934] dark:bg-[#181B22] lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#111318] dark:text-white">
                {lang === 'ar' ? 'مراحل مسار المبيعات (CRM Funnel)' : 'Merchant Acquisition Pipeline Funnel'}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('crm')}
                className="text-xs font-semibold text-[#9A7828] hover:underline dark:text-[#DFBE70]"
              >
                {lang === 'ar' ? 'فتح لوحة CRM' : 'Open CRM'}
              </button>
            </div>
            <div className="h-[240px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stageChartData} layout="vertical" margin={{ top: 4, right: 18, left: 10, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.18)" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#111318" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-[#E5E3DD] bg-white p-5 dark:border-[#242934] dark:bg-[#181B22] lg:col-span-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#111318] dark:text-white">
                {lang === 'ar' ? 'أعلى التجار حسب الشحنات الفعلية' : 'Top Merchants by Recorded Orders'}
              </h3>
              <TrendingUp className="h-4 w-4 text-[#C8A24A]" />
            </div>
            {data.topMerchants.length === 0 ? (
              <p className="py-10 text-center text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                {lang === 'ar' ? 'لا توجد شحنات مرتبطة بعد.' : 'No linked orders recorded yet.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E3DD] text-[#6B7280] dark:border-[#242934] dark:text-[#9CA3AF]">
                      <th className="py-2 text-start font-semibold">{lang === 'ar' ? 'التاجر' : 'Merchant'}</th>
                      <th className="py-2 text-end font-semibold">{lang === 'ar' ? 'طلبات' : 'Orders'}</th>
                      <th className="py-2 text-end font-semibold">{lang === 'ar' ? 'مؤهلة' : 'Elig.'}</th>
                      <th className="py-2 text-end font-semibold">COD</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6] dark:divide-[#242934]">
                    {data.topMerchants.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2 font-medium text-[#111318] dark:text-white">{m.name}</td>
                        <td className="font-num py-2 text-end">{m.total_orders}</td>
                        <td className="font-num py-2 text-end text-[#1FA855]">{m.eligible_orders}</td>
                        <td className="font-num py-2 text-end text-[#6B7280] dark:text-[#9CA3AF]">
                          {(m.cod_fils / 100).toFixed(0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Quick Action Shortcuts */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate('assistant')}
          className="flex items-start gap-3 rounded-xl border border-[#E5E3DD] bg-white p-4 text-start transition-colors hover:border-[#C8A24A] dark:border-[#242934] dark:bg-[#181B22]"
        >
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[#C8A24A]" />
          <div>
            <div className="text-sm font-bold text-[#111318] dark:text-white">
              {lang === 'ar' ? 'المساعد الذكي للبيانات' : 'Smart Sales Assistant'}
            </div>
            <div className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {lang === 'ar' ? 'استعلام مباشر عن بياناتك وصياغة رسائل التواصل بدون مفتاح API مدفوع.' : 'Query live PostgreSQL merchant data & draft outreach with zero paid API key.'}
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('marketing')}
          className="flex items-start gap-3 rounded-xl border border-[#E5E3DD] bg-white p-4 text-start transition-colors hover:border-[#1FA855] dark:border-[#242934] dark:bg-[#181B22]"
        >
          <ArrowUpRight className="mt-0.5 h-5 w-5 shrink-0 text-[#1FA855]" />
          <div>
            <div className="text-sm font-bold text-[#111318] dark:text-white">
              {lang === 'ar' ? 'مركز التسويق والتواصل' : 'Marketing & WhatsApp Center'}
            </div>
            <div className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {lang === 'ar' ? 'قوالب بـ 7 نبرات (عربي/إنجليزي) مع فحص الموافقة وقائمة إلغاء الاشتراك.' : '7 bilingual tones with approval gate, consent checks & suppression list.'}
            </div>
          </div>
        </button>
        {isOwner && (
          <button
            type="button"
            onClick={() => onNavigate('commissions')}
            className="flex items-start gap-3 rounded-xl border border-[#E5E3DD] bg-white p-4 text-start transition-colors hover:border-[#C8A24A] dark:border-[#242934] dark:bg-[#181B22]"
          >
            <TrendingUp className="mt-0.5 h-5 w-5 shrink-0 text-[#C8A24A]" />
            <div>
              <div className="text-sm font-bold text-[#111318] dark:text-white">
                {lang === 'ar' ? 'إدارة عمولات الإحالة' : 'Referral Commission Ledger'}
              </div>
              <div className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                {lang === 'ar' ? 'قواعد عمولات قابلة للتعديل ومربوطة برقم الشحنة مع منع التكرار.' : 'Configurable commission rules linked to tracking numbers with duplicate protection.'}
              </div>
            </div>
          </button>
        )}
      </section>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  highlight = false,
}: {
  label: string;
  value: string;
  sub: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-4 ${
        highlight
          ? 'border-[#C8A24A]/50 bg-[#C8A24A]/10 dark:border-[#C8A24A]/40 dark:bg-[#C8A24A]/10'
          : 'border-[#E5E3DD] bg-white dark:border-[#242934] dark:bg-[#181B22]'
      }`}
    >
      <div className="text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">{label}</div>
      <div
        className={`font-num mt-1.5 text-xl font-extrabold tracking-tight ${
          highlight ? 'text-[#9A7828] dark:text-[#DFBE70]' : 'text-[#111318] dark:text-white'
        }`}
      >
        {value}
      </div>
      <div className="mt-1 text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">{sub}</div>
    </div>
  );
}
