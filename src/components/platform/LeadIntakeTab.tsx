import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ClipboardCopy,
  Clock,
  MessageCircle,
  Send,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import type { Lang } from '../../i18n';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';
import { ACQUISITION_PIPELINE_9, HANDOVER_STEPS_8 } from '../../lib/sales-academy-data';
import { BRAND_CONFIG, buildWhatsappUrl } from '../../config/brand';

interface Props {
  lang: Lang;
  onNavigate?: (tab: string) => void;
}

const UAE_EMIRATES = [
  'Dubai',
  'Abu Dhabi',
  'Sharjah',
  'Ajman',
  'Umm Al Quwain',
  'Ras Al Khaimah',
  'Fujairah',
  'Al Ain',
] as const;

const CATEGORIES = [
  'Fashion & Clothing',
  'Abaya & Modest Wear',
  'Perfumes & Oud',
  'Cosmetics & Skincare',
  'Online Boutique',
  'Electronics & Accessories',
  'Gifts & Flowers',
  'Food & Sweets',
  'SME / General Retail',
] as const;

function getUaeCallingStatus(): { allowed: boolean; uaeTimeLabel: string } {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
    const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
    return {
      allowed: hour >= 9 && hour < 18,
      uaeTimeLabel: `${String(hour).padStart(2, '0')}:${minute}`,
    };
  } catch {
    return { allowed: true, uaeTimeLabel: '--:--' };
  }
}

const INITIAL_FORM = {
  businessName: '',
  contactPerson: '',
  phoneRaw: '',
  whatsappRaw: '',
  category: 'Fashion & Clothing',
  emirate: 'Dubai',
  city: '',
  socialOrWebsite: '',
  productTypes: '',
  volumeApprox: '',
  currentProvider: '',
  mainProblems: '',
  requiredLocations: '',
  codRequired: true,
  returnsRequired: true,
  preferredContactTime: '',
  interestLevel: 'high' as 'high' | 'medium' | 'low',
  leadSource: 'Instagram',
  contactDate: new Date().toISOString().slice(0, 10),
  notes: '',
};

