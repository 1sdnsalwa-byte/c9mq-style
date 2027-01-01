import type { Lang } from '../i18n';

const CSRF_COOKIE_NAME = 'itejahat_csrf';

export type ErrorSource = 'api' | 'gateway';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly requestId?: string;
  public readonly source: ErrorSource;
  public readonly messageEn: string;
  public readonly messageAr: string;

  constructor(params: {
    status: number;
    code?: string;
    requestId?: string;
    source: ErrorSource;
    messageEn: string;
    messageAr: string;
    lang?: Lang;
  }) {
    const activeMsg = (params.lang ?? 'ar') === 'ar' ? params.messageAr : params.messageEn;
    const withReqId = params.requestId ? `${activeMsg} [${params.requestId}]` : activeMsg;
    super(withReqId);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId;
    this.source = params.source;
    this.messageEn = params.messageEn;
    this.messageAr = params.messageAr;
  }
}

export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function mapStatusFallback(
  status: number,
  source: ErrorSource,
): { messageEn: string; messageAr: string; code: string } {
  if (source === 'gateway') {
    if (status === 502 || status === 503 || status === 504) {
      return {
        code: 'GATEWAY_UNAVAILABLE',
        messageEn: `Upstream gateway temporary error (HTTP ${status}). Please refresh the page and try again.`,
        messageAr: `تعذر الوصول المؤقت للبوابة (HTTP ${status}). يرجى تحديث الصفحة والمحاولة مجدداً.`,
      };
    }
    if (status === 403) {
      return {
        code: 'GATEWAY_FORBIDDEN',
        messageEn: 'Preview gateway blocked the request (HTTP 403). Open the application in a standalone tab or check gateway access.',
        messageAr: 'رفضت بوابة المعاينة الطلب (HTTP 403). يُنصح بفتح التطبيق في تبويب مستقل أو التحقق من جلسة البوابة.',
      };
    }
    if (status === 401) {
      return {
        code: 'GATEWAY_UNAUTHORIZED',
        messageEn: 'Preview gateway authentication required (HTTP 401). Please reload the host session.',
        messageAr: 'تتطلب البوابة إعادة التحقق من الجلسة (HTTP 401).',
      };
    }
    if (status === 404) {
      return {
        code: 'GATEWAY_NOT_FOUND',
        messageEn: 'Upstream gateway returned an HTML not-found page (HTTP 404).',
        messageAr: 'أعادت البوابة صفحة غير موجودة (HTTP 404).',
      };
    }
    if (status === 413) {
      return {
        code: 'GATEWAY_PAYLOAD_TOO_LARGE',
        messageEn: 'Upstream gateway rejected payload size (HTTP 413).',
        messageAr: 'رفضت البوابة حجم البيانات المرسلة (HTTP 413).',
      };
    }
    if (status === 429) {
      return {
        code: 'GATEWAY_RATE_LIMITED',
        messageEn: 'Too many requests at upstream gateway (HTTP 429). Wait briefly before retrying.',
        messageAr: 'تم تجاوز حد الطلبات عند البوابة (HTTP 429). يرجى الانتظار قليلاً قبل إعادة المحاولة.',
      };
    }
    return {
      code: 'GATEWAY_HTML_RESPONSE',
      messageEn: `Upstream proxy returned an unexpected non-JSON response (HTTP ${status}).`,
      messageAr: `أعاد الوسيط استجابة غير JSON غير متوقعة (HTTP ${status}).`,
    };
  }

  switch (status) {
    case 401:
      return {
        code: 'API_UNAUTHORIZED',
        messageEn: 'Authentication failed or session expired (HTTP 401).',
        messageAr: 'تعذر التحقق من الهوية أو انتهت صلاحية الجلسة (HTTP 401).',
      };
    case 403:
      return {
        code: 'API_FORBIDDEN',
        messageEn: 'Access denied or CSRF policy check failed (HTTP 403).',
        messageAr: 'ممنوع: صلاحيات غير كافية أو تعذر التحقق من رمز الأمان (HTTP 403).',
      };
    case 404:
      return {
        code: 'API_NOT_FOUND',
        messageEn: 'Requested API resource was not found (HTTP 404).',
        messageAr: 'المورد المطلوب غير موجود في الخادم (HTTP 404).',
      };
    case 409:
      return {
        code: 'API_CONFLICT',
        messageEn: 'Request conflicts with current record or lock state (HTTP 409).',
        messageAr: 'تعارض مع حالة السجل أو القفل الحالي (HTTP 409).',
      };
    case 413:
      return {
        code: 'API_PAYLOAD_TOO_LARGE',
        messageEn: 'Request payload exceeds the 64KB limit (HTTP 413).',
        messageAr: 'حجم البيانات يتجاوز الحد المسموح (HTTP 413).',
      };
    case 429:
      return {
        code: 'API_RATE_LIMITED',
        messageEn: 'Too many requests. Account or IP temporarily locked (HTTP 429).',
        messageAr: 'تم تجاوز حد المحاولات المسموح وتم الحظر مؤقتاً (HTTP 429).',
      };
    case 502:
    case 503:
    case 504:
      return {
        code: 'API_TEMPORARY_UNAVAILABLE',
        messageEn: `Temporary server unavailability (HTTP ${status}). Please refresh and retry.`,
        messageAr: `الخدمة غير متاحة مؤقتاً (HTTP ${status}). يرجى التحديث وإعادة المحاولة.`,
      };
    default:
      return {
        code: 'API_ERROR',
        messageEn: `Application server error (HTTP ${status}).`,
        messageAr: `خطأ من خادم التطبيق (HTTP ${status}).`,
      };
  }
}

