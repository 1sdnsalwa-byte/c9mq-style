import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const sqlHost = process.env.SQL_HOST;
const sqlDbName = process.env.SQL_DB_NAME;
const user = process.env.SQL_ADMIN_USER;
const password = process.env.SQL_ADMIN_PASSWORD;

if (!sqlHost) {
  throw new Error('SQL_HOST must be set in environment variables.');
}
if (!sqlDbName) {
  throw new Error('SQL_DB_NAME must be set in environment variables.');
}
if (!user) {
  throw new Error('SQL_ADMIN_USER must be set in environment variables.');
}
if (!password) {
  throw new Error('SQL_ADMIN_PASSWORD must be set in environment variables.');
}

export default defineConfig({
  schema: './src/db/platform-schema.ts',
  out: './packages/db/migrations',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  tablesFilter: [
    'merchants',
    'merchant_import_batches',
    'merchant_import_rows',
    'merchant_activities',
    'merchant_onboarding',
    'merchant_discovery_keywords',
    'merchant_opportunities',
    'communication_suppressions',
    'marketing_campaigns',
    'marketing_messages',
    'referral_commission_rules',
    'merchant_orders',
    'referral_commission_ledger',
    'workflow_notifications',
  ],
  dbCredentials: {
    host: sqlHost,
    user,
    password,
    database: sqlDbName,
    ssl: false,
  },
  verbose: true,
});