export function LeadIntakeTab({ lang, onNavigate }: Props) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [handoverText, setHandoverText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const callingStatus = useMemo(() => getUaeCallingStatus(), []);

  function buildHandoverSummary(f: typeof INITIAL_FORM) {
    if (lang === 'ar') {
      return [
        `📋 إحالة تاجر مؤهل — ${BRAND_CONFIG.nameAr}`,
        `التاريخ: ${f.contactDate} | المصدر: ${f.leadSource}`,
        `• اسم المتجر: ${f.businessName}`,
        `• المسؤول: ${f.contactPerson || 'غير محدد'}`,
        `• الهاتف: ${f.phoneRaw}${f.whatsappRaw ? ` | واتساب: ${f.whatsappRaw}` : ''}`,
        `• القطاع: ${f.category} | الإمارة: ${f.emirate}${f.city ? ` (${f.city})` : ''}`,
        `• الموقع/إنستغرام: ${f.socialOrWebsite || '—'}`,
        `• نوع المنتجات: ${f.productTypes || '—'}`,
        `• الحجم التقريبي: ${f.volumeApprox || '—'}`,
        `• شركة التوصيل الحالية: ${f.currentProvider || 'لا توجد / غير محدد'}`,
        `• أبرز التحديات: ${f.mainProblems || '—'}`,
        `• المناطق المطلوبة: ${f.requiredLocations || '—'}`,
        `• دفع عند الاستلام (COD): ${f.codRequired ? 'نعم' : 'لا'} | المرتجعات: ${f.returnsRequired ? 'نعم' : 'لا'}`,
        `• مستوى الاهتمام: ${f.interestLevel === 'high' ? 'مرتفع' : f.interestLevel === 'medium' ? 'متوسط' : 'منخفض'}`,
        `• أفضل وقت لتواصل المالك: ${f.preferredContactTime || '—'}`,
        `• ملاحظات المحادثة: ${f.notes || 'لا توجد'}`,
        `⚠️ لم يتم الوعد بأي خصم أو موافقة نهائية — بانتظار تأكيد المالك.`,
      ].join('\n');
    }
    return [
      `📋 Qualified Merchant Handover — ${BRAND_CONFIG.nameEn}`,
      `Date: ${f.contactDate} | Source: ${f.leadSource}`,
      `• Business: ${f.businessName}`,
      `• Contact: ${f.contactPerson || 'N/A'}`,
      `• Phone: ${f.phoneRaw}${f.whatsappRaw ? ` | WhatsApp: ${f.whatsappRaw}` : ''}`,
      `• Sector: ${f.category} | Emirate: ${f.emirate}${f.city ? ` (${f.city})` : ''}`,
      `• Website/IG: ${f.socialOrWebsite || '—'}`,
      `• Products: ${f.productTypes || '—'}`,
      `• Est. volume: ${f.volumeApprox || '—'}`,
      `• Current provider: ${f.currentProvider || 'None / N/A'}`,
      `• Delivery challenges: ${f.mainProblems || '—'}`,
      `• Required zones: ${f.requiredLocations || '—'}`,
      `• COD required: ${f.codRequired ? 'Yes' : 'No'} | Returns: ${f.returnsRequired ? 'Yes' : 'No'}`,
      `• Interest level: ${f.interestLevel.toUpperCase()}`,
      `• Preferred callback time: ${f.preferredContactTime || '—'}`,
      `• Notes: ${f.notes || 'None'}`,
      `⚠️ No unconfirmed discounts or final approvals were promised.`,
    ].join('\n');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!form.businessName.trim() || !form.phoneRaw.trim()) {
      setError(
        lang === 'ar'
          ? 'يرجى إدخال اسم المتجر ورقم الهاتف التجاري على الأقل.'
          : 'Please enter at least the business name and phone number.',
      );
      return;
    }

    const summary = buildHandoverSummary(form);
    const parsedVolume = parseInt(form.volumeApprox.replace(/[^\d]/g, ''), 10);
    const dailyEst = Number.isFinite(parsedVolume) && parsedVolume > 0 && parsedVolume < 50000 ? parsedVolume : null;

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/merchants', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.businessName.trim(),
          businessName: form.businessName.trim(),
          contactPerson: form.contactPerson.trim() || undefined,
          phoneRaw: form.phoneRaw.trim(),
          phoneType: 'business',
          category: form.category,
          emirate: form.emirate,
          city: form.city.trim() || undefined,
          website: form.socialOrWebsite.startsWith('http') ? form.socialOrWebsite.trim() : undefined,
          instagramHandle: !form.socialOrWebsite.startsWith('http') && form.socialOrWebsite.trim() ? form.socialOrWebsite.trim() : undefined,
          estimatedDailyOrders: dailyEst,
          existingProvider: form.currentProvider.trim() || undefined,
          codRequired: form.codRequired,
          returnsRequired: form.returnsRequired,
          pipelineStage: form.interestLevel === 'high' ? 'meeting_negotiation' : 'interested',
          priority: form.interestLevel,
          leadSource: form.leadSource,
          consentStatus: 'unknown',
          notes: summary.slice(0, 1950),
        }),
      });
      const created = await parseJsonSafe<{ merchant: { id: string } }>(res, lang);

      if (created?.merchant?.id) {
        try {
          await apiFetch(`/api/merchants/${created.merchant.id}/activities`, {
            method: 'POST',
            lang,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              activityType: 'note',
              subject:
                lang === 'ar'
                  ? `إحالة مندوبة المبيعات (${form.contactDate})`
                  : `Remote Rep Qualification (${form.contactDate})`,
              body: summary.slice(0, 1950),
            }),
          });
        } catch {
          // non-fatal follow-up log
        }
      }

      setHandoverText(summary);
      setSuccessMsg(
        lang === 'ar'
          ? 'تم حفظ بيانات التاجر بنجاح في قاعدة البيانات وتجهيز بطاقة الإحالة للمالك.'
          : 'Merchant saved to live database and handover summary generated for the owner.',
      );
      setForm({ ...INITIAL_FORM, contactDate: new Date().toISOString().slice(0, 10) });
    } catch (err) {
      setError(err instanceof Error ? err.message : lang === 'ar' ? 'تعذر حفظ التاجر.' : 'Failed to save lead.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleCopyHandover() {
    const text = handoverText ?? buildHandoverSummary(form);
    if (navigator.clipboard) void navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-6">
      {/* Live UAE Calling Window Reminder */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
          callingStatus.allowed
            ? 'border-[#1FA855]/40 bg-[#1FA855]/10 text-[#146B37] dark:text-[#6EE7A0]'
            : 'border-[#F97316]/50 bg-[#F97316]/10 text-[#9A3412] dark:text-[#FDBA74]'
        }`}
      >
        <div className="flex items-center gap-2 font-semibold">
          <Clock className="h-4 w-4 shrink-0" />
          <span>
            {callingStatus.allowed
              ? lang === 'ar'
                ? `الوقت الحالي في الإمارات ${callingStatus.uaeTimeLabel} — ضمن أوقات الاتصال التسويقي المسموحة (9:00 ص – 6:00 م).`
                : `Current UAE time: ${callingStatus.uaeTimeLabel} — inside legal calling hours (9:00 AM–6:00 PM).`
              : lang === 'ar'
                ? `الوقت الحالي في الإمارات ${callingStatus.uaeTimeLabel} — خارج أوقات الاتصال الهاتفي المسموحة قانونياً (9:00 ص – 6:00 م). يُرجى الاكتفاء بالبحث والتوثيق الآن.`
                : `Current UAE time: ${callingStatus.uaeTimeLabel} — outside legal telemarketing hours (9:00 AM–6:00 PM). Research & log leads only.`}
          </span>
        </div>
        <span className="inline-flex items-center gap-1 font-bold">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{lang === 'ar' ? 'لا تطلب مستندات حساسة' : 'No sensitive IDs'}</span>
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* 18-Field Merchant Registration Interest Form */}
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E] xl:col-span-8"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#EFE8E5] pb-3 dark:border-[#232630]">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-[#231F20] dark:text-[#F4F1EF]">
                <UserPlus className="h-5 w-5 text-[#1D6CF2]" />
                <span>{lang === 'ar' ? 'نموذج تسجيل اهتمام التاجر وإحالته للمالك' : 'Merchant Qualification & Owner Handover Form'}</span>
              </h2>
              <p className="mt-0.5 text-xs text-[#6B5F5C] dark:text-[#A49B98]">
                {lang === 'ar'
                  ? 'نموذج مبيعات بسيط بدون أي حسابات مالية أو فواتير أو عمولات — يُحفظ مباشرة في سجل التجار.'
                  : 'Sales qualification only — zero commissions, billing, or sensitive documents. Saves directly to your CRM.'}
              </p>
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-[#D4202A] bg-[#D4202A]/10 px-3.5 py-2.5 text-xs font-semibold text-[#8F1017] dark:text-[#FF8A8E]">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="rounded-lg border border-[#1FA855] bg-[#1FA855]/10 px-3.5 py-2.5 text-xs font-semibold text-[#146B37] dark:text-[#6EE7A0]">
              {successMsg}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '1. اسم النشاط التجاري *' : '1. Business Name *'}</span>
              <input required type="text" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '2. اسم الشخص المسؤول' : '2. Contact Person'}</span>
              <input type="text" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '3. رقم هاتف العمل *' : '3. Business Phone *'}</span>
              <input required type="tel" dir="ltr" placeholder="+971 5X XXX XXXX" value={form.phoneRaw} onChange={(e) => setForm({ ...form, phoneRaw: e.target.value })} className="font-num w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '4. رقم واتساب الأعمال (إن اختلف)' : '4. Business WhatsApp (if different)'}</span>
              <input type="tel" dir="ltr" placeholder="+971 5X XXX XXXX" value={form.whatsappRaw} onChange={(e) => setForm({ ...form, whatsappRaw: e.target.value })} className="font-num w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '5. قطاع النشاط' : '5. Business Category'}</span>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]">
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '6. الإمارة' : '6. Emirate'}</span>
              <select value={form.emirate} onChange={(e) => setForm({ ...form, emirate: e.target.value })} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]">
                {UAE_EMIRATES.map((em) => <option key={em} value={em}>{em}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '7. المدينة أو المنطقة' : '7. City / Area'}</span>
              <input type="text" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '8. الموقع أو حساب إنستغرام / تيك توك' : '8. Website or Instagram'}</span>
              <input type="text" dir="ltr" placeholder="@storename or https://..." value={form.socialOrWebsite} onChange={(e) => setForm({ ...form, socialOrWebsite: e.target.value })} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '9. نوع المنتجات' : '9. Product Types'}</span>
              <input type="text" value={form.productTypes} onChange={(e) => setForm({ ...form, productTypes: e.target.value })} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '10. الحجم التقريبي للطلبات (يومي/شهري)' : '10. Est. Order Volume (daily/monthly)'}</span>
              <input type="text" value={form.volumeApprox} onChange={(e) => setForm({ ...form, volumeApprox: e.target.value })} placeholder={lang === 'ar' ? 'مثلاً: 15 طلب يومياً' : 'e.g., 15 orders/day'} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '11. شركة التوصيل الحالية' : '11. Current Delivery Provider'}</span>
              <input type="text" value={form.currentProvider} onChange={(e) => setForm({ ...form, currentProvider: e.target.value })} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '12. أبرز مشاكل التوصيل الحالية' : '12. Main Delivery Challenges'}</span>
              <input type="text" value={form.mainProblems} onChange={(e) => setForm({ ...form, mainProblems: e.target.value })} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '13. مناطق التوصيل المطلوبة' : '13. Required Delivery Areas'}</span>
              <input type="text" value={form.requiredLocations} onChange={(e) => setForm({ ...form, requiredLocations: e.target.value })} placeholder={lang === 'ar' ? 'كل الإمارات / دبي والشارقة / ...' : 'All UAE / Dubai & Sharjah...'} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '14. أفضل وقت للتواصل مع المالك' : '14. Preferred Callback Time'}</span>
              <input type="text" value={form.preferredContactTime} onChange={(e) => setForm({ ...form, preferredContactTime: e.target.value })} placeholder={lang === 'ar' ? 'مثلاً: 2:00 – 5:00 عصراً' : 'e.g., 2:00–5:00 PM'} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '15. مستوى الاهتمام' : '15. Interest Level'}</span>
              <select value={form.interestLevel} onChange={(e) => setForm({ ...form, interestLevel: e.target.value as 'high' | 'medium' | 'low' })} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]">
                <option value="high">{lang === 'ar' ? 'مرتفع — جاهز للإحالة للمالك' : 'High — Ready for Owner'}</option>
                <option value="medium">{lang === 'ar' ? 'متوسط — يطلب تفاصيل رسمية' : 'Medium — Requested Details'}</option>
                <option value="low">{lang === 'ar' ? 'منخفض — متابعة لاحقة' : 'Low — Future Follow-Up'}</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold">{lang === 'ar' ? '16. مصدر المعلومة وتاريخ التواصل' : '16. Source & Contact Date'}</span>
              <div className="flex gap-2">
                <input type="text" value={form.leadSource} onChange={(e) => setForm({ ...form, leadSource: e.target.value })} className="w-1/2 rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
                <input type="date" value={form.contactDate} onChange={(e) => setForm({ ...form, contactDate: e.target.value })} className="font-num w-1/2 rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
              </div>
            </label>

            <div className="flex flex-wrap items-center gap-5 sm:col-span-2">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={form.codRequired} onChange={(e) => setForm({ ...form, codRequired: e.target.checked })} className="h-4 w-4 accent-[#1D6CF2]" />
                <span>{lang === 'ar' ? '17. يحتاج الدفع عند الاستلام (COD)' : '17. Needs Cash on Delivery (COD)'}</span>
              </label>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={form.returnsRequired} onChange={(e) => setForm({ ...form, returnsRequired: e.target.checked })} className="h-4 w-4 accent-[#1D6CF2]" />
                <span>{lang === 'ar' ? '18. يحتاج خدمة مرتجعات' : '18. Needs Return Shipments'}</span>
              </label>
            </div>

            <label className="space-y-1 sm:col-span-2">
              <span className="font-semibold">{lang === 'ar' ? 'ملاحظات إضافية من المحادثة' : 'Additional Conversation Notes'}</span>
              <textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 py-2 dark:border-[#343846] dark:bg-[#0D0E12]" />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0B1F3A] px-5 text-xs font-bold text-white transition-colors hover:bg-[#1D6CF2] disabled:opacity-60 dark:bg-[#1D6CF2]"
            >
              <Send className="h-4 w-4" />
              <span>{submitting ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : lang === 'ar' ? 'حفظ التاجر وإعداد بطاقة الإحالة' : 'Save Lead & Build Handover'}</span>
            </button>
            <button
              type="button"
              onClick={handleCopyHandover}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-4 text-xs font-semibold hover:border-[#1FA855] dark:border-[#343846] dark:bg-[#0D0E12]"
            >
              {copied ? <Check className="h-4 w-4 text-[#1FA855]" /> : <ClipboardCopy className="h-4 w-4" />}
              <span>{copied ? (lang === 'ar' ? 'تم النسخ!' : 'Copied!') : lang === 'ar' ? 'نسخ ملخص الإحالة لواتساب' : 'Copy WhatsApp Handover'}</span>
            </button>
          </div>

          {handoverText && (
            <div className="space-y-2 rounded-lg border border-[#1FA855]/40 bg-[#1FA855]/8 p-3.5">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#146B37] dark:text-[#6EE7A0]">
                <span>{lang === 'ar' ? 'ملخص الإحالة الجاهز لإرساله إلى المالك:' : 'Ready-to-Send Owner Handover Summary:'}</span>
                {onNavigate && (
                  <button type="button" onClick={() => onNavigate('crm')} className="inline-flex items-center gap-1 underline">
                    <span>{lang === 'ar' ? 'فتح مسار المبيعات' : 'Open CRM Pipeline'}</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
              <pre className="whitespace-pre-wrap font-sans text-[11px] leading-relaxed text-[#231F20] dark:text-[#E5DFDC]">
                {handoverText}
              </pre>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={buildWhatsappUrl(handoverText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#1FA855] px-4 text-xs font-bold text-white transition-colors hover:bg-[#198E47]"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span dir="ltr">{lang === 'ar' ? `إرسال لواتساب (${BRAND_CONFIG.whatsappDisplay})` : `Send (${BRAND_CONFIG.whatsappDisplay})`}</span>
                </a>
                <a
                  href={`tel:${BRAND_CONFIG.phoneTel}`}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#C8A24A]/50 bg-white px-3.5 text-xs font-bold text-[#111318] hover:bg-[#C8A24A]/10 dark:bg-[#111318] dark:text-[#DFBE70]"
                >
                  <span dir="ltr">{BRAND_CONFIG.phoneDisplay}</span>
                </a>
              </div>
            </div>
          )}
        </form>

        {/* Right Side: 9-Stage Pipeline & 8-Step Handover Procedure */}
        <aside className="space-y-5 xl:col-span-4">
          <section className="space-y-3 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E]">
            <h3 className="text-sm font-bold text-[#231F20] dark:text-[#F4F1EF]">
              {lang === 'ar' ? 'مسار المبيعات المبسّط (9 مراحل)' : 'Simplified Sales Pipeline (9 Stages)'}
            </h3>
            <ol className="space-y-1.5 text-xs">
              {ACQUISITION_PIPELINE_9.map((st, idx) => (
                <li
                  key={st.key}
                  className="flex items-center gap-2.5 rounded-lg bg-[#F8F6F5] px-3 py-2 dark:bg-[#0D0E12]"
                >
                  <span className="font-num flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#0B1F3A] text-[10px] font-bold text-white dark:bg-[#1D6CF2]">
                    {idx + 1}
                  </span>
                  <span className="font-semibold text-[#231F20] dark:text-[#EDE8E6]">
                    {lang === 'ar' ? st.ar : st.en}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className="space-y-3 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E]">
            <h3 className="text-sm font-bold text-[#231F20] dark:text-[#F4F1EF]">
              {lang === 'ar' ? 'إجراءات تسليم التاجر للمالك (8 خطوات)' : 'Owner Handover Procedure (8 Steps)'}
            </h3>
            <ol className="space-y-2 text-[11px] leading-relaxed text-[#4A413E] dark:text-[#CFC8C5]">
              {HANDOVER_STEPS_8.map((s) => (
                <li key={s.step} className="flex gap-2">
                  <span className="font-num font-bold text-[#F97316]">{s.step}.</span>
                  <span>{lang === 'ar' ? s.ar : s.en}</span>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
