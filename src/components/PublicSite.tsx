import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Languages,
  LogIn,
  Moon,
  Phone,
  Send,
  ShieldCheck,
  Sun,
  Truck,
  Wallet,
  PackageCheck,
  BadgePercent,
} from 'lucide-react';
import type { Lang } from '../i18n';
import {
  BRAND_CONFIG,
  DEFAULT_DELIVERY_ZONES,
  buildWhatsappUrl,
  formatZoneRateDisplay,
  type DeliveryZoneRate,
} from '../config/brand';
import { BrandLogo } from './platform/BrandLogo';
import { SportyDeliveryCar } from './SportyDeliveryCar';
import { UaeCoverageMap } from './platform/UaeCoverageMap';
import { LAYLA_AVATAR_IMG, MAKANK_LOGO_IMG } from '../assets/makankAssets';
import { LaylaAssistant } from './LaylaAssistant';

interface PublicSiteProps {
  lang: Lang;
  theme: 'dark' | 'light';
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onOpenLogin: () => void;
}

const UAE_EMIRATES = [
  { value: 'Dubai', ar: 'دبي', en: 'Dubai' },
  { value: 'Abu Dhabi', ar: 'أبوظبي', en: 'Abu Dhabi' },
  { value: 'Sharjah', ar: 'الشارقة', en: 'Sharjah' },
  { value: 'Ajman', ar: 'عجمان', en: 'Ajman' },
  { value: 'Umm Al Quwain', ar: 'أم القيوين', en: 'Umm Al Quwain' },
  { value: 'Ras Al Khaimah', ar: 'رأس الخيمة', en: 'Ras Al Khaimah' },
  { value: 'Fujairah', ar: 'الفجيرة', en: 'Fujairah' },
  { value: 'Al Ain', ar: 'العين', en: 'Al Ain' },
] as const;

const ACTIVITIES = [
  { value: 'Fashion & Abayas', ar: 'الأزياء والعبايات', en: 'Fashion & Abayas' },
  { value: 'Perfumes & Oud', ar: 'العطور والعود', en: 'Perfumes & Oud' },
  { value: 'Beauty & Cosmetics', ar: 'مستحضرات التجميل', en: 'Beauty & Cosmetics' },
  { value: 'Watches & Eyewear', ar: 'الساعات والنظارات', en: 'Watches & Eyewear' },
  { value: 'Footwear', ar: 'الأحذية', en: 'Footwear' },
  { value: 'Gifts & Flowers', ar: 'الهدايا والورود', en: 'Gifts & Flowers' },
  { value: 'Electronics', ar: 'الإلكترونيات', en: 'Electronics' },
  { value: 'Other Retail', ar: 'متجر إلكتروني / نشاط آخر', en: 'Other Retail / Store' },
] as const;

const FAQ_ITEMS = [
  {
    qAr: 'كم سعر التوصيل؟',
    qEn: 'How much does delivery cost?',
    aAr: 'التوصيل داخل الإمارات 25 درهم، والمناطق الغربية 45 درهم، وعُمان 60 درهم، ودول مجلس التعاون الخليجي 75 درهم. سجّل متجرك مع الأستاذ محمود صابر عبر واتساب. وتوجد عروض خاصة للمتاجر ذات الطلبات الكثيرة، فكلما زاد عدد طلباتك قلّ سعر التوصيل للطلب.',
    aEn: 'AED 25 within the UAE, AED 45 western regions, AED 60 Oman, AED 75 GCC countries. Register your store with Mr. Mahmoud Saber on WhatsApp. Special volume offers are available: the more orders you ship, the lower your per-order rate.',
  },
  {
    qAr: 'هل تغطون جميع الإمارات السبع؟',
    qEn: 'Do you cover all seven emirates?',
    aAr: 'نعم، نغطي أبوظبي ودبي والشارقة وعجمان وأم القيوين ورأس الخيمة والفجيرة ومدينة العين بالإضافة إلى الخطوط الخارجية حسب جدول الرحلات.',
    aEn: 'Yes — Abu Dhabi, Dubai, Sharjah, Ajman, Umm Al Quwain, Ras Al Khaimah, Fujairah, Al Ain, and outer routes by schedule.',
  },
  {
    qAr: 'كيف أبدأ تسجيل متجري؟',
    qEn: 'How do I register my store?',
    aAr: 'املأ نموذج التسجيل أدناه واضغط «إرسال الطلب»، وسيتواصل معك فريقنا مباشرة لتأكيد التفاصيل وتفعيل الحساب.',
    aEn: 'Fill out the short form below and submit. Our team will reach out directly to confirm terms and activate your account.',
  },
  {
    qAr: 'هل يوجد دفع عند الاستلام (COD) ومرتجعات؟',
    qEn: 'Are Cash on Delivery (COD) and returns supported?',
    aAr: 'نعم، يوجد دفع عند الاستلام، وفلوسك توصلك في اليوم التالي مباشرة تحويلاً إلى حسابك أو نقداً إذا فضّلت. وضّح احتياجك للمرتجعات عند التسجيل وسنؤكد معك الآلية المناسبة.',
    aEn: 'Yes — cash on delivery is supported and your money reaches you the next day, by bank transfer or in cash if you prefer. Tell us your returns needs at registration and we will confirm the right setup.',
  },
] as const;

function WhatsAppIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm0 18.14c-1.5 0-2.97-.4-4.26-1.17l-.31-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 01-1.26-4.35c0-4.54 3.7-8.24 8.24-8.24 4.54 0 8.24 3.7 8.24 8.24 0 4.54-3.7 8.23-8.16 8.23zm4.52-6.17c-.25-.12-1.47-.72-1.7-.81-.23-.08-.39-.12-.56.12-.16.25-.64.81-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.35-.77-1.85-.2-.48-.41-.42-.56-.42h-.48c-.17 0-.43.06-.66.31-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.57.12.17 1.75 2.67 4.24 3.75.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.08.14-1.18-.06-.1-.22-.16-.47-.28z" />
    </svg>
  );
}

const INITIAL_FORM = {
  businessName: '',
  contactPerson: '',
  phoneRaw: '',
  emirate: 'Dubai',
  category: 'Fashion & Abayas',
  estimatedDailyOrders: '',
  consentAccepted: false, // explicitly unchecked by default
  websiteUrlConfirm: '', // hidden honeypot
};

export function PublicSite({
  lang,
  theme,
  onToggleLang,
  onToggleTheme,
  onOpenLogin,
}: PublicSiteProps) {
  const isAr = lang === 'ar';
  const DirArrow = isAr ? ArrowLeft : ArrowRight;

  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ referenceCode: string; message: string; waUrl: string } | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [customRates, setCustomRates] = useState<DeliveryZoneRate[]>([]);
  const [calcZone, setCalcZone] = useState('uae');
  const [calcOrders, setCalcOrders] = useState(10);
  const calcRates: Record<string, number> = { uae: 25, western: 45, oman: 60, gcc: 75 };
  const calcTotal = (calcRates[calcZone] ?? 25) * Math.max(1, calcOrders || 1);

  const directWaUrl = buildWhatsappUrl(isAr ? BRAND_CONFIG.whatsappMessageAr : BRAND_CONFIG.whatsappMessageEn);

  // Load owner-published custom zone rates (if none exist, keep contact-us pricing policy)
  useEffect(() => {
    let active = true;
    fetch('/api/public/delivery-rates')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { rates?: DeliveryZoneRate[] } | null) => {
        if (active && Array.isArray(data?.rates) && data.rates.length > 0) {
          setCustomRates(data.rates);
        }
      })
      .catch(() => {
        // silently fall back to contact-us policy
      });
    return () => {
      active = false;
    };
  }, []);

  // Subtle mobile-friendly scroll reveal
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const els = Array.from(document.querySelectorAll<HTMLElement>('.fdl-reveal'));
    if (reduced || !('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('fdl-reveal-visible'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('fdl-reveal-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!form.businessName.trim() || !form.contactPerson.trim() || !form.phoneRaw.trim()) {
      setError(
        isAr
          ? 'يرجى إدخال اسم المتجر واسم المسؤول ورقم الهاتف.'
          : 'Please enter the store name, contact person, and phone number.',
      );
      return;
    }
    if (!form.consentAccepted) {
      setError(
        isAr
          ? 'يرجى تفعيل خانة الموافقة على التواصل قبل إرسال الطلب.'
          : 'Please confirm your consent to be contacted before submitting.',
      );
      return;
    }

    const dailyNum = form.estimatedDailyOrders.trim()
      ? parseInt(form.estimatedDailyOrders.replace(/[^\d]/g, ''), 10)
      : null;

    setSubmitting(true);
    try {
      const res = await fetch('/api/public/merchant-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: form.businessName.trim(),
          contactPerson: form.contactPerson.trim(),
          phoneRaw: form.phoneRaw.trim(),
          category: form.category,
          emirate: form.emirate,
          estimatedDailyOrders: Number.isFinite(dailyNum) && (dailyNum ?? 0) >= 0 ? dailyNum : null,
          consentAccepted: form.consentAccepted,
          codRequired: true,
          returnsRequired: true,
          websiteUrlConfirm: form.websiteUrlConfirm,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          isAr
            ? data?.errorAr || data?.error || 'تعذر إرسال الطلب.'
            : data?.error || 'Submission failed.',
        );
        return;
      }

      const refCode = String(data.referenceCode || `${BRAND_CONFIG.referencePrefix}-OK`);
      const waMessage = isAr
        ? `${BRAND_CONFIG.whatsappMessageAr}\nرقم المرجع: ${refCode}\nالمتجر: ${form.businessName.trim()}\nالمسؤول: ${form.contactPerson.trim()}\nالإمارة: ${form.emirate}`
        : `${BRAND_CONFIG.whatsappMessageEn}\nRef: ${refCode}\nStore: ${form.businessName.trim()}\nContact: ${form.contactPerson.trim()}\nEmirate: ${form.emirate}`;

      setSuccess({
        referenceCode: refCode,
        message: isAr
          ? String(data.messageAr || `تم تسجيل طلبكم بنجاح برقم مرجع ${refCode}.`)
          : String(data.messageEn || `Your request has been registered (Ref: ${refCode}).`),
        waUrl: buildWhatsappUrl(waMessage),
      });
      setForm(INITIAL_FORM);
    } catch {
      setError(
        isAr
          ? 'تعذر الاتصال بالخادم. يرجى المحاولة بعد قليل.'
          : 'Network error. Please try again shortly.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#0B2A5B] transition-colors dark:bg-[#0E1014] dark:text-[#F4F3EF]">
      {/* Clean 3-Zone Header */}
      <header className="sticky top-0 z-40 border-b border-[#E5E2DA] bg-white/95 backdrop-blur-md dark:border-[#242833] dark:bg-[#0B2A5B]/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8">
          <a
            href="#top"
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1677FF]"
          >
            <BrandLogo size={34} />
            <span className="text-base font-extrabold tracking-tight text-[#0B2A5B] dark:text-white">
              {isAr ? BRAND_CONFIG.nameAr : BRAND_CONFIG.nameEn}
            </span>
          </a>

          <nav className="hidden items-center gap-7 text-sm font-medium text-[#474D59] dark:text-[#B9BFCC] md:flex">
            <a href="#steps" className="whitespace-nowrap transition-colors hover:text-[#0B2A5B] dark:hover:text-[#4DA3FF]">
              {isAr ? 'كيف تبدأ' : 'How it works'}
            </a>
            <a href="#coverage" className="whitespace-nowrap transition-colors hover:text-[#0B2A5B] dark:hover:text-[#4DA3FF]">
              {isAr ? 'التغطية' : 'Coverage'}
            </a>
            <a href="#register" className="whitespace-nowrap transition-colors hover:text-[#0B2A5B] dark:hover:text-[#4DA3FF]">
              {isAr ? 'سجّل متجرك' : 'Register'}
            </a>
            <a href="#faq" className="whitespace-nowrap transition-colors hover:text-[#0B2A5B] dark:hover:text-[#4DA3FF]">
              {isAr ? 'الأسئلة الشائعة' : 'FAQ'}
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onToggleLang}
              aria-label={isAr ? 'Switch to English' : 'التبديل إلى العربية'}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-[#474D59] transition-colors hover:bg-[#EFEDE8] hover:text-[#0B2A5B] dark:text-[#CBD5E1] dark:hover:bg-[#1E222B]"
            >
              <Languages className="h-4 w-4" />
              <span className="hidden sm:inline">{isAr ? 'EN' : 'عربي'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isAr ? 'تبديل المظهر' : 'Toggle theme'}
              className="inline-flex min-h-[38px] w-[38px] items-center justify-center rounded-xl text-[#474D59] transition-colors hover:bg-[#EFEDE8] hover:text-[#0B2A5B] dark:text-[#CBD5E1] dark:hover:bg-[#1E222B]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-[#4DA3FF]" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenLogin}
              data-testid="open-team-login-btn"
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#0B2A5B] px-3.5 text-xs font-bold text-white transition-colors hover:bg-[#1677FF] hover:text-[#0B2A5B] dark:bg-[#1677FF] dark:text-[#0B2A5B] dark:hover:bg-[#4DA3FF]"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>{isAr ? 'تسجيل الدخول' : 'Sign In'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* MAKANK Hero */}
      <section id="top" className="relative overflow-hidden bg-gradient-to-b from-[#0A1F45] via-[#0B2A5B] to-[#0E3A7D] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute -top-32 start-1/4 h-80 w-80 rounded-full bg-[#1677FF]/30 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 end-0 h-96 w-96 rounded-full bg-[#E31E24]/20 blur-3xl" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-12 sm:px-6 lg:grid-cols-2 lg:pb-20 lg:pt-16">
          <div className="space-y-6 text-center lg:text-start">
            <div className="mx-auto w-fit rounded-3xl bg-white p-3 shadow-[0_18px_44px_rgba(0,0,0,0.35)] lg:mx-0">
              <img src={MAKANK_LOGO_IMG} alt={isAr ? 'شعار مكانك لخدمات التوصيل' : 'MAKANK Delivery Services logo'} width={574} height={427} className="h-24 w-auto sm:h-28" draggable={false} />
            </div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-1.5 text-xs font-bold text-[#BFE0FF]">
              <Truck className="h-4 w-4 text-[#4DA3FF]" />
              {isAr ? 'توصيل لمتاجر الإمارات السبع ودول مجلس التعاون' : 'Delivery for stores across the 7 emirates & GCC'}
            </div>
            <h1 className="makank-shine-text font-black leading-[1.12] tracking-tight" style={{ fontSize: 'clamp(2.4rem, 5.5vw, 4.2rem)', textWrap: 'balance' }}>
              {isAr ? BRAND_CONFIG.headlineAr : BRAND_CONFIG.headlineEn}
            </h1>
            <p className="mx-auto max-w-xl text-base leading-relaxed text-[#D7E7FF] lg:mx-0">
              {isAr ? BRAND_CONFIG.subheadlineAr : BRAND_CONFIG.subheadlineEn}
            </p>
            <div className="flex flex-wrap items-stretch justify-center gap-3 lg:justify-start">
              {[
                { v: '25', ar: 'داخل الإمارات', en: 'Within UAE' },
                { v: '45', ar: 'المناطق الغربية', en: 'Western regions' },
                { v: '60', ar: 'عُمان', en: 'Oman' },
                { v: '75', ar: 'دول الخليج', en: 'GCC countries' },
              ].map((pr, i) => (
                <div key={pr.v} className={`makank-card-hover rounded-2xl px-4 py-3 text-center shadow-lg ${i % 2 ? 'bg-[#E31E24] text-white' : 'bg-white text-[#0B2A5B]'}`}>
                  <div className="font-num text-2xl font-black leading-none">{pr.v} <span className="text-xs font-bold">{isAr ? 'درهم' : 'AED'}</span></div>
                  <div className={`mt-1 text-[11px] font-bold ${i % 2 ? 'text-white/85' : 'text-[#1677FF]'}`}>{isAr ? pr.ar : pr.en}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-col items-stretch justify-center gap-3 pt-1 sm:flex-row sm:items-center lg:justify-start">
              <a href="#register" className="inline-flex min-h-[52px] items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-[#E31E24] px-8 text-sm font-black text-white shadow-[0_14px_34px_rgba(227,30,36,0.45)] transition hover:bg-[#C81D25] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                <span>{isAr ? 'سجّل متجرك الآن' : 'Register Your Store'}</span>
                <DirArrow className="h-4 w-4" />
              </a>
              <a href={directWaUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[52px] items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-[#1FA855] px-7 text-sm font-bold text-white shadow-[0_14px_34px_rgba(31,168,85,0.4)] transition hover:bg-[#198E47] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                <WhatsAppIcon className="h-5 w-5" />
                <span>{isAr ? 'واتساب مباشر' : 'WhatsApp Us'}</span>
              </a>
            </div>
            <div className="flex flex-col items-center gap-1.5 pt-1 text-sm font-bold text-white lg:items-start" dir="ltr">
              <a href={directWaUrl} target="_blank" rel="noopener noreferrer" className="font-num inline-flex items-center gap-2 hover:text-[#7EE2A8]">
                <WhatsAppIcon className="h-4 w-4 text-[#1FA855]" /><span>{BRAND_CONFIG.whatsappDisplay}</span>
              </a>
              <a href={`tel:${BRAND_CONFIG.phoneTel}`} className="font-num inline-flex items-center gap-2 hover:text-[#9CC8FF]">
                <Phone className="h-4 w-4 text-[#4DA3FF]" /><span>{BRAND_CONFIG.phoneDisplay}</span>
              </a>
            </div>
            <p className="text-xs font-semibold text-[#BFE0FF]">
              {isAr ? 'التسجيل مع الأستاذ محمود صابر — ليصلك عرض الكمية المناسب لمتجرك' : 'Register with Mr. Mahmoud Saber for your volume offer'}
            </p>
          </div>
          <SportyDeliveryCar lang={lang} />
        </div>
        {/* Animated ticker */}
        <div aria-hidden="true" className="relative overflow-hidden border-t border-white/15 bg-[#061633]/70 py-2.5" dir="ltr">
          <div className="makank-ticker-track flex w-max gap-10 whitespace-nowrap text-xs font-extrabold text-[#BFE0FF]">
            {[0, 1].map((n) => (
              <span key={n} className="flex gap-10">
                {['MAKANK DELIVERY SERVICES', 'مكانك.. توصيلك بأمان', 'AED 25 WITHIN UAE', 'COD NEXT DAY', 'تغليف آمن • تتبع مباشر', 'GCC DELIVERY', 'عروض كمية للمتاجر'].map((t) => (
                  <span key={t}>{t} <span className="text-[#E31E24]">◆</span></span>
                ))}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Benefits */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Wallet, ar: 'فلوسك ثاني يوم', en: 'Paid next day', dAr: 'أموال الدفع عند الاستلام توصلك في اليوم التالي تحويلاً أو نقداً.', dEn: 'Your cash-on-delivery money reaches you next day, by transfer or cash.' },
            { icon: PackageCheck, ar: 'تغليف آمن وتتبع مباشر', en: 'Safe packing, live tracking', dAr: 'تغليف آمن ومتابعة دقيقة لطلبات متجرك حتى باب العميل.', dEn: 'Safe packing and precise follow-up until your customer\'s door.' },
            { icon: BadgePercent, ar: 'عروض كمية', en: 'Volume offers', dAr: 'كلما زادت طلبات متجرك قلّ سعر التوصيل للطلب الواحد.', dEn: 'The more orders you ship, the lower your per-order rate.' },
            { icon: ShieldCheck, ar: 'أسعار معلنة واضحة', en: 'Clear published rates', dAr: '25 داخل الإمارات و45 للمناطق الغربية، بلا مفاجآت.', dEn: 'AED 25 within the UAE and AED 45 western regions, no surprises.' },
          ].map((b, i) => (
            <article key={b.ar} className="fdl-reveal makank-card-hover space-y-3 rounded-3xl border border-[#DCE8F7] bg-white p-6 shadow-sm dark:border-[#242833] dark:bg-[#14171E]" style={{ transitionDelay: `${i * 70}ms` }}>
              <span className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl text-white ${i % 2 ? 'bg-[#E31E24]' : 'bg-[#1677FF]'}`}>
                <b.icon className="h-6 w-6" />
              </span>
              <h3 className="text-lg font-extrabold text-[#0B2A5B] dark:text-white">{isAr ? b.ar : b.en}</h3>
              <p className="text-sm leading-relaxed text-[#565D6A] dark:text-[#A9B1C0]">{isAr ? b.dAr : b.dEn}</p>
            </article>
          ))}
        </div>
      </section>

      {/* How to Start in 3 Steps */}
      <section id="steps" className="mx-auto max-w-6xl space-y-10 px-4 py-16 sm:px-6 lg:py-20">
        <div className="fdl-reveal max-w-xl space-y-2">
          <div className="text-xs font-bold text-[#0B2A5B] dark:text-[#4DA3FF]">
            {isAr ? 'بداية سريعة وواضحة' : 'Simple onboarding'}
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight text-[#0B2A5B] dark:text-white sm:text-3xl">
            {isAr ? 'كيف تبدأ في 3 خطوات' : 'How to start in 3 steps'}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {[
            {
              step: '01',
              titleAr: 'سجّل بيانات متجرك',
              titleEn: 'Register your store',
              descAr: 'أدخل اسم المتجر وبيانات التواصل والإمارة في النموذج المختصر أدناه.',
              descEn: 'Enter your store name, contact person, phone number, and emirate below.',
            },
            {
              step: '02',
              titleAr: 'تأكيد المنطقة والسعر',
              titleEn: 'Confirm zone & rate',
              descAr: 'يتواصل معك فريقنا مباشرة لتأكيد السعر حسب المنطقة وتنسيق الشروط.',
              descEn: 'Our team contacts you directly to confirm zone rates and pickup details.',
            },
            {
              step: '03',
              titleAr: 'بدء التوصيل لعملائك',
              titleEn: 'Start delivering orders',
              descAr: 'بعد تفعيل الحساب، نبدأ استقبال طلبات متجرك وتوصيلها داخل الإمارات.',
              descEn: 'Once activated, begin dispatching orders to customers across the UAE.',
            },
          ].map((item, idx) => (
            <article
              key={item.step}
              className="fdl-reveal space-y-3 rounded-3xl border border-[#E5E2DA] bg-white p-6 dark:border-[#242833] dark:bg-[#161920]"
              style={{ transitionDelay: `${idx * 70}ms` }}
            >
              <div className="font-num text-sm font-extrabold text-[#1677FF]">{item.step}</div>
              <h3 className="text-lg font-bold text-[#0B2A5B] dark:text-white">
                {isAr ? item.titleAr : item.titleEn}
              </h3>
              <p className="text-sm leading-relaxed text-[#565D6A] dark:text-[#A9B1C0]">
                {isAr ? item.descAr : item.descEn}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Animated 7-Emirates Coverage Map & Dynamic Pricing Policy */}
      <section
        id="coverage"
        className="border-y border-[#E5E2DA] bg-white py-16 dark:border-[#242833] dark:bg-[#0B2A5B] lg:py-20"
      >
        <div className="fdl-reveal mx-auto max-w-6xl space-y-8 px-4 sm:px-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#0B2A5B] dark:text-[#4DA3FF]">
                {isAr ? 'شبكة التغطية' : 'Coverage Network'}
              </div>
              <h2 className="text-2xl font-extrabold tracking-tight text-[#0B2A5B] dark:text-white sm:text-3xl">
                {isAr ? 'تغطية الإمارات السبع' : 'Coverage across all 7 emirates'}
              </h2>
            </div>
            <p className="text-sm font-semibold text-[#0B2A5B] dark:text-[#4DA3FF]">
              {isAr ? BRAND_CONFIG.pricingContactAr : BRAND_CONFIG.pricingContactEn}
            </p>
          </div>

          <UaeCoverageMap lang={lang} customRates={customRates} />

          {/* Clean Dynamic Rates Table (only shows numeric prices if owner adds them in the dashboard) */}
          <div className="overflow-hidden rounded-2xl border border-[#E5E2DA] dark:border-[#242833]">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F7F7F5] text-xs text-[#4E5563] dark:bg-[#181B22] dark:text-[#B9BFCC]">
                  <tr>
                    <th className="px-4 py-3 text-start font-bold">{isAr ? 'المنطقة' : 'Zone'}</th>
                    <th className="px-4 py-3 text-start font-bold">{isAr ? 'السعر' : 'Rate'}</th>
                    <th className="px-4 py-3 text-start font-bold">{isAr ? 'الجدول' : 'Schedule'}</th>
                    <th className="px-4 py-3 text-start font-bold">{isAr ? 'المدن والمناطق' : 'Areas'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEAE4] dark:divide-[#20242E]">
                  {(customRates.length > 0
                    ? customRates
                    : DEFAULT_DELIVERY_ZONES.map((z) => ({ ...z, baseAed: null, vatPct: 5, totalAed: z.defaultRateAed ?? null }))
                  ).map((z) => (
                    <tr key={z.id} className="bg-white dark:bg-[#14171E]">
                      <td className="px-4 py-3.5 font-bold text-[#0B2A5B] dark:text-white">
                        {isAr ? z.titleAr : z.titleEn}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs font-semibold text-[#0B2A5B] dark:text-[#4DA3FF]">
                        {formatZoneRateDisplay(z, lang)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-[#565D6A] dark:text-[#A9B1C0]">
                        {isAr ? z.scheduleAr : z.scheduleEn}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#565D6A] dark:text-[#A9B1C0]">
                        {(isAr ? z.areasAr : z.areasEn).join(' · ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Merchant Registration Form */}

      <section id="calculator" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm dark:border-[#242833] dark:bg-[#14171E] sm:p-8">
          <h2 className="text-2xl font-black text-[#0B2A5B] dark:text-white">{isAr ? 'حاسبة سعر التوصيل' : 'Delivery Rate Calculator'}</h2>
          <p className="mt-2 text-sm text-[#565D6A] dark:text-[#A9B1C0]">{isAr ? 'احسب تكلفة طلباتك فوراً بالأسعار المعلنة، وتوجد عروض خاصة كلما زاد عدد طلباتك.' : 'Estimate your delivery cost instantly at published rates, with special volume offers as your orders grow.'}</p>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <label className="text-sm font-bold">{isAr ? 'منطقة التوصيل' : 'Delivery zone'}
              <select value={calcZone} onChange={(e) => setCalcZone(e.target.value)} className="mt-2 w-full rounded-xl border border-[#E5E2DA] bg-transparent px-3 py-3 dark:border-[#242833]">
                <option value="uae">{isAr ? 'داخل الإمارات — 25 درهم' : 'Within UAE — AED 25'}</option>
                <option value="western">{isAr ? 'المناطق الغربية — 45 درهم' : 'Western regions — AED 45'}</option>
                <option value="oman">{isAr ? 'عُمان — 60 درهم' : 'Oman — AED 60'}</option>
                <option value="gcc">{isAr ? 'دول مجلس التعاون — 75 درهم' : 'GCC countries — AED 75'}</option>
              </select>
            </label>
            <label className="text-sm font-bold">{isAr ? 'عدد الطلبات' : 'Number of orders'}
              <input type="number" min={1} value={calcOrders} onChange={(e) => setCalcOrders(Number(e.target.value))} className="mt-2 w-full rounded-xl border border-[#E5E2DA] bg-transparent px-3 py-3 dark:border-[#242833]" />
            </label>
            <div className="rounded-2xl bg-[#0B2A5B] p-4 text-white dark:bg-[#1677FF] dark:text-[#0B2A5B]">
              <div className="text-xs font-bold opacity-80">{isAr ? 'التكلفة التقديرية' : 'Estimated cost'}</div>
              <div className="mt-1 text-3xl font-black">{calcTotal} {isAr ? 'درهم' : 'AED'}</div>
              <a href={directWaUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-bold underline">{isAr ? 'اطلب عرض الكمية عبر واتساب' : 'Ask for volume offer on WhatsApp'}</a>
            </div>
          </div>
        </div>
      </section>

      <section id="register" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
        <div className="fdl-reveal grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <div className="space-y-3">
              <div className="text-xs font-bold text-[#0B2A5B] dark:text-[#4DA3FF]">
                {isAr ? 'تسجيل متجر جديد' : 'Merchant Registration'}
              </div>
              <h2 className="text-2xl font-extrabold tracking-tight text-[#0B2A5B] dark:text-white sm:text-3xl">
                {isAr ? 'سجّل متجرك وتواصل معنا' : 'Register your store'}
              </h2>
              <p className="text-sm leading-relaxed text-[#565D6A] dark:text-[#A9B1C0]">
                {isAr
                  ? 'أرسل بيانات متجرك ليصلك تنبيه وتواصل مباشر من الفريق لتأكيد السعر حسب المنطقة وخطوات البدء.'
                  : 'Submit your store details below and our team will contact you directly to confirm your zone rate and activation steps.'}
              </p>
            </div>

            <div className="space-y-3 rounded-3xl border border-[#E5E2DA] bg-white p-5 text-sm dark:border-[#242833] dark:bg-[#161920]">
              <div className="text-xs font-bold text-[#565D6A] dark:text-[#A9B1C0]">
                {isAr ? 'أرقام التواصل المباشر' : 'Direct Contact Numbers'}
              </div>
              <a
                href={directWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-num flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#1FA855] px-4 text-sm font-bold text-white transition-colors hover:bg-[#198E47]"
                dir="ltr"
              >
                <WhatsAppIcon className="h-4 w-4" />
                <span>{BRAND_CONFIG.whatsappDisplay}</span>
              </a>
              <a
                href={`tel:${BRAND_CONFIG.phoneTel}`}
                className="font-num flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border border-[#DCD8CE] bg-white px-4 text-sm font-bold text-[#0B2A5B] transition-colors hover:border-[#1677FF] dark:border-[#2F3544] dark:bg-[#0B2A5B] dark:text-white"
                dir="ltr"
              >
                <Phone className="h-4 w-4 text-[#1677FF]" />
                <span>{BRAND_CONFIG.phoneDisplay}</span>
              </a>
            </div>
          </div>

          <div className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-xs dark:border-[#242833] dark:bg-[#161920] sm:p-8 lg:col-span-7">
            {error && (
              <div
                role="alert"
                className="mb-5 rounded-2xl border border-[#C81D25] bg-[#C81D25]/10 px-4 py-3 text-xs font-semibold text-[#8F1017] dark:text-[#FF9DA2]"
              >
                {error}
              </div>
            )}

            {success ? (
              <div className="space-y-5 py-6 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#1FA855]/12 text-[#1FA855]">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-extrabold text-[#0B2A5B] dark:text-white">{success.message}</h3>
                  <p className="font-num text-sm font-bold text-[#0B2A5B] dark:text-[#4DA3FF]">
                    {isAr ? `رقم المرجع: ${success.referenceCode}` : `Reference: ${success.referenceCode}`}
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-3">
                  <a
                    href={success.waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-[#1FA855] px-6 text-sm font-bold text-white transition-colors hover:bg-[#198E47]"
                  >
                    <WhatsAppIcon className="h-4 w-4" />
                    <span>{isAr ? 'أرسل التفاصيل عبر واتساب' : 'Send details on WhatsApp'}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setSuccess(null)}
                    className="inline-flex min-h-[46px] items-center rounded-2xl border border-[#DCD8CE] px-5 text-sm font-semibold text-[#0B2A5B] hover:border-[#1677FF] dark:border-[#2F3544] dark:text-white"
                  >
                    {isAr ? 'تسجيل متجر آخر' : 'Register another store'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                {/* Hidden anti-spam honeypot */}
                <input
                  type="text"
                  name="websiteUrlConfirm"
                  value={form.websiteUrlConfirm}
                  onChange={(e) => setForm((p) => ({ ...p, websiteUrlConfirm: e.target.value }))}
                  tabIndex={-1}
                  autoComplete="off"
                  className="hidden"
                  aria-hidden="true"
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block space-y-1.5 text-xs font-semibold text-[#0B2A5B] dark:text-[#E8E6E1]">
                    <span>{isAr ? 'اسم المتجر *' : 'Store Name *'}</span>
                    <input
                      type="text"
                      required
                      value={form.businessName}
                      onChange={(e) => setForm((p) => ({ ...p, businessName: e.target.value }))}
                      placeholder={isAr ? 'مثال: متجر النخبة' : 'e.g. Elite Store'}
                      className="min-h-[44px] w-full rounded-xl border border-[#D8D4CA] bg-[#FBFBF9] px-3.5 text-sm font-normal text-[#0B2A5B] focus:border-[#1677FF] focus:outline-none dark:border-[#2E3442] dark:bg-[#0B2A5B] dark:text-white"
                    />
                  </label>

                  <label className="block space-y-1.5 text-xs font-semibold text-[#0B2A5B] dark:text-[#E8E6E1]">
                    <span>{isAr ? 'اسم المسؤول *' : 'Contact Person *'}</span>
                    <input
                      type="text"
                      required
                      value={form.contactPerson}
                      onChange={(e) => setForm((p) => ({ ...p, contactPerson: e.target.value }))}
                      placeholder={isAr ? 'الاسم الكامل' : 'Full name'}
                      className="min-h-[44px] w-full rounded-xl border border-[#D8D4CA] bg-[#FBFBF9] px-3.5 text-sm font-normal text-[#0B2A5B] focus:border-[#1677FF] focus:outline-none dark:border-[#2E3442] dark:bg-[#0B2A5B] dark:text-white"
                    />
                  </label>

                  <label className="block space-y-1.5 text-xs font-semibold text-[#0B2A5B] dark:text-[#E8E6E1]">
                    <span>{isAr ? 'الهاتف / واتساب *' : 'Phone / WhatsApp *'}</span>
                    <input
                      type="tel"
                      required
                      dir="ltr"
                      value={form.phoneRaw}
                      onChange={(e) => setForm((p) => ({ ...p, phoneRaw: e.target.value }))}
                      placeholder="+971 5X XXX XXXX"
                      className="font-num min-h-[44px] w-full rounded-xl border border-[#D8D4CA] bg-[#FBFBF9] px-3.5 text-sm font-normal text-[#0B2A5B] focus:border-[#1677FF] focus:outline-none dark:border-[#2E3442] dark:bg-[#0B2A5B] dark:text-white"
                    />
                  </label>

                  <label className="block space-y-1.5 text-xs font-semibold text-[#0B2A5B] dark:text-[#E8E6E1]">
                    <span>{isAr ? 'الإمارة *' : 'Emirate *'}</span>
                    <select
                      value={form.emirate}
                      onChange={(e) => setForm((p) => ({ ...p, emirate: e.target.value }))}
                      className="min-h-[44px] w-full rounded-xl border border-[#D8D4CA] bg-[#FBFBF9] px-3.5 text-sm font-normal text-[#0B2A5B] focus:border-[#1677FF] focus:outline-none dark:border-[#2E3442] dark:bg-[#0B2A5B] dark:text-white"
                    >
                      {UAE_EMIRATES.map((em) => (
                        <option key={em.value} value={em.value}>
                          {isAr ? em.ar : em.en}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1.5 text-xs font-semibold text-[#0B2A5B] dark:text-[#E8E6E1]">
                    <span>{isAr ? 'النشاط *' : 'Activity *'}</span>
                    <select
                      value={form.category}
                      onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                      className="min-h-[44px] w-full rounded-xl border border-[#D8D4CA] bg-[#FBFBF9] px-3.5 text-sm font-normal text-[#0B2A5B] focus:border-[#1677FF] focus:outline-none dark:border-[#2E3442] dark:bg-[#0B2A5B] dark:text-white"
                    >
                      {ACTIVITIES.map((act) => (
                        <option key={act.value} value={act.value}>
                          {isAr ? act.ar : act.en}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1.5 text-xs font-semibold text-[#0B2A5B] dark:text-[#E8E6E1]">
                    <span>{isAr ? 'عدد الطلبات اليومي' : 'Daily Orders Count'}</span>
                    <input
                      type="number"
                      min={0}
                      max={50000}
                      dir="ltr"
                      value={form.estimatedDailyOrders}
                      onChange={(e) => setForm((p) => ({ ...p, estimatedDailyOrders: e.target.value }))}
                      placeholder="10"
                      className="font-num min-h-[44px] w-full rounded-xl border border-[#D8D4CA] bg-[#FBFBF9] px-3.5 text-sm font-normal text-[#0B2A5B] focus:border-[#1677FF] focus:outline-none dark:border-[#2E3442] dark:bg-[#0B2A5B] dark:text-white"
                    />
                  </label>
                </div>

                {/* Explicit unchecked-by-default contact consent */}
                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#E5E2DA] bg-[#F7F7F5] p-3.5 text-xs leading-relaxed text-[#3E4452] dark:border-[#2A2F3A] dark:bg-[#0B2A5B] dark:text-[#CBD5E1]">
                  <input
                    type="checkbox"
                    checked={form.consentAccepted}
                    onChange={(e) => setForm((p) => ({ ...p, consentAccepted: e.target.checked }))}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#1677FF]"
                    required
                  />
                  <span>
                    {isAr
                      ? 'أوافق على التواصل معي عبر الهاتف أو واتساب بخصوص تسجيل متجري وتفاصيل التوصيل.'
                      : 'I agree to be contacted by phone or WhatsApp regarding my store registration and delivery details.'}
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0B2A5B] px-6 text-sm font-extrabold text-white transition-colors hover:bg-[#1677FF] hover:text-[#0B2A5B] disabled:opacity-60 dark:bg-[#1677FF] dark:text-[#0B2A5B] dark:hover:bg-[#4DA3FF]"
                >
                  <Send className="h-4 w-4" />
                  <span>
                    {submitting
                      ? isAr
                        ? 'جاري إرسال الطلب...'
                        : 'Submitting...'
                      : isAr
                        ? 'سجّل متجرك الآن'
                        : 'Submit Store Registration'}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      </section>


      {/* Layla — management */}
      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="fdl-reveal flex flex-col items-center gap-6 overflow-hidden rounded-[2rem] bg-gradient-to-l from-[#0B2A5B] to-[#1677FF] p-7 text-white shadow-[0_26px_60px_rgba(11,42,91,0.35)] sm:flex-row sm:p-9">
          <img src={LAYLA_AVATAR_IMG} alt={isAr ? 'ليلى، مديرة التسويق وتسجيل التجار' : 'Layla, Marketing & Merchant Registration Manager'} width={512} height={512} className="h-36 w-36 shrink-0 rounded-full object-cover ring-4 ring-white/80" />
          <div className="space-y-2 text-center sm:text-start">
            <div className="text-xs font-extrabold tracking-wide text-[#BFE0FF]">{isAr ? 'إدارة مكانك' : 'MAKANK Management'}</div>
            <h2 className="text-2xl font-black sm:text-3xl">{isAr ? 'ليلى' : 'Layla'}</h2>
            <p className="font-bold text-[#D7E7FF]">{isAr ? 'مديرة التسويق وتسجيل التجار' : 'Marketing & Merchant Registration Manager'}</p>
            <p className="max-w-xl text-sm leading-relaxed text-[#D7E7FF]">
              {isAr
                ? 'أنا مسؤولة عن إدارة تسجيل التجار ومتابعتهم من أول استفسار حتى بدء التوصيل. اسألني في الدردشة الحية عن الأسعار والدفع عند الاستلام، وسأسجّل متجرك وطلباتك بنفسي.'
                : 'I manage merchant registration and follow-up from first inquiry to first delivery. Ask me in live chat about rates and COD, and I will register your store and orders myself.'}
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-1 sm:justify-start">
              <a href="mailto:layla@makank.ae" className="font-num rounded-full bg-white px-4 py-2 text-xs font-extrabold text-[#0B2A5B]" dir="ltr">layla@makank.ae</a>
              <a href={directWaUrl} target="_blank" rel="noopener noreferrer" className="font-num rounded-full bg-[#1FA855] px-4 py-2 text-xs font-extrabold text-white" dir="ltr">{BRAND_CONFIG.whatsappDisplay}</a>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section
        id="faq"
        className="border-t border-[#E5E2DA] bg-white py-16 dark:border-[#242833] dark:bg-[#0B2A5B] lg:py-20"
      >
        <div className="fdl-reveal mx-auto max-w-4xl space-y-8 px-4 sm:px-6">
          <div className="space-y-2 text-center">
            <div className="text-xs font-bold text-[#0B2A5B] dark:text-[#4DA3FF]">
              {isAr ? 'معلومات واضحة' : 'Clear answers'}
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight text-[#0B2A5B] dark:text-white sm:text-3xl">
              {isAr ? 'الأسئلة الشائعة' : 'Frequently Asked Questions'}
            </h2>
          </div>

          <div className="divide-y divide-[#E5E2DA] overflow-hidden rounded-3xl border border-[#E5E2DA] dark:divide-[#242833] dark:border-[#242833]">
            {FAQ_ITEMS.map((item, idx) => {
              const open = openFaq === idx;
              return (
                <div key={idx} className="bg-[#FBFBF9] dark:bg-[#161920]">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? null : idx)}
                    aria-expanded={open}
                    className="flex min-h-[58px] w-full items-center justify-between gap-4 px-5 py-4 text-start text-sm font-bold text-[#0B2A5B] transition-colors hover:text-[#0B2A5B] dark:text-white dark:hover:text-[#4DA3FF]"
                  >
                    <span>{isAr ? item.qAr : item.qEn}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#1677FF] transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {open && (
                    <div className="px-5 pb-5 text-sm leading-relaxed text-[#565D6A] dark:text-[#A9B1C0]">
                      {isAr ? item.aAr : item.aEn}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E5E2DA] bg-[#0B2A5B] py-10 text-white dark:border-[#242833]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-4 text-center sm:flex-row sm:px-6 sm:text-start">
          <div className="flex items-center gap-3">
            <BrandLogo size={36} />
            <div>
              <div className="text-sm font-extrabold">{isAr ? BRAND_CONFIG.nameAr : BRAND_CONFIG.nameEn}</div>
              <div className="text-xs text-white/65">
                {isAr ? BRAND_CONFIG.headlineAr : BRAND_CONFIG.headlineEn}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-semibold text-white/85" dir="ltr">
            <a href={directWaUrl} target="_blank" rel="noopener noreferrer" className="font-num hover:text-[#1FA855]">
              WhatsApp: {BRAND_CONFIG.whatsappDisplay}
            </a>
            <a href={`tel:${BRAND_CONFIG.phoneTel}`} className="font-num hover:text-[#4DA3FF]">
              Call: {BRAND_CONFIG.phoneDisplay}
            </a>
          </div>
        </div>
      </footer>

      <LaylaAssistant lang={lang} />

      {/* Clear Floating WhatsApp Action Button */}
      <a
        href={directWaUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={isAr ? 'تواصل عبر واتساب لتسجيل متجرك' : 'Contact via WhatsApp to register your store'}
        className="fixed bottom-5 end-5 z-50 inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#1FA855] text-white shadow-[0_10px_28px_rgba(31,168,85,0.45)] transition-transform duration-200 hover:scale-105 hover:bg-[#198E47] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:bottom-6 sm:end-6"
      >
        <WhatsAppIcon className="h-7 w-7" />
      </a>
    </div>
  );
}
