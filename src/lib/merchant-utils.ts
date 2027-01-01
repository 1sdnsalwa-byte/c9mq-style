// Pure utilities for Merchant Intelligence & Delivery Management.
// Node 22 native ESM compatible (no browser-only globals, strict TypeScript).
import { BRAND_CONFIG } from '../config/brand.ts';

export type PipelineStage =
  | 'newly_discovered'
  | 'research_pending'
  | 'contact_not_attempted'
  | 'initial_outreach_sent'
  | 'interested'
  | 'follow_up_required'
  | 'meeting_negotiation'
  | 'registration_in_progress'
  | 'registered_partner'
  | 'active_merchant'
  | 'inactive_merchant'
  | 'lost_opportunity';

export interface PipelineStageMeta {
  code: PipelineStage;
  labelAr: string;
  labelEn: string;
  order: number;
  color: string;
}

export const PIPELINE_STAGES: readonly PipelineStageMeta[] = [
  { code: 'newly_discovered', labelAr: 'مكتشف حديثاً', labelEn: 'Newly discovered', order: 1, color: '#64748B' },
  { code: 'research_pending', labelAr: 'قيد البحث والتحقق', labelEn: 'Research pending', order: 2, color: '#475569' },
  { code: 'contact_not_attempted', labelAr: 'لم يُتواصل بعد', labelEn: 'Contact not attempted', order: 3, color: '#0284C7' },
  { code: 'initial_outreach_sent', labelAr: 'تم إرسال أول تواصل', labelEn: 'Initial outreach sent', order: 4, color: '#2563EB' },
  { code: 'interested', labelAr: 'مهتم', labelEn: 'Interested', order: 5, color: '#7C3AED' },
  { code: 'follow_up_required', labelAr: 'يحتاج متابعة', labelEn: 'Follow-up required', order: 6, color: '#D97706' },
  { code: 'meeting_negotiation', labelAr: 'اجتماع / تفاوض', labelEn: 'Meeting / negotiation', order: 7, color: '#EA580C' },
  { code: 'registration_in_progress', labelAr: 'قيد التسجيل', labelEn: 'Registration in progress', order: 8, color: '#C8A24A' },
  { code: 'registered_partner', labelAr: 'مسجل ومعتمد', labelEn: 'Registered partner', order: 9, color: '#0D9488' },
  { code: 'active_merchant', labelAr: 'تاجر نشط', labelEn: 'Active merchant', order: 10, color: '#16A34A' },
  { code: 'inactive_merchant', labelAr: 'غير نشط', labelEn: 'Inactive merchant', order: 11, color: '#9CA3AF' },
  { code: 'lost_opportunity', labelAr: 'فرصة ضائعة', labelEn: 'Lost opportunity', order: 12, color: '#B91C1C' },
];

export type OnboardingStage =
  | 'lead'
  | 'interested'
  | 'docs_requested'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'activated';

export const ONBOARDING_STAGES: ReadonlyArray<{ code: OnboardingStage; labelAr: string; labelEn: string }> = [
  { code: 'lead', labelAr: 'عميل محتمل', labelEn: 'Lead' },
  { code: 'interested', labelAr: 'مهتم', labelEn: 'Interested' },
  { code: 'docs_requested', labelAr: 'تم طلب المستندات', labelEn: 'Documents Requested' },
  { code: 'submitted', labelAr: 'تم الإرسال', labelEn: 'Submitted' },
  { code: 'under_review', labelAr: 'قيد المراجعة', labelEn: 'Under Review' },
  { code: 'approved', labelAr: 'تمت الموافقة', labelEn: 'Approved' },
  { code: 'activated', labelAr: 'مفعّل ونشط', labelEn: 'Activated' },
];

export interface OnboardingChecklistItem {
  key: string;
  labelAr: string;
  labelEn: string;
  done: boolean;
}

