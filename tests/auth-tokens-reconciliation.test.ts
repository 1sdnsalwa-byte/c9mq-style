import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiApp } from '../src/server-app';
import { pool } from '../src/db/index';
import { createServerSessionForUser, getUserAuthContext } from '../src/db/users';

const DEFAULT_COMPANY_ID = '00000000-0000-4000-8000-000000000001';
const TEST_COMPANY_ID = '00000000-0000-4000-8000-000000000099';

class SessionClient {
  private readonly cookies = new Map<string, string>();
  constructor(private readonly baseUrl: string) {}

  private saveCookies(res: Response) {
    const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
    const raw = getSetCookie ? getSetCookie.call(res.headers) : [];
    for (const line of raw) {
      const pair = line.split(';')[0] ?? '';
      const eq = pair.indexOf('=');
      if (eq === -1) continue;
      const k = pair.slice(0, eq).trim();
      const v = pair.slice(eq + 1).trim();
      if (!v) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
  }

  private cookieHeader() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  setCookie(name: string, value: string) {
    this.cookies.set(name, value);
  }

  async initCsrf() {
    const res = await fetch(`${this.baseUrl}/api/auth/csrf`, {
      headers: this.cookies.size ? { Cookie: this.cookieHeader() } : undefined,
    });
    this.saveCookies(res);
    const data = (await res.json()) as { csrfToken: string };
    return this.cookies.get('itejahat_csrf') ?? data.csrfToken;
  }

  async req(method: string, path: string, body?: unknown) {
    const upper = method.toUpperCase();
    const headers: Record<string, string> = {};
    if (upper !== 'GET' && upper !== 'HEAD') {
      headers['X-CSRF-Token'] = this.cookies.get('itejahat_csrf') ?? (await this.initCsrf());
    }
    if (this.cookies.size) headers.Cookie = this.cookieHeader();
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: upper,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this.saveCookies(res);
    const json = (await res.json().catch(() => ({}))) as Record<string, any>;
    return { status: res.status, data: json };
  }
}

describe('Auth tokens, passwordless invites, and reconciliation audit', () => {
  let server: http.Server;
  let baseUrl: string;
  let tempUserId = '';
  const tempEmail = `qa-reset-${crypto.randomBytes(4).toString('hex')}@test.itejahat.local`;
  let ownerUserId = '';
  let itejahatOwnerId = '';
  let driverUserId = '';

  beforeAll(async () => {
    const app = createApiApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const roleRes = await pool.query<{ id: string }>(`SELECT id FROM roles WHERE code = 'auditor' LIMIT 1`);
    const uRes = await pool.query<{ id: string }>(
      `INSERT INTO users (email, name, email_verified, is_active, locale)
       VALUES ($1, 'QA Reset User', TRUE, TRUE, 'ar')
       RETURNING id`,
      [tempEmail],
    );
    tempUserId = uRes.rows[0].id;
    await pool.query(
      `INSERT INTO user_roles (user_id, role_id, company_id) VALUES ($1, $2, $3)`,
      [tempUserId, roleRes.rows[0].id, TEST_COMPANY_ID],
    );

    const testOwner = await pool.query<{ user_id: string }>(
      `SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id
       WHERE ur.company_id = $1 AND r.code = 'owner' LIMIT 1`,
      [TEST_COMPANY_ID],
    );
    ownerUserId = testOwner.rows[0].user_id;

    const mainOwner = await pool.query<{ user_id: string }>(
      `SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id
       WHERE ur.company_id = $1 AND r.code = 'owner' LIMIT 1`,
      [DEFAULT_COMPANY_ID],
    );
    itejahatOwnerId = mainOwner.rows[0].user_id;

    const testDriver = await pool.query<{ user_id: string }>(
      `SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id
       WHERE ur.company_id = $1 AND r.code = 'driver' LIMIT 1`,
      [TEST_COMPANY_ID],
    );
    driverUserId = testDriver.rows[0].user_id;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    if (tempUserId) {
      await pool.query(`DELETE FROM verifications WHERE identifier IN ($1, $2)`, [
        `pwd_reset:${tempEmail}`,
        `team_invite:${tempUserId}`,
      ]);
      await pool.query(`DELETE FROM sessions WHERE user_id = $1`, [tempUserId]);
      await pool.query(`DELETE FROM accounts WHERE user_id = $1`, [tempUserId]);
      await pool.query(`DELETE FROM auth_lockouts WHERE key = $1`, [`email:${tempEmail}`]);
      await pool.query(`DELETE FROM user_roles WHERE user_id = $1`, [tempUserId]);
      await pool.query(`DELETE FROM users WHERE id = $1`, [tempUserId]);
    }
  });

  it('returns identical non-enumerating responses for forgot-password and never leaks tokens', async () => {
    const c = new SessionClient(baseUrl);
    const existingRes = await c.req('POST', '/api/auth/forgot-password', { email: tempEmail });
    const unknownRes = await c.req('POST', '/api/auth/forgot-password', {
      email: `no-such-${crypto.randomBytes(4).toString('hex')}@test.itejahat.local`,
    });

    expect(existingRes.status).toBe(200);
    expect(unknownRes.status).toBe(200);
    expect(existingRes.data).toEqual(unknownRes.data);
    expect(existingRes.data.token).toBeUndefined();

    // Verify DB stores a 64-char SHA-256 hash, never a plaintext email/token
    const vRes = await pool.query<{ value: string }>(
      `SELECT value FROM verifications WHERE identifier = $1`,
      [`pwd_reset:${tempEmail}`],
    );
    expect(vRes.rows.length).toBe(1);
    expect(vRes.rows[0].value).toMatch(/^[a-f0-9]{64}$/);
  });

  it('consumes single-use password reset token, revokes existing sessions, and rejects reuse', async () => {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    await pool.query(`DELETE FROM verifications WHERE identifier = $1`, [`pwd_reset:${tempEmail}`]);
    await pool.query(
      `INSERT INTO verifications (identifier, value, expires_at) VALUES ($1, $2, now() + interval '30 minutes')`,
      [`pwd_reset:${tempEmail}`, tokenHash],
    );

    const ctx = await getUserAuthContext(tempUserId);
    expect(ctx).not.toBeNull();
    const oldSession = await createServerSessionForUser(ctx!, 'credentials', {});

    const c = new SessionClient(baseUrl);
    const newPassword = `QaReset!${crypto.randomBytes(4).toString('hex')}`;
    const resetRes = await c.req('POST', '/api/auth/reset-password', { token: rawToken, password: newPassword });
    expect(resetRes.status).toBe(200);
    expect(resetRes.data.ok).toBe(true);

    // Old session must now be revoked immediately
    const oldCheck = new SessionClient(baseUrl);
    oldCheck.setCookie('itejahat_session', oldSession.sessionToken);
    const meOld = await oldCheck.req('GET', '/api/auth/me');
    expect(meOld.data.authenticated).toBe(false);

    // Token reuse must fail
    const reuseRes = await c.req('POST', '/api/auth/reset-password', { token: rawToken, password: 'AnotherPassword1!' });
    expect(reuseRes.status).toBe(400);

    // New password must sign in cleanly
    const loginRes = await c.req('POST', '/api/auth/login', { email: tempEmail, password: newPassword });
    expect(loginRes.status).toBe(200);
    expect(loginRes.data.authenticated).toBe(true);
  });

  it('enforces owner-only passwordless invite link creation, masked preview, and single-use accept', async () => {
    const unauth = new SessionClient(baseUrl);
    expect((await unauth.req('POST', `/api/team/reps/${tempUserId}/invite`, {})).status).toBe(401);

    const driverCtx = await getUserAuthContext(driverUserId);
    const driverSess = await createServerSessionForUser(driverCtx!, 'credentials', {});
    const driverClient = new SessionClient(baseUrl);
    driverClient.setCookie('itejahat_session', driverSess.sessionToken);
    expect((await driverClient.req('POST', `/api/team/reps/${tempUserId}/invite`, {})).status).toBe(403);

    const ownerCtx = await getUserAuthContext(ownerUserId);
    const ownerSess = await createServerSessionForUser(ownerCtx!, 'credentials', {});
    const ownerClient = new SessionClient(baseUrl);
    ownerClient.setCookie('itejahat_session', ownerSess.sessionToken);

    const invRes = await ownerClient.req('POST', `/api/team/reps/${tempUserId}/invite`, {});
    expect(invRes.status).toBe(201);
    const inviteUrl = String(invRes.data.invite?.inviteUrl ?? '');
    const rawToken = new URL(inviteUrl).searchParams.get('invite') ?? '';
    expect(rawToken).toMatch(/^[a-f0-9]{64}$/);

    // Preview returns masked email only (not raw email)
    const preview = await unauth.req('GET', `/api/auth/invite?token=${encodeURIComponent(rawToken)}`);
    expect(preview.status).toBe(200);
    expect(preview.data.valid).toBe(true);
    expect(preview.data.maskedEmail).toContain('***');
    expect(preview.data.maskedEmail).not.toBe(tempEmail);

    const chosenPass = `Invited!${crypto.randomBytes(4).toString('hex')}`;
    const accept = await unauth.req('POST', '/api/auth/invite/accept', { token: rawToken, password: chosenPass });
    expect(accept.status).toBe(200);
    expect(accept.data.ok).toBe(true);

    // Reusing invite must fail
    expect((await unauth.req('POST', '/api/auth/invite/accept', { token: rawToken, password: 'AnotherPass1!' })).status).toBe(400);

    // Clean up temporary owner & driver sessions created for test
    await pool.query(`DELETE FROM sessions WHERE user_id IN ($1, $2)`, [ownerUserId, driverUserId]);
  });

  it('guards /api/reconciliation/audit and verifies exact October 2026 baseline + COD summary note', async () => {
    const unauth = new SessionClient(baseUrl);
    expect((await unauth.req('GET', '/api/reconciliation/audit')).status).toBe(401);

    const driverCtx = await getUserAuthContext(driverUserId);
    const driverSess = await createServerSessionForUser(driverCtx!, 'credentials', {});
    const driverClient = new SessionClient(baseUrl);
    driverClient.setCookie('itejahat_session', driverSess.sessionToken);
    expect((await driverClient.req('GET', '/api/reconciliation/audit')).status).toBe(403);

    const mainOwnerCtx = await getUserAuthContext(itejahatOwnerId);
    const mainOwnerSess = await createServerSessionForUser(mainOwnerCtx!, 'credentials', {});
    const ownerClient = new SessionClient(baseUrl);
    ownerClient.setCookie('itejahat_session', mainOwnerSess.sessionToken);

    const res = await ownerClient.req('GET', '/api/reconciliation/audit');
    expect(res.status).toBe(200);
    expect(res.data.integrityChecks.orphanIncomeEntries).toBe(0);
    expect(res.data.integrityChecks.orphanExpenseEntries).toBe(0);
    expect(res.data.integrityChecks.orphanCodTransactions).toBe(0);
    expect(res.data.integrityChecks.duplicateDailyRecords).toBe(0);
    expect(res.data.integrityChecks.nonzeroOrderDiscrepancies).toBe(0);

    const oct = (res.data.periods as Array<Record<string, any>>).find((p) => p.period === '2026-10');
    expect(oct).toBeDefined();
    expect(oct?.lockedDays).toBe(31);
    expect(oct?.netProfitAed).toBe('1890.00');
    expect(oct?.rentExpenseAed).toBe('1240.00');
    expect(oct?.fuelExpenseAed).toBe('2500.00');
    expect(oct?.incomeAed).toBe('5630.00');
    expect(res.data.codVarianceExplanations.length).toBeGreaterThanOrEqual(1);
    expect(res.data.codVarianceExplanations[0].isSummaryBaseline).toBe(true);

    // Clean up temporary sessions created for test
    await pool.query(`DELETE FROM sessions WHERE user_id IN ($1, $2)`, [itejahatOwnerId, driverUserId]);
  });
});
