import { useEffect, useMemo, useState } from 'react';
import { Lock, MessageCircle, Phone, Tag, Truck } from 'lucide-react';
import {
  BRAND_CONFIG,
  DEFAULT_DELIVERY_ZONES,
  formatZoneRateDisplay,
  type DeliveryZoneRate,
} from '../../config/brand';
import type {
  NovLedgerDay,
  RawIntlShipment,
  RawRunShipment,
  RawSmsShipment,
} from '../../lib/brand-types';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';
import { normalizeUaePhone } from '../../lib/merchant-utils';
import type { Lang } from '../../i18n';

interface PricingToolsPayload {
  dr0212Shipments: RawRunShipment[];
  smsOct21: RawSmsShipment[];
  intlWhatsappOct21: RawIntlShipment[];
  nov2026Cfg: { year: number; month: number; monthName: string; daysInMonth: number; firstWeekday: number; rent: number; rate: number };
  nov2026Days: NovLedgerDay[];
}

export function PricingToolsTab({ lang }: { lang: Lang }) {
  const [sub, setSub] = useState<'pricing' | 'nov2026' | 'dr0212' | 'sms' | 'intl'>('pricing');
  const [areaFilter, setAreaFilter] = useState('all');
  const [datasets, setDatasets] = useState<PricingToolsPayload | null>(null);
  const [zones, setZones] = useState<DeliveryZoneRate[]>(() =>
    DEFAULT_DELIVERY_ZONES.map((z) => ({ ...z, baseAed: null, vatPct: 5, totalAed: null })),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/public/delivery-rates')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.rates) && data.rates.length > 0) {
          setZones(data.rates);
        }
      })
      .catch(() => {
        // Keep defaults
      });
  }, []);

  useEffect(() => {
    if (sub === 'pricing' || datasets) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiFetch('/api/platform-tools/datasets', { lang })
      .then((res) => parseJsonSafe<PricingToolsPayload>(res, lang))
      .then((data) => {
        if (!cancelled) setDatasets(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : lang === 'ar'
                ? 'تعذر تحميل البيانات المحمية.'
                : 'Failed to load protected operational datasets.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sub, datasets, lang]);

  const dr0212Shipments = datasets?.dr0212Shipments ?? [];
  const smsOct21 = datasets?.smsOct21 ?? [];
  const intlWhatsappOct21 = datasets?.intlWhatsappOct21 ?? [];
  const nov2026Days = datasets?.nov2026Days ?? [];
  const nov2026Cfg = datasets?.nov2026Cfg ?? { rent: 40, rate: 10 };

  const novSummary = useMemo(() => {
    let workDays = 0;
    let delivered = 0;
    let fuel = 0;
    let car = 0;
    let fines = 0;
    let finePaid = 0;
    let grossIncome = 0;
    let special = 0;

    for (const d of nov2026Days) {
      if (d.s === 'work') {
        workDays++;
        const rate = d.rate ?? nov2026Cfg.rate;
        const cnt = d.delivered ?? 0;
        delivered += cnt;
        grossIncome += cnt * rate;
      }
      fuel += d.fuel ?? 0;
      for (const s of d.special ?? []) special += s.amt;
      for (const c of d.car ?? []) car += c.amt;
      for (const f of d.fines ?? []) fines += f.amt;
      for (const fp of d.finePaid ?? []) finePaid += fp.amt;
      finePaid += d.finePay ?? 0;
    }
    const rent = workDays * nov2026Cfg.rent;
    const net = grossIncome + special - rent - fuel - car;
    return { workDays, delivered, grossIncome, special, rent, fuel, car, fines, finePaid, net };
  }, [nov2026Days, nov2026Cfg]);

  const drAreas = useMemo(
    () => Array.from(new Set(dr0212Shipments.map((s) => s.area))).sort(),
    [dr0212Shipments],
  );

  const filteredDr = dr0212Shipments.filter(
    (s) => areaFilter === 'all' || s.area === areaFilter,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['pricing', lang === 'ar' ? 'أسعار المناطق الحالية' : 'Current Delivery Rates'],
            ['nov2026', lang === 'ar' ? 'دفتر نوفمبر 2026 (DR0212)' : 'Nov 2026 Ledger (DR0212)'],
            [
              'dr0212',
              lang === 'ar'
                ? `شحنات 22-10${datasets ? ` (${dr0212Shipments.length})` : ''}`
                : `Oct 22 Run${datasets ? ` (${dr0212Shipments.length})` : ''}`,
            ],
            [
              'sms',
              lang === 'ar'
                ? `أداة SMS${datasets ? ` (${smsOct21.length})` : ''}`
                : `SMS Tool${datasets ? ` (${smsOct21.length})` : ''}`,
            ],
            [
              'intl',
              lang === 'ar'
                ? `واتساب دولي${datasets ? ` (${intlWhatsappOct21.length})` : ''}`
                : `Intl WhatsApp${datasets ? ` (${intlWhatsappOct21.length})` : ''}`,
            ],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSub(key)}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
              sub === key
                ? 'bg-[#111318] text-[#DFBE70]'
                : 'border border-[#D4D1C7] bg-white text-[#111318] hover:border-[#C8A24A] dark:border-[#2F3542] dark:bg-[#181B22] dark:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Dynamic Pricing Zones */}
      {sub === 'pricing' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {zones.map((z) => (
            <div key={z.id} className="rounded-xl border border-[#E5E3DD] bg-white p-5 dark:border-[#242934] dark:bg-[#181B22]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 text-sm font-bold text-[#111318] dark:text-white">
                    <Tag className="h-4 w-4 text-[#C8A24A]" />
                    <span>{lang === 'ar' ? z.titleAr : z.titleEn}</span>
                  </div>
                  <div className="mt-1 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    {lang === 'ar' ? z.scheduleAr : z.scheduleEn}
                  </div>
                </div>
                <div className="text-end">
                  <div className="font-num text-sm font-extrabold text-[#9A7828] dark:text-[#DFBE70]">
                    {formatZoneRateDisplay(z, lang)}
                  </div>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[#4B5563] dark:text-[#D1D5DB]">
                {(lang === 'ar' ? z.areasAr : z.areasEn).join(' · ') || (lang === 'ar' ? 'تغطية حسب التنسيق' : 'Coverage by coordination')}
              </p>
            </div>
          ))}
        </div>
      )}

      {sub !== 'pricing' && loading && (
        <div className="rounded-xl border border-[#E5E3DD] bg-white p-8 text-center text-xs text-[#6B7280] dark:border-[#242934] dark:bg-[#181B22]">
          {lang === 'ar' ? 'جاري تحميل البيانات المحمية من الخادم...' : 'Loading protected datasets from server...'}
        </div>
      )}

      {sub !== 'pricing' && !loading && error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-[#C81D25]/40 bg-[#C81D25]/10 p-5 text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
          <Lock className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {sub === 'nov2026' && !loading && !error && datasets && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <MiniStat label={lang === 'ar' ? 'أيام العمل' : 'Work Days'} value={String(novSummary.workDays)} />
            <MiniStat label={lang === 'ar' ? 'الطلبيات المحتسبة' : 'Delivered'} value={String(novSummary.delivered)} />
            <MiniStat label={lang === 'ar' ? 'الدخل + المشاوير' : 'Income + Special'} value={`AED ${(novSummary.grossIncome + novSummary.special).toFixed(0)}`} />
            <MiniStat label={lang === 'ar' ? 'الإيجار + البترول + الصيانة' : 'Rent+Fuel+Maint.'} value={`AED ${(novSummary.rent + novSummary.fuel + novSummary.car).toFixed(0)}`} />
            <MiniStat label={lang === 'ar' ? 'الصافي التقديري' : 'Est. Net Profit'} value={`AED ${novSummary.net.toFixed(0)}`} highlight />
          </div>
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            {lang === 'ar'
              ? `مخالفات نوفمبر المرصودة: AED ${novSummary.fines} · دفعات مسددة: AED ${novSummary.finePaid}.`
              : `Logged November fines: AED ${novSummary.fines} · Paid: AED ${novSummary.finePaid}.`}
          </p>
          <div className="max-h-96 overflow-auto rounded-xl border border-[#E5E3DD] bg-white dark:border-[#242934] dark:bg-[#181B22]">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-[#F7F7F5] dark:bg-[#111318]">
                <tr>
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'اليوم' : 'Day'}</th>
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                  <th className="px-3 py-2 text-end">{lang === 'ar' ? 'المتوصلة' : 'Deliv.'}</th>
                  <th className="px-3 py-2 text-end">{lang === 'ar' ? 'السعر' : 'Rate'}</th>
                  <th className="px-3 py-2 text-end">{lang === 'ar' ? 'بترول' : 'Fuel'}</th>
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'ملاحظات / صيانة / مخالفات' : 'Notes / Car / Fines'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6] dark:divide-[#242934]">
                {nov2026Days.map((d) => (
                  <tr key={d.d}>
                    <td className="font-num px-3 py-2">2026-11-{String(d.d).padStart(2, '0')}</td>
                    <td className="px-3 py-2">{d.s}</td>
                    <td className="font-num px-3 py-2 text-end">{d.delivered ?? '—'}</td>
                    <td className="font-num px-3 py-2 text-end">{d.rate ?? (d.s === 'work' ? nov2026Cfg.rate : '—')}</td>
                    <td className="font-num px-3 py-2 text-end">{d.fuel ?? '—'}</td>
                    <td className="px-3 py-2 text-[#6B7280] dark:text-[#9CA3AF]">
                      {[
                        d.note,
                        ...(d.car ?? []).map((c) => `${c.item} (${c.amt})`),
                        ...(d.fines ?? []).map((f) => `${f.item} (${f.amt})`),
                      ].filter(Boolean).join(' · ') || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {sub === 'dr0212' && !loading && !error && datasets && (
        <div className="space-y-3 rounded-xl border border-[#E5E3DD] bg-white p-4 dark:border-[#242934] dark:bg-[#181B22]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold"><Truck className="h-4 w-4 text-[#C8A24A]" /> DR0212 — 2026-10-22</div>
            <select value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)} className="rounded-lg border border-[#D4D1C7] bg-[#F7F7F5] px-2.5 py-1.5 text-xs dark:border-[#2F3542] dark:bg-[#111318]">
              <option value="all">{lang === 'ar' ? 'كل المناطق' : 'All Areas'}</option>
              {drAreas.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-[#F7F7F5] dark:bg-[#111318]">
                <tr>
                  <th className="px-3 py-2 text-start">Job</th>
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'التاجر' : 'Merchant'}</th>
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'المنطقة' : 'Area'}</th>
                  <th className="px-3 py-2 text-end">COD</th>
                  <th className="px-3 py-2 text-start">{lang === 'ar' ? 'التتبع' : 'Tracking'}</th>
                  <th className="px-3 py-2 text-end">{lang === 'ar' ? 'متابعة' : 'Follow-up'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6] dark:divide-[#242934]">
                {filteredDr.map((s) => {
                  const wa = normalizeUaePhone(s.cust).waDigits;
                  const msg = `مرحباً ${s.recv}، معكم ${BRAND_CONFIG.nameAr} بخصوص شحنة (${s.s}) رقم ${s.trk} - المبلغ المطلوب: ${s.cod} درهم.`;
                  return (
                    <tr key={s.trk}>
                      <td className="font-num px-3 py-2">#{s.job}</td>
                      <td className="px-3 py-2 font-semibold">{s.s}</td>
                      <td className="px-3 py-2">{s.area}</td>
                      <td className="font-num px-3 py-2 text-end">{s.cod}</td>
                      <td className="font-code px-3 py-2">{s.trk}</td>
                      <td className="px-3 py-2 text-end">
                        {wa ? (
                          <a href={`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#1FA855] hover:underline">
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>WA</span>
                          </a>
                        ) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {sub === 'sms' && !loading && !error && datasets && (
        <div className="max-h-96 overflow-auto rounded-xl border border-[#E5E3DD] bg-white dark:border-[#242934] dark:bg-[#181B22]">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-[#F7F7F5] dark:bg-[#111318]">
              <tr>
                <th className="px-3 py-2 text-start">#</th>
                <th className="px-3 py-2 text-start">{lang === 'ar' ? 'المنطقة' : 'Area'}</th>
                <th className="px-3 py-2 text-start">{lang === 'ar' ? 'الهاتف' : 'Phone'}</th>
                <th className="px-3 py-2 text-end">COD</th>
                <th className="px-3 py-2 text-start">{lang === 'ar' ? 'ملاحظات' : 'Remarks'}</th>
                <th className="px-3 py-2 text-end">SMS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE6] dark:divide-[#242934]">
              {smsOct21.map((s) => {
                const wa = normalizeUaePhone(s.phone).waDigits;
                const body = `${BRAND_CONFIG.nameAr}: شحنتك ${s.trk}${s.cod > 0 ? ` بمبلغ ${s.cod} درهم` : ''} قيد التوصيل اليوم.`;
                return (
                  <tr key={s.trk}>
                    <td className="font-num px-3 py-2">{s.n}</td>
                    <td className="px-3 py-2">{s.area}</td>
                    <td className="font-code px-3 py-2" dir="ltr">{s.phone || '—'}</td>
                    <td className="font-num px-3 py-2 text-end">{s.cod}</td>
                    <td className="px-3 py-2 text-[#9A7828]">{s.warn || s.rem || '—'}</td>
                    <td className="px-3 py-2 text-end">
                      {wa ? (
                        <a href={`sms:+${wa}?body=${encodeURIComponent(body)}`} className="inline-flex items-center gap-1 text-[#111318] hover:underline dark:text-[#DFBE70]">
                          <Phone className="h-3.5 w-3.5" /> SMS
                        </a>
                      ) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {sub === 'intl' && !loading && !error && datasets && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {intlWhatsappOct21.map((s) => {
            const digits = s.phone.replace(/\D/g, '');
            const msg = `Hello, this is ${BRAND_CONFIG.nameEn} regarding your shipment ${s.trk} in ${s.area}${s.cod > 0 ? ` (COD: AED ${s.cod})` : ''}.`;
            return (
              <div key={s.trk} className="space-y-2 rounded-xl border border-[#E5E3DD] bg-white p-4 text-xs dark:border-[#242934] dark:bg-[#181B22]">
                <div className="flex items-center justify-between font-bold">
                  <span>{s.country} — {s.area}</span>
                  <span className="font-num">COD AED {s.cod}</span>
                </div>
                <div className="font-code text-[#6B7280]" dir="ltr">{s.phone} · {s.trk}</div>
                {s.note && <div className="text-[#9A7828]">{s.note}</div>}
                <a
                  href={`https://wa.me/${digits}?text=${encodeURIComponent(msg)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#1FA855] px-3 font-bold text-white"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>{lang === 'ar' ? 'فتح واتساب' : 'Open WhatsApp'}</span>
                </a>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MiniStat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`rounded-xl border p-3.5 ${highlight ? 'border-[#C8A24A]/50 bg-[#C8A24A]/10' : 'border-[#E5E3DD] bg-white dark:border-[#242934] dark:bg-[#181B22]'}`}>
      <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">{label}</div>
      <div className={`font-num mt-1 text-base font-extrabold ${highlight ? 'text-[#9A7828] dark:text-[#DFBE70]' : ''}`}>{value}</div>
    </div>
  );
}
