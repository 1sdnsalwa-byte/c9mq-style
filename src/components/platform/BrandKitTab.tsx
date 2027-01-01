import { useEffect, useState } from 'react';
import {
  BookMarked,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileText,
  Palette,
  Printer,
  Scale,
} from 'lucide-react';
import type { Lang } from '../../i18n';
import {
  BRAND_CONFIG,
  DEFAULT_DELIVERY_ZONES,
  formatZoneRateDisplay,
  type DeliveryZoneRate,
} from '../../config/brand';
import {
  BRAND_APPROVED_COLORS,
  BRAND_PROPOSAL_COLORS,
  KNOWLEDGE_BASE_ITEMS,
  PRE_LAUNCH_APPROVALS,
  UAE_COMPLIANCE_RULES,
  WHATSAPP_PROMO_CARDS,
} from '../../lib/sales-academy-data';
import { BrandLogo } from './BrandLogo';
import { SportyDeliveryCar } from '../SportyDeliveryCar';

interface Props {
  lang: Lang;
}

type KitView = 'profile' | 'branding' | 'knowledge' | 'compliance';

export function BrandKitTab({ lang }: Props) {
  const [view, setView] = useState<KitView>('profile');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [zones, setZones] = useState<DeliveryZoneRate[]>(() =>
    DEFAULT_DELIVERY_ZONES.map((z) => ({ ...z, baseAed: null, vatPct: 5, totalAed: null })),
  );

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

  function copy(id: string, text: string) {
    if (navigator.clipboard) void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((p) => (p === id ? null : p)), 2000);
  }

  const tabs: ReadonlyArray<{ key: KitView; label: string; icon: typeof FileText }> = [
    { key: 'profile', label: lang === 'ar' ? 'ملف الخدمة والكتيب' : 'Profile & Brochure', icon: FileText },
    { key: 'branding', label: lang === 'ar' ? 'الهوية والألوان والواتساب' : 'Branding & Promo Kit', icon: Palette },
    { key: 'knowledge', label: lang === 'ar' ? 'قاعدة المعرفة المعتمدة' : 'Knowledge Base', icon: BookMarked },
    { key: 'compliance', label: lang === 'ar' ? 'الامتثال القانوني (الإمارات)' : 'UAE Compliance', icon: Scale },
  ];

  const verifiedItems = KNOWLEDGE_BASE_ITEMS.filter((i) => i.status === 'verified');
  const approvalItems = KNOWLEDGE_BASE_ITEMS.filter((i) => i.status === 'needs_approval');
  const missingItems = KNOWLEDGE_BASE_ITEMS.filter((i) => i.status === 'missing');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E3DD] pb-3 dark:border-[#242934] print:hidden">
        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = view === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setView(tab.key)}
                className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#111318] text-[#DFBE70]'
                    : 'border border-[#D4D1C7] bg-white text-[#111318] hover:border-[#C8A24A] dark:border-[#2F3542] dark:bg-[#181B22] dark:text-[#F3F4F6]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#D4D1C7] bg-white px-3 text-xs font-semibold hover:border-[#C8A24A] dark:border-[#2F3542] dark:bg-[#181B22]"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>{lang === 'ar' ? 'طباعة / PDF' : 'Print / Save PDF'}</span>
        </button>
      </div>

      {/* 1. Service Profile & Printable Merchant Brochure */}
      {view === 'profile' && (
        <div className="space-y-6">
          <section className="overflow-hidden rounded-2xl border border-[#C8A24A]/35 bg-[#111318] text-white">
            <div className="grid grid-cols-1 items-center lg:grid-cols-12">
              <div className="space-y-4 p-6 lg:col-span-7 lg:p-8">
                <div className="flex items-center gap-3">
                  <BrandLogo size={42} />
                  <div>
                    <div className="text-lg font-extrabold">{lang === 'ar' ? BRAND_CONFIG.nameAr : BRAND_CONFIG.nameEn}</div>
                    <div className="text-xs font-semibold text-[#DFBE70]">
                      {lang === 'ar' ? BRAND_CONFIG.headlineAr : BRAND_CONFIG.headlineEn}
                    </div>
                  </div>
                </div>
                <h2 className="text-2xl font-extrabold leading-snug lg:text-3xl">
                  {lang === 'ar'
                    ? 'حلول توصيل واضحة ومنظمة للمتاجر الإلكترونية والأنشطة التجارية'
                    : 'Clear, Structured Delivery Solutions for UAE Merchants'}
                </h2>
                <p className="text-sm leading-relaxed text-white/80">
                  {lang === 'ar'
                    ? 'نقدّم للتجار في دولة الإمارات تغطية مناطق واضحة وتسعيراً حسب المنطقة مع تنسيق مباشر مع الإدارة قبل بدء التعاون دون أي وعود غير مؤكدة أو شروط خفية.'
                    : 'We support UAE online stores and retailers with transparent zone-based delivery coordination directly with management.'}
                </p>
                <div className="flex flex-wrap gap-5 pt-2 text-xs font-bold text-[#DFBE70]" dir="ltr">
                  <span>WhatsApp: {BRAND_CONFIG.whatsappDisplay}</span>
                  <span>Call: {BRAND_CONFIG.phoneDisplay}</span>
                </div>
              </div>
              <div className="flex items-center justify-center bg-[#181B22] p-6 lg:col-span-5">
                <SportyDeliveryCar lang={lang} />
              </div>
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-[#E5E3DD] bg-white dark:border-[#242934] dark:bg-[#181B22]">
            <div className="border-b border-[#EFECE6] px-5 py-3 text-sm font-bold dark:border-[#242934]">
              {lang === 'ar' ? 'جدول مناطق التوصيل والتسعير' : 'Delivery Zones & Pricing'}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F7F7F5] dark:bg-[#111318]">
                  <tr>
                    <th className="px-4 py-2.5 text-start font-semibold">{lang === 'ar' ? 'المنطقة' : 'Zone'}</th>
                    <th className="px-4 py-2.5 text-start font-semibold">{lang === 'ar' ? 'السعر' : 'Rate'}</th>
                    <th className="px-4 py-2.5 text-start font-semibold">{lang === 'ar' ? 'الجدول' : 'Schedule'}</th>
                    <th className="px-4 py-2.5 text-start font-semibold">{lang === 'ar' ? 'أمثلة مناطق' : 'Areas'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] dark:divide-[#242934]">
                  {zones.map((z) => (
                    <tr key={z.id}>
                      <td className="px-4 py-3 font-bold text-[#111318] dark:text-white">{lang === 'ar' ? z.titleAr : z.titleEn}</td>
                      <td className="font-num px-4 py-3 font-bold text-[#9A7828] dark:text-[#DFBE70]">{formatZoneRateDisplay(z, lang)}</td>
                      <td className="px-4 py-3">{lang === 'ar' ? z.scheduleAr : z.scheduleEn}</td>
                      <td className="px-4 py-3 text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                        {(lang === 'ar' ? z.areasAr : z.areasEn).slice(0, 6).join('، ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-[#E5E3DD] bg-white p-5 dark:border-[#242934] dark:bg-[#181B22]">
            <h3 className="mb-3 text-sm font-bold">{lang === 'ar' ? 'القطاعات المستهدفة' : 'Target Merchant Sectors'}</h3>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold sm:grid-cols-3 lg:grid-cols-5">
              {(lang === 'ar'
                ? ['العبايات والأزياء', 'العطور والعود والبخور', 'مستحضرات التجميل', 'البوتيكات الإلكترونية', 'بائعو إنستغرام وتيك توك', 'متاجر واتساب', 'الإلكترونيات والإكسسوارات', 'الهدايا والورود', 'الشركات الصغيرة والمتوسطة', 'المتاجر القائمة']
                : ['Abayas & Fashion', 'Perfumes & Oud', 'Cosmetics & Beauty', 'Online Boutiques', 'Instagram & TikTok Sellers', 'WhatsApp Stores', 'Electronics & Accessories', 'Gifts & Flowers', 'SMEs', 'Established Retailers']
              ).map((sec) => (
                <div key={sec} className="rounded-lg bg-[#F7F7F5] px-3 py-2 text-center dark:bg-[#111318]">
                  {sec}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* 2. Brand Palette & WhatsApp Promo Cards */}
      {view === 'branding' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="space-y-3 rounded-xl border border-[#E5E3DD] bg-white p-5 dark:border-[#242934] dark:bg-[#181B22]">
              <h3 className="text-sm font-bold">{lang === 'ar' ? 'الألوان المعتمدة للهوية الحالية' : 'Active Brand Palette'}</h3>
              <div className="grid grid-cols-2 gap-3">
                {BRAND_APPROVED_COLORS.map((c) => (
                  <div key={c.hex} className="overflow-hidden rounded-lg border border-[#E5E3DD] dark:border-[#242934]">
                    <div className="h-14" style={{ backgroundColor: c.hex }} />
                    <div className="p-2.5 text-[11px]">
                      <div className="font-bold">{lang === 'ar' ? c.nameAr : c.nameEn}</div>
                      <div className="font-num text-[#6B7280] dark:text-[#9CA3AF]">{c.hex}</div>
                      <div className="text-[10px] text-[#6B7280]">{lang === 'ar' ? c.roleAr : c.roleEn}</div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-3 rounded-xl border border-[#C8A24A]/40 bg-white p-5 dark:border-[#C8A24A]/35 dark:bg-[#181B22]">
              <h3 className="text-sm font-bold">{lang === 'ar' ? 'درجات مساندة مقترحة' : 'Supporting Accent Tones'}</h3>
              <div className="grid grid-cols-2 gap-3">
                {BRAND_PROPOSAL_COLORS.map((c) => (
                  <div key={c.hex} className="overflow-hidden rounded-lg border border-[#E5E3DD] dark:border-[#242934]">
                    <div className="h-14 border-b border-[#E5E3DD] dark:border-[#242934]" style={{ backgroundColor: c.hex }} />
                    <div className="p-2.5 text-[11px]">
                      <div className="font-bold">{lang === 'ar' ? c.nameAr : c.nameEn}</div>
                      <div className="font-num text-[#6B7280] dark:text-[#9CA3AF]">{c.hex}</div>
                      <div className="text-[10px] text-[#6B7280]">{lang === 'ar' ? c.roleAr : c.roleEn}</div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="space-y-3">
            <h3 className="text-sm font-bold">{lang === 'ar' ? 'رسائل وبطاقات واتساب ترويجية جاهزة للنسخ' : 'Ready-to-Copy WhatsApp Promotional Messages'}</h3>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {WHATSAPP_PROMO_CARDS.map((card) => (
                <article key={card.id} className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5E3DD] bg-white p-4 dark:border-[#242934] dark:bg-[#181B22]">
                  <div className="space-y-2">
                    <div className="text-xs font-bold">{lang === 'ar' ? card.titleAr : card.titleEn}</div>
                    <div className="text-[11px] text-[#6B7280]">{lang === 'ar' ? card.audienceAr : card.audienceEn}</div>
                    <pre className="whitespace-pre-wrap rounded-lg bg-[#F7F7F5] p-3 font-sans text-[11px] leading-relaxed dark:bg-[#111318]">
                      {lang === 'ar' ? card.bodyAr : card.bodyEn}
                    </pre>
                  </div>
                  <button
                    type="button"
                    onClick={() => copy(card.id, lang === 'ar' ? card.bodyAr : card.bodyEn)}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg bg-[#1FA855] text-xs font-bold text-white hover:bg-[#198E47]"
                  >
                    {copiedId === card.id ? <Check className="h-3.5 w-3.5" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
                    <span>{copiedId === card.id ? (lang === 'ar' ? 'تم النسخ!' : 'Copied!') : lang === 'ar' ? 'نسخ الرسالة' : 'Copy Copy'}</span>
                  </button>
                </article>
              ))}
            </div>
          </section>

          <section className="space-y-4 rounded-xl border border-[#C8A24A]/35 bg-[#111318] p-5 text-white">
            <h3 className="text-sm font-bold text-[#DFBE70]">
              {lang === 'ar' ? 'العنصر البصري الأصلي (سيارة التوصيل الحمراء بدون شعار)' : 'Original Brand Visual (Unbranded Sporty Delivery Car)'}
            </h3>
            <div className="rounded-xl bg-[#181B22] p-4">
              <SportyDeliveryCar lang={lang} />
            </div>
            <p className="text-xs text-white/75">
              {lang === 'ar'
                ? 'تم تصميم الشعار والمركبة برسوم أصلية نظيفة بدون أي علامات تجارية أو صور خارجية. لتحديث الاسم أو الأرقام، عدّل src/config/brand.ts.'
                : 'Logo and vehicle artwork are original, unbranded vector graphics. Update src/config/brand.ts to customize name or contact numbers.'}
            </p>
          </section>
        </div>
      )}

      {/* 3. Knowledge Base */}
      {view === 'knowledge' && (
        <div className="space-y-6">
          {(
            [
              { title: lang === 'ar' ? 'معلومات معتمدة وموثقة (يمكن مشاركتها بثقة)' : 'Verified Facts (Safe to Share)', items: verifiedItems, tone: 'border-[#1FA855]/40 bg-[#1FA855]/10 text-[#146B37] dark:text-[#6EE7A0]' },
              { title: lang === 'ar' ? 'بنود تحتاج موافقة المالك قبل التعميم' : 'Items Requiring Owner Approval', items: approvalItems, tone: 'border-[#C8A24A]/50 bg-[#C8A24A]/10 text-[#7A5D16] dark:text-[#DFBE70]' },
              { title: lang === 'ar' ? 'معلومات ناقصة (يجب تزويد المندوبة بها وعدم اختلاق إجاباتها)' : 'Missing Company Info (Never Guess)', items: missingItems, tone: 'border-[#C81D25]/40 bg-[#C81D25]/10 text-[#991B1B] dark:text-[#FCA5A5]' },
            ] as const
          ).map((group) => (
            <section key={group.title} className="space-y-3">
              <h3 className={`rounded-lg border px-4 py-2 text-sm font-bold ${group.tone}`}>{group.title} ({group.items.length})</h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {group.items.map((item) => (
                  <article key={item.id} className="space-y-1.5 rounded-xl border border-[#E5E3DD] bg-white p-4 dark:border-[#242934] dark:bg-[#181B22]">
                    <div className="text-xs font-bold text-[#111318] dark:text-white">
                      {lang === 'ar' ? item.topicAr : item.topicEn}
                    </div>
                    <p className="text-xs leading-relaxed text-[#4B5563] dark:text-[#D1D5DB]">
                      {lang === 'ar' ? item.detailAr : item.detailEn}
                    </p>
                    {item.sourceNote && (
                      <div className="text-[10px] font-semibold text-[#9A7828] dark:text-[#DFBE70]">{item.sourceNote}</div>
                    )}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* 4. UAE Legal Compliance */}
      {view === 'compliance' && (
        <div className="space-y-5">
          {UAE_COMPLIANCE_RULES.map((rule) => (
            <section key={rule.lawEn} className="space-y-2.5 rounded-xl border border-[#E5E3DD] bg-white p-5 dark:border-[#242934] dark:bg-[#181B22]">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#111318] dark:text-[#DFBE70]">
                <Scale className="h-4 w-4 text-[#C8A24A]" />
                <span>{lang === 'ar' ? rule.lawAr : rule.lawEn}</span>
              </h3>
              <ul className="list-disc space-y-1.5 ps-5 text-xs leading-relaxed text-[#374151] dark:text-[#E5E7EB]">
                {(lang === 'ar' ? rule.pointsAr : rule.pointsEn).map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            </section>
          ))}

          <section className="space-y-3 rounded-xl border border-[#1FA855]/40 bg-[#1FA855]/10 p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#146B37] dark:text-[#6EE7A0]">
              <CheckCircle2 className="h-4 w-4" />
              <span>{lang === 'ar' ? 'قائمة التحقق قبل بدء التواصل التجاري' : 'Pre-Launch Compliance Approvals Checklist'}</span>
            </h3>
            <ul className="space-y-1.5 text-xs text-[#111318] dark:text-[#E5E7EB]">
              {PRE_LAUNCH_APPROVALS.map((p, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="font-num font-bold text-[#1FA855]">{i + 1}.</span>
                  <span>{lang === 'ar' ? p.ar : p.en}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
