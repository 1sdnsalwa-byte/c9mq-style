import { buildAuthorizedFirebaseDomains, normalizeHostname } from './firebase-domains.ts';

interface CacheState {
  domains: string[];
  expiresAt: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
let cachedLiveDomains: CacheState = {
  domains: [],
  expiresAt: 0,
};
let inflightRefresh: Promise<string[]> | null = null;

export function getCachedLiveFirebaseDomains(): string[] {
  return cachedLiveDomains.domains;
}

export function getRuntimeConfiguredDomains(authDomain?: string | null): string[] {
  const runtimeOriginCandidates: (string | undefined)[] = [
    process.env.APP_URL,
    process.env.APP_URL?.startsWith('https://ais-dev-')
      ? process.env.APP_URL.replace('https://ais-dev-', 'https://ais-pre-')
      : undefined,
    process.env.APP_URL?.startsWith('https://ais-dev-')
      ? process.env.APP_URL.replace('https://ais-dev-', 'https://ais-mob-')
      : undefined,
    process.env.SHARED_APP_URL,
    ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
  ];

  return buildAuthorizedFirebaseDomains(authDomain, process.env.FIREBASE_AUTHORIZED_DOMAINS, [
    ...runtimeOriginCandidates,
    ...cachedLiveDomains.domains,
  ]);
}

export async function getLiveFirebaseAuthorizedDomains(params: {
  apiKey?: string | null;
  authDomain?: string | null;
}): Promise<string[]> {
  const now = Date.now();
  const apiKey = params.apiKey?.trim();

  if (apiKey && now >= cachedLiveDomains.expiresAt) {
    if (!inflightRefresh) {
      inflightRefresh = (async () => {
        try {
          const url = `https://www.googleapis.com/identitytoolkit/v3/relyingparty/getProjectConfig?key=${encodeURIComponent(apiKey)}`;
          const res = await fetch(url, {
            method: 'GET',
            signal: AbortSignal.timeout(1800),
          });
          if (res.ok) {
            const payload = (await res.json()) as { authorizedDomains?: unknown };
            if (Array.isArray(payload.authorizedDomains)) {
              const cleaned = payload.authorizedDomains
                .map((d) => (typeof d === 'string' ? normalizeHostname(d) : ''))
                .filter(Boolean);
              if (cleaned.length > 0) {
                cachedLiveDomains = {
                  domains: Array.from(new Set(cleaned)),
                  expiresAt: Date.now() + CACHE_TTL_MS,
                };
              }
            }
          }
        } catch {
          // Keep existing cached domains if outbound Identity Toolkit lookup is unavailable
        } finally {
          inflightRefresh = null;
        }
        return cachedLiveDomains.domains;
      })();
    }
    await inflightRefresh;
  }

  return getRuntimeConfiguredDomains(params.authDomain);
}
