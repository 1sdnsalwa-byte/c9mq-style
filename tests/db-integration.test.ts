import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { extractOctoberFromHtml } from '../tools/extract-october';

function createPgClient(): pg.Client {
  if (process.env.DATABASE_URL) {
    return new pg.Client({ connectionString: process.env.DATABASE_URL });
  }
  if (process.env.SQL_HOST && process.env.SQL_DB_NAME) {
    return new pg.Client({
      host: process.env.SQL_HOST,
      user: process.env.SQL_ADMIN_USER ?? process.env.SQL_USER,
      password: process.env.SQL_ADMIN_PASSWORD ?? process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
    });
  }
  throw new Error('PostgreSQL connection requires DATABASE_URL or SQL_HOST/SQL_DB_NAME');
}

describe('Phase 1 SQL Migrations, Extraction & Live PostgreSQL Integrity', () => {
  it('validates all required enterprise tables, views, and immutability triggers in migrations', () => {
    const schemaSql = fs.readFileSync(
      path.resolve(process.cwd(), 'packages/db/migrations/0001_enterprise_schema.sql'),
      'utf8',
    );
    const rbacSql = fs.readFileSync(
      path.resolve(process.cwd(), 'packages/db/migrations/0002_rbac_and_effective_rules.sql'),
      'utf8',
    );
    const guardSql = fs.readFileSync(
      path.resolve(process.cwd(), 'packages/db/migrations/0003_phase2_auth_and_guards.sql'),
      'utf8',
    );
    const secSql = fs.readFileSync(
      path.resolve(process.cwd(), 'packages/db/migrations/0004_security_stabilization.sql'),
      'utf8',
    );
    const chatSql = fs.readFileSync(
      path.resolve(process.cwd(), 'packages/db/migrations/0005_ai_chatbot.sql'),
      'utf8',
    );
    const dropChatSql = fs.readFileSync(
      path.resolve(process.cwd(), 'packages/db/migrations/0006_drop_unused_ai_chat.sql'),
      'utf8',
    );

    const requiredObjects = [
      'CREATE TABLE users',
      'CREATE TABLE sessions',
      'CREATE TABLE accounts',
      'CREATE TABLE roles',
      'CREATE TABLE permissions',
      'CREATE TABLE role_permissions',
      'CREATE TABLE user_roles',
      'CREATE TABLE companies',
      'CREATE TABLE clients',
      'CREATE TABLE drivers',
      'CREATE TABLE vehicles',
      'CREATE TABLE vehicle_assignments',
      'EXCLUDE USING gist',
      'CREATE TABLE effective_dated_financial_rules',
      'CREATE TABLE daily_work_records',
      'CREATE TABLE delivery_metrics',
      'CREATE TABLE income_entries',
      'CREATE TABLE expense_entries',
      'CREATE TABLE fuel_entries',
      'CREATE TABLE cod_transactions',
      'CREATE TABLE maintenance_records',
      'CREATE TABLE traffic_fines',
      'CREATE TABLE debts',
      'CREATE TABLE debt_transactions',
      'CREATE VIEW debt_balances',
      'CREATE TABLE deductions',
      'CREATE TABLE period_closures',
      'CREATE TABLE audit_logs',
      'CREATE TRIGGER trg_audit_no_mutate',
      'CREATE TRIGGER trg_audit_no_truncate',
      'CREATE TRIGGER trg_guard_daily_work_closed',
      'CREATE TRIGGER trg_no_delete_income',
      'CREATE TRIGGER trg_no_delete_debt_tx',
    ];

    for (const token of requiredObjects) {
      expect(schemaSql).toContain(token);
    }

    expect(rbacSql).toContain("'all_calendar_days'");
    expect(rbacSql).toContain("'working_days'");
    expect(guardSql).toContain('chk_delivery_no_over_allocation');
    expect(secSql).toContain('CREATE TABLE IF NOT EXISTS auth_lockouts');
    expect(secSql).toContain('CREATE TABLE IF NOT EXISTS idempotency_keys');
    expect(chatSql).toContain('CREATE TABLE IF NOT EXISTS ai_chat_threads');
    expect(chatSql).toContain('CREATE TABLE IF NOT EXISTS ai_chat_messages');
    expect(dropChatSql).toContain('DROP TABLE IF EXISTS ai_chat_messages');
    expect(dropChatSql).toContain('DROP TABLE IF EXISTS ai_chat_threads');
  });

  it('extracts October 2026 HTML dataset deterministically with zero fabricated daily COD rows', () => {
    const htmlPath = path.resolve(
      process.cwd(),
      'packages/accounting/fixtures/Itejahat_Delivery_Performance_Intelligence_5a47176f.html',
    );
    const bundle = extractOctoberFromHtml(htmlPath);

    expect(bundle.rows).toHaveLength(31);
    expect(bundle.verification.allPassed).toBe(true);
    expect(bundle.verification.passedCount).toBe(27);
    expect(bundle.codBaselineSummary.codCollectedAed).toBe('103539.39');
    expect(bundle.codBaselineSummary.cancelCashAed).toBe('5335.00');
    expect(bundle.codBaselineSummary.isSummaryBaseline).toBe(true);
  });

  it('applies all migrations + October seed to an empty PostgreSQL schema, verifies exact totals, and enforces all 6 DB rejections', async () => {
    const client = createPgClient();
    await client.connect();
    const schemaName = `itejahat_empty_verify_${Date.now()}`;

    try {
      await client.query(`CREATE SCHEMA ${schemaName}`);
      await client.query(`SET search_path TO ${schemaName}, public`);

      const m1 = fs.readFileSync('packages/db/migrations/0001_enterprise_schema.sql', 'utf8');
      const m2 = fs.readFileSync('packages/db/migrations/0002_rbac_and_effective_rules.sql', 'utf8');
      const m3 = fs.readFileSync('packages/db/migrations/0003_phase2_auth_and_guards.sql', 'utf8');
      const m4 = fs.readFileSync('packages/db/migrations/0004_security_stabilization.sql', 'utf8');
      const m5 = fs.readFileSync('packages/db/migrations/0005_ai_chatbot.sql', 'utf8');
      const m6 = fs.readFileSync('packages/db/migrations/0006_drop_unused_ai_chat.sql', 'utf8');
      const octSeed = fs.readFileSync('packages/db/seeds/0001_october_2026_historical.sql', 'utf8');

      await client.query(m1);
      await client.query(m2);
      await client.query(m3);
      await client.query(m4);
      await client.query(m5);
      await client.query(m6);
      await client.query(octSeed);

      // Verify unused AI chat tables are dropped cleanly by forward migration 0006
      const chatTablesCheck = await client.query(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_name IN ('ai_chat_threads', 'ai_chat_messages')`,
        [schemaName],
      );
      expect(chatTablesCheck.rows).toHaveLength(0);

      // Verify zero legacy shared password hashes exist after migration 0004
      const legacyCreds = await client.query(
        "SELECT count(*)::int AS cnt FROM accounts WHERE password_hash LIKE 'itejahat_v1_salt:%'",
      );
      expect(legacyCreds.rows[0].cnt).toBe(0);

      // 1. Verify exact October 2026 totals
      const totalsRes = await client.query(`
        SELECT
          (SELECT SUM(dm.orders_received)::int FROM delivery_metrics dm JOIN daily_work_records dwr ON dwr.id = dm.daily_work_record_id WHERE dwr.work_date BETWEEN '2026-10-01' AND '2026-10-31') AS received,
          (SELECT SUM(dm.orders_delivered)::int FROM delivery_metrics dm JOIN daily_work_records dwr ON dwr.id = dm.daily_work_record_id WHERE dwr.work_date BETWEEN '2026-10-01' AND '2026-10-31') AS delivered,
          (SELECT SUM(dm.orders_returned)::int FROM delivery_metrics dm JOIN daily_work_records dwr ON dwr.id = dm.daily_work_record_id WHERE dwr.work_date BETWEEN '2026-10-01' AND '2026-10-31') AS returned,
          (SELECT SUM(amount)::text FROM income_entries WHERE entry_date BETWEEN '2026-10-01' AND '2026-10-31') AS income,
          (SELECT SUM(amount)::text FROM expense_entries WHERE entry_date BETWEEN '2026-10-01' AND '2026-10-31') AS expenses,
          ((SELECT SUM(amount) FROM income_entries WHERE entry_date BETWEEN '2026-10-01' AND '2026-10-31') -
           (SELECT SUM(amount) FROM expense_entries WHERE entry_date BETWEEN '2026-10-01' AND '2026-10-31'))::text AS net,
          (SELECT SUM(cod_collected)::text FROM cod_transactions WHERE tx_date BETWEEN '2026-10-01' AND '2026-10-31') AS cod,
          (SELECT SUM(cancel_cash)::text FROM cod_transactions WHERE tx_date BETWEEN '2026-10-01' AND '2026-10-31') AS cancel_cash
      `);
      expect(totalsRes.rows[0]).toEqual({
        received: 803,
        delivered: 563,
        returned: 240,
        income: '5630.00',
        expenses: '3740.00',
        net: '1890.00',
        cod: '103539.39',
        cancel_cash: '5335.00',
      });

      // 2. Reject modification of historical financial rules
      await expect(
        client.query(
          "UPDATE effective_dated_financial_rules SET rent_per_day = 0.00 WHERE id = '00000000-0000-4000-8000-000000000101'",
        ),
      ).rejects.toThrow(/cannot be overwritten/);
      await expect(
        client.query(
          "DELETE FROM effective_dated_financial_rules WHERE id = '00000000-0000-4000-8000-000000000101'",
        ),
      ).rejects.toThrow(/cannot be deleted/);

      // 3. Reject deletion of posted financial transactions
      await expect(client.query('DELETE FROM income_entries')).rejects.toThrow(/reversal/);
      await expect(client.query('DELETE FROM expense_entries')).rejects.toThrow(/reversal/);
      await expect(client.query('DELETE FROM cod_transactions')).rejects.toThrow(/reversal/);

      // 4. Reject mutation or truncation of audit logs
      await client.query(
        "INSERT INTO audit_logs (action, entity_type, entity_id, after_state) VALUES ('seed_verify', 'drivers', 'DRV-001', '{}'::jsonb)",
      );
      await expect(client.query("UPDATE audit_logs SET action = 'tampered'")).rejects.toThrow(/append-only/);
      await expect(client.query('DELETE FROM audit_logs')).rejects.toThrow(/append-only/);
      await expect(client.query('TRUNCATE audit_logs')).rejects.toThrow(/append-only/);

      // 5. Reject duplicate reversal transactions (one reversal per entry)
      const origIncome = await client.query(`
        INSERT INTO income_entries (company_id, driver_id, entry_date, income_type, amount, description)
        VALUES ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000201', '2026-11-02', 'bonus', 50.00, 'Test bonus')
        RETURNING id
      `);
      const origId = origIncome.rows[0].id;
      await client.query(
        `INSERT INTO income_entries (company_id, driver_id, entry_date, income_type, amount, reverses_entry_id, description)
         VALUES ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000201', '2026-11-02', 'reversal', -50.00, $1, 'First reversal')`,
        [origId],
      );
      await expect(
        client.query(
          `INSERT INTO income_entries (company_id, driver_id, entry_date, income_type, amount, reverses_entry_id, description)
           VALUES ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000201', '2026-11-02', 'reversal', -50.00, $1, 'Duplicate reversal')`,
          [origId],
        ),
      ).rejects.toThrow(/unique constraint|duplicate key/i);

      // 6. Reject order over-allocation in delivery_metrics
      const dwrRes = await client.query(`
        INSERT INTO daily_work_records (company_id, work_date, driver_id, rule_id, day_type, status)
        VALUES (
          '00000000-0000-4000-8000-000000000001',
          '2026-11-03',
          '00000000-0000-4000-8000-000000000201',
          '00000000-0000-4000-8000-000000000102',
          'workday',
          'draft'
        )
        RETURNING id
      `);
      await expect(
        client.query(
          `INSERT INTO delivery_metrics (daily_work_record_id, orders_received, orders_delivered, orders_returned)
           VALUES ($1, 10, 8, 4)`,
          [dwrRes.rows[0].id],
        ),
      ).rejects.toThrow(/chk_delivery_no_over_allocation|check constraint/i);

      // 7. Reject changes inside a closed period
      await client.query(`
        INSERT INTO period_closures (
          company_id, period_start, period_end, status, closed_by,
          invariant_summary_json, closing_snapshot_json, snapshot_sha256
        ) VALUES (
          '00000000-0000-4000-8000-000000000001',
          '2026-10-01',
          '2026-10-31',
          'closed',
          '00000000-0000-4000-8000-000000000011',
          '{"checks":27}'::jsonb,
          '{"net":"1890.00"}'::jsonb,
          'verified-sha256'
        )
      `);
      await expect(
        client.query(`
          INSERT INTO income_entries (company_id, driver_id, entry_date, income_type, amount, description)
          VALUES ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000201', '2026-10-15', 'bonus', 100.00, 'Blocked closed period insert')
        `),
      ).rejects.toThrow(/CLOSED/);
    } finally {
      await client.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`).catch(() => {});
      await client.end();
    }
  });
});
