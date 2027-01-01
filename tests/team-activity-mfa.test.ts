import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiApp } from '../src/server-app';
import { hashScryptPassword } from '../src/db/users';
import { sanitizeAllowedTabs } from '../src/db/team-access';
import { closeStaleSessions } from '../src/db/team-activity';
import { computeTotpCode } from '../src/lib/totp';

const TEST_COMPANY_ID = '00000000-0000-4000-8000-000000000099';
const DRIVER_A_ID = '00000000-0000-4000-8000-000000000291';

const ROLE_FIXTURES = [
  { role: 'owner', id: '00000000-0000-4000-8000-000000000941', email: 'ta-owner@test.itejahat.local', driverId: null },
  { role: 'system_admin', id: '00000000-0000-4000-8000-000000000942', email: 'ta-sysadmin@test.itejahat.local', driverId: null },
  { role: 'operations_manager', id: '00000000-0000-4000-8000-000000000943', email: 'ta-ops@test.itejahat.local', driverId: null },
  { role: 'accountant', id: '00000000-0000-4000-8000-000000000944', email: 'ta-accountant@test.itejahat.local', driverId: null },
  { role: 'fleet_manager', id: '00000000-0000-4000-8000-000000000945', email: 'ta-fleet@test.itejahat.local', driverId: null },
  { role: 'supervisor', id: '00000000-0000-4000-8000-000000000946', email: 'ta-supervisor@test.itejahat.local', driverId: null },
  { role: 'driver', id: '00000000-0000-4000-8000-000000000947', email: 'ta-driver@test.itejahat.local', driverId: DRIVER_A_ID },
  { role: 'auditor', id: '00000000-0000-4000-8000-000000000948', email: 'ta-auditor@test.itejahat.local', driverId: null },
] as const;

type RoleCode = (typeof ROLE_FIXTURES)[number]['role'];

class SessionClient {
  private readonly baseUrl: string;
  private readonly cookies = new Map<string, string>();

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private updateCookies(res: Response) {
    const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
    const rawList = getSetCookie ? getSetCookie.call(res.headers) : [];
    for (const line of rawList) {
      const pair = line.split(';')[0] ?? '';
      const eq = pair.indexOf('=');
      if (eq === -1) continue;
      const k = pair.slice(0, eq).trim();
      const v = pair.slice(eq + 1).trim();
      if (!v) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
  }

  private cookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  getCookie(name: string): string | undefined {
    return this.cookies.get(name);
  }

  async initCsrf(): Promise<string> {
    const res = await fetch(`${this.baseUrl}/api/auth/csrf`, {
      headers: this.cookies.size ? { Cookie: this.cookieHeader() } : undefined,
    });
    this.updateCookies(res);
    const body = (await res.json()) as { csrfToken: string };
    return this.cookies.get('itejahat_csrf') ?? body.csrfToken;
  }

  async request(method: string, path: string, body?: unknown) {
    const isMut = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase());
    const headers: Record<string, string> = {};
    if (isMut) {
      headers['X-CSRF-Token'] = await this.initCsrf();
      headers['Origin'] = this.baseUrl;
    }
    if (this.cookies.size) headers['Cookie'] = this.cookieHeader();
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this.updateCookies(res);
    const text = await res.text();
    let data: Record<string, any> = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    return { status: res.status, headers: res.headers, text, data };
  }
}

