import { COPY, type Lang } from '../i18n';

interface ArchitectureTabProps {
  lang: Lang;
}

const RBAC_MATRIX = [
  ['Dashboard & Analytics', 'Full', 'Full', 'Full', 'Fin/Ops', 'Fleet', 'Team', 'Own', 'Read'],
  ['Daily Work Draft/Submit', 'Full', 'Full', 'Full', 'Read', 'Read', 'Team', 'Own', 'Read'],
  ['Approve / Lock / Reopen Day', 'Full', 'Reopen', 'Approve/Lock', 'Approve/Lock', '—', 'Team', '—', '—'],
  ['Income & Commission Rules', 'Full', 'View', 'View', 'Full', '—', '—', 'Own', 'Read'],
  ['Expenses & COD Deposits', 'Full', 'View', 'Verify', 'Full', 'Fleet', 'Team', 'Own', 'Read'],
  ['Fleet, Maintenance & Fines', 'Full', 'View', 'View', 'Cost/Pay', 'Full', 'View', 'Own', 'Read'],
  ['Debts & Deductions', 'Full', 'View', 'View', 'Full', '—', 'Propose', 'Own', 'Read'],
  ['Monthly Closing & Reopen', 'Close+Reopen', '—', 'Pre-check', 'Close', 'Pre-check', '—', '—', 'Read'],
  ['Imports & Batch Rollback', 'Full', 'Full', 'Ops', 'Finance', 'Fleet', '—', '—', 'Read'],
  ['Audit Log & Backup', 'Full', 'Full', 'Ops Audit', 'Fin Audit', 'Fleet Audit', '—', '—', 'Read Audit'],
] as const;

const ROLES_HEADER = [
  'Capability',
  'Owner',
  'Sys Admin',
  'Ops Mgr',
  'Accountant',
  'Fleet Mgr',
  'Supervisor',
  'Driver',
  'Auditor',
];

const DB_GUARDS = [
  {
    name: 'trg_financial_rules_immutable',
    scope: 'effective_dated_financial_rules',
    descEn: 'Blocks in-place UPDATE or DELETE of historical rate/rent/commission parameters.',
    descAr: 'يمنع تعديل أو حذف القواعد المالية التاريخية؛ يتطلب إنشاء إصدار جديد مع سبب.',
  },
  {
    name: 'trg_guard_*_closed',
    scope: 'daily_work_records, income_entries, expense_entries, cod_transactions, debt_transactions, deductions',
    descEn: 'Blocks INSERT, UPDATE, or DELETE for any date inside an active closed period_closures range.',
    descAr: 'يمنع الإضافة أو التعديل أو الحذف لأي تاريخ يقع داخل فترة مقفلة في period_closures.',
  },
  {
    name: 'trg_no_delete_*',
    scope: 'income_entries, expense_entries, cod_transactions, debt_transactions, deductions',
    descEn: 'Prohibits hard DELETE on financial ledger tables; corrections must post reversal rows.',
    descAr: 'يحظر الحذف المباشر للقيود المالية؛ التصحيح يتم حصراً بقيد عكسي مرتبط بالأصل.',
  },
  {
    name: 'trg_audit_no_mutate / trg_audit_no_truncate',
    scope: 'audit_logs',
    descEn: 'Enforces strict append-only audit log by rejecting UPDATE, DELETE, and TRUNCATE.',
    descAr: 'يجعل سجل التدقيق للإضافة فقط ويمنع التعديل أو الحذف أو التفريغ.',
  },
  {
    name: 'vehicle_assignments EXCLUDE USING gist',
    scope: 'vehicle_assignments',
    descEn: 'Database-level exclusion constraint preventing overlapping vehicle assignments across drivers.',
    descAr: 'قيد استبعاد في PostgreSQL يمنع تعيين نفس المركبة لأكثر من سائق في تواريخ متداخلة.',
  },
];

export function ArchitectureTab({ lang }: ArchitectureTabProps) {
  const t = COPY[lang];

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E]">
        <h2 className="text-lg font-semibold text-[#101828] dark:text-[#F3EBDD]">{t.archTitle}</h2>
        <p className="mt-1 text-sm text-[#475467] dark:text-[#9BA9BA]">
          {lang === 'ar'
            ? 'جميع المفاتيح الأساسية بصيغة UUID، وجميع المبالغ بصيغة NUMERIC(14,2) في PostgreSQL وفلس صحيح في TypeScript.'
            : 'All primary keys use UUID, all monetary columns use NUMERIC(14,2) in PostgreSQL and integer fils in TypeScript.'}
        </p>

        <div className="mt-4 overflow-x-auto rounded-lg border border-[#E6EAF0] dark:border-[#1C3149]">
          <table className="w-full border-collapse text-xs sm:text-sm">
            <thead className="bg-[#EEF2F7] text-[#475467] dark:bg-[#13263C] dark:text-[#9BA9BA]">
              <tr>
                {ROLES_HEADER.map((h) => (
                  <th key={h} className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EAF0] dark:divide-[#1C3149]">
              {RBAC_MATRIX.map((row) => (
                <tr key={row[0]} className="hover:bg-[#F5F7FA] dark:hover:bg-[#13263C]/60">
                  {row.map((cell, idx) => (
                    <td
                      key={`${row[0]}-${idx}`}
                      className={`whitespace-nowrap px-3 py-2 ${
                        idx === 0
                          ? 'font-semibold text-[#101828] dark:text-[#F3EBDD]'
                          : 'text-[#475467] dark:text-[#9BA9BA]'
                      }`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E]">
        <h3 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">
          {lang === 'ar' ? 'مشغلات وقيود الحماية على مستوى PostgreSQL' : 'PostgreSQL Triggers & Integrity Constraints'}
        </h3>
        <div className="mt-4 divide-y divide-[#E6EAF0] dark:divide-[#1C3149]">
          {DB_GUARDS.map((g) => (
            <div key={g.name} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="font-code text-sm font-semibold text-[#A87D28] dark:text-[#D6B36A]">{g.name}</span>
                <span className="text-xs text-[#667085] dark:text-[#8497AE]">· {g.scope}</span>
              </div>
              <p className="mt-1 text-sm text-[#475467] dark:text-[#9BA9BA]">
                {lang === 'ar' ? g.descAr : g.descEn}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
