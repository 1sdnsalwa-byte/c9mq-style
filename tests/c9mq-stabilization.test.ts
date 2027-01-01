import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { COPY } from '../src/i18n';
import { buildCspPolicy } from '../src/middleware/security';
import { ApiClientError, parseJsonSafe } from '../src/lib/api-client';
import { buildAuthorizedFirebaseDomains, evaluateFirebaseDomainStatus } from '../src/lib/firebase-domains';
import { maskEmail } from '../src/lib/privacy';

describe('Fast Delivery Branding, Animation Accessibility, Auth Domains, Gateway Parsing & Privacy', () => {
  it('enforces exact bilingual Fast Delivery product branding and removes الحسابية from UI and index.html', () => {
    expect(COPY.ar.workspaceTitle).toContain('توصيل سريع');
    expect(COPY.en.workspaceTitle).toContain('Fast Delivery');
    expect(COPY.ar.workspaceTitle).not.toContain('الحسابية');

    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    expect(indexHtml).toContain('توصيل سريع');
    expect(indexHtml).toContain('Fast Delivery');
    expect(indexHtml).not.toContain('الحسابية');
  });

  it('keeps strict Firebase CSP without wildcard script-src, unsafe-eval, or remote Google Fonts', () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const csp = buildCspPolicy();
      expect(csp).toContain("script-src 'self' https://apis.google.com https://www.gstatic.com");
      expect(csp).not.toContain('script-src *');
      expect(csp).not.toContain('unsafe-eval');
      expect(csp).not.toContain('fonts.googleapis.com');
      expect(csp).not.toContain('fonts.gstatic.com');
      expect(csp).toContain("object-src 'none'");
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('detects authorized vs unauthorized browser hostnames cleanly in Arabic and English', () => {
    const defaultDomains = buildAuthorizedFirebaseDomains('groovy-nature-86shk.firebaseapp.com');
    expect(evaluateFirebaseDomainStatus('localhost:3000', defaultDomains).authorized).toBe(true);
    expect(evaluateFirebaseDomainStatus('groovy-nature-86shk.firebaseapp.com', defaultDomains).authorized).toBe(true);

    const ipStatus = evaluateFirebaseDomainStatus('127.0.0.1:3000', defaultDomains);
    expect(ipStatus.authorized).toBe(false);
    expect(ipStatus.hostname).toBe('127.0.0.1');
    expect(ipStatus.messageEn).toContain('127.0.0.1');
    expect(ipStatus.messageAr).toContain('127.0.0.1');

    const previewHost = 'ais-dev-preview-example.europe-west2.run.app';
    expect(evaluateFirebaseDomainStatus(previewHost, defaultDomains).authorized).toBe(false);

    const configuredDomains = buildAuthorizedFirebaseDomains(
      'groovy-nature-86shk.firebaseapp.com',
      previewHost,
      [
        'https://ais-dev-example-123.europe-west2.run.app',
        'https://ais-pre-example-123.europe-west2.run.app',
      ],
    );
    expect(evaluateFirebaseDomainStatus(previewHost, configuredDomains).authorized).toBe(true);
    expect(evaluateFirebaseDomainStatus('ais-dev-example-123.europe-west2.run.app', configuredDomains).authorized).toBe(true);
    expect(evaluateFirebaseDomainStatus('ais-pre-example-123.europe-west2.run.app', configuredDomains).authorized).toBe(true);

    const publishedDomains = buildAuthorizedFirebaseDomains(
      'groovy-nature-86shk.firebaseapp.com',
      undefined,
      ['c9mq-style.ai.studio', 'c9mq-style-602578947083.europe-west2.run.app'],
    );
    expect(evaluateFirebaseDomainStatus('c9mq-style.ai.studio', publishedDomains).authorized).toBe(true);
    expect(evaluateFirebaseDomainStatus('c9mq-style-602578947083.europe-west2.run.app', publishedDomains).authorized).toBe(true);
    expect(evaluateFirebaseDomainStatus('127.0.0.1', publishedDomains).authorized).toBe(false);
  });

  it('parses HTML gateway errors cleanly without DOM injection or exposing raw HTML', async () => {
    for (const status of [502, 503, 504] as const) {
      const htmlRes = new Response('<html><head><title>Bad Gateway</title></head><body>nginx</body></html>', {
        status,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Request-Id': 'req-gw-503' },
      });
      await expect(parseJsonSafe(htmlRes, 'en')).rejects.toMatchObject({
        name: 'ApiClientError',
        status,
        source: 'gateway',
        requestId: 'req-gw-503',
      });
      try {
        await parseJsonSafe(
          new Response('<html><body>Error</body></html>', { status, headers: { 'Content-Type': 'text/html' } }),
          'ar',
        );
      } catch (err) {
        expect(err).toBeInstanceOf(ApiClientError);
        const apiErr = err as ApiClientError;
        expect(apiErr.messageEn).toContain('refresh');
        expect(apiErr.messageAr).toContain('تحديث');
        expect(apiErr.message).not.toContain('<html>');
      }
    }

    const gw403 = new Response('<html><head><title>403 Forbidden</title></head></html>', {
      status: 403,
      headers: { 'Content-Type': 'text/html' },
    });
    await expect(parseJsonSafe(gw403, 'en')).rejects.toMatchObject({
      status: 403,
      source: 'gateway',
      code: 'GATEWAY_FORBIDDEN',
    });
  });

  it('maps JSON API error status codes (401, 403, 404, 409, 413, 429) cleanly with requestId', async () => {
    for (const status of [401, 403, 404, 409, 413, 429]) {
      const jsonRes = new Response(
        JSON.stringify({
          error: `Controlled API error ${status}`,
          errorAr: `خطأ متحكم به ${status}`,
          code: `CODE_${status}`,
        }),
        {
          status,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': `req-${status}` },
        },
      );
      await expect(parseJsonSafe(jsonRes, 'en')).rejects.toMatchObject({
        name: 'ApiClientError',
        status,
        source: 'api',
        code: `CODE_${status}`,
        requestId: `req-${status}`,
      });
    }
  });

  it('verifies backdrop accessibility (aria-hidden, pointer-events-none, print hide, reduced-motion) and LoginPanel hygiene', () => {
    const backdropSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/DeliveryAmbientBackdrop.tsx'),
      'utf8',
    );
    expect(backdropSrc).toContain('aria-hidden="true"');
    expect(backdropSrc).toContain('pointer-events-none');
    expect(backdropSrc).toContain('print:hidden');
    expect(backdropSrc).toContain('visibilitychange');

    const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(cssSrc).toContain('@media (prefers-reduced-motion: reduce)');
    expect(cssSrc).toContain('@media print');
    expect(cssSrc).toContain('animation: none !important');
    expect(cssSrc).toContain('display: none !important');

    const loginSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/LoginPanel.tsx'), 'utf8');
    expect(loginSrc).not.toContain('driver@itejahat.ae');
    expect(loginSrc).toContain('disabled={!domainStatus.authorized || googleLoading}');
  });

  it('masks personal emails cleanly and ensures zero hardcoded owner personal emails or Gemini keys exist', () => {
    expect(maskEmail('owner.account@gmail.com')).toBe('o***t@gmail.com');
    expect(maskEmail('ab@company.ae')).toBe('a***@company.ae');

    const filesToScan = [
      'src/db/users.ts',
      'src/db/merchants.ts',
      'src/routes/merchants.ts',
      'src/App.tsx',
      'src/server-app.ts',
      'src/components/LoginPanel.tsx',
      'packages/db/migrations/0003_phase2_auth_and_guards.sql',
      '.env.example',
      'docs/AUTH-ARCHITECTURE.md',
      'docs/PHASE1-README.md',
    ];
    for (const rel of filesToScan) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      expect(content).not.toMatch(/gmail\.com/i);
      expect(content).not.toContain('GEMINI_API_KEY');
    }
  });
});
