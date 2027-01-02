/**
 * Single source of truth for brand identity, contact numbers, theme accents,
 * and default delivery zone definitions.
 * Change your company name, phone numbers, or WhatsApp message here and the
 * entire public site, dashboard, templates, and emails update automatically.
 */

export const BRAND_CONFIG = {
  nameAr: 'مكانك لخدمات التوصيل',
  nameEn: 'MAKANK Delivery Services',
  headlineAr: 'مكانك.. توصيلك بأمان',
  headlineEn: 'MAKANK.. Your Delivery, Safely',
  subheadlineAr: 'مكانك لخدمات التوصيل — شريك توصيل موثوق للمتاجر الإلكترونية في جميع إمارات الدولة السبع ودول مجلس التعاون. سجّل متجرك مع الأستاذ محمود صابر: التوصيل داخل الإمارات 25 درهم، والمناطق الغربية 45 درهم، وفلوس الدفع عند الاستلام توصلك ثاني يوم تحويلاً أو نقداً.',
  subheadlineEn: 'MAKANK Delivery Services — a trusted delivery partner for e-commerce stores across all seven UAE emirates and the GCC. Register with Mr. Mahmoud Saber: AED 25 within the UAE, AED 45 western regions, and your cash-on-delivery money reaches you the next day, by transfer or in cash.',
  workspaceSubAr: 'منظومة إدارة التجار والتوصيل',
  workspaceSubEn: 'Merchant & Delivery Workspace',
  referencePrefix: 'FDL',
  // Primary contact numbers (change once here)
  whatsappDisplay: '+971569271366',
  whatsappDigits: '971569271366',
  whatsappMessageAr: 'السلام عليكم، أريد تسجيل متجري',
  whatsappMessageEn: 'Hello, I would like to register my store',
  phoneDisplay: '+971568273767',
  phoneTel: '+971568273767',
  // Pricing copy when no custom zone rates are published from the dashboard
  pricingContactAr: 'داخل الإمارات 25 درهم — المناطق الغربية 45 درهم',
  pricingContactEn: 'AED 25 within the UAE — AED 45 western regions',
  // Domain-neutral placeholder email domain for UI examples
  exampleEmailDomain: 'example.ae',
  // Palette: MAKANK navy, brand blue, signal red, crisp white
  colors: {
    charcoal: '#0B2A5B',
    charcoalSurface: '#181B22',
    charcoalMuted: '#242934',
    white: '#FFFFFF',
    canvasLight: '#F7F7F5',
    gold: '#1677FF',
    goldLight: '#4DA3FF',
    goldDark: '#0B2A5B',
    whatsapp: '#1FA855',
    carRed: '#E31E24',
  },
} as const;

export function buildWhatsappUrl(message?: string): string {
  const text = (message ?? BRAND_CONFIG.whatsappMessageAr).trim();
  return `https://wa.me/${BRAND_CONFIG.whatsappDigits}?text=${encodeURIComponent(text)}`;
}

export interface DeliveryZoneDefinition {
  id: string;
  titleAr: string;
  titleEn: string;
  scheduleAr: string;
  scheduleEn: string;
  areasEn: string[];
  areasAr: string[];
  defaultRateAed?: number;
}

export interface DeliveryZoneRate extends DeliveryZoneDefinition {
  baseAed: number | null;
  vatPct: number;
  totalAed: number | null;
  customNoteAr?: string;
  customNoteEn?: string;
}

export const DEFAULT_DELIVERY_ZONES: readonly DeliveryZoneDefinition[] = [
  {
    id: 'main-cities',
    defaultRateAed: 25,
    titleAr: 'المدن الرئيسية ومدينة العين',
    titleEn: 'Main UAE Cities & Al Ain',
    scheduleAr: 'حسب التنسيق اليومي',
    scheduleEn: 'Daily by coordination',
    areasEn: ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Ras Al Khaimah', 'Fujairah', 'Al Ain'],
    areasAr: ['دبي', 'أبوظبي', 'الشارقة', 'عجمان', 'أم القيوين', 'رأس الخيمة', 'الفجيرة', 'العين'],
  },
  {
    id: 'east-mountain-central',
    defaultRateAed: 25,
    titleAr: 'المناطق الشرقية والجبلية والوسطى',
    titleEn: 'East Coast, Mountain & Central Zones',
    scheduleAr: 'حسب جدول الرحلات',
    scheduleEn: 'Per route schedule',
    areasEn: ['Hatta', 'Masfut', 'Al Dhaid', 'Al Madam', 'Maliha', 'Manama', 'Siji', 'Wadi Al Helou'],
    areasAr: ['حتا', 'مصفوت', 'الذيد', 'المدام', 'مليحة', 'المنامة', 'السيجي', 'وادي الحلو'],
  },
  {
    id: 'al-ain-line',
    defaultRateAed: 25,
    titleAr: 'خط العين والمناطق المجاورة',
    titleEn: 'Al-Ain Line & Surrounding Areas',
    scheduleAr: 'حسب جدول الرحلات',
    scheduleEn: 'Per route schedule',
    areasEn: ['Sweihan', 'Al-Khaznah', 'Al-Khatm', 'Al Wagan', 'Al-Qu\'a', 'Nahil'],
    areasAr: ['سويحان', 'الخزنة', 'الختم', 'الوقن', 'القوع', 'ناهل'],
  },
  {
    id: 'western-region',
    defaultRateAed: 45,
    titleAr: 'المناطق الغربية والنائية',
    titleEn: 'Western & Remote Areas',
    scheduleAr: 'حسب جدول الرحلات',
    scheduleEn: 'Per route schedule',
    areasEn: ['Ruwais', 'Mirfa', 'Ghayathi', 'Beda Zayed', 'Liwa', 'Asselei'],
    areasAr: ['الرويس', 'المرفأ', 'غياثي', 'بدع زايد', 'ليوة', 'السلع'],
  },
];

export function formatZoneRateDisplay(
  zone: Pick<DeliveryZoneRate, 'totalAed' | 'baseAed' | 'vatPct'>,
  lang: 'ar' | 'en',
): string {
  if (zone.totalAed == null || !Number.isFinite(zone.totalAed)) {
    return lang === 'ar' ? BRAND_CONFIG.pricingContactAr : BRAND_CONFIG.pricingContactEn;
  }
  const baseText = zone.baseAed != null ? ` (${zone.baseAed.toFixed(2)} + ${zone.vatPct}% VAT)` : '';
  return lang === 'ar'
    ? `${zone.totalAed.toFixed(2)} درهم${zone.baseAed != null ? ` (أساسي ${zone.baseAed.toFixed(2)} + ${zone.vatPct}% ضريبة)` : ''}`
    : `AED ${zone.totalAed.toFixed(2)}${baseText}`;
}
