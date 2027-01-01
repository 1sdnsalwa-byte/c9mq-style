# Itejahat Platform — Phase 1 Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    companies ||--o{ clients : "has"
    companies ||--o{ drivers : "employs"
    companies ||--o{ vehicles : "operates"
    companies ||--o{ effective_dated_financial_rules : "governs"
    companies ||--o{ period_closures : "locks"
    companies ||--o{ imports : "stages"

    users ||--o{ sessions : "authenticates"
    users ||--o{ accounts : "links"
    users ||--o{ user_roles : "assigned"
    roles ||--o{ user_roles : "grants"
    roles ||--o{ role_permissions : "contains"
    permissions ||--o{ role_permissions : "bound_to"
    users ||--o| drivers : "self_service_profile"

    drivers ||--o{ vehicle_assignments : "assigned"
    vehicles ||--o{ vehicle_assignments : "exclusion_non_overlap"
    vehicles ||--o{ maintenance_schedules : "scheduled"
    vehicles ||--o{ maintenance_records : "serviced"
    vehicles ||--o{ traffic_fines : "incurs"

    effective_dated_financial_rules ||--o{ commission_rules : "tiers"
    effective_dated_financial_rules ||--o{ daily_work_records : "governs_day"

    drivers ||--o{ daily_work_records : "logs"
    clients ||--o{ daily_work_records : "for"
    routes ||--o{ daily_work_records : "covers"
    shifts ||--o{ daily_work_records : "during"
    daily_work_records ||--|| delivery_metrics : "reconciles_orders"

    daily_work_records ||--o{ income_entries : "generates"
    commission_statements ||--o{ income_entries : "confirms"
    daily_work_records ||--o{ expense_entries : "incurs"
    expense_categories ||--o{ expense_entries : "classifies"
    expense_entries ||--o| fuel_entries : "details_fuel"
    expense_entries ||--o{ maintenance_records : "links_cost"

    daily_work_records ||--o{ cod_transactions : "tracks_company_cash"
    drivers ||--o{ cod_transactions : "collects_deposits"

    drivers ||--o{ debts : "owes"
    debts ||--o{ debt_transactions : "ledger_movements"
    drivers ||--o{ deductions : "liabilities"

    imports ||--o{ import_rows : "stages_and_validates"
    companies ||--o{ report_snapshots : "archives"
    users ||--o{ notifications : "receives"
```

## Key Integrity & Database Invariants
1. **Single-Reversal Enforcement:** `income_entries`, `expense_entries`, `cod_transactions`, `debt_transactions`, and `deductions` each carry a `reverses_*` FK with a partial `UNIQUE INDEX` (`WHERE reverses_* IS NOT NULL`), guaranteeing a transaction can never be reversed twice.
2. **Prohibition on Hard Financial Deletes:** `BEFORE DELETE` trigger `forbid_financial_delete()` prevents deleting posted financial rows.
3. **Closed-Period Enforcement:** `guard_closed_period()` blocks `INSERT`, `UPDATE`, and `DELETE` on `daily_work_records`, `income_entries`, `expense_entries`, `cod_transactions`, `debt_transactions`, and `deductions` whenever the record date falls inside a `period_closures` row with `status = 'closed'`.
4. **Non-Overlapping Vehicle Assignments:** `vehicle_assignments` uses `EXCLUDE USING gist (vehicle_id WITH =, daterange(assigned_from, COALESCE(assigned_to, 'infinity'::date), '[]') WITH &&)` to guarantee two drivers cannot hold the same vehicle on overlapping dates.
5. **Derived Debt Balance:** `debt_balances` is a read-only SQL `VIEW` summing `original_amount` and signed movements (`repayment`, `adjustment_increase`, `adjustment_decrease`, `write_off`, `reversal`). No mutable balance column exists.
6. **Append-Only Audit Log:** `audit_logs` has `BEFORE UPDATE OR DELETE` and `BEFORE TRUNCATE` triggers raising an exception.