export function defaultOnboardingChecklist(): OnboardingChecklistItem[] {
  return [
    { key: 'trade_license', labelAr: 'نسخة الرخصة التجارية', labelEn: 'Trade license copy', done: false },
    { key: 'emirates_id', labelAr: 'الهوية الإماراتية للمفوض', labelEn: 'Owner Emirates ID', done: false },
    { key: 'pickup_address', labelAr: 'تأكيد عنوان الاستلام والموقع', labelEn: 'Pickup address & GPS pin confirmed', done: false },
    { key: 'bank_iban', labelAr: 'بيانات الحساب البنكي لتحويل COD', labelEn: 'Bank IBAN for COD settlement', done: false },
    { key: 'pricing_agreement', labelAr: 'الموافقة على التسعيرة المعتمدة للمناطق', labelEn: 'Approved zone rate agreement', done: false },
    { key: 'portal_account', labelAr: 'إنشاء حساب التاجر في النظام', labelEn: 'Merchant portal account created', done: false },
    { key: 'first_pickup', labelAr: 'جدولة أول شحنة تجريبية', labelEn: 'First trial pickup scheduled', done: false },
  ];
}

export interface NormalizedPhoneResult {
  raw: string;
  e164: string | null;
  waDigits: string | null;
  isUae: boolean;
  valid: boolean;
  reason?: string;
}

export function normalizeUaePhone(rawInput: string | null | undefined): NormalizedPhoneResult {
  const raw = String(rawInput ?? '').trim();
  if (!raw) {
    return { raw: '', e164: null, waDigits: null, isUae: false, valid: false, reason: 'Empty phone number' };
  }

  let digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('00')) {
    digits = '+' + digits.slice(2);
  }
  const pure = digits.replace(/\D/g, '');

  if (pure.length < 7 || pure.length > 15) {
    return { raw, e164: null, waDigits: null, isUae: false, valid: false, reason: 'Invalid digit length' };
  }

  // UAE mobile formats: 05XXXXXXXX, 5XXXXXXXX, 9715XXXXXXXX, +9715XXXXXXXX
  if (/^05\d{8}$/.test(pure)) {
    const wa = '971' + pure.slice(1);
    return { raw, e164: '+' + wa, waDigits: wa, isUae: true, valid: true };
  }
  if (/^5\d{8}$/.test(pure)) {
    const wa = '971' + pure;
    return { raw, e164: '+' + wa, waDigits: wa, isUae: true, valid: true };
  }
  if (/^9715\d{8}$/.test(pure)) {
    return { raw, e164: '+' + pure, waDigits: pure, isUae: true, valid: true };
  }
  // UAE landline formats: 02/03/04/06/07/09 + 7 digits
  if (/^0[234679]\d{7}$/.test(pure)) {
    const wa = '971' + pure.slice(1);
    return { raw, e164: '+' + wa, waDigits: wa, isUae: true, valid: true };
  }
  if (/^971[234679]\d{7}$/.test(pure)) {
    return { raw, e164: '+' + pure, waDigits: pure, isUae: true, valid: true };
  }
  // International numbers (e.g. +251 Ethiopia, +7 Russia, +966 Saudi, +20 Egypt)
  if (digits.startsWith('+') || pure.length >= 10) {
    return { raw, e164: '+' + pure, waDigits: pure, isUae: pure.startsWith('971'), valid: true };
  }

  return { raw, e164: null, waDigits: null, isUae: false, valid: false, reason: 'Unrecognized phone format' };
}

