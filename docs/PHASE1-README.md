# منصة اتجاهات لإدارة عمليات التوصيل والرقابة المالية — المرحلة الأولى (Phase 1)
# Itejahat Delivery Operations & Financial Control Platform — Phase 1

---

## القسم العربي (Arabic)

### نظرة عامة على المرحلة الأولى
تؤسس المرحلة الأولى البنية المحاسبية وقاعدة البيانات المؤسسية لمنصة **اتجاهات** بدلاً من لوحة HTML الأحادية القديمة، مع الحفاظ الكامل على دقة أرقام تقرير أكتوبر 2026 وحل التناقضات المحاسبية عبر قواعد مالية مؤرخة بالتاريخ (`Effective-Dated Financial Rules`).

### المكونات المنجزة في المرحلة الأولى
1. **سجل القرارات المعمارية (`docs/ADR-001.md`) ومخطط العلاقات (`docs/ERD.md`)**: توثيق فصل الحسابات المالية، استخدام وحدة **الفلس** كأعداد صحيحة في TypeScript و`NUMERIC(14,2)` في PostgreSQL، ومنع الحذف المباشر للقيود المالية.
2. **مخطط PostgreSQL المؤسسي (`packages/db/migrations/0001_enterprise_schema.sql` و `0002_rbac_and_effective_rules.sql`)**:
   - أكثر من 32 جدولاً تغطي الهوية والصلاحيات (8 أدوار)، الشركات، العملاء، المناديب، المركبات (مع منع التداخل التاريخي `EXCLUDE USING gist`)، السجلات اليومية مع حالة سير العمل (`draft | submitted | approved | locked | archived`)، مقاييس الطلبات، قيود الدخل، المصروفات، الوقود، تحصيلات `COD` المعزولة تماماً، الصيانة، المخالفات المرورية، الديون وحركاتها، الخصومات، الإقفال الشهري، الاستيراد، وسجل التدقيق غير القابل للتعديل.
   - مشغلات (`Triggers`) على مستوى قاعدة البيانات لمنع تعديل الفترات المقفلة (`guard_closed_period`)، منع حذف القيود المالية (`forbid_financial_delete`)، ومنع تعديل أو حذف سجل التدقيق (`audit_logs_immutable`).
3. **حزمة المحاسبة الصافية (`packages/accounting/src/*`)**:
   - `money.ts`: حسابات الفلس الصحيحة (`1 AED = 100 fils`) + تعقيم خلايا CSV/Excel ضد حقن الصيغ (`=`, `+`, `-`, `@`, `TAB`, `CR`).
   - `rules.ts`: محرك القواعد المؤرخة (`working_days` مقابل `all_calendar_days` مقابل `custom_schedule`)، والتمييز الصريح بين نقطة التعادل اليومية (`14` شحنة) ونقطة التعادل الشهرية (`15` شحنة في أكتوبر 2026).
   - `orders.ts`: مطابقة الطلبات (`delivered + returned + pending + cancelled + rescheduled + rejected + damaged == received`).
   - `cod.ts`: عزل `COD` والنقد الملغي (`Cancel Cash`) تماماً عن الدخل الشخصي وصافي الربح.
   - `debts.ts`: محرك حركات الديون المستنتج بالكامل من القيود مع منع السداد الزائد ومنع عكس الحركة مرتين.
   - `closing.ts` و `audit.ts`: التحقق من جاهزية الإقفال، بصمة `SHA-256` للقطة الإقفال، وضوابط إعادة الفتح مع سبب موثق.
4. **أداة الاستخراج والترحيل (`tools/extract-october.ts`) والبذور (`packages/db/seeds/*`)**:
   - استخراج 31 صفاً من الملف الأصلي مع التحقق من 27 فحصاً حسابياً بدون أي تلفيق لبيانات `COD` اليومية (حيث سُجّلت كرصيد ملخص `is_summary_baseline = true`).
   - قاعدة تاريخية `v1` لأكتوبر 2026 (`all_calendar_days` = إيجار 1,240 د.إ، صافي 1,890 د.إ) وقاعدة افتراضية جديدة `v2` من 1 نوفمبر 2026 (`working_days` = 0 د.إ إيجار ووقود في أيام الإجازة).
5. **الاختبارات (`tests/accounting.test.ts` و `tests/db-integration.test.ts`)**: اختبارات وحدة وشروط محاسبية + اختبارات تكامل لقاعدة البيانات.

---

## English Section

### Phase 1 Overview
Phase 1 establishes the enterprise persistence schema, pure integer-fils accounting core, effective-dated rule engine, deterministic October 2026 migration tooling, and invariant test suite for the **Itejahat Delivery Operations & Financial Control Platform**.

### Key Deliverables
1. **Architecture & Data Modeling**: `docs/ADR-001.md` and `docs/ERD.md`.
2. **PostgreSQL Migrations (`packages/db/migrations/`) & Drizzle ORM (`packages/db/src/`)**:
   - Full normalized multi-entity schema with UUID primary keys, `NUMERIC(14,2)` money columns, GIST non-overlapping vehicle assignment constraint, generated reconciliation columns, `debt_balances` ledger view, single-reversal partial unique indexes, closed-period triggers, financial delete prohibition triggers, and append-only `audit_logs` triggers.
   - 8 enterprise RBAC roles (`owner`, `system_admin`, `operations_manager`, `accountant`, `fleet_manager`, `supervisor`, `driver`, `auditor`) and 29 granular permissions.
3. **Pure Accounting Engine (`packages/accounting/src/`)**:
   - Zero-I/O TypeScript operating strictly in integer **fils** (`1 AED = 100 fils`) + spreadsheet formula-injection sanitization (`sanitizeSpreadsheetCell`, `toSafeCsv`).
   - Resolving the October 2026 leave-day rental discrepancy via versioned effective-dated rules: **Rule v1** (`2026-10-01..2026-10-31`, `all_calendar_days` rent = AED 1,240.00, Net = AED 1,890.00) vs **Rule v2** (`2026-11-01+`, `working_days` rent = AED 0 on leave, yielding AED 2,130.00 under the same October volume).
   - Strict Order Reconciliation, COD/Cancel-Cash Isolation, Debt Ledger Engine, Period Closing SHA-256 Snapshots & Reopen Guards, and Immutable Audit Diff Builder.
4. **Extraction & Seeds (`tools/extract-october.ts`, `packages/db/seeds/`)**:
   - Deterministically extracts all 31 rows from the original HTML prototype, verifies all 27 headline & row checks, and preserves summary-only COD (`103,539.39 AED`) and Cancel Cash (`5,335.00 AED`) without fabricating daily COD rows.

### Commands
- Run unit & accounting invariant tests: `npx vitest run tests/accounting.test.ts`
- Run October extraction dry-run: `npx tsx tools/extract-october.ts`
- Run TypeScript check: `npm run lint`
- Run PostgreSQL integration & security tests (uses runtime `SQL_HOST` / `SQL_DB_NAME` / `SQL_USER` environment variables): `npx vitest run tests/db-integration.test.ts tests/security-auth-rbac.test.ts`
- Security & Auth Architecture reference: `docs/AUTH-ARCHITECTURE.md`
