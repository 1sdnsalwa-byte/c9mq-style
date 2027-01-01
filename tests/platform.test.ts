import { describe, expect, it } from 'vitest';
import {
  classifyContactType,
  extractUaeLocation,
  inferMerchantCategory,
  normalizeImportRecord,
  normalizeUaePhone,
  parseFreeformOrCsvContacts,
  renderOutreachTemplate,
  sanitizeSpreadsheetCell,
} from '../src/lib/merchant-utils';
import { BRAND_CONFIG, DEFAULT_DELIVERY_ZONES, formatZoneRateDisplay } from '../src/config/brand';
import {
  PRIVATE_DR0212_SHIPMENTS_OCT22,
  PRIVATE_RAW_CONTACTS,
} from '../src/server-data/private-seed-data';
import { OCTOBER_2026_HISTORICAL_RULE, verifyOctober2026 } from '../packages/accounting/src/index';

describe('Delivery Merchant Platform Tests', () => {
  it('normalizes UAE mobile, landline, and international numbers to E.164 cleanly', () => {
    expect(normalizeUaePhone('0501234567')).toMatchObject({ e164: '+971501234567', isUae: true, valid: true });
    expect(normalizeUaePhone('971 54-480 0844')).toMatchObject({ e164: '+971544800844', isUae: true, valid: true });
    expect(normalizeUaePhone('067473777')).toMatchObject({ e164: '+97167473777', isUae: true, valid: true });
    expect(normalizeUaePhone('251940465365')).toMatchObject({ e164: '+251940465365', isUae: false, valid: true });
    expect(normalizeUaePhone('abc')).toMatchObject({ valid: false, e164: null });
  });

  it('classifies business vs personal/review contacts and infers categories as estimated', () => {
    expect(classifyContactType('Chic Boutiqe', '+971501651856')).toBe('business');
    expect(classifyContactType('مندوب التجار', '+971501112222')).toBe('personal');
    expect(inferMerchantCategory('Al Noor Perfumes')).toEqual({ category: 'Perfumes & Oud', confidence: 'estimated' });
    expect(inferMerchantCategory('حور ستور')).toEqual({ category: 'General / E-Commerce', confidence: 'unknown' });
  });

  it('extracts verified UAE coordinates from known Dubai/UAE zones without fabricating unknown ones', () => {
    expect(extractUaeLocation('البرشا دبي')).toMatchObject({ emirate: 'Dubai', neighborhood: 'Al Barsha', verified: true });
    expect(extractUaeLocation('Sharjah')).toMatchObject({ emirate: 'Sharjah', verified: true });
    expect(extractUaeLocation('Unknown Store XYZ')).toBeNull();
  });

  it('parses CSV, bulk pasted text, and VCF contacts with validation', () => {
    const csvRows = parseFreeformOrCsvContacts('name,phone,emirate\nOud House,0509998887,Dubai\nAbaya Gallery,0551112223,Sharjah');
    expect(csvRows).toHaveLength(2);
    const norm = normalizeImportRecord(csvRows[0], 1);
    expect(norm.phoneE164).toBe('+971509998887');
    expect(norm.emirate).toBe('Dubai');

    const vcfRows = parseFreeformOrCsvContacts('BEGIN:VCARD\nFN:Rose Flowers\nTEL:+971521234567\nEND:VCARD');
    expect(vcfRows).toHaveLength(1);
    expect(vcfRows[0].name).toBe('Rose Flowers');
  });

  it('prevents spreadsheet formula injection (CWE-1236) on exports', () => {
    expect(sanitizeSpreadsheetCell('=CMD|calc')).toBe("'=CMD|calc");
    expect(sanitizeSpreadsheetCell('+971501234567')).toBe("'+971501234567");
    expect(sanitizeSpreadsheetCell('Normal Store')).toBe('Normal Store');
  });

  it('renders bilingual outreach templates personalized with centralized brand config and contact-us pricing', () => {
    const ar = renderOutreachTemplate({ tone: 'short_whatsapp', language: 'ar', merchantName: 'متجر العطور', city: 'دبي' });
    expect(ar.body).toContain('متجر العطور');
    expect(ar.body).toContain(BRAND_CONFIG.nameAr);
    expect(ar.body).toContain(BRAND_CONFIG.whatsappDisplay);
    expect(ar.body).toContain(BRAND_CONFIG.pricingContactAr);
    expect(ar.body).not.toContain('26.25');
    expect(ar.body).not.toContain('31.50');

    const bi = renderOutreachTemplate({ tone: 'partnership_proposal', language: 'bi', merchantName: 'Oud Royal', city: 'Dubai' });
    expect(bi.body).toContain('Oud Royal');
    expect(bi.body).toContain(BRAND_CONFIG.nameEn);
    expect(bi.body).toContain(BRAND_CONFIG.nameAr);
    expect(bi.body).toContain(BRAND_CONFIG.pricingContactEn);
  });

  it('centralizes brand identity, contact numbers, and default zone pricing display', () => {
    expect(BRAND_CONFIG.nameAr).toBe('توصيل سريع');
    expect(BRAND_CONFIG.headlineAr).toBe('توصيل سريع لكل الإمارات');
    expect(BRAND_CONFIG.whatsappDisplay).toBe('+971569271366');
    expect(BRAND_CONFIG.phoneDisplay).toBe('+971568273767');
    expect(PRIVATE_RAW_CONTACTS.length).toBe(107);
    expect(PRIVATE_DR0212_SHIPMENTS_OCT22.length).toBe(33);
    expect(DEFAULT_DELIVERY_ZONES.length).toBeGreaterThanOrEqual(4);
    expect(formatZoneRateDisplay({ baseAed: null, vatPct: 5, totalAed: null }, 'ar')).toBe('السعر حسب المنطقة، تواصل معنا');
    expect(formatZoneRateDisplay({ baseAed: 20, vatPct: 5, totalAed: 21 }, 'en')).toContain('AED 21.00');
  });

  it('preserves October 2026 historical baseline regression (AED 1,890.00 net, 27/27 invariants)', () => {
    const verification = verifyOctober2026(OCTOBER_2026_HISTORICAL_RULE);
    expect(verification.allPassed).toBe(true);
    expect(verification.summary.netProfitFils).toBe(189000);
  });
});