export function classifyContactType(name: string, phoneE164: string | null): 'business' | 'personal' | 'unknown' {
  const n = name.toLowerCase();
  const nonMerchantHints = [
    'مندوب',
    'سائق',
    'دريفر',
    'وساطه',
    'وساطة',
    'بروكر',
    'broker',
    'driver',
    'staff',
    'office',
    'استعلامات',
  ];
  if (nonMerchantHints.some((h) => n.includes(h))) return 'personal';

  const businessHints = [
    'store', 'shop', 'boutique', 'boutiqe', 'perfume', 'oud', 'abaya', 'fashion', 'wear',
    'collection', 'cosmetic', 'beauty', 'flower', 'gift', 'chocolate', 'sweet', 'bakery',
    'cafe', 'coffee', 'trading', 'supplies', 'electronics', 'mobile', 'tech', 'design',
    'auction', 'marketing', 'worldwide', 'express', 'delivery', 'llc', 'fze', 'fzco',
    'متجر', 'ستور', 'بوتيك', 'عطور', 'عود', 'عباية', 'عبايات', 'أزياء', 'ازياء', 'هدايا',
    'زهور', 'ورد', 'شوكولاتة', 'كيك', 'حلويات', 'تجارة', 'تجهيزات', 'شركة', 'مؤسسة',
    'ديكور', 'مفروشات', 'ساعات', 'مجوهرات', 'ذهب', 'بصريات', 'صيدلية', 'عسل', 'تمور',
    'أطفال', 'اطفال', 'ألعاب', 'مستحضرات', 'تجميل', 'مكياج', 'مكتبة', 'إكسسوارات',
  ];
  if (businessHints.some((h) => n.includes(h))) return 'business';
  if (phoneE164 && phoneE164.startsWith('+9715')) return 'business';
  return 'unknown';
}

export function inferMerchantCategory(name: string): { category: string; confidence: 'estimated' | 'unknown' } {
  const n = name.toLowerCase();
  const rules: Array<[string[], string]> = [
    [['عطور', 'عود', 'بخور', 'مسك', 'perfume', 'oud', 'fragrance', 'scent', 'aroma', 'parfum'], 'Perfumes & Oud'],
    [['عباية', 'عبايات', 'شيلة', 'abaya', 'kaftan', 'jalabiya', 'thobe', 'كندورة'], 'Abayas & Modest Fashion'],
    [['بوتيك', 'boutique', 'boutiqe', 'fashion', 'wear', 'cloth', 'apparel', 'collection', 'أزياء', 'ازياء', 'ملابس', 'فاشن', 'snow wear', 'design', 'تايلور'], 'Fashion & Boutiques'],
    [['تجميل', 'مكياج', 'كوزمتك', 'بشرة', 'cosmetic', 'beauty', 'skin', 'hair', 'glow', 'salon', 'spa', 'care'], 'Beauty & Cosmetics'],
    [['هدايا', 'ورد', 'زهور', 'flower', 'floral', 'gift', 'bouquet', 'balloon'], 'Gifts & Flowers'],
    [['شوكولاتة', 'حلويات', 'كيك', 'مخبز', 'بسكويت', 'تمر', 'تمور', 'عسل', 'قهوة', 'chocolate', 'sweet', 'bakery', 'cake', 'honey', 'date', 'coffee', 'cafe', 'food', 'roast', 'organic'], 'Food, Sweets & Coffee'],
    [['ذهب', 'مجوهرات', 'ساعات', 'فضة', 'اكسسوار', 'إكسسوار', 'jewel', 'gold', 'watch', 'silver', 'accessor'], 'Jewelry & Watches'],
    [['موبايل', 'هاتف', 'الكترون', 'إلكترون', 'تقنية', 'كاميرا', 'tech', 'electro', 'phone', 'gadget', 'smart', 'mobile', 'computer'], 'Electronics & Gadgets'],
    [['أطفال', 'اطفال', 'بيبي', 'طفل', 'العاب', 'ألعاب', 'baby', 'kids', 'toy', 'maternity'], 'Baby & Kids'],
    [['ديكور', 'أثاث', 'اثاث', 'منزل', 'مفروشات', 'مطبخ', 'home', 'decor', 'furnit', 'kitchen', 'candle', 'ceramic'], 'Home & Decor'],
    [['تسويق', 'marketing', 'media', 'auction', 'مزاد', 'وساطة', 'وساطه', 'worldwide', 'supplies', 'trading'], 'Trading, Supplies & B2B'],
    [['حيوان', 'قطط', 'كلاب', 'pet', 'vet'], 'Pet Supplies'],
    [['رياضة', 'فيتنس', 'sport', 'fit', 'gym', 'supplement', 'health', 'صيدل', 'pharma', 'طبي'], 'Health, Fitness & Wellness'],
  ];
  for (const [keywords, category] of rules) {
    if (keywords.some((k) => n.includes(k))) {
      return { category, confidence: 'estimated' };
    }
  }
  return { category: 'General / E-Commerce', confidence: 'unknown' };
}