describe('Team Activity (Owner-Only), Heartbeat, Privacy & Owner 2FA (TOTP)', () => {
  let server: http.Server;
  let baseUrl: string;
  let adminPg: pg.Pool;
  const testPassword = `Ta!${crypto.randomBytes(10).toString('hex')}9Z`;
  const runSeed = crypto.randomBytes(4).toString('hex');

  async function loginAs(role: RoleCode): Promise<SessionClient> {
    const fixture = ROLE_FIXTURES.find((f) => f.role === role)!;
    const c = new SessionClient(baseUrl);
    const res = await c.request('POST', '/api/auth/login', { email: fixture.email, password: testPassword });
    expect(res.status).toBe(200);
    return c;
  }

  beforeAll(async () => {
    adminPg = new pg.Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
    });

    await adminPg.query(
      `INSERT INTO companies (id, code, name_en, name_ar, default_currency, timezone)
       VALUES ($1, 'TEST-TA-09', 'TA Test Co', 'شركة اختبار نشاط', 'AED', 'Asia/Dubai')
       ON CONFLICT (id) DO NOTHING`,
      [TEST_COMPANY_ID],
    );

    const pwHash = hashScryptPassword(testPassword);
    for (const f of ROLE_FIXTURES) {
      await adminPg.query(
        `INSERT INTO users (id, email, email_verified, name, locale, digit_preference, is_active, mfa_enabled)
         VALUES ($1, $2, true, $3, 'ar', 'latin', true, false)
         ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, is_active = true, mfa_enabled = false`,
        [f.id, f.email, `TA ${f.role}`],
      );
      await adminPg.query(`DELETE FROM accounts WHERE user_id = $1 AND provider_id = 'credentials'`, [f.id]);
      await adminPg.query(
        `INSERT INTO accounts (user_id, account_id, provider_id, password_hash)
         VALUES ($1, $2, 'credentials', $3)`,
        [f.id, f.email, pwHash],
      );
      await adminPg.query(`DELETE FROM user_roles WHERE user_id = $1`, [f.id]);
      await adminPg.query(
        `INSERT INTO user_roles (user_id, role_id, company_id)
         SELECT $1, id, $2 FROM roles WHERE code = $3 LIMIT 1`,
        [f.id, TEST_COMPANY_ID, f.role],
      );
    }

    const app = createApiApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (adminPg) {
      const ids = ROLE_FIXTURES.map((f) => f.id);
      await adminPg.query(`DELETE FROM sessions WHERE user_id = ANY($1::uuid[])`, [ids]).catch(() => {});
      await adminPg.query(`DELETE FROM accounts WHERE user_id = ANY($1::uuid[])`, [ids]).catch(() => {});
      await adminPg.query(`DELETE FROM system_settings WHERE company_id = $1 AND setting_key = 'owner_totp_config'`, [TEST_COMPANY_ID]).catch(() => {});
      await adminPg.query(`UPDATE users SET mfa_enabled = false WHERE id = ANY($1::uuid[])`, [ids]).catch(() => {});
      await adminPg.query(`DELETE FROM auth_lockouts WHERE key LIKE 'email:ta-%' OR key LIKE 'rl:mfa-verify:%'`).catch(() => {});
      await adminPg.end();
    }
  });

  it('rejects unauthenticated requests to Team Activity and MFA endpoints with 401', async () => {
    const anon = new SessionClient(baseUrl);
    for (const p of [
      '/api/team-activity/summary',
      '/api/team-activity/sessions',
      '/api/team-activity/events',
      '/api/team-activity/export',
      '/api/auth/mfa/status',
    ]) {
      expect((await anon.request('GET', p)).status).toBe(401);
    }
    expect((await anon.request('POST', '/api/activity/heartbeat', { idle: false })).status).toBe(401);
    expect((await anon.request('POST', '/api/activity/event', { eventType: 'whatsapp_opened' })).status).toBe(401);
    expect((await anon.request('POST', '/api/auth/mfa/setup')).status).toBe(401);
  });

  it('rejects EVERY non-owner role (all 7 enterprise roles + managed sales rep) with 403 on all Team Activity, export, and MFA routes', async () => {
    const nonOwnerRoles: RoleCode[] = [
      'system_admin',
      'operations_manager',
      'accountant',
      'fleet_manager',
      'supervisor',
      'driver',
      'auditor',
    ];

    // Confirm team_activity can never be granted to a managed rep
    const sanitized = sanitizeAllowedTabs(['bi', 'merchants', 'team_activity', 'commissions', 'team']);
    expect(sanitized).not.toContain('team_activity');
    expect(sanitized).not.toContain('commissions');
    expect(sanitized).not.toContain('team');

    for (const role of nonOwnerRoles) {
      const client = await loginAs(role);
      for (const path of [
        '/api/team-activity/summary',
        '/api/team-activity/sessions',
        '/api/team-activity/events',
        '/api/team-activity/export',
        '/api/auth/mfa/status',
        '/api/platform-tools/datasets', // personal courier dataset remains owner-only
      ]) {
        const res = await client.request('GET', path);
        expect(res.status, `${role} should be 403 on GET ${path}`).toBe(403);
      }
      expect((await client.request('POST', '/api/team-activity/summary', {})).status).toBe(403);
      expect((await client.request('PATCH', '/api/team-activity/summary', {})).status).toBe(403);
      expect((await client.request('DELETE', '/api/team-activity/summary')).status).toBe(403);
      expect((await client.request('POST', '/api/auth/mfa/setup')).status).toBe(403);
    }
  });

  it('keeps Team Activity strictly read-only even for the owner (returns 405 on mutations)', async () => {
    const owner = await loginAs('owner');
    expect((await owner.request('POST', '/api/team-activity/summary', {})).status).toBe(405);
    expect((await owner.request('PUT', '/api/team-activity/summary', {})).status).toBe(405);
    expect((await owner.request('PATCH', '/api/team-activity/events', {})).status).toBe(405);
    expect((await owner.request('DELETE', '/api/team-activity/events')).status).toBe(405);
  });

  it('tracks heartbeat duration, stops counting when idle, auto-closes stale sessions, and labels WhatsApp clicks as "WhatsApp opened"', async () => {
    const owner = await loginAs('owner');
    const driver = await loginAs('driver');

    // Backdate driver session updated_at by 12s to verify active heartbeat increment
    await adminPg.query(
      `UPDATE sessions SET updated_at = now() - interval '12 seconds' WHERE user_id = $1 AND revoked_at IS NULL`,
      [ROLE_FIXTURES.find((f) => f.role === 'driver')!.id],
    );

    const activeHb = await driver.request('POST', '/api/activity/heartbeat', { idle: false, page: 'merchants' });
    expect(activeHb.status).toBe(200);
    expect(activeHb.data.countedDelta).toBeGreaterThan(0);
    expect(activeHb.data.isIdle).toBe(false);

    const idleHb = await driver.request('POST', '/api/activity/heartbeat', { idle: true, idleSeconds: 320, page: 'merchants' });
    expect(idleHb.status).toBe(200);
    expect(idleHb.data.countedDelta).toBe(0);
    expect(idleHb.data.isIdle).toBe(true);

    // Log WhatsApp click — must be labeled "WhatsApp opened", never "sent"
    const waRes = await driver.request('POST', '/api/activity/event', {
      eventType: 'whatsapp_opened',
      merchantName: `Store ${runSeed}`,
      channel: 'whatsapp',
      page: 'merchants',
    });
    expect(waRes.status).toBe(201);
    expect(waRes.data.label).toBe('WhatsApp opened');

    // Reject payloads trying to send message content, passwords, or tokens
    const badRes = await driver.request('POST', '/api/activity/event', {
      eventType: 'message_logged',
      message: 'secret text should never be logged',
      password: 'nope',
    });
    expect(badRes.status).toBe(400);

    // Simulate a session left open without logout (20 min idle) and verify auto-close
    const staleUserId = ROLE_FIXTURES.find((f) => f.role === 'supervisor')!.id;
    const staleInsert = await adminPg.query<{ id: string }>(
      `INSERT INTO sessions (user_id, token, expires_at, created_at, updated_at)
       VALUES ($1, $2, now() + interval '1 day', now() - interval '30 minutes', now() - interval '20 minutes')
       RETURNING id`,
      [staleUserId, crypto.randomBytes(32).toString('hex')],
    );
    const staleSessionId = staleInsert.rows[0]!.id;
    const closedCount = await closeStaleSessions({ companyId: TEST_COMPANY_ID });
    expect(closedCount).toBeGreaterThanOrEqual(1);

    // Create a brand new rep who has NEVER logged in
    const neverEmail = `ta-never-${runSeed}@test.itejahat.local`;
    const createdRep = await owner.request('POST', '/api/team/reps', {
      name: `Never Rep ${runSeed}`,
      email: neverEmail,
      password: `ValidPass!${runSeed}`,
      allowedTabs: ['merchants'],
      viewAllLeads: false,
      canSendMarketing: false,
    });
    expect(createdRep.status).toBe(201);
    const neverRepId = createdRep.data.member.id as string;

    try {
      const summary = await owner.request('GET', '/api/team-activity/summary?period=monthly');
      expect(summary.status).toBe(200);
      expect(summary.data.timezone).toBe('Asia/Dubai');
      expect(summary.data.readOnly).toBe(true);

      const neverRow = (summary.data.reps as Array<any>).find((r) => r.userId === neverRepId);
      expect(neverRow).toBeTruthy();
      expect(neverRow.neverLoggedIn).toBe(true);
      expect(neverRow.isInactive).toBe(true);
      expect((summary.data.inactiveReps as Array<any>).some((r) => r.userId === neverRepId)).toBe(true);

      const staleSess = (summary.data.sessions as Array<any>).find((s) => s.id === staleSessionId);
      expect(staleSess).toBeTruthy();
      expect(staleSess.endedWithoutLogout).toBe(true);
      expect(staleSess.status).toBe('auto_closed');

      const waEvent = (summary.data.events as Array<any>).find(
        (e) => e.eventType === 'activity.whatsapp_opened' && e.targetName === `Store ${runSeed}`,
      );
      expect(waEvent).toBeTruthy();
      expect(waEvent.labelEn).toBe('WhatsApp opened');
      expect(JSON.stringify(summary.data.events)).not.toContain('secret text should never be logged');

      const csvRes = await owner.request('GET', '/api/team-activity/export?period=monthly');
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers.get('content-type') ?? '').toContain('text/csv');
      expect(csvRes.text).toContain('WhatsApp_Opened');
      expect(csvRes.text).toContain('Never_Logged_In');
    } finally {
      await adminPg.query(`DELETE FROM sessions WHERE id = $1::uuid`, [staleSessionId]).catch(() => {});
      await adminPg.query(`DELETE FROM user_roles WHERE user_id = $1::uuid`, [neverRepId]).catch(() => {});
      await adminPg.query(`DELETE FROM accounts WHERE user_id = $1::uuid`, [neverRepId]).catch(() => {});
      await adminPg.query(`DELETE FROM users WHERE id = $1::uuid`, [neverRepId]).catch(() => {});
    }
  });

  it('enforces full Owner TOTP two-step verification lifecycle (setup, enable, challenge, wrong code, one-time backup code, disable)', async () => {
    const owner = await loginAs('owner');
    const ownerFixture = ROLE_FIXTURES.find((f) => f.role === 'owner')!;

    try {
      const statusBefore = await owner.request('GET', '/api/auth/mfa/status');
      expect(statusBefore.status).toBe(200);
      expect(statusBefore.data.enabled).toBe(false);

      const setup = await owner.request('POST', '/api/auth/mfa/setup');
      expect(setup.status).toBe(200);
      expect(setup.data.secret).toMatch(/^[A-Z2-7]+$/);
      expect(setup.data.otpauthUri).toContain('otpauth://totp/');
      expect(setup.data.qrDataUrl).toContain('data:image/png;base64,');

      // Wrong code cannot enable 2FA
      const badEnable = await owner.request('POST', '/api/auth/mfa/enable', {
        setupToken: setup.data.setupToken,
        code: '000000',
      });
      // Only proceed assuming 000000 isn't the exact current code (1 in 1M chance)
      if (computeTotpCode(setup.data.secret) !== '000000') {
        expect(badEnable.status).toBe(400);
      }

      // Valid TOTP code enables 2FA and returns 8 one-time recovery codes
      const validCode = computeTotpCode(setup.data.secret);
      const enabled = await owner.request('POST', '/api/auth/mfa/enable', {
        setupToken: setup.data.setupToken,
        code: validCode,
      });
      expect(enabled.status).toBe(200);
      expect(enabled.data.enabled).toBe(true);
      expect(enabled.data.backupCodes).toHaveLength(8);
      const firstBackup = enabled.data.backupCodes[0] as string;

      // Fresh owner login MUST return mfaRequired: true and NO session cookie
      const fresh = new SessionClient(baseUrl);
      const loginStep1 = await fresh.request('POST', '/api/auth/login', {
        email: ownerFixture.email,
        password: testPassword,
      });
      expect(loginStep1.status).toBe(200);
      expect(loginStep1.data.mfaRequired).toBe(true);
      expect(loginStep1.data.authenticated).toBe(false);
      expect(loginStep1.data.challengeToken).toBeTruthy();
      expect(fresh.getCookie('itejahat_session')).toBeUndefined();

      // Wrong code rejected on challenge step
      const wrongStep2 = await fresh.request('POST', '/api/auth/mfa/verify', {
        challengeToken: loginStep1.data.challengeToken,
        code: '999999',
      });
      if (computeTotpCode(setup.data.secret) !== '999999') {
        expect(wrongStep2.status).toBe(401);
      }

      // Backup recovery code completes sign-in
      const okBackup = await fresh.request('POST', '/api/auth/mfa/verify', {
        challengeToken: loginStep1.data.challengeToken,
        code: firstBackup,
      });
      expect(okBackup.status).toBe(200);
      expect(okBackup.data.authenticated).toBe(true);
      expect(okBackup.data.usedBackupCode).toBe(true);

      // Reusing the SAME backup code on a new login MUST fail
      const retryClient = new SessionClient(baseUrl);
      const step1Again = await retryClient.request('POST', '/api/auth/login', {
        email: ownerFixture.email,
        password: testPassword,
      });
      expect(step1Again.data.mfaRequired).toBe(true);
      const reuseFail = await retryClient.request('POST', '/api/auth/mfa/verify', {
        challengeToken: step1Again.data.challengeToken,
        code: firstBackup,
      });
      expect(reuseFail.status).toBe(401);

      // Disable 2FA using valid TOTP code
      const disableRes = await fresh.request('POST', '/api/auth/mfa/disable', {
        code: computeTotpCode(setup.data.secret),
      });
      expect(disableRes.status).toBe(200);
      expect(disableRes.data.enabled).toBe(false);
    } finally {
      await adminPg.query(`DELETE FROM system_settings WHERE company_id = $1 AND setting_key = 'owner_totp_config'`, [TEST_COMPANY_ID]).catch(() => {});
      await adminPg.query(`UPDATE users SET mfa_enabled = false WHERE id = $1`, [ownerFixture.id]).catch(() => {});
    }
  });
});
