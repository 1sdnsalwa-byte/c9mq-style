import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/server-app';
import { adminAuth } from '../src/lib/firebase-admin';
import { hashScryptPassword, verifyScryptPassword } from '../src/db/users';
import { sanitizeSpreadsheetCell } from '../src/lib/merchant-utils';

const TEST_COMPANY_ID = '00000000-0000-4000-8000-000000000099';
const DRIVER_A_ID = '00000000-0000-4000-8000-000000000291';
const DRIVER_B_ID = '00000000-0000-4000-8000-000000000292';
const RULE_ID = '00000000-0000-4000-8000-000000000199';

const ROLE_FIXTURES = [
  { role: 'owner', id: '00000000-0000-4000-8000-000000000901', email: 'sec-owner@test.itejahat.local', driverId: null },
  { role: 'system_admin', id: '00000000-0000-4000-8000-000000000902', email: 'sec-sysadmin@test.itejahat.local', driverId: null },
  { role: 'operations_manager', id: '00000000-0000-4000-8000-000000000903', email: 'sec-ops@test.itejahat.local', driverId: null },
  { role: 'accountant', id: '00000000-0000-4000-8000-000000000904', email: 'sec-accountant@test.itejahat.local', driverId: null },
  { role: 'fleet_manager', id: '00000000-0000-4000-8000-000000000905', email: 'sec-fleet@test.itejahat.local', driverId: null },
  { role: 'supervisor', id: '00000000-0000-4000-8000-000000000906', email: 'sec-supervisor@test.itejahat.local', driverId: null },
  { role: 'driver', id: '00000000-0000-4000-8000-000000000907', email: 'sec-driver@test.itejahat.local', driverId: DRIVER_A_ID },
  { role: 'auditor', id: '00000000-0000-4000-8000-000000000908', email: 'sec-auditor@test.itejahat.local', driverId: null },
] as const;

type RoleCode = (typeof ROLE_FIXTURES)[number]['role'];

class TestSessionClient {
  private readonly baseUrl: string;
  private readonly cookies = new Map<string, string>();
  public lastSetCookies: string[] = [];

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private updateCookies(res: Response) {
    const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
    const rawList = getSetCookie ? getSetCookie.call(res.headers) : [];
    if (rawList.length > 0) {
      this.lastSetCookies = rawList;
    }
    for (const line of rawList) {
      const pair = line.split(';')[0] ?? '';
      const eq = pair.indexOf('=');
      if (eq === -1) continue;
      const k = pair.slice(0, eq).trim();
      const v = pair.slice(eq + 1).trim();
      if (!v) {
        this.cookies.delete(k);
      } else {
        this.cookies.set(k, v);
      }
    }
  }

  getCookie(name: string): string | undefined {
    return this.cookies.get(name);
  }

  private cookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async initCsrf(): Promise<string> {
    const res = await fetch(`${this.baseUrl}/api/auth/csrf`, {
      headers: this.cookies.size ? { Cookie: this.cookieHeader() } : undefined,
    });
    this.updateCookies(res);
    const body = (await res.json()) as { csrfToken: string };
    return this.cookies.get('itejahat_csrf') ?? body.csrfToken;
  }

  async request(
    method: string,
    path: string,
    opts?: {
      body?: unknown;
      rawBody?: string;
      headers?: Record<string, string>;
      skipCsrf?: boolean;
    },
  ): Promise<{ status: number; headers: Headers; data: Record<string, any> }> {
    const upper = method.toUpperCase();
    const hdrs: Record<string, string> = {};
    if (!opts?.skipCsrf && upper !== 'GET' && upper !== 'HEAD') {
      const csrf = this.cookies.get('itejahat_csrf') ?? (await this.initCsrf());
      hdrs['X-CSRF-Token'] = csrf;
    }
    if (this.cookies.size > 0) {
      hdrs.Cookie = this.cookieHeader();
    }
    if (opts?.body !== undefined || opts?.rawBody !== undefined) {
      hdrs['Content-Type'] = 'application/json';
    }
    if (opts?.headers) {
      Object.assign(hdrs, opts.headers);
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      method: upper,
      headers: hdrs,
      body: opts?.rawBody !== undefined ? opts.rawBody : opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    this.updateCookies(res);
    const text = await res.text();
    let data: Record<string, any> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, any>) : {};
    } catch {
      data = { raw: text };
    }
    return { status: res.status, headers: res.headers, data };
  }
}

function createAdminPgClient(): pg.Client {
  if (process.env.DATABASE_URL) {
    return new pg.Client({ connectionString: process.env.DATABASE_URL });
  }
  return new pg.Client({
    host: process.env.SQL_HOST,
    user: process.env.SQL_ADMIN_USER ?? process.env.SQL_USER,
    password: process.env.SQL_ADMIN_PASSWORD ?? process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
  });
}