export interface GeoCoordinates {
  emirate: string;
  city: string;
  neighborhood?: string;
  lat: number;
  lng: number;
  verified: boolean;
}

const KNOWN_UAE_LOCATIONS: ReadonlyArray<{ match: string[]; geo: GeoCoordinates }> = [
  { match: ['البرشا', 'al barsha', 'barsha'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Al Barsha', lat: 25.1112, lng: 55.2007, verified: true } },
  { match: ['ارجان', 'أرجان', 'arjan'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Arjan', lat: 25.0604, lng: 55.2427, verified: true } },
  { match: ['القوز', 'الفوز', 'al quoz', 'quoz'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Al Quoz', lat: 25.1489, lng: 55.2367, verified: true } },
  { match: ['الميدان', 'meydan'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Meydan', lat: 25.1566, lng: 55.3005, verified: true } },
  { match: ['بيزنس باي', 'business bay', 'الخليج التجاري'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Business Bay', lat: 25.1865, lng: 55.2744, verified: true } },
  { match: ['داون تاون', 'برج خليفة', 'downtown', 'burj khalifa'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Downtown Dubai', lat: 25.1972, lng: 55.2744, verified: true } },
  { match: ['دبي هيلز', 'dubai hills'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Dubai Hills', lat: 25.1021, lng: 55.2454, verified: true } },
  { match: ['دبي مارينا', 'مارينا', 'dubai marina', 'marina'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Dubai Marina', lat: 25.0805, lng: 55.1403, verified: true } },
  { match: ['جبل علي', 'jebel ali'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Jebel Ali', lat: 24.9857, lng: 55.0273, verified: true } },
  { match: ['الورقا', 'al warqa', 'warqa'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Al Warqa', lat: 25.1856, lng: 55.4105, verified: true } },
  { match: ['جرينز', 'greens'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'The Greens', lat: 25.0937, lng: 55.1715, verified: true } },
  { match: ['جميرا', 'jumeirah', 'جميرا بارك'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Jumeirah', lat: 25.1950, lng: 55.2400, verified: true } },
  { match: ['سبرنجس', 'springs'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'The Springs', lat: 25.0596, lng: 55.1667, verified: true } },
  { match: ['ند الشبا', 'ندالشبا', 'nad al sheba'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Nad Al Sheba', lat: 25.1583, lng: 55.3712, verified: true } },
  { match: ['مردف', 'mirdif'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Mirdif', lat: 25.2211, lng: 55.4167, verified: true } },
  { match: ['ديرة', 'deira'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Deira', lat: 25.2715, lng: 55.3204, verified: true } },
  { match: ['بر دبي', 'bur dubai'], geo: { emirate: 'Dubai', city: 'Dubai', neighborhood: 'Bur Dubai', lat: 25.2528, lng: 55.2974, verified: true } },
  { match: ['حتا', 'hatta'], geo: { emirate: 'Dubai', city: 'Hatta', lat: 24.7995, lng: 56.1149, verified: true } },
  { match: ['الشارقة', 'شارقة', 'sharjah', 'shj'], geo: { emirate: 'Sharjah', city: 'Sharjah', lat: 25.3463, lng: 55.4209, verified: true } },
  { match: ['الذيد', 'dhaid'], geo: { emirate: 'Sharjah', city: 'Al Dhaid', lat: 25.2881, lng: 55.8816, verified: true } },
  { match: ['خورفكان', 'khorfakkan'], geo: { emirate: 'Sharjah', city: 'Khorfakkan', lat: 25.3313, lng: 56.3420, verified: true } },
  { match: ['المدام', 'al madam'], geo: { emirate: 'Sharjah', city: 'Al Madam', lat: 24.9565, lng: 55.7681, verified: true } },
  { match: ['عجمان', 'ajman'], geo: { emirate: 'Ajman', city: 'Ajman', lat: 25.4052, lng: 55.5136, verified: true } },
  { match: ['مصفوت', 'masfut'], geo: { emirate: 'Ajman', city: 'Masfut', lat: 24.8350, lng: 56.0850, verified: true } },
  { match: ['أبوظبي', 'ابوظبي', 'abu dhabi', 'abudhabi'], geo: { emirate: 'Abu Dhabi', city: 'Abu Dhabi', lat: 24.4539, lng: 54.3773, verified: true } },
  { match: ['العين', 'al ain'], geo: { emirate: 'Abu Dhabi', city: 'Al Ain', lat: 24.2075, lng: 55.7447, verified: true } },
  { match: ['رأس الخيمة', 'راس الخيمة', 'ras al khaimah', 'rak'], geo: { emirate: 'Ras Al Khaimah', city: 'Ras Al Khaimah', lat: 25.7895, lng: 55.9432, verified: true } },
  { match: ['الفجيرة', 'فجيرة', 'fujairah'], geo: { emirate: 'Fujairah', city: 'Fujairah', lat: 25.1288, lng: 56.3265, verified: true } },
  { match: ['أم القيوين', 'ام القيوين', 'umm al quwain', 'uaq'], geo: { emirate: 'Umm Al Quwain', city: 'Umm Al Quwain', lat: 25.5647, lng: 55.5552, verified: true } },
  { match: ['دبي', 'dubai', 'dxb'], geo: { emirate: 'Dubai', city: 'Dubai', lat: 25.2048, lng: 55.2708, verified: true } },
];

export function extractUaeLocation(text: string): GeoCoordinates | null {
  const lower = text.toLowerCase();
  for (const item of KNOWN_UAE_LOCATIONS) {
    if (item.match.some((m) => lower.includes(m))) {
      return item.geo;
    }
  }
  return null;
}

export function normalizeNameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function sanitizeSpreadsheetCell(value: unknown): string {
  const s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

export interface ParsedContactRow {
  rowIndex: number;
  name: string;
  phoneRaw: string;
  phoneE164: string | null;
  phoneType: 'business' | 'personal' | 'unknown';
  email: string;
  category: string;
  emirate: string;
  city: string;
  notes: string;
  raw: Record<string, string>;
  error?: string;
}

export function parseVcfText(vcfText: string): Array<Record<string, string>> {
  const blocks = vcfText.split(/BEGIN:VCARD/i).slice(1);
  const rows: Array<Record<string, string>> = [];
  for (const block of blocks) {
    const fnMatch = block.match(/(?:^|\r?\n)FN[^:]*:([^\r\n]+)/i);
    const nMatch = block.match(/(?:^|\r?\n)N[^:]*:([^\r\n]+)/i);
    const telMatch = block.match(/(?:^|\r?\n)TEL[^:]*:([^\r\n]+)/i);
    const emailMatch = block.match(/(?:^|\r?\n)EMAIL[^:]*:([^\r\n]+)/i);
    const noteMatch = block.match(/(?:^|\r?\n)NOTE[^:]*:([^\r\n]+)/i);
    const name = (fnMatch?.[1] ?? nMatch?.[1]?.replace(/;/g, ' ') ?? '').trim();
    const phone = (telMatch?.[1] ?? '').trim();
    if (!name && !phone) continue;
    rows.push({
      name: name || phone,
      phone,
      email: (emailMatch?.[1] ?? '').trim(),
      notes: (noteMatch?.[1] ?? '').trim(),
    });
  }
  return rows;
}

export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',' || ch === ';') {
        result.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
  }
  result.push(cur.trim());
  return result;
}

export function parseFreeformOrCsvContacts(text: string): Array<Record<string, string>> {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (/BEGIN:VCARD/i.test(trimmed)) return parseVcfText(trimmed);

  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return [];

  const firstCols = parseCsvLine(lines[0]).map((c) => c.toLowerCase());
  const looksLikeHeader = firstCols.some((c) =>
    ['name', 'merchant', 'business', 'phone', 'mobile', 'tel', 'الاسم', 'الهاتف', 'رقم', 'المتجر'].some((h) => c.includes(h)),
  );

  if (looksLikeHeader && lines.length > 1) {
    return lines.slice(1).map((line) => {
      const cols = parseCsvLine(line);
      const row: Record<string, string> = {};
      firstCols.forEach((h, idx) => {
        row[h] = cols[idx] ?? '';
      });
      return row;
    });
  }

  // Tab/comma/pipe paste without header: e.g. "Store Name, 0501234567" or "Store Name\t+971501234567"
  return lines.map((line): Record<string, string> => {
    const parts = line.split(/[\t,|;]+/).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      return { name: parts[0], phone: parts[1], category: parts[2] ?? '', emirate: parts[3] ?? '' };
    }
    const phoneInLine = line.match(/(\+?\d[\d\s-]{7,15}\d)/);
    if (phoneInLine) {
      const name = line.replace(phoneInLine[0], '').trim() || phoneInLine[0].trim();
      return { name, phone: phoneInLine[0].trim() };
    }
    return { name: line, phone: '' };
  });
}

export function normalizeImportRecord(raw: Record<string, string>, rowIndex: number): ParsedContactRow {
  const pick = (...keys: string[]) => {
    for (const [k, v] of Object.entries(raw)) {
      const lk = k.toLowerCase();
      if (keys.some((key) => lk.includes(key)) && String(v ?? '').trim()) {
        return String(v).trim();
      }
    }
    return '';
  };

  const name = pick('merchant', 'business', 'store', 'name', 'الاسم', 'المتجر', 'التاجر');
  const phoneRaw = pick('phone', 'mobile', 'tel', 'whatsapp', 'رقم', 'هاتف', 'جوال', 'موبايل');
  const email = pick('email', 'mail', 'بريد');
  const explicitCategory = pick('category', 'sector', 'نشاط', 'تصنيف');
  const explicitEmirate = pick('emirate', 'city', 'area', 'location', 'إمارة', 'امارة', 'مدينة', 'منطقة');
  const notes = pick('note', 'comment', 'ملاحظة', 'ملاحظات');

  const normPhone = normalizeUaePhone(phoneRaw);
  const inferredGeo = extractUaeLocation(`${name} ${explicitEmirate} ${notes}`);
  const inferredCat = inferMerchantCategory(name);
  const phoneType = classifyContactType(name, normPhone.e164);

  let error: string | undefined;
  if (!name) error = 'Missing merchant name';
  else if (phoneRaw && !normPhone.valid) error = `Invalid phone: ${normPhone.reason ?? phoneRaw}`;

  return {
    rowIndex,
    name: name || 'Unnamed Contact',
    phoneRaw,
    phoneE164: normPhone.e164,
    phoneType,
    email,
    category: explicitCategory || inferredCat.category,
    emirate: inferredGeo?.emirate ?? (explicitEmirate || 'Unknown'),
    city: inferredGeo?.city ?? explicitEmirate,
    notes,
    raw,
    error,
  };
}

export type OutreachTone =
  | 'premium_corporate'
  | 'professional_b2b'
  | 'friendly_intro'
  | 'short_whatsapp'
  | 'partnership_proposal'
  | 'follow_up'
  | 'onboarding_invite';

export const OUTREACH_TONES: ReadonlyArray<{ code: OutreachTone; labelAr: string; labelEn: string }> = [
  { code: 'short_whatsapp', labelAr: 'واتساب مختصر', labelEn: 'Short WhatsApp' },
  { code: 'professional_b2b', labelAr: 'مهني للأعمال (B2B)', labelEn: 'Professional B2B' },
  { code: 'premium_corporate', labelAr: 'مؤسسي راقٍ', labelEn: 'Premium Corporate' },
  { code: 'friendly_intro', labelAr: 'تعارف ودي', labelEn: 'Friendly Intro' },
  { code: 'partnership_proposal', labelAr: 'عرض شراكة', labelEn: 'Partnership Proposal' },
  { code: 'follow_up', labelAr: 'متابعة لطيفة', labelEn: 'Follow-Up' },
  { code: 'onboarding_invite', labelAr: 'دعوة للتسجيل والتفعيل', labelEn: 'Onboarding Invite' },
];

export function renderOutreachTemplate(params: {
  tone: OutreachTone;
  language: 'ar' | 'en' | 'bi';
  merchantName: string;
  city?: string | null;
  category?: string | null;
  customIntro?: string;
}): { subject: string; body: string } {
  const name = params.merchantName.trim() || (params.language === 'en' ? 'Partner' : 'شريكنا العزيز');
  const loc = params.city && params.city !== 'Unknown' ? params.city : params.language === 'en' ? 'the UAE' : 'الإمارات';
  const contact = `${BRAND_CONFIG.whatsappDisplay} / ${BRAND_CONFIG.phoneDisplay}`;
  const brandAr = BRAND_CONFIG.nameAr;
  const brandEn = BRAND_CONFIG.nameEn;
  const pricingAr = BRAND_CONFIG.pricingContactAr;
  const pricingEn = BRAND_CONFIG.pricingContactEn;

  const arTemplates: Record<OutreachTone, { subject: string; body: string }> = {
    short_whatsapp: {
      subject: `شراكة توصيل مع ${brandAr} - ${name}`,
      body: `السلام عليكم فريق ${name}،\nمعكم فريق تطوير الأعمال في *${brandAr}*.\nنوفر خدمة توصيل لكل الإمارات مع إمكانية تحصيل الدفع عند الاستلام (COD).\n${pricingAr}. للتواصل: ${contact}\n(إذا لم ترغب باستلام رسائل، يرجى إبلاغنا وسنوقف التواصل فوراً.)`,
    },
    professional_b2b: {
      subject: `عرض خدمات التوصيل اللوجستي لمتجر ${name}`,
      body: `تحية طيبة فريق ${name}،\nنتواصل معكم من *${brandAr}* لتقديم حلول توصيل منظمة لعملائكم في ${loc} وكافة إمارات الدولة السبع.\n• ${pricingAr}\n• تغطية للإمارات السبع حسب الجدول المعتمد\n• متابعة للشحنات وتسوية دقيقة للـ COD\nيسرنا تنسيق مكالمة سريعة أو مشاركتكم التفاصيل المناسبة لنشاطكم.\n${contact}`,
    },
    premium_corporate: {
      subject: `شراكة لوجستية | ${brandAr} × ${name}`,
      body: `السادة إدارة ${name} المحترمين،\nيسر *${brandAr}* أن يعرض عليكم خدمات التوصيل المصممة للمتاجر الإلكترونية والأنشطة التجارية في دولة الإمارات.\nنركز على وضوح التنسيق وحماية الشحنات ومتابعة التحصيل بدقة.\n${pricingAr}. لترتيب تواصل تعريفي مع فريقنا: ${contact}`,
    },
    friendly_intro: {
      subject: `تحية من ${brandAr}`,
      body: `أهلاً بكم ${name}!\nأعجبنا بنشاطكم ويسعدنا دعمكم بخدمة توصيل لعملائكم في ${loc} وباقي الإمارات (${pricingAr}).\nهل يناسبكم إرسال تفاصيل التسجيل السريع؟\n${contact}`,
    },
    partnership_proposal: {
      subject: `مقترح شراكة توصيل مع ${name}`,
      body: `مرحباً فريق ${name}،\nنطرح عليكم فرصة شراكة توصيل مع *${brandAr}* تشمل:\n1) تنسيق استلام من موقعكم\n2) ${pricingAr}\n3) متابعة واضحة للطلبات\n4) ترتيب تسوية الدفع عند الاستلام (COD)\nيسعدنا مناقشة البدء معكم. للتواصل: ${contact}`,
    },
    follow_up: {
      subject: `متابعة عرض ${brandAr} - ${name}`,
      body: `السلام عليكم ${name}،\nنتابع معكم رسالتنا السابقة بخصوص خدمات التوصيل عبر *${brandAr}*.\nهل لديكم أي استفسار حول مناطق التغطية أو آلية العمل أو التسجيل؟\nنحن جاهزون لخدمتكم: ${contact}`,
    },
    onboarding_invite: {
      subject: `دعوة استكمال التسجيل لدى ${brandAr}`,
      body: `مرحباً فريق ${name}،\nيسعدنا الترحيب بكم في شبكة تجار *${brandAr}*!\nلاستكمال تفعيل حسابكم وجدولة أول استلام، يرجى تزويدنا بالتالي:\n- نسخة الرخصة التجارية\n- عنوان الاستلام ورقم التواصل\n- بيانات الحساب البنكي لتحويل مبالغ الـ COD\nللمساعدة الفورية: ${contact}`,
    },
  };

  const enTemplates: Record<OutreachTone, { subject: string; body: string }> = {
    short_whatsapp: {
      subject: `Delivery Partnership with ${brandEn} — ${name}`,
      body: `Hello ${name} team,\nThis is the business development team at *${brandEn}*.\nWe provide delivery coverage across all 7 UAE emirates with Cash on Delivery (COD) coordination.\n${pricingEn}. Contact: ${contact}\n(Reply STOP anytime to opt out.)`,
    },
    professional_b2b: {
      subject: `UAE Delivery & COD Solutions for ${name}`,
      body: `Dear ${name} team,\nWe would like to introduce *${brandEn}* as your delivery partner across ${loc} and all 7 Emirates.\n• ${pricingEn}\n• Coverage across all seven emirates by route schedule\n• Clear shipment coordination & COD reconciliation\nLet us know a convenient time to share onboarding details.\n${contact}`,
    },
    premium_corporate: {
      subject: `Logistics Partnership | ${brandEn} × ${name}`,
      body: `Dear ${name} Leadership,\n*${brandEn}* provides structured last-mile delivery services tailored for UAE e-commerce stores and commercial businesses.\n${pricingEn}. To arrange an introduction with our team: ${contact}`,
    },
    friendly_intro: {
      subject: `Quick hello from ${brandEn}`,
      body: `Hi ${name}!\nWe would love to support your deliveries across ${loc} and the UAE (${pricingEn}).\nCan I send over our quick onboarding details?\n${contact}`,
    },
    partnership_proposal: {
      subject: `Delivery Partnership Proposal — ${name}`,
      body: `Hello ${name} team,\nHere is our proposed ${brandEn} partnership outline:\n1) Coordinated pickup from your location\n2) ${pricingEn}\n3) Clear order follow-up\n4) COD settlement coordination\nHappy to discuss starting this week. ${contact}`,
    },
    follow_up: {
      subject: `Following up — ${brandEn} for ${name}`,
      body: `Hello ${name} team,\nJust following up on our earlier note about partnering with *${brandEn}* for your UAE deliveries.\nDo you have any questions about coverage, pricing, or onboarding?\nReach us anytime: ${contact}`,
    },
    onboarding_invite: {
      subject: `Complete Your ${brandEn} Merchant Registration`,
      body: `Welcome to *${brandEn}*, ${name}!\nTo activate your merchant account and schedule your first pickup, please share:\n- Trade license copy\n- Pickup address & contact person\n- Bank IBAN for COD settlement\nSupport line: ${contact}`,
    },
  };

  if (params.language === 'ar') return arTemplates[params.tone];
  if (params.language === 'en') return enTemplates[params.tone];
  return {
    subject: `${arTemplates[params.tone].subject} | ${enTemplates[params.tone].subject}`,
    body: `${arTemplates[params.tone].body}\n\n---\n\n${enTemplates[params.tone].body}`,
  };
}
