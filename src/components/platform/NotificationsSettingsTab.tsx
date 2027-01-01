import { useEffect, useState } from 'react';
import { Bell, CheckCheck, MessageCircle, Plus, Save, Send, ShieldCheck, Tag, Trash2 } from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';
import {
  BRAND_CONFIG,
  DEFAULT_DELIVERY_ZONES,
  buildWhatsappUrl,
  formatZoneRateDisplay,
  type DeliveryZoneRate,
} from '../../config/brand';
import type { Lang } from '../../i18n';
import type { NotificationItem } from './types';

function toEditableZones(zones: DeliveryZoneRate[]): DeliveryZoneRate[] {
  return zones.map((z) => ({
    ...z,
    areasAr: Array.isArray(z.areasAr) ? z.areasAr : [],
    areasEn: Array.isArray(z.areasEn) ? z.areasEn : [],
    vatPct: Number.isFinite(Number(z.vatPct)) ? Number(z.vatPct) : 5,
  }));
}

export function NotificationsSettingsTab({
  lang,
  isOwner = false,
  onReadAll,
}: {
  lang: Lang;
  isOwner?: boolean;
  onReadAll?: () => void;
}) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Delivery Zone Rates Manager (owner can edit and publish; others view read-only)
  const [zones, setZones] = useState<DeliveryZoneRate[]>(() =>
    DEFAULT_DELIVERY_ZONES.map((z) => ({ ...z, baseAed: null, vatPct: 5, totalAed: null })),
  );
  const [savingRates, setSavingRates] = useState(false);
  const [ratesMsg, setRatesMsg] = useState<string | null>(null);
  const [ratesErr, setRatesErr] = useState<string | null>(null);

  async function loadNotifications() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/notifications', { lang });
      const json = await parseJsonSafe<{ notifications: NotificationItem[] }>(res, lang);
      setItems(json.notifications ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : lang === 'ar' ? 'تعذر تحميل الإشعارات.' : 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  }

  async function loadRates() {
    try {
      const res = await fetch('/api/public/delivery-rates');
      if (!res.ok) return;
      const json = await res.json();
      if (Array.isArray(json.rates) && json.rates.length > 0) {
        setZones(toEditableZones(json.rates));
      }
    } catch {
      // Keep default zones gracefully
    }
  }

  useEffect(() => {
    void loadNotifications();
    void loadRates();
  }, []);

  async function markAllRead() {
    setError(null);
    try {
      const res = await apiFetch('/api/notifications/read-all', { method: 'POST', lang });
      await parseJsonSafe(res, lang);
      await loadNotifications();
      onReadAll?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : lang === 'ar' ? 'تعذر تحديث حالة الإشعارات.' : 'Failed to mark notifications as read.');
    }
  }

  function updateZone(index: number, patch: Partial<DeliveryZoneRate>) {
    setZones((prev) =>
      prev.map((z, i) => {
        if (i !== index) return z;
        const next = { ...z, ...patch };
        if ('baseAed' in patch || 'vatPct' in patch) {
          if (next.baseAed == null || !Number.isFinite(next.baseAed)) {
            next.totalAed = null;
          } else {
            const pct = Number.isFinite(next.vatPct) ? next.vatPct : 5;
            next.totalAed = Number((next.baseAed * (1 + pct / 100)).toFixed(2));
          }
        }
        return next;
      }),
    );
  }

  function addZone() {
    const id = `zone-${Date.now()}`;
    setZones((prev) => [
      ...prev,
      {
        id,
        titleAr: 'منطقة جديدة',
        titleEn: 'New Zone',
        scheduleAr: 'حسب التنسيق',
        scheduleEn: 'By coordination',
        areasAr: [],
        areasEn: [],
        baseAed: null,
        vatPct: 5,
        totalAed: null,
      },
    ]);
  }

  function removeZone(index: number) {
    setZones((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSaveRates(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner) return;
    setSavingRates(true);
    setRatesMsg(null);
    setRatesErr(null);
    try {
      const res = await apiFetch('/api/settings/delivery-rates', {
        method: 'PUT',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rates: zones }),
      });
      const out = await parseJsonSafe<{ rates: DeliveryZoneRate[] }>(res, lang);
      if (Array.isArray(out.rates)) {
        setZones(toEditableZones(out.rates));
      }
      setRatesMsg(
        lang === 'ar'
          ? 'تم حفظ أسعار المناطق ونشرها على الموقع العام ولوحة التحكم بنجاح.'
          : 'Zone rates saved and published to the public website and dashboard.',
      );
    } catch (err) {
      setRatesErr(err instanceof Error ? err.message : lang === 'ar' ? 'تعذر حفظ الأسعار.' : 'Failed to save rates.');
    } finally {
      setSavingRates(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="overflow-hidden rounded-xl border border-[#E5E3DD] bg-white dark:border-[#242934] dark:bg-[#181B22] lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#E5E3DD] px-5 py-3.5 dark:border-[#242934]">
            <div className="flex items-center gap-2 text-sm font-bold text-[#111318] dark:text-white">
              <Bell className="h-4 w-4 text-[#C8A24A]" />
              <span>{lang === 'ar' ? 'مركز الإشعارات وأحداث الأتمتة' : 'Workflow Automation & Notifications'}</span>
            </div>
            <button type="button" onClick={() => void markAllRead()} className="inline-flex items-center gap-1 text-xs font-semibold text-[#9A7828] hover:underline dark:text-[#DFBE70]">
              <CheckCheck className="h-3.5 w-3.5" />
              <span>{lang === 'ar' ? 'تحديد الكل كمقروء' : 'Mark all read'}</span>
            </button>
          </div>
          {error && (
            <div role="alert" className="border-b border-[#C81D25]/40 bg-[#C81D25]/10 px-5 py-2.5 text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
              {error}
            </div>
          )}
          <div className="divide-y divide-[#EFECE6] dark:divide-[#242934]">
            {loading ? (
              <p className="py-8 text-center text-xs text-[#6B7280]">...</p>
            ) : items.length === 0 ? (
              <p className="py-10 text-center text-xs text-[#6B7280]">
                {lang === 'ar' ? 'لا توجد إشعارات بعد.' : 'No automation notifications yet.'}
              </p>
            ) : (
              items.map((n) => {
                const rawPhone = n.merchant_phone_e164 || n.merchant_phone_raw || '';
                const digits = rawPhone.replace(/[^\d]/g, '');
                const merchantWa = digits.startsWith('05') ? `971${digits.slice(1)}` : digits;
                const bodyText = lang === 'ar' ? n.message_ar : n.message_en;
                const replyText =
                  lang === 'ar'
                    ? `مرحباً ${n.merchant_name || ''}، وصلنا طلب تسجيل متجركم في ${BRAND_CONFIG.nameAr} ويسعدنا التواصل معكم لإتمام التفعيل.`
                    : `Hello ${n.merchant_name || ''}, we received your ${BRAND_CONFIG.nameEn} registration request and would love to help activate your store.`;
                const forwardText = `${lang === 'ar' ? n.title_ar : n.title_en}\n${bodyText}`;

                return (
                  <div key={n.id} className={`space-y-2 p-4 text-xs ${n.is_read ? 'opacity-80' : 'bg-[#C8A24A]/[0.06]'}`}>
                    <div className="flex items-center justify-between gap-2 font-bold">
                      <span>{lang === 'ar' ? n.title_ar : n.title_en}</span>
                      <span className="font-num shrink-0 text-[11px] font-normal text-[#6B7280]">{n.created_at.slice(0, 10)}</span>
                    </div>
                    <p className="whitespace-pre-line leading-relaxed text-[#4B5563] dark:text-[#D1D5DB]">{bodyText}</p>
                    {n.entity_type === 'merchants' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {merchantWa && (
                          <a
                            href={`https://wa.me/${merchantWa}?text=${encodeURIComponent(replyText)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1FA855] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#198E47]"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>{lang === 'ar' ? 'فتح واتساب التاجر' : 'Open Merchant WhatsApp'}</span>
                          </a>
                        )}
                        <a
                          href={buildWhatsappUrl(forwardText)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#1FA855]/45 bg-white px-3 py-1.5 text-[11px] font-bold text-[#146B37] hover:bg-[#1FA855]/10 dark:bg-[#111318] dark:text-[#6EE7A0]"
                        >
                          <Send className="h-3 w-3" />
                          <span>{lang === 'ar' ? 'إرسال الطلب لرقمي واتساب' : 'Send to My WhatsApp'}</span>
                        </a>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="space-y-4 lg:col-span-5">
          <div className="space-y-3 rounded-xl border border-[#E5E3DD] bg-white p-5 text-xs dark:border-[#242934] dark:bg-[#181B22]">
            <div className="flex items-center gap-2 text-sm font-bold text-[#111318] dark:text-white">
              <ShieldCheck className="h-4 w-4 text-[#1FA855]" />
              <span>{lang === 'ar' ? 'القواعد المؤتمتة النشطة' : 'Active Automation Triggers'}</span>
            </div>
            <ul className="space-y-2 leading-relaxed text-[#4B5563] dark:text-[#D1D5DB]">
              <li>• {lang === 'ar' ? 'كشف التكرار وتوحيد الأرقام (+971) تلقائياً عند كل استيراد' : 'Auto E.164 phone normalization & deduplication on import'}</li>
              <li>• {lang === 'ar' ? 'تنبيه تلقائي عند تسجيل تاجر جديد من الموقع العام' : 'Notification on new public merchant registrations'}</li>
              <li>• {lang === 'ar' ? 'إنشاء مهمة متابعة وملف تأهيل تلقائياً عند نقل التاجر إلى "مهتم"' : 'Auto follow-up task & onboarding file on "Interested" stage'}</li>
              <li>• {lang === 'ar' ? 'تسجيل عمولة إحالة تلقائياً عند تأهيل شحنة ومنع التكرار برقم التتبع' : 'Auto referral commission entry on eligible order (tracking-no dedup)'}</li>
              <li>• {lang === 'ar' ? 'عكس العمولة تلقائياً عند إلغاء أو إرجاع الطلب' : 'Auto commission reversal on cancelled/returned orders'}</li>
              <li>• {lang === 'ar' ? 'حظر المراسلة تلقائياً لأي جهة في قائمة إلغاء الاشتراك' : 'Automatic outreach block for opted-out / suppressed contacts'}</li>
            </ul>
          </div>

          <div className="rounded-xl border border-[#C8A24A]/35 bg-[#111318] p-5 text-xs text-white">
            <div className="text-sm font-extrabold text-[#DFBE70]">
              {BRAND_CONFIG.nameAr} · {BRAND_CONFIG.nameEn}
            </div>
            <p className="mt-1 text-white/75">{BRAND_CONFIG.headlineAr}</p>
            <div className="font-num mt-3 flex flex-wrap gap-x-4 gap-y-2 font-semibold" dir="ltr">
              <a
                href={buildWhatsappUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#6EE7A0] hover:underline"
              >
                WhatsApp: {BRAND_CONFIG.whatsappDisplay}
              </a>
              <a href={`tel:${BRAND_CONFIG.phoneTel}`} className="text-[#DFBE70] hover:underline">
                Call: {BRAND_CONFIG.phoneDisplay}
              </a>
            </div>
            <div className="mt-2 text-[10px] text-white/60">
              {lang === 'ar'
                ? 'لتغيير الاسم أو الأرقام في كامل الموقع ولوحة التحكم، عدّل ملف الإعدادات الموحّد (src/config/brand.ts).'
                : 'To change the brand name or phone numbers everywhere, update src/config/brand.ts.'}
            </div>
          </div>
        </section>
      </div>

      {/* Delivery Zone Rates Management (editable by Owner, persisted to PostgreSQL) */}
      <section className="rounded-xl border border-[#E5E3DD] bg-white p-5 dark:border-[#242934] dark:bg-[#181B22]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E3DD] pb-3 dark:border-[#242934]">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#111318] dark:text-white">
              <Tag className="h-4 w-4 text-[#C8A24A]" />
              <span>{lang === 'ar' ? 'إدارة أسعار التوصيل حسب المنطقة' : 'Delivery Zone Pricing Manager'}</span>
            </h3>
            <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {lang === 'ar'
                ? `اترك السعر فارغاً ليظهر تلقائياً «${BRAND_CONFIG.pricingContactAr}». أي سعر تدخله سيظهر فوراً في الموقع العام ولوحة التحكم والمساعد.`
                : `Leave rate empty to display "${BRAND_CONFIG.pricingContactEn}". Any saved rate immediately updates the public site, dashboard, and assistant.`}
            </p>
          </div>
          {isOwner && (
            <button
              type="button"
              onClick={addZone}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#C8A24A]/60 bg-[#C8A24A]/10 px-3 text-xs font-bold text-[#9A7828] hover:bg-[#C8A24A]/20 dark:text-[#DFBE70]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{lang === 'ar' ? 'إضافة منطقة' : 'Add Zone'}</span>
            </button>
          )}
        </div>

        {ratesErr && (
          <div role="alert" className="mb-3 rounded-lg border border-[#C81D25] bg-[#C81D25]/10 px-4 py-2 text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
            {ratesErr}
          </div>
        )}
        {ratesMsg && (
          <div className="mb-3 rounded-lg border border-[#1FA855] bg-[#1FA855]/10 px-4 py-2 text-xs font-semibold text-[#146B37] dark:text-[#6EE7A0]">
            {ratesMsg}
          </div>
        )}

        <form onSubmit={handleSaveRates} className="space-y-3">
          {zones.map((z, idx) => (
            <div
              key={z.id}
              className="grid grid-cols-1 gap-3 rounded-xl border border-[#E5E3DD] bg-[#F7F7F5] p-4 text-xs dark:border-[#242934] dark:bg-[#111318] md:grid-cols-12"
            >
              <label className="space-y-1 md:col-span-3">
                <span className="font-semibold text-[#6B7280]">{lang === 'ar' ? 'اسم المنطقة (عربي)' : 'Zone Title (AR)'}</span>
                <input
                  disabled={!isOwner}
                  value={z.titleAr}
                  onChange={(e) => updateZone(idx, { titleAr: e.target.value })}
                  className="w-full rounded-lg border border-[#D4D1C7] bg-white px-2.5 py-2 dark:border-[#2F3542] dark:bg-[#181B22] disabled:opacity-70"
                />
              </label>
              <label className="space-y-1 md:col-span-3">
                <span className="font-semibold text-[#6B7280]">{lang === 'ar' ? 'اسم المنطقة (إنجليزي)' : 'Zone Title (EN)'}</span>
                <input
                  disabled={!isOwner}
                  dir="ltr"
                  value={z.titleEn}
                  onChange={(e) => updateZone(idx, { titleEn: e.target.value })}
                  className="w-full rounded-lg border border-[#D4D1C7] bg-white px-2.5 py-2 dark:border-[#2F3542] dark:bg-[#181B22] disabled:opacity-70"
                />
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="font-semibold text-[#6B7280]">{lang === 'ar' ? 'السعر الأساسي (د.إ)' : 'Base (AED)'}</span>
                <input
                  disabled={!isOwner}
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={lang === 'ar' ? 'تواصل معنا' : 'Contact us'}
                  value={z.baseAed ?? ''}
                  onChange={(e) =>
                    updateZone(idx, {
                      baseAed: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  className="font-num w-full rounded-lg border border-[#D4D1C7] bg-white px-2.5 py-2 dark:border-[#2F3542] dark:bg-[#181B22] disabled:opacity-70"
                />
              </label>
              <label className="space-y-1 md:col-span-1">
                <span className="font-semibold text-[#6B7280]">{lang === 'ar' ? 'ضريبة%' : 'VAT%'}</span>
                <input
                  disabled={!isOwner}
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={z.vatPct}
                  onChange={(e) => updateZone(idx, { vatPct: Number(e.target.value) || 0 })}
                  className="font-num w-full rounded-lg border border-[#D4D1C7] bg-white px-2 py-2 dark:border-[#2F3542] dark:bg-[#181B22] disabled:opacity-70"
                />
              </label>
              <div className="flex flex-col justify-between gap-1 md:col-span-3">
                <span className="font-semibold text-[#6B7280]">{lang === 'ar' ? 'المعروض حالياً' : 'Live Display'}</span>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#C8A24A]/35 bg-white px-2.5 py-2 dark:bg-[#181B22]">
                  <span className="font-num truncate text-[11px] font-bold text-[#111318] dark:text-[#DFBE70]">
                    {formatZoneRateDisplay(z, lang)}
                  </span>
                  {isOwner && zones.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeZone(idx)}
                      aria-label={lang === 'ar' ? 'حذف المنطقة' : 'Delete zone'}
                      className="text-[#9CA3AF] hover:text-[#C81D25]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <label className="space-y-1 md:col-span-6">
                <span className="font-semibold text-[#6B7280]">{lang === 'ar' ? 'الجدول (عربي)' : 'Schedule (AR)'}</span>
                <input
                  disabled={!isOwner}
                  value={z.scheduleAr}
                  onChange={(e) => updateZone(idx, { scheduleAr: e.target.value })}
                  className="w-full rounded-lg border border-[#D4D1C7] bg-white px-2.5 py-1.5 dark:border-[#2F3542] dark:bg-[#181B22] disabled:opacity-70"
                />
              </label>
              <label className="space-y-1 md:col-span-6">
                <span className="font-semibold text-[#6B7280]">{lang === 'ar' ? 'المناطق (مفصولة بفاصلة)' : 'Areas (comma-separated)'}</span>
                <input
                  disabled={!isOwner}
                  value={lang === 'ar' ? z.areasAr.join('، ') : z.areasEn.join(', ')}
                  onChange={(e) => {
                    const list = e.target.value.split(/[,،]/).map((s) => s.trim()).filter(Boolean);
                    updateZone(idx, lang === 'ar' ? { areasAr: list } : { areasEn: list });
                  }}
                  className="w-full rounded-lg border border-[#D4D1C7] bg-white px-2.5 py-1.5 dark:border-[#2F3542] dark:bg-[#181B22] disabled:opacity-70"
                />
              </label>
            </div>
          ))}

          {isOwner && (
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingRates}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#111318] px-5 text-xs font-bold text-[#DFBE70] transition-colors hover:bg-[#242934] disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>
                  {savingRates
                    ? lang === 'ar' ? 'جاري الحفظ...' : 'Saving...'
                    : lang === 'ar' ? 'حفظ ونشر أسعار المناطق' : 'Save & Publish Zone Rates'}
                </span>
              </button>
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
