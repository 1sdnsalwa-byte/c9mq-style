export interface FirebaseDomainStatus {
  hostname: string;
  authorized: boolean;
  messageEn: string;
  messageAr: string;
}

export function normalizeHostname(host: string | null | undefined): string {
  if (!host) return '';
  const trimmed = host.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      return new URL(trimmed).hostname.trim().toLowerCase();
    } catch {
      return '';
    }
  }
  return trimmed.toLowerCase().split('/')[0].replace(/:\d+$/, '');
}

export function buildAuthorizedFirebaseDomains(
  authDomain?: string | null,
  envAuthorizedDomains?: string | null,
  runtimeUrls?: readonly (string | null | undefined)[],
): string[] {
  const set = new Set<string>(['localhost']);
  const normalizedAuthDomain = normalizeHostname(authDomain);
  if (normalizedAuthDomain) {
    set.add(normalizedAuthDomain);
  }
  if (envAuthorizedDomains) {
    for (const part of envAuthorizedDomains.split(',')) {
      const cleaned = normalizeHostname(part);
      if (cleaned) {
        set.add(cleaned);
      }
    }
  }
  if (runtimeUrls) {
    for (const raw of runtimeUrls) {
      const cleaned = normalizeHostname(raw);
      if (cleaned) {
        set.add(cleaned);
      }
    }
  }
  return Array.from(set);
}

export function evaluateFirebaseDomainStatus(
  rawHostname: string | null | undefined,
  authorizedDomains: readonly string[],
): FirebaseDomainStatus {
  const hostname = normalizeHostname(rawHostname);
  const normalizedAllowlist = new Set(authorizedDomains.map(normalizeHostname).filter(Boolean));
  const authorized = Boolean(hostname) && normalizedAllowlist.has(hostname);

  if (authorized) {
    return {
      hostname,
      authorized: true,
      messageEn: `Hostname "${hostname}" is authorized for Google Sign-In.`,
      messageAr: `النطاق الحالي "${hostname}" معتمد لتسجيل الدخول بحساب Google.`,
    };
  }

  const label = hostname || 'unknown';
  return {
    hostname: label,
    authorized: false,
    messageEn: `Google Sign-In is disabled on "${label}" because this hostname is not in Firebase Authentication Authorized Domains. Add "${label}" in Firebase Console -> Authentication -> Settings -> Authorized domains (or set FIREBASE_AUTHORIZED_DOMAINS).`,
    messageAr: `الدخول بحساب Google متوقف على النطاق "${label}" لأن هذا النطاق غير مضاف في Firebase Authorized Domains. أضف "${label}" من إعدادات Firebase Authentication -> Authorized domains (أو عبر FIREBASE_AUTHORIZED_DOMAINS).`,
  };
}
