import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { Award, CheckCircle2, Download, Plus, Settings2 } from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';
import { sanitizeSpreadsheetCell } from '../../lib/merchant-utils';
import { BRAND_CONFIG } from '../../config/brand';
import type { Lang } from '../../i18n';
import { formatAedNum, type MerchantRow } from './types';

interface CommissionRule {
  id: string;
  rule_name: string;
  amount_per_eligible_order_fils: number;
  effective_from: string;
  is_active: boolean;
  eligibility_note: string;
}

interface OrderRow {
  id: string;
  merchant_id: string | null;
  merchant_name: string | null;
  merchant_name_raw: string;
  tracking_no: string;
  order_date: string;
  area: string | null;
  cod_amount_fils: number;
  order_status: 'eligible' | 'pending' | 'cancelled' | 'returned';
  commission_id: string | null;
  commission_fils: number | null;
  commission_status: string | null;
}

interface LedgerRow {
  id: string;
  merchant_name: string;
  tracking_no: string;
  order_date: string;
  amount_fils: number;
  status: 'pending' | 'approved' | 'paid' | 'reversed';
  payout_reference: string | null;
  rule_name: string;
}

export function CommissionsTab({ lang, onChanged }: { lang: Lang; onChanged?: () => void }) {
  const [rules, setRules] = useState<CommissionRule[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [merchants, setMerchants] = useState<MerchantRow[]>([]);
  const [orderStats, setOrderStats] = useState({ total_orders: 0, eligible_orders: 0, pending_orders: 0, cancelled_orders: 0, returned_orders: 0 });
  const [totals, setTotals] = useState({ earnedFils: 0, pendingFils: 0, approvedFils: 0, paidFils: 0, outstandingFils: 0, reversedFils: 0 });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Rule editor
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [ruleName, setRuleName] = useState(`${BRAND_CONFIG.nameEn} Referral Standard`);
  const [ruleAmount, setRuleAmount] = useState('5.00');
  const [ruleDate, setRuleDate] = useState(new Date().toISOString().slice(0, 10));

  // New order form
  const [ordMerchantId, setOrdMerchantId] = useState('');
  const [ordTracking, setOrdTracking] = useState('');
  const [ordDate, setOrdDate] = useState(new Date().toISOString().slice(0, 10));
  const [ordCod, setOrdCod] = useState('0');
  const [ordStatus, setOrdStatus] = useState<'eligible' | 'pending' | 'cancelled' | 'returned'>('eligible');

  async function loadAll() {
    setError(null);
    try {
      const [cRes, mRes] = await Promise.all([
        apiFetch('/api/commissions', { lang }),
        apiFetch('/api/merchants', { lang }),
      ]);
      const cJson = await parseJsonSafe<{
        rules: CommissionRule[];
        orderStats: typeof orderStats;
        totals: typeof totals;
        ledger: LedgerRow[];
        orders: OrderRow[];
      }>(cRes, lang);
      const mJson = await parseJsonSafe<{ merchants: MerchantRow[] }>(mRes, lang);
      setRules(cJson.rules ?? []);
      setOrderStats(cJson.orderStats);
      setTotals(cJson.totals);
      setLedger(cJson.ledger ?? []);
      setOrders(cJson.orders ?? []);
      setMerchants(mJson.merchants ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load commissions');
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  const activeRule = rules.find((r) => r.is_active) ?? rules[0];

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/commissions/rules', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ruleName,
          amountAed: Number(ruleAmount),
          effectiveFrom: ruleDate,
        }),
      });
      await parseJsonSafe(res, lang);
      setShowRuleForm(false);
      setNotice(lang === 'ar' ? 'تم تحديث قاعدة العمولة الفعالة بنجاح.' : 'Commission rule updated.');
      await loadAll();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update rule');
    }
  }

  async function handleRecordOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!ordMerchantId || !ordTracking.trim()) return;
    try {
      const res = await apiFetch('/api/commissions/orders', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          merchantId: ordMerchantId,
          trackingNo: ordTracking,
          orderDate: ordDate,
          codAmountAed: Number(ordCod) || 0,
          orderStatus: ordStatus,
        }),
      });
      const out = await parseJsonSafe<{ commissionCreated: boolean }>(res, lang);
      setOrdTracking('');
      setNotice(
        out.commissionCreated
          ? lang === 'ar' ? 'تم تسجيل الطلب واحتساب العمولة تلقائياً دون تكرار.' : 'Order recorded and commission accrued automatically.'
          : lang === 'ar' ? 'تم تحديث حالة الطلب بدون ازدواج عمولة.' : 'Order status updated safely (no duplicate commission).',
      );
      await loadAll();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order failed');
    }
  }

  async function handleReconcileOrder(orderId: string, status: 'eligible' | 'pending' | 'cancelled' | 'returned') {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/commissions/orders/${orderId}`, {
        method: 'PATCH',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderStatus: status }),
      });
      await parseJsonSafe(res, lang);
      await loadAll();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reconciliation failed');
    }
  }

  async function handleLedgerStatus(entryId: string, status: 'approved' | 'paid' | 'reversed') {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/commissions/ledger/${entryId}`, {
        method: 'PATCH',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      await parseJsonSafe(res, lang);
      await loadAll();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ledger update failed');
    }
  }

  function handleExportStatement() {
    const rows = ledger.map((l) => ({
      Date: l.order_date.slice(0, 10),
      Tracking_No: sanitizeSpreadsheetCell(l.tracking_no),
      Merchant: sanitizeSpreadsheetCell(l.merchant_name),
      Commission_AED: (Number(l.amount_fils) / 100).toFixed(2),
      Status: l.status,
      Rule: sanitizeSpreadsheetCell(l.rule_name),
      Payout_Ref: sanitizeSpreadsheetCell(l.payout_reference ?? ''),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Commission Statement');
    XLSX.writeFile(wb, `referral-commissions-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <div className="space-y-6">
      {/* Separation Notice & Active Rule Header */}
      <section className="flex flex-col gap-4 rounded-xl border border-[#D4202A]/35 bg-white p-5 dark:border-[#E5393F]/35 dark:bg-[#15171E] lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <Award className="mt-0.5 h-5 w-5 shrink-0 text-[#D4202A]" />
          <div>
            <h2 className="text-base font-bold">{lang === 'ar' ? 'إدارة عمولات الإحالة والأرباح (معزولة محاسبياً)' : 'Referral Commission & Earnings Ledger'}</h2>
            <p className="mt-1 text-xs text-[#6B5F5C] dark:text-[#A49B98]">
              {lang === 'ar'
                ? `القاعدة النشطة: ${activeRule ? formatAedNum(activeRule.amount_per_eligible_order_fils) : 'AED 5.00'} لكل طلب مؤهل (مُسلم). الطلبات الملغاة والمرتجعة مستثناة تلقائياً ومعزولة تماماً عن حاسبة التوصيل.`
                : `Active rule: ${activeRule ? formatAedNum(activeRule.amount_per_eligible_order_fils) : 'AED 5.00'} per eligible delivered order. Cancelled/returned orders are excluded. Strictly separate from the delivery cost calculator.`}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button type="button" onClick={() => setShowRuleForm((v) => !v)} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DCD2CE] px-3 text-xs font-semibold hover:border-[#D4202A] dark:border-[#343846]">
            <Settings2 className="h-3.5 w-3.5" />
            <span>{lang === 'ar' ? 'تعديل معدل العمولة' : 'Configure Rate'}</span>
          </button>
          <button type="button" onClick={handleExportStatement} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#231F20] px-3.5 text-xs font-semibold text-white dark:bg-[#D4202A]">
            <Download className="h-3.5 w-3.5" />
            <span>{lang === 'ar' ? 'تصدير كشف Excel' : 'Export Excel Statement'}</span>
          </button>
        </div>
      </section>

      {error && <div role="alert" className="rounded-lg border border-[#D4202A] bg-[#D4202A]/10 px-4 py-2.5 text-xs font-semibold text-[#8F1017] dark:text-[#FF8A8E]">{error}</div>}
      {notice && <div className="rounded-lg border border-[#1FA855] bg-[#1FA855]/10 px-4 py-2.5 text-xs font-semibold text-[#146B37] dark:text-[#6EE7A0]">{notice}</div>}

      {showRuleForm && (
        <form onSubmit={handleSaveRule} className="grid grid-cols-1 gap-3 rounded-xl border border-[#D4202A]/40 bg-white p-5 dark:bg-[#15171E] sm:grid-cols-4">
          <input required value={ruleName} onChange={(e) => setRuleName(e.target.value)} className="min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12] sm:col-span-2" />
          <input required type="number" step="0.25" min="0" value={ruleAmount} onChange={(e) => setRuleAmount(e.target.value)} className="font-num min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" placeholder="AED" />
          <input required type="date" value={ruleDate} onChange={(e) => setRuleDate(e.target.value)} className="min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
          <div className="sm:col-span-4 flex justify-end">
            <button type="submit" className="min-h-[36px] rounded-lg bg-[#D4202A] px-5 text-xs font-bold text-white">{lang === 'ar' ? 'اعتماد القاعدة الجديدة' : 'Activate New Rule'}</button>
          </div>
        </form>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <StatBox label={lang === 'ar' ? 'إجمالي الطلبات' : 'Total Orders'} value={String(orderStats.total_orders)} />
        <StatBox label={lang === 'ar' ? 'المؤهلة للعمولة' : 'Eligible Orders'} value={String(orderStats.eligible_orders)} tone="green" />
        <StatBox label={lang === 'ar' ? 'إجمالي المكتسب' : 'Earned Total'} value={formatAedNum(totals.earnedFils)} tone="red" />
        <StatBox label={lang === 'ar' ? 'المدفوع فعلياً' : 'Paid'} value={formatAedNum(totals.paidFils)} tone="green" />
        <StatBox label={lang === 'ar' ? 'المتبقي المستحق' : 'Outstanding'} value={formatAedNum(totals.outstandingFils)} />
      </div>

      {/* Record / Reconcile New Order */}
      <form onSubmit={handleRecordOrder} className="grid grid-cols-1 gap-3 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E] sm:grid-cols-6">
        <div className="sm:col-span-6 text-sm font-bold">{lang === 'ar' ? 'تسجيل أو مطابقة شحنة (يمنع التكرار برقم التتبع)' : 'Record / Reconcile Order (Duplicate-Proof by Tracking #)'}</div>
        <select required value={ordMerchantId} onChange={(e) => setOrdMerchantId(e.target.value)} className="min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12] sm:col-span-2">
          <option value="">{lang === 'ar' ? 'اختر التاجر...' : 'Select merchant...'}</option>
          {merchants.slice(0, 150).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <input required value={ordTracking} onChange={(e) => setOrdTracking(e.target.value)} dir="ltr" placeholder="Tracking #" className="font-code min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
        <input required type="date" value={ordDate} onChange={(e) => setOrdDate(e.target.value)} className="min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
        <input type="number" step="0.01" min="0" value={ordCod} onChange={(e) => setOrdCod(e.target.value)} placeholder="COD AED" className="font-num min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
        <select value={ordStatus} onChange={(e) => setOrdStatus(e.target.value as typeof ordStatus)} className="min-h-[38px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2 text-xs dark:border-[#343846] dark:bg-[#0D0E12]">
          <option value="eligible">{lang === 'ar' ? 'مؤهل (مُسلم)' : 'Eligible'}</option>
          <option value="pending">{lang === 'ar' ? 'معلق' : 'Pending'}</option>
          <option value="cancelled">{lang === 'ar' ? 'ملغي' : 'Cancelled'}</option>
          <option value="returned">{lang === 'ar' ? 'مرتجع' : 'Returned'}</option>
        </select>
        <div className="sm:col-span-6 flex justify-end">
          <button type="submit" className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#D4202A] px-5 text-xs font-bold text-white hover:bg-[#B81922]">
            <Plus className="h-3.5 w-3.5" />
            <span>{lang === 'ar' ? 'حفظ ومطابقة الشحنة' : 'Save & Reconcile Order'}</span>
          </button>
        </div>
      </form>

      {/* Commission Ledger Table */}
      <section className="overflow-hidden rounded-xl border border-[#E5DCD9] bg-white dark:border-[#2A2D37] dark:bg-[#15171E]">
        <div className="border-b border-[#E5DCD9] px-5 py-3 text-sm font-bold dark:border-[#2A2D37]">
          {lang === 'ar' ? `دفتر عمولات الإحالة (${ledger.length})` : `Commission Ledger Entries (${ledger.length})`}
        </div>
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-[#F8F6F5] dark:bg-[#0D0E12]">
              <tr>
                <th className="px-4 py-2 text-start">{lang === 'ar' ? 'التاريخ' : 'Date'}</th>
                <th className="px-4 py-2 text-start">{lang === 'ar' ? 'التتبع' : 'Tracking #'}</th>
                <th className="px-4 py-2 text-start">{lang === 'ar' ? 'التاجر' : 'Merchant'}</th>
                <th className="px-4 py-2 text-end">{lang === 'ar' ? 'المبلغ' : 'Amount'}</th>
                <th className="px-4 py-2 text-start">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                <th className="px-4 py-2 text-end">{lang === 'ar' ? 'إجراء' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8E5] dark:divide-[#232630]">
              {ledger.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-[#8E8683]">{lang === 'ar' ? 'قم بتأهيل شحنات DR0212 أدناه لتوليد قيود العمولة تلقائياً.' : 'Mark DR0212 orders below as "Eligible" to generate commission entries.'}</td></tr>
              ) : (
                ledger.map((l) => (
                  <tr key={l.id}>
                    <td className="font-num px-4 py-2">{l.order_date.slice(0, 10)}</td>
                    <td className="font-code px-4 py-2">{l.tracking_no}</td>
                    <td className="px-4 py-2 font-medium">{l.merchant_name}</td>
                    <td className="font-num px-4 py-2 text-end font-bold">{formatAedNum(l.amount_fils)}</td>
                    <td className="px-4 py-2 font-semibold">{l.status}</td>
                    <td className="px-4 py-2 text-end">
                      {l.status === 'pending' && (
                        <button type="button" onClick={() => void handleLedgerStatus(l.id, 'approved')} className="me-2 text-[#2563EB] hover:underline">
                          {lang === 'ar' ? 'اعتماد' : 'Approve'}
                        </button>
                      )}
                      {l.status === 'approved' && (
                        <button type="button" onClick={() => void handleLedgerStatus(l.id, 'paid')} className="inline-flex items-center gap-1 text-[#1FA855] hover:underline">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{lang === 'ar' ? 'تحديد كمدفوع' : 'Mark Paid'}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Orders Reconciliation Table (Includes real DR0212 shipments!) */}
      <section className="overflow-hidden rounded-xl border border-[#E5DCD9] bg-white dark:border-[#2A2D37] dark:bg-[#15171E]">
        <div className="border-b border-[#E5DCD9] px-5 py-3 text-sm font-bold dark:border-[#2A2D37]">
          {lang === 'ar' ? `مطابقة شحنات التجار (${orders.length})` : `Merchant Orders Reconciliation (${orders.length})`}
        </div>
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-[#F8F6F5] dark:bg-[#0D0E12]">
              <tr>
                <th className="px-4 py-2 text-start">{lang === 'ar' ? 'رقم التتبع' : 'Tracking #'}</th>
                <th className="px-4 py-2 text-start">{lang === 'ar' ? 'التاجر' : 'Merchant'}</th>
                <th className="px-4 py-2 text-start">{lang === 'ar' ? 'المنطقة' : 'Area'}</th>
                <th className="px-4 py-2 text-end">COD</th>
                <th className="px-4 py-2 text-start">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                <th className="px-4 py-2 text-end">{lang === 'ar' ? 'العمولة' : 'Commission'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8E5] dark:divide-[#232630]">
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="font-code px-4 py-2">{o.tracking_no}</td>
                  <td className="px-4 py-2 font-medium">{o.merchant_name ?? o.merchant_name_raw}</td>
                  <td className="px-4 py-2">{o.area ?? '—'}</td>
                  <td className="font-num px-4 py-2 text-end">{formatAedNum(o.cod_amount_fils)}</td>
                  <td className="px-4 py-2">
                    <select
                      value={o.order_status}
                      onChange={(e) => void handleReconcileOrder(o.id, e.target.value as OrderRow['order_status'])}
                      className="rounded border border-[#DCD2CE] bg-transparent px-1.5 py-1 text-[11px] dark:border-[#343846]"
                    >
                      <option value="pending" className="bg-white dark:bg-[#15171E]">{lang === 'ar' ? 'معلق' : 'Pending'}</option>
                      <option value="eligible" className="bg-white dark:bg-[#15171E]">{lang === 'ar' ? 'مؤهل' : 'Eligible'}</option>
                      <option value="cancelled" className="bg-white dark:bg-[#15171E]">{lang === 'ar' ? 'ملغي' : 'Cancelled'}</option>
                      <option value="returned" className="bg-white dark:bg-[#15171E]">{lang === 'ar' ? 'مرتجع' : 'Returned'}</option>
                    </select>
                  </td>
                  <td className="font-num px-4 py-2 text-end font-semibold text-[#1FA855]">
                    {o.commission_fils != null ? formatAedNum(o.commission_fils) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function StatBox({ label, value, tone }: { label: string; value: string; tone?: 'green' | 'red' }) {
  return (
    <div className="rounded-xl border border-[#E5DCD9] bg-white p-4 dark:border-[#2A2D37] dark:bg-[#15171E]">
      <div className="text-[11px] text-[#6B5F5C] dark:text-[#A49B98]">{label}</div>
      <div
        className={`font-num mt-1 text-lg font-extrabold ${
          tone === 'green' ? 'text-[#1FA855]' : tone === 'red' ? 'text-[#D4202A] dark:text-[#FF7B80]' : 'text-[#231F20] dark:text-[#F4F1EF]'
        }`}
      >
        {value}
      </div>
    </div>
  );
}