describe('Security Stabilization, Auth, RBAC (All 8 Roles), CSRF, Idempotency & Transaction Safeguards', () => {
  let server: http.Server;
  let baseUrl = '';
  let adminPg: pg.Client;
  const ephemeralPasswords = new Map<RoleCode, string>();
  const runSeed = `${Date.now()}`;
  const runPrefix = `sec-${runSeed}`;
  const runOffset = Math.floor((Date.now() / 1000) % 720);
  const testYear = 2027 + Math.floor(runOffset / 12);
  const testMonth = String((runOffset % 12) + 1).padStart(2, '0');
  const TEST_PERIOD = `${testYear}-${testMonth}`;

  async function loginAs(role: RoleCode): Promise<TestSessionClient> {
    const fixture = ROLE_FIXTURES.find((f) => f.role === role)!;
    const password = ephemeralPasswords.get(role)!;
    const client = new TestSessionClient(baseUrl);
    await client.initCsrf();
    const res = await client.request('POST', '/api/auth/login', {
      body: { email: fixture.email, password },
    });
    expect(res.status).toBe(200);
    expect(res.data.user.roleCode).toBe(role);
    return client;
  }

  beforeAll(async () => {
    adminPg = createAdminPgClient();
    await adminPg.connect();

    // Provision isolated security-test company, drivers, rules, and 8 RBAC accounts
    await adminPg.query(
      `INSERT INTO companies (id, code, name_en, name_ar, default_currency, timezone)
       VALUES ($1, 'TESTSEC', 'Itejahat Security Test Tenant', 'اختبار أمن اتجاهات', 'AED', 'Asia/Dubai')
       ON CONFLICT (id) DO NOTHING`,
      [TEST_COMPANY_ID],
    );

    await adminPg.query(
      `INSERT INTO expense_categories (company_id, code, name_en, name_ar, parent_group, is_system)
       VALUES
         ($1, 'RENT', 'Vehicle Rental', 'إيجار المركبة', 'operating', true),
         ($1, 'FUEL', 'Fuel', 'البترول', 'operating', true)
       ON CONFLICT (company_id, code) DO NOTHING`,
      [TEST_COMPANY_ID],
    );

    await adminPg.query(
      `INSERT INTO effective_dated_financial_rules (
         id, company_id, client_id, version, rule_name, effective_from, effective_to,
         currency, commission_mode, per_delivered_amount, fixed_daily_amount,
         fuel_per_workday, rent_mode, rent_per_day, cancel_cash_policy, order_reconcile_mode,
         target_delivery_rate, target_return_rate, target_daily_delivered, target_daily_net, target_profit_margin,
         grade_rules_json, change_reason
       ) VALUES (
         $1, $2, NULL, 1, 'Security Test Rule v1', '2026-01-01', NULL,
         'AED', 'per_delivered', 10.00, 0.00,
         100.00, 'working_days', 40.00, 'track_separately', 'strict',
         80.00, 20.00, 25, 110.00, 40.00,
         '{}'::jsonb, 'Isolated security test suite rule'
       ) ON CONFLICT (id) DO NOTHING`,
      [RULE_ID, TEST_COMPANY_ID],
    );

    await adminPg.query(
      `INSERT INTO drivers (id, company_id, employee_code, name_en, name_ar, status, joined_at)
       VALUES
         ($2, $1, 'SEC-DRV-A', 'Driver Alpha', 'مندوب ألف', 'active', '2026-01-01'),
         ($3, $1, 'SEC-DRV-B', 'Driver Beta',  'مندوب باء', 'active', '2026-01-01')
       ON CONFLICT (id) DO NOTHING`,
      [TEST_COMPANY_ID, DRIVER_A_ID, DRIVER_B_ID],
    );

    for (const fixture of ROLE_FIXTURES) {
      const randomPassword = `Sec!${crypto.randomBytes(14).toString('hex')}`;
      ephemeralPasswords.set(fixture.role, randomPassword);
      const pwHash = hashScryptPassword(randomPassword);

      await adminPg.query(
        `INSERT INTO users (id, email, email_verified, name, locale, digit_preference, is_active)
         VALUES ($1, $2, true, $3, 'ar', 'latin', true)
         ON CONFLICT (id) DO UPDATE SET is_active = true, email = EXCLUDED.email`,
        [fixture.id, fixture.email, `Security Test ${fixture.role}`],
      );

      await adminPg.query(
        `DELETE FROM accounts WHERE user_id = $1 AND provider_id = 'credentials'`,
        [fixture.id],
      );
      await adminPg.query(
        `INSERT INTO accounts (user_id, provider_id, account_id, password_hash)
         VALUES ($1, 'credentials', $2, $3)`,
        [fixture.id, fixture.email, pwHash],
      );

      await adminPg.query(
        `DELETE FROM user_roles WHERE user_id = $1 AND company_id = $2`,
        [fixture.id, TEST_COMPANY_ID],
      );
      await adminPg.query(
        `INSERT INTO user_roles (user_id, role_id, company_id, driver_id)
         SELECT $1, id, $2, $3 FROM roles WHERE code = $4`,
        [fixture.id, TEST_COMPANY_ID, fixture.driverId, fixture.role],
      );
    }

    // Ensure supervisor baseline permissions are clean even if a prior interrupted test altered them
    await adminPg.query(
      `DELETE FROM role_permissions WHERE role_id = (SELECT id FROM roles WHERE code = 'supervisor')`,
    );
    await adminPg.query(
      `INSERT INTO role_permissions (role_id, permission_id)
       SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
         'dashboard:read','daily:read','daily:write_draft','daily:submit','daily:approve',
         'expenses:read','cod:read','fleet:read','reports:read'
       ) WHERE r.code = 'supervisor'`,
    );

    await adminPg.query(`DELETE FROM auth_lockouts WHERE key LIKE 'email:sec-%' OR key LIKE 'email:locktest-%'`);

    const app = createApiApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (adminPg) {
      const testIds = ROLE_FIXTURES.map((f) => f.id);
      await adminPg.query(`DELETE FROM sessions WHERE user_id = ANY($1::uuid[])`, [testIds]).catch(() => {});
      await adminPg.query(`DELETE FROM accounts WHERE user_id = ANY($1::uuid[])`, [testIds]).catch(() => {});
      await adminPg.query(`DELETE FROM idempotency_keys WHERE company_id = $1`, [TEST_COMPANY_ID]).catch(() => {});
      await adminPg.query(`DELETE FROM auth_lockouts WHERE key LIKE 'email:sec-%' OR key LIKE 'email:locktest-%' OR key = 'ip:127.0.0.1' OR key = 'ip:::ffff:127.0.0.1'`).catch(() => {});
      await adminPg.end();
    }
  });

  it('enforces CSP (no Google Fonts), strict security headers, no-store API cache, and 64KB body limits', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);

    const csp = res.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("font-src 'self' data:");
    expect(csp).toContain('https://apis.google.com');
    expect(csp).not.toContain('fonts.googleapis.com');
    expect(csp).not.toContain('fonts.gstatic.com');
    expect(csp).toContain("object-src 'none'");
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(res.headers.get('x-powered-by')).toBeNull();

    // 64KB body limit rejection
    const owner = await loginAs('owner');
    const hugeNotes = 'x'.repeat(70 * 1024);
    const largeRes = await owner.request('POST', '/api/daily-records', {
      body: {
        workDate: `${TEST_PERIOD}-01`,
        driverId: DRIVER_A_ID,
        dayType: 'workday',
        ordersReceived: 10,
        ordersDelivered: 10,
        ordersReturned: 0,
        notes: hugeNotes,
      },
    });
    expect(largeRes.status).toBe(413);
  });

  it('blocks unauthenticated access, verifies Firebase ID tokens server-side, rejects legacy hashes, enforces cookie flags, rate limits/lockout, logout & revocation', async () => {
    // 1. Unauthenticated protected endpoints rejected
    for (const ep of ['/api/dashboard', '/api/daily-records', '/api/audit-logs', '/api/artifacts', '/api/october-extract', '/api/admin/users']) {
      const r = await fetch(`${baseUrl}${ep}`);
      expect(r.status).toBe(401);
    }

    // 2. Legacy shared demo password pattern must always fail
    expect(verifyScryptPassword('legacy-password', 'itejahat_v1_salt:deadbeef')).toBe(false);
    const legacyProbe = await adminPg.query(
      "SELECT count(*)::int AS cnt FROM accounts WHERE password_hash LIKE 'itejahat_v1_salt:%'",
    );
    expect(legacyProbe.rows[0].cnt).toBe(0);

    // 3. Server-side Firebase ID token verification (checkRevoked = true)
    const ownerFixture = ROLE_FIXTURES[0];
    const verifySpy = vi.spyOn(adminAuth, 'verifyIdToken').mockResolvedValueOnce({
      uid: 'fb-uid-sec-owner',
      email: ownerFixture.email,
      name: 'Firebase Owner',
    } as never);

    const fbClient = new TestSessionClient(baseUrl);
    await fbClient.initCsrf();
    const fbOk = await fbClient.request('POST', '/api/auth/firebase', {
      headers: {
        Authorization: 'Bearer mock-valid-firebase-token',
        'X-Forwarded-Proto': 'https',
      },
    });
    expect(fbOk.status).toBe(200);
    expect(verifySpy).toHaveBeenCalledWith('mock-valid-firebase-token', true);
    expect(fbOk.data.user.roleCode).toBe('owner');

    // Verify HTTPS session cookie attributes (iframe-compatible CHIPS: HttpOnly; Secure; SameSite=None; Partitioned)
    const sessionCookieHeader = fbClient.lastSetCookies.find((c) => c.startsWith('itejahat_session='));
    expect(sessionCookieHeader).toBeDefined();
    expect(sessionCookieHeader).toContain('HttpOnly');
    expect(sessionCookieHeader).toContain('SameSite=None');
    expect(sessionCookieHeader).toContain('Partitioned');
    expect(sessionCookieHeader).toContain('Expires=');
    expect(sessionCookieHeader).toContain('Secure');

    // Verify HTTPS CSRF cookie attributes match iframe-compatible settings
    const csrfHttpsRes = await fetch(`${baseUrl}/api/auth/csrf`, {
      headers: { 'X-Forwarded-Proto': 'https' },
    });
    expect(csrfHttpsRes.status).toBe(200);
    const csrfSetCookies =
      (csrfHttpsRes.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
    const csrfCookieHeader = csrfSetCookies.find((c) => c.startsWith('itejahat_csrf='));
    expect(csrfCookieHeader).toBeDefined();
    expect(csrfCookieHeader).toContain('SameSite=None');
    expect(csrfCookieHeader).toContain('Partitioned');
    expect(csrfCookieHeader).toContain('Secure');
    expect(csrfCookieHeader).not.toContain('HttpOnly');

    // Revoked Firebase ID token rejected & logged
    verifySpy.mockRejectedValueOnce(new Error('auth/id-token-revoked'));
    const fbBadClient = new TestSessionClient(baseUrl);
    await fbBadClient.initCsrf();
    const fbFail = await fbBadClient.request('POST', '/api/auth/firebase', {
      headers: { Authorization: 'Bearer revoked-fb-token' },
    });
    expect(fbFail.status).toBe(401);

    // 4. Logout revokes session in PostgreSQL & invalidates cookie
    const logoutRes = await fbClient.request('POST', '/api/auth/logout');
    expect(logoutRes.status).toBe(200);
    const afterLogout = await fbClient.request('GET', '/api/dashboard');
    expect(afterLogout.status).toBe(401);

    // 5. Administrative session revocation immediately invalidates active session
    const ownerAdmin = await loginAs('owner');
    const opsClient = await loginAs('operations_manager');
    const opsUserId = ROLE_FIXTURES.find((f) => f.role === 'operations_manager')!.id;
    const revokeRes = await ownerAdmin.request('POST', `/api/admin/users/${opsUserId}/revoke-sessions`, {
      body: { reason: 'Security test session revocation' },
    });
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.data.revokedCount).toBeGreaterThanOrEqual(1);
    const opsAfterRevoke = await opsClient.request('GET', '/api/dashboard');
    expect(opsAfterRevoke.status).toBe(401);

    // 6. Login rate limiting & temporary lockout after 5 failures
    const lockEmail = `locktest-${runSeed}@test.itejahat.local`;
    const lockClient = new TestSessionClient(baseUrl);
    await lockClient.initCsrf();
    for (let i = 0; i < 4; i++) {
      const failRes = await lockClient.request('POST', '/api/auth/login', {
        body: { email: lockEmail, password: 'WrongPassword123!' },
      });
      expect(failRes.status).toBe(401);
    }
    const fifthFail = await lockClient.request('POST', '/api/auth/login', {
      body: { email: lockEmail, password: 'WrongPassword123!' },
    });
    expect(fifthFail.status).toBe(429);
    expect(fifthFail.data.code).toBe('AUTH_LOCKED_OUT');
    expect(Number(fifthFail.headers.get('retry-after'))).toBeGreaterThan(0);

    // Subsequent attempt remains locked out
    const blockedRes = await lockClient.request('POST', '/api/auth/login', {
      body: { email: lockEmail, password: 'WrongPassword123!' },
    });
    expect(blockedRes.status).toBe(429);

    // Clear IP lockout from this localhost suite so subsequent role logins proceed cleanly
    await adminPg.query(`DELETE FROM auth_lockouts WHERE key LIKE 'ip:%' OR key = $1`, [`email:${lockEmail}`]);

    // Verify auth audit logs recorded login, login_failed, lockout_triggered, logout, session_revoked
    const auditActionsRes = await adminPg.query(
      `SELECT DISTINCT action FROM audit_logs WHERE action IN (
         'auth.login', 'auth.login_failed', 'auth.lockout_triggered', 'auth.logout', 'auth.session_revoked'
       )`,
    );
    const loggedActions = new Set(auditActionsRes.rows.map((r) => r.action));
    expect(loggedActions.has('auth.login')).toBe(true);
    expect(loggedActions.has('auth.login_failed')).toBe(true);
    expect(loggedActions.has('auth.lockout_triggered')).toBe(true);
    expect(loggedActions.has('auth.logout')).toBe(true);
    expect(loggedActions.has('auth.session_revoked')).toBe(true);
  });

  it('blocks missing/mismatched CSRF tokens, untrusted Origins, and client-supplied privilege/tenant overrides', async () => {
    const owner = await loginAs('owner');

    // Missing CSRF token
    const noCsrf = await owner.request('POST', '/api/daily-records', {
      skipCsrf: true,
      body: { workDate: `${TEST_PERIOD}-02`, driverId: DRIVER_A_ID, dayType: 'leave', ordersReceived: 0, ordersDelivered: 0, ordersReturned: 0 },
    });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.data.code).toBe('CSRF_VALIDATION_FAILED');

    // Wrong CSRF header
    const badCsrf = await owner.request('POST', '/api/daily-records', {
      headers: { 'X-CSRF-Token': '0'.repeat(64) },
      body: { workDate: `${TEST_PERIOD}-02`, driverId: DRIVER_A_ID, dayType: 'leave', ordersReceived: 0, ordersDelivered: 0, ordersReturned: 0 },
    });
    expect(badCsrf.status).toBe(403);

    // Untrusted Origin header
    const badOrigin = await owner.request('POST', '/api/daily-records', {
      headers: { Origin: 'https://attacker.example.com' },
      body: { workDate: `${TEST_PERIOD}-02`, driverId: DRIVER_A_ID, dayType: 'leave', ordersReceived: 0, ordersDelivered: 0, ordersReturned: 0 },
    });
    expect(badOrigin.status).toBe(403);
    expect(badOrigin.data.code).toBe('CSRF_ORIGIN_MISMATCH');

    // Privilege / company tampering in body
    for (const forbidden of [
      { companyId: '00000000-0000-4000-8000-000000000001' },
      { roleCode: 'owner' },
      { userId: '00000000-0000-4000-8000-000000000011' },
      { status: 'locked' },
      { ruleId: '00000000-0000-4000-8000-000000000101' },
    ]) {
      const tamper = await owner.request('POST', '/api/daily-records', {
        body: {
          workDate: `${TEST_PERIOD}-02`,
          driverId: DRIVER_A_ID,
          dayType: 'leave',
          ordersReceived: 0,
          ordersDelivered: 0,
          ordersReturned: 0,
          ...forbidden,
        },
      });
      expect(tamper.status).toBe(403);
    }

    // Untrusted CORS preflight blocked, trusted Cloud Run X-Forwarded-Host Origin allowed
    const badOptions = await fetch(`${baseUrl}/api/daily-records`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.com' },
    });
    expect(badOptions.status).toBe(403);
    expect(badOptions.headers.get('access-control-allow-origin')).toBeNull();

    const fwdHost = 'c9mq-prod-test.europe-west2.run.app';
    const goodOptions = await fetch(`${baseUrl}/api/daily-records`, {
      method: 'OPTIONS',
      headers: {
        Origin: `https://${fwdHost}`,
        'X-Forwarded-Host': fwdHost,
      },
    });
    expect(goodOptions.status).toBe(204);
    expect(goodOptions.headers.get('access-control-allow-origin')).toBe(`https://${fwdHost}`);
    expect(goodOptions.headers.get('access-control-allow-credentials')).toBe('true');
  });

  it('enforces RBAC across ALL 8 roles, Driver personal isolation, Auditor zero-mutation, and Owner protection against System Admin', async () => {
    const owner = await loginAs('owner');
    const sysAdmin = await loginAs('system_admin');
    const opsMgr = await loginAs('operations_manager');
    const accountant = await loginAs('accountant');
    const fleetMgr = await loginAs('fleet_manager');
    const supervisor = await loginAs('supervisor');
    const driver = await loginAs('driver');
    const auditor = await loginAs('auditor');

    // Seed a Driver B record as Owner so we can verify Driver A cannot read or mutate Driver B's data
    const driverBRes = await owner.request('POST', '/api/daily-records', {
      body: {
        workDate: `${TEST_PERIOD}-05`,
        driverId: DRIVER_B_ID,
        dayType: 'workday',
        ordersReceived: 20,
        ordersDelivered: 18,
        ordersReturned: 2,
        codCollectedAed: '900.00',
        codDepositedAed: '900.00',
        cancelCashAed: '0.00',
        notes: `${runPrefix}-driverB`,
      },
    });
    expect(driverBRes.status).toBe(201);
    const driverBRecId = driverBRes.data.record.id as string;

    // 1. Driver: personal data only, cannot write/read/transition Driver B, cannot approve/lock/audit/admin
    const drvCreateOwn = await driver.request('POST', '/api/daily-records', {
      body: {
        workDate: `${TEST_PERIOD}-05`,
        dayType: 'workday',
        ordersReceived: 25,
        ordersDelivered: 22,
        ordersReturned: 3,
        codCollectedAed: '1250.00',
        codDepositedAed: '1250.00',
        cancelCashAed: '50.00',
        notes: `${runPrefix}-driverA`,
      },
    });
    expect(drvCreateOwn.status).toBe(201);
    const driverARecId = drvCreateOwn.data.record.id as string;
    expect(drvCreateOwn.data.record.driverId).toBe(DRIVER_A_ID);

    const drvReadList = await driver.request('GET', `/api/daily-records?period=${TEST_PERIOD}`);
    expect(drvReadList.status).toBe(200);
    expect(drvReadList.data.records.every((r: { driverId: string }) => r.driverId === DRIVER_A_ID)).toBe(true);
    expect(drvReadList.data.records.some((r: { id: string }) => r.id === driverBRecId)).toBe(false);

    const drvDash = await driver.request('GET', `/api/dashboard?period=${TEST_PERIOD}`);
    expect(drvDash.status).toBe(200);
    expect(drvDash.data.scopedToDriverId).toBe(DRIVER_A_ID);

    // Driver spoofing Driver B ID in POST / PUT / submit blocked with 403
    expect(
      (
        await driver.request('POST', '/api/daily-records', {
          body: {
            workDate: `${TEST_PERIOD}-06`,
            driverId: DRIVER_B_ID,
            dayType: 'leave',
            ordersReceived: 0,
            ordersDelivered: 0,
            ordersReturned: 0,
          },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await driver.request('PUT', `/api/daily-records/${driverBRecId}`, {
          body: {
            workDate: `${TEST_PERIOD}-05`,
            driverId: DRIVER_B_ID,
            dayType: 'leave',
            ordersReceived: 0,
            ordersDelivered: 0,
            ordersReturned: 0,
          },
        })
      ).status,
    ).toBe(403);
    expect((await driver.request('POST', `/api/daily-records/${driverBRecId}/submit`)).status).toBe(403);

    // Driver submits own record, cannot approve/lock/audit/admin
    expect((await driver.request('POST', `/api/daily-records/${driverARecId}/submit`)).status).toBe(200);
    expect((await driver.request('POST', `/api/daily-records/${driverARecId}/approve`)).status).toBe(403);
    expect((await driver.request('POST', `/api/daily-records/${driverARecId}/lock`)).status).toBe(403);
    expect((await driver.request('GET', '/api/audit-logs')).status).toBe(403);
    expect((await driver.request('GET', '/api/admin/users')).status).toBe(403);

    // 2. Auditor: read access works, ALL mutations return 403
    expect((await auditor.request('GET', `/api/dashboard?period=${TEST_PERIOD}`)).status).toBe(200);
    expect((await auditor.request('GET', `/api/daily-records?period=${TEST_PERIOD}`)).status).toBe(200);
    expect((await auditor.request('GET', '/api/audit-logs')).status).toBe(200);
    expect((await auditor.request('GET', '/api/artifacts')).status).toBe(200);
    expect(
      (
        await auditor.request('POST', '/api/daily-records', {
          body: { workDate: `${TEST_PERIOD}-07`, driverId: DRIVER_A_ID, dayType: 'leave', ordersReceived: 0, ordersDelivered: 0, ordersReturned: 0 },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await auditor.request('PUT', `/api/daily-records/${driverARecId}`, {
          body: { workDate: `${TEST_PERIOD}-05`, driverId: DRIVER_A_ID, dayType: 'leave', ordersReceived: 0, ordersDelivered: 0, ordersReturned: 0 },
        })
      ).status,
    ).toBe(403);
    expect((await auditor.request('POST', `/api/daily-records/${driverARecId}/submit`)).status).toBe(403);
    expect((await auditor.request('POST', `/api/daily-records/${driverARecId}/approve`)).status).toBe(403);
    expect((await auditor.request('POST', `/api/daily-records/${driverARecId}/lock`)).status).toBe(403);
    expect((await auditor.request('GET', '/api/admin/users')).status).toBe(403);

    // 3. Fleet Manager: read allowed, daily mutations & admin blocked
    expect((await fleetMgr.request('GET', '/api/dashboard')).status).toBe(200);
    expect((await fleetMgr.request('GET', '/api/audit-logs')).status).toBe(200);
    expect(
      (
        await fleetMgr.request('POST', '/api/daily-records', {
          body: { workDate: `${TEST_PERIOD}-08`, driverId: DRIVER_A_ID, dayType: 'leave', ordersReceived: 0, ordersDelivered: 0, ordersReturned: 0 },
        })
      ).status,
    ).toBe(403);
    expect((await fleetMgr.request('POST', `/api/daily-records/${driverARecId}/approve`)).status).toBe(403);

    // 4. Accountant: cannot write draft, CAN approve & lock submitted record
    expect(
      (
        await accountant.request('POST', '/api/daily-records', {
          body: { workDate: `${TEST_PERIOD}-08`, driverId: DRIVER_A_ID, dayType: 'leave', ordersReceived: 0, ordersDelivered: 0, ordersReturned: 0 },
        })
      ).status,
    ).toBe(403);
    expect((await accountant.request('POST', `/api/daily-records/${driverARecId}/approve`)).status).toBe(200);
    expect((await accountant.request('POST', `/api/daily-records/${driverARecId}/lock`)).status).toBe(200);

    // 5. Supervisor & Operations Manager boundaries
    expect((await supervisor.request('GET', '/api/audit-logs')).status).toBe(403);
    expect((await supervisor.request('POST', `/api/daily-records/${driverBRecId}/lock`)).status).toBe(403);
    expect((await supervisor.request('POST', `/api/daily-records/${driverBRecId}/submit`)).status).toBe(200);
    expect((await opsMgr.request('POST', `/api/daily-records/${driverBRecId}/approve`)).status).toBe(200);
    expect((await opsMgr.request('POST', `/api/daily-records/${driverBRecId}/lock`)).status).toBe(200);
    expect((await opsMgr.request('GET', '/api/admin/users')).status).toBe(403);

    // 6. System Admin: manages users/permissions, MUST NOT replace/demote/revoke/elevate Owner
    const ownerId = ROLE_FIXTURES.find((f) => f.role === 'owner')!.id;
    const supervisorId = ROLE_FIXTURES.find((f) => f.role === 'supervisor')!.id;

    expect((await sysAdmin.request('GET', '/api/admin/users')).status).toBe(200);
    // Cannot demote owner
    expect(
      (
        await sysAdmin.request('POST', `/api/admin/users/${ownerId}/role`, {
          body: { roleCode: 'auditor', reason: 'Unauthorized demotion test' },
        })
      ).status,
    ).toBe(403);
    // Cannot assign owner role to another user
    expect(
      (
        await sysAdmin.request('POST', `/api/admin/users/${supervisorId}/role`, {
          body: { roleCode: 'owner', reason: 'Unauthorized elevation test' },
        })
      ).status,
    ).toBe(403);
    // Cannot revoke owner sessions
    expect(
      (
        await sysAdmin.request('POST', `/api/admin/users/${ownerId}/revoke-sessions`, {
          body: { reason: 'Unauthorized owner session revocation' },
        })
      ).status,
    ).toBe(403);
    // Cannot modify owner permissions or grant privileged permissions
    expect(
      (
        await sysAdmin.request('PUT', '/api/admin/roles/owner/permissions', {
          body: { permissionCodes: ['dashboard:read'], reason: 'Unauthorized owner perm tamper' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await sysAdmin.request('PUT', '/api/admin/roles/supervisor/permissions', {
          body: { permissionCodes: ['dashboard:read', 'closing:reopen'], reason: 'Unauthorized privilege escalation' },
        })
      ).status,
    ).toBe(403);

    // Owner CAN assign role and change permissions, producing audit logs (then restore cleanly)
    const ownerRoleUpdate = await owner.request('POST', `/api/admin/users/${supervisorId}/role`, {
      body: { roleCode: 'operations_manager', reason: 'Security test promotion' },
    });
    expect(ownerRoleUpdate.status).toBe(200);
    const ownerRoleRestore = await owner.request('POST', `/api/admin/users/${supervisorId}/role`, {
      body: { roleCode: 'supervisor', reason: 'Security test restore' },
    });
    expect(ownerRoleRestore.status).toBe(200);

    const ownerPermUpdate = await owner.request('PUT', '/api/admin/roles/supervisor/permissions', {
      body: {
        permissionCodes: [
          'dashboard:read',
          'daily:read',
          'daily:write_draft',
          'daily:submit',
          'daily:approve',
          'expenses:read',
          'cod:read',
          'fleet:read',
          'reports:read',
        ],
        reason: 'Verified owner permission update audit',
      },
    });
    expect(ownerPermUpdate.status).toBe(200);

    const rbacAudits = await adminPg.query(
      `SELECT DISTINCT action FROM audit_logs WHERE company_id = $1 AND action IN ('rbac.role_assigned', 'rbac.permission_changed', 'authz.denied')`,
      [TEST_COMPANY_ID],
    );
    const rbacActions = new Set(rbacAudits.rows.map((r) => r.action));
    expect(rbacActions.has('rbac.role_assigned')).toBe(true);
    expect(rbacActions.has('rbac.permission_changed')).toBe(true);
    expect(rbacActions.has('authz.denied')).toBe(true);
  });

  it('prevents duplicate submissions via Idempotency-Key, guarantees zero partial writes on failure, and blocks direct API mutation of locked records', async () => {
    const owner = await loginAs('owner');

    // 1. Transactional atomicity: invalid order balance must leave zero rows
    const badDate = `${TEST_PERIOD}-12`;
    const badCreate = await owner.request('POST', '/api/daily-records', {
      body: {
        workDate: badDate,
        driverId: DRIVER_A_ID,
        dayType: 'workday',
        ordersReceived: 20,
        ordersDelivered: 10,
        ordersReturned: 5,
        codCollectedAed: '500.00',
        codDepositedAed: '500.00',
        cancelCashAed: '0.00',
        notes: `${runPrefix}-atomic-fail`,
      },
    });
    expect(badCreate.status).toBe(400);

    const partialCheck = await adminPg.query(
      `SELECT
         (SELECT count(*)::int FROM daily_work_records WHERE company_id = $1 AND work_date = $2::date) AS dwr,
         (SELECT count(*)::int FROM income_entries WHERE company_id = $1 AND entry_date = $2::date) AS inc,
         (SELECT count(*)::int FROM expense_entries WHERE company_id = $1 AND entry_date = $2::date) AS exp,
         (SELECT count(*)::int FROM cod_transactions WHERE company_id = $1 AND tx_date = $2::date) AS cod`,
      [TEST_COMPANY_ID, badDate],
    );
    expect(partialCheck.rows[0]).toEqual({ dwr: 0, inc: 0, exp: 0, cod: 0 });

    // 2. Idempotency-Key duplicate-submit prevention
    const idemKey = `create-${runSeed}-${crypto.randomUUID()}`;
    const validPayload = {
      workDate: `${TEST_PERIOD}-13`,
      driverId: DRIVER_A_ID,
      dayType: 'workday',
      ordersReceived: 30,
      ordersDelivered: 25,
      ordersReturned: 5,
      codCollectedAed: '1500.00',
      codDepositedAed: '1500.00',
      cancelCashAed: '25.00',
      notes: `${runPrefix}-idem`,
    };

    const first = await owner.request('POST', '/api/daily-records', {
      headers: { 'Idempotency-Key': idemKey },
      body: validPayload,
    });
    expect(first.status).toBe(201);
    expect(first.headers.get('x-idempotent-replay')).toBeNull();
    const createdId = first.data.record.id as string;

    const replay = await owner.request('POST', '/api/daily-records', {
      headers: { 'Idempotency-Key': idemKey },
      body: validPayload,
    });
    expect(replay.status).toBe(201);
    expect(replay.headers.get('x-idempotent-replay')).toBe('true');
    expect(replay.data.record.id).toBe(createdId);

    // Same key with different payload returns 409 conflict
    const conflict = await owner.request('POST', '/api/daily-records', {
      headers: { 'Idempotency-Key': idemKey },
      body: { ...validPayload, ordersDelivered: 24, ordersReturned: 6 },
    });
    expect(conflict.status).toBe(409);
    expect(conflict.data.code).toBe('IDEMPOTENCY_KEY_CONFLICT');

    // Verify exact single record & single ledger rows created
    const ledgerCount = await adminPg.query(
      `SELECT
         (SELECT count(*)::int FROM daily_work_records WHERE id = $1::uuid) AS dwr,
         (SELECT count(*)::int FROM income_entries WHERE daily_work_record_id = $1::uuid) AS inc,
         (SELECT count(*)::int FROM expense_entries WHERE daily_work_record_id = $1::uuid) AS exp,
         (SELECT count(*)::int FROM cod_transactions WHERE daily_work_record_id = $1::uuid) AS cod,
         (SELECT count(*)::int FROM audit_logs WHERE entity_id = $1::text AND action = 'daily_work.created') AS aud`,
      [createdId],
    );
    expect(ledgerCount.rows[0]).toEqual({ dwr: 1, inc: 1, exp: 2, cod: 1, aud: 1 });

    // 3. Submit -> Approve -> Lock -> Verify locked record rejects direct API mutations
    expect((await owner.request('POST', `/api/daily-records/${createdId}/submit`)).status).toBe(200);
    expect((await owner.request('POST', `/api/daily-records/${createdId}/approve`)).status).toBe(200);
    expect((await owner.request('POST', `/api/daily-records/${createdId}/lock`)).status).toBe(200);

    const mutateById = await owner.request('PUT', `/api/daily-records/${createdId}`, {
      body: { ...validPayload, ordersDelivered: 20, ordersReturned: 10 },
    });
    expect(mutateById.status).toBe(409);
    expect(mutateById.data.code).toBe('RECORD_LOCKED');

    const mutateByDate = await owner.request('POST', '/api/daily-records', {
      body: { ...validPayload, ordersDelivered: 20, ordersReturned: 10 },
    });
    expect(mutateByDate.status).toBe(409);
    expect(mutateByDate.data.code).toBe('RECORD_LOCKED');
  });

  it('provisions sales rep credentials in accounts table, activates existing emails, enforces scoped accessPolicy on login, and revokes sessions on reset', async () => {
    const owner = await loginAs('owner');
    const repEmail = `rep-${runSeed}@test.itejahat.local`;
    const repPass1 = `RepPass!${crypto.randomBytes(6).toString('hex')}`;
    const repPass2 = `RepPass!${crypto.randomBytes(6).toString('hex')}`;
    const repPass3 = `RepPass!${crypto.randomBytes(6).toString('hex')}`;
    let repUserId = '';

    try {
      // 1. Owner creates a brand-new sales rep account with scoped tabs
      const createRes = await owner.request('POST', '/api/team/reps', {
        body: {
          name: 'Remote Sales Rep Test',
          email: repEmail,
          password: repPass1,
          allowedTabs: ['intake', 'merchants', 'marketing'],
          viewAllLeads: false,
          canSendMarketing: true,
        },
      });
      expect(createRes.status).toBe(201);
      expect(createRes.data.member.hasPassword).toBe(true);
      expect(createRes.data.member.activatedExisting).toBe(false);
      repUserId = createRes.data.member.id as string;

      // 2. Listing team members succeeds and reports hasPassword = true from accounts table
      const listRes = await owner.request('GET', '/api/team/reps');
      expect(listRes.status).toBe(200);
      const listed = (listRes.data.members as Array<{ id: string; hasPassword: boolean; accessPolicy: { allowedTabs: string[] } }>).find(
        (m) => m.id === repUserId,
      );
      expect(listed?.hasPassword).toBe(true);
      expect(listed?.accessPolicy?.allowedTabs).toEqual(['intake', 'merchants', 'marketing']);

      // 3. New rep signs in immediately with email/password and receives scoped accessPolicy + auditor role
      const repClient1 = new TestSessionClient(baseUrl);
      await repClient1.initCsrf();
      const login1 = await repClient1.request('POST', '/api/auth/login', {
        body: { email: repEmail, password: repPass1 },
      });
      expect(login1.status).toBe(200);
      expect(login1.data.user.roleCode).toBe('auditor');
      expect(login1.data.user.accessPolicy.allowedTabs).toEqual(['intake', 'merchants', 'marketing']);
      expect(login1.data.user.accessPolicy.viewAllLeads).toBe(false);

      // 4. Rep cannot manage team or mutate financial records
      expect((await repClient1.request('GET', '/api/team/reps')).status).toBe(403);
      expect(
        (
          await repClient1.request('POST', '/api/daily-records', {
            body: {
              workDate: `${TEST_PERIOD}-15`,
              driverId: DRIVER_A_ID,
              dayType: 'leave',
              ordersReceived: 0,
              ordersDelivered: 0,
              ordersReturned: 0,
            },
          })
        ).status,
      ).toBe(403);

      // 5. Re-activating the SAME existing email rotates password, updates tabs, and revokes old session
      const reactivateRes = await owner.request('POST', '/api/team/reps', {
        body: {
          name: 'Remote Sales Rep Updated',
          email: repEmail,
          password: repPass2,
          allowedTabs: ['intake', 'academy'],
          viewAllLeads: false,
          canSendMarketing: false,
        },
      });
      expect(reactivateRes.status).toBe(200);
      expect(reactivateRes.data.member.activatedExisting).toBe(true);
      expect((await repClient1.request('GET', '/api/dashboard')).status).toBe(401);

      const repClient2 = new TestSessionClient(baseUrl);
      await repClient2.initCsrf();
      const login2 = await repClient2.request('POST', '/api/auth/login', {
        body: { email: repEmail, password: repPass2 },
      });
      expect(login2.status).toBe(200);
      expect(login2.data.user.accessPolicy.allowedTabs).toEqual(['intake', 'academy']);
      expect(login2.data.user.accessPolicy.canSendMarketing).toBe(false);

      // 6. Reset password updates accounts table and revokes previous session
      const resetRes = await owner.request('POST', `/api/team/reps/${repUserId}/reset-password`, {
        body: { password: repPass3 },
      });
      expect(resetRes.status).toBe(200);
      expect(resetRes.data.hasPassword).toBe(true);
      expect((await repClient2.request('GET', '/api/dashboard')).status).toBe(401);

      const repClient3 = new TestSessionClient(baseUrl);
      await repClient3.initCsrf();
      const login3 = await repClient3.request('POST', '/api/auth/login', {
        body: { email: repEmail, password: repPass3 },
      });
      expect(login3.status).toBe(200);

      // 7. Managed sales rep (allowedTabs: ['intake', 'academy']) is blocked from unassigned tabs & accounting endpoints
      for (const blockedEp of [
        '/api/dashboard',
        '/api/daily-records',
        '/api/audit-logs',
        '/api/artifacts',
        '/api/commissions',
        '/api/discovery',
        '/api/onboarding',
        '/api/marketing',
      ]) {
        expect((await repClient3.request('GET', blockedEp)).status).toBe(403);
      }

      // 8. Driver is blocked from commissions and initial data seed
      const driverClient = await loginAs('driver');
      expect((await driverClient.request('GET', '/api/commissions')).status).toBe(403);
      expect(
        (
          await driverClient.request('POST', '/api/commissions/rules', {
            body: {
              ruleName: 'Unauthorized Driver Rule',
              amountAed: 99,
              effectiveFrom: '2026-12-01',
            },
          })
        ).status,
      ).toBe(403);
      expect((await driverClient.request('POST', '/api/platform/seed-defaults')).status).toBe(403);

      // 9. Cross-rep merchant ownership isolation (viewAllLeads: false cannot read/update another user's merchant)
      const ownerMerchantRes = await owner.request('POST', '/api/merchants', {
        body: {
          name: `Owner Scoped Merchant ${runSeed}`,
          emirate: 'Dubai',
        },
      });
      expect(ownerMerchantRes.status).toBe(201);
      const ownerMerchantId = ownerMerchantRes.data.merchant.id as string;
      try {
        expect((await repClient3.request('GET', `/api/merchants/${ownerMerchantId}`)).status).toBe(403);
        expect(
          (
            await repClient3.request('PATCH', `/api/merchants/${ownerMerchantId}`, {
              body: { notes: 'Unauthorized rep modification' },
            })
          ).status,
        ).toBe(403);
        expect(
          (
            await repClient3.request('POST', `/api/merchants/${ownerMerchantId}/activities`, {
              body: { activityType: 'note', subject: 'Unauthorized note' },
            })
          ).status,
        ).toBe(403);
      } finally {
        await adminPg.query(`DELETE FROM merchants WHERE id = $1::uuid`, [ownerMerchantId]).catch(() => {});
      }
    } finally {
      if (repUserId) {
        await adminPg.query(`DELETE FROM sessions WHERE user_id = $1::uuid`, [repUserId]).catch(() => {});
        await adminPg.query(`DELETE FROM accounts WHERE user_id = $1::uuid`, [repUserId]).catch(() => {});
        await adminPg.query(`DELETE FROM user_roles WHERE user_id = $1::uuid`, [repUserId]).catch(() => {});
        await adminPg.query(`DELETE FROM users WHERE id = $1::uuid`, [repUserId]).catch(() => {});
        await adminPg
          .query(
            `UPDATE system_settings
             SET setting_value = setting_value - $2
             WHERE company_id = $1 AND setting_key = 'sales_rep_access_policy'`,
            [TEST_COMPANY_ID, repUserId],
          )
          .catch(() => {});
      }
      await adminPg.query(`DELETE FROM auth_lockouts WHERE key = $1`, [`email:${repEmail}`]).catch(() => {});
    }
  });

  async function createScopedRep(
    owner: TestSessionClient,
    tag: string,
    opts: { allowedTabs: string[]; viewAllLeads: boolean; canSendMarketing: boolean },
  ) {
    const email = `${tag}-${runSeed}-${crypto.randomBytes(2).toString('hex')}@test.itejahat.local`;
    const password = `P2Pass!${crypto.randomBytes(6).toString('hex')}`;
    const res = await owner.request('POST', '/api/team/reps', {
      body: {
        name: `Phase2 Rep ${tag}`,
        email,
        password,
        allowedTabs: opts.allowedTabs,
        viewAllLeads: opts.viewAllLeads,
        canSendMarketing: opts.canSendMarketing,
      },
    });
    expect(res.status).toBe(201);
    const userId = res.data.member.id as string;
    const client = new TestSessionClient(baseUrl);
    await client.initCsrf();
    const loginRes = await client.request('POST', '/api/auth/login', {
      body: { email, password },
    });
    expect(loginRes.status).toBe(200);
    return { userId, email, client, policy: res.data.member.accessPolicy as { allowedTabs: string[] } };
  }

  async function cleanupRep(userId: string, email: string) {
    if (userId) {
      await adminPg.query(`DELETE FROM sessions WHERE user_id = $1::uuid`, [userId]).catch(() => {});
      await adminPg.query(`DELETE FROM accounts WHERE user_id = $1::uuid`, [userId]).catch(() => {});
      await adminPg.query(`DELETE FROM user_roles WHERE user_id = $1::uuid`, [userId]).catch(() => {});
      await adminPg.query(`DELETE FROM users WHERE id = $1::uuid`, [userId]).catch(() => {});
      await adminPg
        .query(
          `UPDATE system_settings
           SET setting_value = setting_value - $2
           WHERE company_id = $1 AND setting_key = 'sales_rep_access_policy'`,
          [TEST_COMPANY_ID, userId],
        )
        .catch(() => {});
    }
    if (email) {
      await adminPg.query(`DELETE FROM auth_lockouts WHERE key = $1`, [`email:${email}`]).catch(() => {});
    }
  }

  it('Rule 1: GET /api/platform-tools/datasets is owner-only (even when rep has calculator tab)', async () => {
    const owner = await loginAs('owner');
    const sysAdmin = await loginAs('system_admin');
    const accountant = await loginAs('accountant');
    const auditor = await loginAs('auditor');
    const driver = await loginAs('driver');
    let rep: Awaited<ReturnType<typeof createScopedRep>> | null = null;

    try {
      expect((await owner.request('GET', '/api/platform-tools/datasets')).status).toBe(200);
      expect((await sysAdmin.request('GET', '/api/platform-tools/datasets')).status).toBe(403);
      expect((await accountant.request('GET', '/api/platform-tools/datasets')).status).toBe(403);
      expect((await auditor.request('GET', '/api/platform-tools/datasets')).status).toBe(403);
      expect((await driver.request('GET', '/api/platform-tools/datasets')).status).toBe(403);

      rep = await createScopedRep(owner, 'datasets', {
        allowedTabs: ['calculator', 'merchants'],
        viewAllLeads: false,
        canSendMarketing: false,
      });
      expect((await rep.client.request('GET', '/api/platform-tools/datasets')).status).toBe(403);

      const updateRes = await owner.request('PATCH', `/api/team/reps/${rep.userId}`, {
        body: { allowedTabs: ['merchants', 'calculator'] },
      });
      expect(updateRes.status).toBe(200);
      expect((await rep.client.request('GET', '/api/platform-tools/datasets')).status).toBe(403);
    } finally {
      if (rep) await cleanupRep(rep.userId, rep.email);
    }
  });

  it('Rule 2: all /api/commissions* routes and commission data fields are owner-only (even when rep requests commissions tab)', async () => {
    const owner = await loginAs('owner');
    const sysAdmin = await loginAs('system_admin');
    const accountant = await loginAs('accountant');
    const opsManager = await loginAs('operations_manager');
    const auditor = await loginAs('auditor');
    const driver = await loginAs('driver');
    const fakeUuid = '00000000-0000-4000-8000-000000000099';
    let rep: Awaited<ReturnType<typeof createScopedRep>> | null = null;
    let repMerchantId = '';

    try {
      expect((await owner.request('GET', '/api/commissions')).status).toBe(200);

      for (const nonOwner of [sysAdmin, accountant, opsManager, auditor, driver]) {
        expect((await nonOwner.request('GET', '/api/commissions')).status).toBe(403);
        expect(
          (
            await nonOwner.request('POST', '/api/commissions/rules', {
              body: { ruleName: 'Unauthorized Rule', amountAed: 99, effectiveFrom: '2026-12-01' },
            })
          ).status,
        ).toBe(403);
        expect(
          (
            await nonOwner.request('POST', '/api/commissions/orders', {
              body: {
                merchantId: fakeUuid,
                trackingNo: 'UNAUTH-TRK',
                orderDate: '2026-12-01',
                orderStatus: 'eligible',
              },
            })
          ).status,
        ).toBe(403);
        expect(
          (
            await nonOwner.request('PATCH', `/api/commissions/orders/${fakeUuid}`, {
              body: { orderStatus: 'eligible' },
            })
          ).status,
        ).toBe(403);
        expect(
          (
            await nonOwner.request('PATCH', `/api/commissions/ledger/${fakeUuid}`, {
              body: { status: 'paid' },
            })
          ).status,
        ).toBe(403);
      }

      // Even if a rep request includes 'commissions' in allowedTabs, backend strips it and blocks all commission data
      rep = await createScopedRep(owner, 'comm-rep', {
        allowedTabs: ['commissions', 'merchants', 'bi', 'assistant'],
        viewAllLeads: false,
        canSendMarketing: false,
      });
      expect(rep.policy.allowedTabs).not.toContain('commissions');
      expect((await rep.client.request('GET', '/api/commissions')).status).toBe(403);
      expect(
        (
          await rep.client.request('POST', '/api/commissions/rules', {
            body: { ruleName: 'Rep Rule', amountAed: 20, effectiveFrom: '2026-12-01' },
          })
        ).status,
      ).toBe(403);

      const mCreate = await rep.client.request('POST', '/api/merchants', {
        body: { name: `Commission Isolated Store ${runSeed}`, emirate: 'Dubai' },
      });
      expect(mCreate.status).toBe(201);
      repMerchantId = mCreate.data.merchant.id as string;

      const listRes = await rep.client.request('GET', '/api/merchants');
      expect(listRes.status).toBe(200);
      const found = (listRes.data.merchants as Array<{ id: string; commission_earned_fils: number | null }>).find(
        (m) => m.id === repMerchantId,
      );
      expect(found?.commission_earned_fils).toBeNull();

      const detailRes = await rep.client.request('GET', `/api/merchants/${repMerchantId}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.data.commissions).toEqual([]);

      const biRes = await rep.client.request('GET', '/api/bi/summary');
      expect(biRes.status).toBe(200);
      expect(biRes.data.kpis.earnedCommissionFils).toBe(0);
      expect(biRes.data.kpis.paidCommissionFils).toBe(0);
      expect(biRes.data.kpis.outstandingCommissionFils).toBe(0);
      expect(biRes.data.kpis.activeRateFils).toBe(0);
      expect(biRes.data.kpis.activeRuleName).toBe('');

      const asstComm = await rep.client.request('POST', '/api/assistant/query', {
        body: { question: 'estimate my commission', lang: 'en' },
      });
      expect(asstComm.status).toBe(403);

      const asstGen = await rep.client.request('POST', '/api/assistant/query', {
        body: { question: 'summary', lang: 'en' },
      });
      expect(asstGen.status).toBe(200);
      expect(String(asstGen.data.answer).toLowerCase()).not.toContain('commission');
    } finally {
      if (repMerchantId) {
        await adminPg.query(`DELETE FROM merchants WHERE id = $1::uuid`, [repMerchantId]).catch(() => {});
      }
      if (rep) await cleanupRep(rep.userId, rep.email);
    }
  });

  it('Rule 3: default-deny blocks non-owner without an access policy on all platform and CRM routes', async () => {
    const unmanagedAuditor = await loginAs('auditor');
    const fakeUuid = '00000000-0000-4000-8000-000000000098';

    for (const ep of [
      '/api/bi/summary',
      '/api/notifications',
      '/api/merchants',
      '/api/merchants/import/batches',
      '/api/onboarding',
      '/api/discovery',
      '/api/marketing',
      '/api/commissions',
    ]) {
      expect((await unmanagedAuditor.request('GET', ep)).status).toBe(403);
    }
    expect((await unmanagedAuditor.request('POST', '/api/notifications/read-all')).status).toBe(403);
    expect(
      (
        await unmanagedAuditor.request('POST', '/api/merchants/import/preview', {
          body: { filename: 'probe.csv', sourceType: 'csv', rows: [{ name: 'Probe', phone: '+971500009999' }] },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await unmanagedAuditor.request('PATCH', `/api/crm/activities/${fakeUuid}`, {
          body: { completed: true },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await unmanagedAuditor.request('POST', '/api/marketing/suppressions', {
          body: { contactValue: '+971500009999', channel: 'all', reason: 'probe' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await unmanagedAuditor.request('POST', '/api/assistant/query', {
          body: { question: 'summary', lang: 'en' },
        })
      ).status,
    ).toBe(403);
  });

  it('Rule 4: enforces cross-rep isolation on merchants, activities, onboarding, BI summary, and import duplicate preview', async () => {
    const owner = await loginAs('owner');
    const ownerPhone = `+97150${String(Math.floor(1000000 + Math.random() * 8999999))}`;
    let rep: Awaited<ReturnType<typeof createScopedRep>> | null = null;
    let ownerMerchantId = '';
    let ownerActivityId = '';
    let repMerchantId = '';

    try {
      const ownerMRes = await owner.request('POST', '/api/merchants', {
        body: { name: `Phase2 Secret Owner Store ${runSeed}`, phoneRaw: ownerPhone, emirate: 'Dubai', priority: 'high' },
      });
      expect(ownerMRes.status).toBe(201);
      ownerMerchantId = ownerMRes.data.merchant.id as string;

      const ownerActRes = await owner.request('POST', `/api/merchants/${ownerMerchantId}/activities`, {
        body: { activityType: 'task', subject: 'Owner private task' },
      });
      expect(ownerActRes.status).toBe(201);
      ownerActivityId = ownerActRes.data.activity.id as string;

      rep = await createScopedRep(owner, 'iso', {
        allowedTabs: ['bi', 'merchants', 'crm', 'onboarding'],
        viewAllLeads: false,
        canSendMarketing: false,
      });

      const repMRes = await rep.client.request('POST', '/api/merchants', {
        body: { name: `Phase2 Rep Own Store ${runSeed}`, emirate: 'Sharjah' },
      });
      expect(repMRes.status).toBe(201);
      repMerchantId = repMRes.data.merchant.id as string;

      const repList = await rep.client.request('GET', '/api/merchants');
      expect(repList.status).toBe(200);
      expect((repList.data.merchants as Array<{ id: string }>).some((m) => m.id === repMerchantId)).toBe(true);
      expect((repList.data.merchants as Array<{ id: string }>).some((m) => m.id === ownerMerchantId)).toBe(false);

      const repBi = await rep.client.request('GET', '/api/bi/summary');
      expect(repBi.status).toBe(200);
      expect(repBi.data.kpis.totalMerchants).toBe(1);

      expect(
        (await rep.client.request('PATCH', `/api/crm/activities/${ownerActivityId}`, { body: { completed: true } })).status,
      ).toBe(403);
      expect(
        (await rep.client.request('PUT', `/api/onboarding/${ownerMerchantId}`, { body: { stage: 'approved' } })).status,
      ).toBe(403);

      const dupPreview = await rep.client.request('POST', '/api/merchants/import/preview', {
        body: { filename: 'dup.csv', sourceType: 'csv', rows: [{ name: 'Test Dup', phone: ownerPhone }] },
      });
      expect(dupPreview.status).toBe(200);
      expect(dupPreview.data.duplicateCount).toBe(1);
      expect(String(dupPreview.data.preview[0].statusReason)).not.toContain('Phase2 Secret Owner Store');
    } finally {
      if (ownerActivityId) await adminPg.query(`DELETE FROM merchant_activities WHERE id = $1::uuid`, [ownerActivityId]).catch(() => {});
      if (ownerMerchantId) await adminPg.query(`DELETE FROM merchants WHERE id = $1::uuid`, [ownerMerchantId]).catch(() => {});
      if (repMerchantId) await adminPg.query(`DELETE FROM merchants WHERE id = $1::uuid`, [repMerchantId]).catch(() => {});
      if (rep) await cleanupRep(rep.userId, rep.email);
    }
  });

  it('Rule 5: blocks marketing drafts and suppressions when canSendMarketing is false', async () => {
    const owner = await loginAs('owner');
    let rep: Awaited<ReturnType<typeof createScopedRep>> | null = null;
    let repMerchantId = '';

    try {
      rep = await createScopedRep(owner, 'mkt', {
        allowedTabs: ['merchants', 'marketing'],
        viewAllLeads: false,
        canSendMarketing: false,
      });
      const repMRes = await rep.client.request('POST', '/api/merchants', {
        body: { name: `Phase2 Marketing Store ${runSeed}`, emirate: 'Ajman' },
      });
      expect(repMRes.status).toBe(201);
      repMerchantId = repMRes.data.merchant.id as string;

      expect(
        (
          await rep.client.request('POST', '/api/marketing/drafts', {
            body: {
              channel: 'whatsapp_manual',
              language: 'ar',
              tone: 'short_whatsapp',
              merchantIds: [repMerchantId],
            },
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await rep.client.request('POST', '/api/marketing/suppressions', {
            body: { contactValue: '+971500001234', channel: 'all', reason: 'opt out' },
          })
        ).status,
      ).toBe(403);
    } finally {
      if (repMerchantId) await adminPg.query(`DELETE FROM merchants WHERE id = $1::uuid`, [repMerchantId]).catch(() => {});
      if (rep) await cleanupRep(rep.userId, rep.email);
    }
  });

  it('Rule 6: POST /api/notifications/read-all does not mark owner notifications read for a restricted rep', async () => {
    const owner = await loginAs('owner');
    let rep: Awaited<ReturnType<typeof createScopedRep>> | null = null;
    let ownerMerchantId = '';
    let ownerNotifId = '';

    try {
      const ownerMRes = await owner.request('POST', '/api/merchants', {
        body: { name: `Phase2 Notif Owner ${runSeed}`, emirate: 'Dubai', priority: 'high' },
      });
      expect(ownerMRes.status).toBe(201);
      ownerMerchantId = ownerMRes.data.merchant.id as string;

      const nRow = await adminPg.query<{ id: string }>(
        `SELECT id FROM workflow_notifications WHERE company_id = $1 AND entity_id = $2::uuid LIMIT 1`,
        [TEST_COMPANY_ID, ownerMerchantId],
      );
      ownerNotifId = nRow.rows[0]?.id ?? '';
      expect(ownerNotifId).not.toBe('');

      rep = await createScopedRep(owner, 'notif', {
        allowedTabs: ['settings', 'merchants'],
        viewAllLeads: false,
        canSendMarketing: false,
      });
      expect((await rep.client.request('POST', '/api/notifications/read-all')).status).toBe(200);

      const stillUnread = await adminPg.query<{ is_read: boolean }>(
        `SELECT is_read FROM workflow_notifications WHERE id = $1::uuid`,
        [ownerNotifId],
      );
      expect(stillUnread.rows[0]?.is_read).toBe(false);
    } finally {
      if (ownerNotifId) await adminPg.query(`DELETE FROM workflow_notifications WHERE id = $1::uuid`, [ownerNotifId]).catch(() => {});
      if (ownerMerchantId) await adminPg.query(`DELETE FROM merchants WHERE id = $1::uuid`, [ownerMerchantId]).catch(() => {});
      if (rep) await cleanupRep(rep.userId, rep.email);
    }
  });

  it('Rule 7: rejects javascript: URLs server-side on merchant and discovery creation', async () => {
    const owner = await loginAs('owner');
    expect(
      (
        await owner.request('POST', '/api/merchants', {
          body: { name: 'Bad URL Merchant', website: 'javascript:alert(1)' },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await owner.request('POST', '/api/discovery/opportunities', {
          body: {
            businessName: 'Bad URL Discovery',
            category: 'Retail',
            emirate: 'Dubai',
            sourceLabel: 'Test',
            sourceUrl: 'javascript:alert(1)',
          },
        })
      ).status,
    ).toBe(400);
  });

  it('Rule 8: revoking a tab takes effect immediately and disabling a rep immediately invalidates active sessions', async () => {
    const owner = await loginAs('owner');
    let rep: Awaited<ReturnType<typeof createScopedRep>> | null = null;

    try {
      rep = await createScopedRep(owner, 'revoke', {
        allowedTabs: ['bi', 'merchants'],
        viewAllLeads: false,
        canSendMarketing: false,
      });
      expect((await rep.client.request('GET', '/api/bi/summary')).status).toBe(200);

      const revokeBi = await owner.request('PATCH', `/api/team/reps/${rep.userId}`, {
        body: { allowedTabs: ['merchants'] },
      });
      expect(revokeBi.status).toBe(200);
      expect((await rep.client.request('GET', '/api/bi/summary')).status).toBe(403);

      const disableRes = await owner.request('PATCH', `/api/team/reps/${rep.userId}`, {
        body: { isActive: false },
      });
      expect(disableRes.status).toBe(200);
      expect((await rep.client.request('GET', '/api/merchants')).status).toBe(401);
    } finally {
      if (rep) await cleanupRep(rep.userId, rep.email);
    }
  });

  it('Rule 9: public merchant registration rate limit returns 429 with Retry-After', async () => {
    const rlClientIp = `203.0.113.${Math.floor(10 + Math.random() * 200)}`;
    try {
      for (let i = 0; i < 5; i++) {
        const r = await fetch(`${baseUrl}/api/public/merchant-register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': rlClientIp },
          body: JSON.stringify({
            businessName: 'Rate Limit Check Store',
            phoneRaw: '+971500000001',
            category: 'Retail',
            emirate: 'Dubai',
            consentAccepted: true,
            websiteUrlConfirm: 'honeypot-bot-value',
          }),
        });
        expect(r.status).toBe(200);
      }
      const blocked = await fetch(`${baseUrl}/api/public/merchant-register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': rlClientIp },
        body: JSON.stringify({
          businessName: 'Rate Limit Check Store',
          phoneRaw: '+971500000001',
          category: 'Retail',
          emirate: 'Dubai',
          consentAccepted: true,
          websiteUrlConfirm: 'honeypot-bot-value',
        }),
      });
      expect(blocked.status).toBe(429);
      expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    } finally {
      await adminPg.query(`DELETE FROM auth_lockouts WHERE key = $1`, [`rl:public-register:ip:${rlClientIp}`]).catch(() => {});
    }
  });

  it('Rule 10: persistent PostgreSQL rate limiting survives a fresh server instance and atomic concurrent bursts', async () => {
    const rlClientIp = `198.51.100.${Math.floor(10 + Math.random() * 200)}`;
    const bucketKey = `rl:public-register:ip:${rlClientIp}`;
    const secondServer = http.createServer(createApiApp());
    await new Promise<void>((resolve) => secondServer.listen(0, '127.0.0.1', () => resolve()));
    const secondAddr = secondServer.address() as AddressInfo;
    const secondBaseUrl = `http://127.0.0.1:${secondAddr.port}`;

    try {
      const payload = JSON.stringify({
        businessName: 'Restart RL Store',
        phoneRaw: '+971500000002',
        category: 'Retail',
        emirate: 'Dubai',
        consentAccepted: true,
        websiteUrlConfirm: 'honeypot-bot-value',
      });

      // Consume 5 requests concurrently across server instance 1 and server instance 2
      const burst = await Promise.all(
        [0, 1, 2, 3, 4].map((idx) =>
          fetch(`${idx % 2 === 0 ? baseUrl : secondBaseUrl}/api/public/merchant-register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': rlClientIp },
            body: payload,
          }),
        ),
      );
      expect(burst.every((r) => r.status === 200)).toBe(true);

      // Verify counter is durably stored in PostgreSQL
      const dbRow = await adminPg.query<{ failed_count: number }>(
        `SELECT failed_count FROM auth_lockouts WHERE key = $1`,
        [bucketKey],
      );
      expect(Number(dbRow.rows[0]?.failed_count)).toBe(5);

      // Fresh server instance 2 must enforce the limit immediately on the 6th request
      const blockedOnServer2 = await fetch(`${secondBaseUrl}/api/public/merchant-register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': rlClientIp },
        body: payload,
      });
      expect(blockedOnServer2.status).toBe(429);
      expect(Number(blockedOnServer2.headers.get('retry-after'))).toBeGreaterThan(0);
    } finally {
      await new Promise<void>((resolve) => secondServer.close(() => resolve()));
      await adminPg.query(`DELETE FROM auth_lockouts WHERE key = $1`, [bucketKey]).catch(() => {});
    }
  });

  it('Rule 11: neutralizes XSS responses, parameterized SQL injection, and Excel formula injection', async () => {
    const owner = await loginAs('owner');
    const xssPayload = '<script>alert(1)</script><img src=x onerror=alert(1)>';
    const sqliPayload = "' OR '1'='1; DROP TABLE merchants; --";
    let createdMerchantId: string | null = null;

    try {
      // 1. XSS payload stored via JSON API stays JSON-encoded (never rendered as text/html)
      const createRes = await owner.request('POST', '/api/merchants', {
        body: {
          name: xssPayload,
          phoneRaw: `+97150${String(Math.floor(1000000 + Math.random() * 8999999))}`,
          category: 'Retail',
          emirate: 'Dubai',
        },
      });
      expect([200, 201]).toContain(createRes.status);
      expect(createRes.headers.get('content-type') ?? '').toContain('application/json');
      createdMerchantId = (createRes.data?.merchant?.id ?? createRes.data?.id ?? null) as string | null;
      expect(createdMerchantId).toBeTruthy();

      // 2. SQL injection probe returns 0 matches and leaves merchants table intact
      const beforeCount = await adminPg.query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM merchants`);
      const sqliRes = await owner.request('GET', `/api/merchants?search=${encodeURIComponent(sqliPayload)}`);
      expect(sqliRes.status).toBe(200);
      expect(sqliRes.headers.get('content-type') ?? '').toContain('application/json');
      const rows = (sqliRes.data?.merchants ?? sqliRes.data?.items ?? []) as unknown[];
      expect(rows.length).toBe(0);
      const afterCount = await adminPg.query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM merchants`);
      expect(afterCount.rows[0]?.c).toBe(beforeCount.rows[0]?.c);

      // 3. Excel formula injection neutralization
      expect(sanitizeSpreadsheetCell('=CMD|calc')).toBe("'=CMD|calc");
      expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1");
      expect(sanitizeSpreadsheetCell('-1+1')).toBe("'-1+1");
      expect(sanitizeSpreadsheetCell('@SUM(A1)')).toBe("'@SUM(A1)");
      expect(sanitizeSpreadsheetCell('\t=1')).toBe("'\t=1");
      expect(sanitizeSpreadsheetCell('\r=1')).toBe("'\r=1");
      expect(sanitizeSpreadsheetCell('Safe Merchant LLC')).toBe('Safe Merchant LLC');
    } finally {
      if (createdMerchantId) {
        await adminPg.query(`DELETE FROM workflow_notifications WHERE entity_id = $1::uuid`, [createdMerchantId]).catch(() => {});
        await adminPg.query(`DELETE FROM merchants WHERE id = $1::uuid`, [createdMerchantId]).catch(() => {});
      }
    }
  });
});