function isJsonContentType(contentType: string): boolean {
  const normalized = contentType.toLowerCase();
  return normalized.includes('application/json') || normalized.includes('+json');
}

/**
 * Safely reads a Fetch Response without crashing on HTML gateway pages or invalid JSON.
 * Never returns or renders raw HTML to callers or DOM.
 */
export async function parseJsonSafe<T = Record<string, unknown>>(
  res: Response,
  lang: Lang = 'ar',
): Promise<T> {
  const headerRequestId = res.headers.get('x-request-id')?.trim() || undefined;
  const contentType = res.headers.get('content-type') ?? '';
  const text = await res.text();
  const trimmed = text.trim();

  const looksHtml = trimmed.startsWith('<') || contentType.toLowerCase().includes('text/html');
  if (!isJsonContentType(contentType) || looksHtml) {
    // Allow empty 204/200 JSON-less success only if res.ok and not HTML
    if (res.ok && !trimmed && !looksHtml) {
      return {} as T;
    }
    // Check if body happens to be valid JSON despite missing Content-Type header (and not HTML)
    if (!looksHtml && trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        if (res.ok) return parsed as T;
        const reqId = typeof parsed.requestId === 'string' ? parsed.requestId : headerRequestId;
        const mapped = mapStatusFallback(res.status, 'api');
        throw new ApiClientError({
          status: res.status,
          code: typeof parsed.code === 'string' ? parsed.code : mapped.code,
          requestId: reqId,
          source: 'api',
          messageEn: typeof parsed.error === 'string' ? parsed.error : mapped.messageEn,
          messageAr: typeof parsed.errorAr === 'string' ? parsed.errorAr : mapped.messageAr,
          lang,
        });
      } catch (err) {
        if (err instanceof ApiClientError) throw err;
      }
    }

    const mapped = mapStatusFallback(res.status || 502, 'gateway');
    throw new ApiClientError({
      status: res.status || 502,
      code: mapped.code,
      requestId: headerRequestId,
      source: 'gateway',
      messageEn: mapped.messageEn,
      messageAr: mapped.messageAr,
      lang,
    });
  }

  if (!trimmed) {
    if (res.ok) return {} as T;
    const mapped = mapStatusFallback(res.status, 'api');
    throw new ApiClientError({
      status: res.status,
      code: mapped.code,
      requestId: headerRequestId,
      source: 'api',
      messageEn: mapped.messageEn,
      messageAr: mapped.messageAr,
      lang,
    });
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const mapped = mapStatusFallback(res.status || 502, 'gateway');
    throw new ApiClientError({
      status: res.status || 502,
      code: mapped.code,
      requestId: headerRequestId,
      source: 'gateway',
      messageEn: mapped.messageEn,
      messageAr: mapped.messageAr,
      lang,
    });
  }

  if (!res.ok) {
    const mapped = mapStatusFallback(res.status, 'api');
    const reqId = typeof parsed.requestId === 'string' ? parsed.requestId : headerRequestId;
    throw new ApiClientError({
      status: res.status,
      code: typeof parsed.code === 'string' ? parsed.code : mapped.code,
      requestId: reqId,
      source: 'api',
      messageEn: typeof parsed.error === 'string' ? parsed.error : mapped.messageEn,
      messageAr: typeof parsed.errorAr === 'string' ? parsed.errorAr : mapped.messageAr,
      lang,
    });
  }

  return parsed as T;
}

export async function ensureCsrfToken(lang: Lang = 'ar'): Promise<string> {
  const existing = readCookie(CSRF_COOKIE_NAME);
  if (existing && /^[a-f0-9]{64}$/.test(existing)) {
    return existing;
  }
  const res = await fetch('/api/auth/csrf', {
    method: 'GET',
    credentials: 'include',
  });
  const data = await parseJsonSafe<{ csrfToken?: string }>(res, lang);
  const fromCookie = readCookie(CSRF_COOKIE_NAME);
  return fromCookie ?? data.csrfToken ?? '';
}

export interface ApiFetchOptions extends RequestInit {
  idempotencyKey?: string;
  lang?: Lang;
}

/**
 * Credentialed fetch wrapper with double-submit CSRF headers.
 * Never automatically retries state-changing requests.
 */
export async function apiFetch(input: string, options: ApiFetchOptions = {}): Promise<Response> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers = new Headers(options.headers);

  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const csrfToken = await ensureCsrfToken(options.lang ?? 'ar');
    if (csrfToken) {
      headers.set('X-CSRF-Token', csrfToken);
    }
    if (options.idempotencyKey) {
      headers.set('Idempotency-Key', options.idempotencyKey);
    }
  }

  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    const trimmed = options.body.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      headers.set('Content-Type', 'application/json');
    }
  }

  return fetch(input, {
    ...options,
    method,
    headers,
    credentials: 'include',
  });
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
