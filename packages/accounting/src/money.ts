/**
 * Integer-fils monetary arithmetic and formula-injection-safe spreadsheet utilities.
 * 1 AED = 100 fils. All computations in TypeScript occur in safe integer fils.
 */

export type Fils = number;

export class AccountingError extends Error {
  public readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'AccountingError';
    this.code = code;
  }
}

export function assertFils(value: number, label = 'amount'): Fils {
  if (!Number.isSafeInteger(value)) {
    throw new AccountingError('INVALID_FILS', `${label} must be a safe integer in fils; received ${value}`);
  }
  return value;
}

export function aedToFils(input: string | number): Fils {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) {
      throw new AccountingError('INVALID_AED', `AED number is not finite: ${input}`);
    }
    return aedToFils(input.toFixed(2));
  }

  const trimmed = input.trim();
  const match = /^([+-])?(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    throw new AccountingError('INVALID_AED_FORMAT', `Invalid AED decimal format: "${input}"`);
  }

  const sign = match[1] === '-' ? -1 : 1;
  const whole = Number.parseInt(match[2], 10);
  const fracRaw = match[3] ?? '';
  const frac = Number.parseInt(fracRaw.padEnd(2, '0'), 10);
  const fils = sign * (whole * 100 + frac);
  return assertFils(fils, 'aedToFils');
}

export function filsToAedString(fils: Fils): string {
  assertFils(fils);
  const sign = fils < 0 ? '-' : '';
  const abs = Math.abs(fils);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}

export function filsToAedNumber(fils: Fils): number {
  assertFils(fils);
  return fils / 100;
}

export function addFils(a: Fils, b: Fils): Fils {
  return assertFils(assertFils(a) + assertFils(b));
}

export function subFils(a: Fils, b: Fils): Fils {
  return assertFils(assertFils(a) - assertFils(b));
}

export function mulFilsByCount(unitFils: Fils, count: number): Fils {
  if (!Number.isSafeInteger(count)) {
    throw new AccountingError('INVALID_COUNT', `Count must be a safe integer: ${count}`);
  }
  return assertFils(assertFils(unitFils) * count);
}

export function sumFils(values: readonly Fils[]): Fils {
  let acc = 0;
  for (const v of values) {
    acc = addFils(acc, v);
  }
  return acc;
}

export function ceilDivFils(numeratorFils: Fils, denominatorFils: Fils): number {
  assertFils(numeratorFils);
  assertFils(denominatorFils);
  if (denominatorFils <= 0) {
    throw new AccountingError('ZERO_DIVISOR', 'Denominator must be positive');
  }
  if (numeratorFils <= 0) return 0;
  return Math.floor((numeratorFils + denominatorFils - 1) / denominatorFils);
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function formatAed(fils: Fils, lang: 'ar' | 'en', showDecimals = false): string {
  assertFils(fils);
  const absAed = Math.abs(fils) / 100;
  const dec = showDecimals || fils % 100 !== 0 ? 2 : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  }).format(absAed);
  const sign = fils < 0 ? '-' : '';
  return lang === 'ar' ? `${sign}${formatted} د.إ` : `${sign}AED ${formatted}`;
}

const FORMULA_PREFIX_RE = /^[\s\uFEFF\xA0]*[=+\-@\t\r]/;
const PLAIN_NUMBER_STRING_RE = /^[+-]?\d+(?:\.\d+)?$/;

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) for CSV and Excel string cells.
 * Numeric JS numbers are formatted cleanly; arbitrary strings beginning with =, +, -, @, TAB, CR
 * are prefixed with an apostrophe so Excel/LibreOffice/Sheets cannot execute them as formulas.
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  if (typeof value === 'boolean') {
    return value ? 'TRUE' : 'FALSE';
  }
  const str = String(value);
  if (PLAIN_NUMBER_STRING_RE.test(str)) {
    return str;
  }
  if (FORMULA_PREFIX_RE.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function escapeCsvField(value: unknown): string {
  const safe = sanitizeSpreadsheetCell(value);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function toSafeCsv(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const headLine = headers.map(escapeCsvField).join(',');
  const bodyLines = rows.map((r) => r.map(escapeCsvField).join(','));
  return '\uFEFF' + [headLine, ...bodyLines].join('\r\n') + '\r\n';
}
