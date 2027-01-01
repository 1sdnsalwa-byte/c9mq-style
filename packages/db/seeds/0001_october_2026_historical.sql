-- ============================================================================
-- Seed 0001: October 2026 Historical Dataset (All-Calendar-Day Rental Rule v1)
-- Preserves exact historical figures from the October 2026 report:
--   Working Days = 25 | Leave Days = 6 | Calendar Days = 31
--   Received = 803 | Delivered = 563 (70.1%) | Returned = 240 (29.9%)
--   Income = 5,630.00 AED | Rent = 1,240.00 AED (31 x 40) | Fuel = 2,500.00 AED
--   Expenses = 3,740.00 AED | Net = 1,890.00 AED (33.6% margin)
--   COD Baseline (company funds, summary-level only) = 103,539.39 AED
--   Cancel Cash (summary-level only) = 5,335.00 AED
-- ============================================================================

BEGIN;

-- 1. Historical Courier Profile
INSERT INTO drivers (id, company_id, employee_code, name_en, name_ar, status, joined_at)
VALUES (
  '00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000001',
  'DRV-001',
  'Mahmoud Saber',
  'محمود صابر',
  'active',
  '2026-10-01'
) ON CONFLICT (company_id, employee_code) DO NOTHING;

-- 2. Staged & Committed Import Batch Metadata
INSERT INTO imports (
  id, company_id, batch_code, source_file, source_format, file_sha256,
  status, total_rows, valid_rows, warning_rows, error_rows, committed_at
) VALUES (
  '00000000-0000-4000-8000-000000000301',
  '00000000-0000-4000-8000-000000000001',
  'MIG-OCT-2026-HTML-001',
  'Itejahat_Delivery_Performance_Intelligence_5a47176f.html',
  'html_extract',
  'verified-by-extract-october-ts',
  'committed',
  31, 31, 0, 0,
  now()
) ON CONFLICT (batch_code) DO NOTHING;

-- 3. 31 Daily Work Records + Delivery Metrics + Income + Fuel + Rent
WITH raw_oct(day_num, is_work, recv, deliv, ret) AS (
  VALUES
    ( 1, 1, 27, 21,  6), ( 2, 1, 35, 25, 10), ( 3, 1, 40, 27, 13), ( 4, 0,  0,  0,  0),
    ( 5, 1, 33, 21, 12), ( 6, 0,  0,  0,  0), ( 7, 0,  0,  0,  0), ( 8, 1, 33, 21, 12),
    ( 9, 1, 36, 19, 17), (10, 1, 27, 17, 10), (11, 1, 29, 17, 12), (12, 1, 31, 17, 14),
    (13, 1, 33, 29,  4), (14, 1, 30, 21,  9), (15, 1, 28, 22,  6), (16, 1, 31, 13, 18),
    (17, 1, 31, 23,  8), (18, 1, 30, 25,  5), (19, 0,  0,  0,  0), (20, 0,  0,  0,  0),
    (21, 1, 30, 22,  8), (22, 1, 33, 16, 17), (23, 1, 33, 23, 10), (24, 1, 27, 19,  8),
    (25, 1, 28, 24,  4), (26, 1, 30, 16, 14), (27, 0,  0,  0,  0), (28, 1, 30, 23,  7),
    (29, 1, 37, 31,  6), (30, 1, 37, 31,  6), (31, 1, 44, 40,  4)
),
ins_dwr AS (
  INSERT INTO daily_work_records (
    company_id, work_date, driver_id, rule_id, day_type, status,
    source_type, source_import_id, source_row, locked_at
  )
  SELECT
    '00000000-0000-4000-8000-000000000001'::uuid,
    make_date(2026, 10, day_num),
    '00000000-0000-4000-8000-000000000201'::uuid,
    '00000000-0000-4000-8000-000000000101'::uuid, -- Rule v1 (all_calendar_days rent)
    CASE WHEN is_work = 1 THEN 'workday' ELSE 'leave' END,
    'locked',
    'import',
    '00000000-0000-4000-8000-000000000301'::uuid,
    day_num,
    now()
  FROM raw_oct
  ON CONFLICT (company_id, driver_id, work_date) DO NOTHING
  RETURNING id, work_date, day_type, source_row
),
joined AS (
  SELECT d.id AS dwr_id, d.work_date, d.day_type, d.source_row, r.is_work, r.recv, r.deliv, r.ret
  FROM ins_dwr d
  JOIN raw_oct r ON r.day_num = d.source_row
),
ins_metrics AS (
  INSERT INTO delivery_metrics (
    daily_work_record_id, orders_received, orders_assigned, orders_delivered, orders_returned
  )
  SELECT dwr_id, recv, recv, deliv, ret FROM joined
  ON CONFLICT (daily_work_record_id) DO NOTHING
),
ins_income AS (
  INSERT INTO income_entries (
    company_id, driver_id, daily_work_record_id, entry_date, income_type, amount,
    description, approval_status, reconciliation_status, source_import_id, source_row
  )
  SELECT
    '00000000-0000-4000-8000-000000000001'::uuid,
    '00000000-0000-4000-8000-000000000201'::uuid,
    dwr_id,
    work_date,
    'commission_confirmed',
    (deliv * 10.00)::numeric(14,2),
    'Migrated Oct 2026 commission (' || deliv || ' delivered x 10 AED)',
    'approved',
    'matched',
    '00000000-0000-4000-8000-000000000301'::uuid,
    source_row
  FROM joined
  WHERE is_work = 1
),
ins_rent AS (
  INSERT INTO expense_entries (
    company_id, driver_id, daily_work_record_id, category_id, entry_date, amount,
    payment_method, payer, description, payment_status, approval_status, reconciliation_status,
    source_import_id, source_row
  )
  SELECT
    '00000000-0000-4000-8000-000000000001'::uuid,
    '00000000-0000-4000-8000-000000000201'::uuid,
    dwr_id,
    (SELECT id FROM expense_categories WHERE company_id = '00000000-0000-4000-8000-000000000001' AND code = 'RENT'),
    work_date,
    40.00::numeric(14,2),
    'salary_offset',
    'driver',
    'Migrated Oct 2026 daily vehicle rent (Rule v1: all_calendar_days)',
    'paid',
    'approved',
    'matched',
    '00000000-0000-4000-8000-000000000301'::uuid,
    source_row
  FROM joined
)
INSERT INTO expense_entries (
  company_id, driver_id, daily_work_record_id, category_id, entry_date, amount,
  payment_method, payer, description, payment_status, approval_status, reconciliation_status,
  source_import_id, source_row
)
SELECT
  '00000000-0000-4000-8000-000000000001'::uuid,
  '00000000-0000-4000-8000-000000000201'::uuid,
  dwr_id,
  (SELECT id FROM expense_categories WHERE company_id = '00000000-0000-4000-8000-000000000001' AND code = 'FUEL'),
  work_date,
  100.00::numeric(14,2),
  'cash',
  'driver',
  'Migrated Oct 2026 daily fuel allocation (workday)',
  'paid',
  'approved',
  'matched',
  '00000000-0000-4000-8000-000000000301'::uuid,
  source_row
FROM joined
WHERE is_work = 1;

-- 4. Summary-level COD & Cancel Cash Baseline (NO fabricated daily COD breakdown)
INSERT INTO cod_transactions (
  id, company_id, driver_id, tx_date,
  cod_expected, cod_collected, cod_deposited, cancel_cash, cod_adjustment,
  reconciliation_status, is_summary_baseline, notes, source_import_id
) VALUES (
  '00000000-0000-4000-8000-000000000401',
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000201',
  '2026-10-31',
  103539.39, 103539.39, 0.00, 5335.00, 0.00,
  'pending', true,
  'October 2026 report-level COD & Cancel Cash summary. Daily COD breakdown was not present in the source report and was intentionally not fabricated.',
  '00000000-0000-4000-8000-000000000301'
) ON CONFLICT (id) DO NOTHING;

COMMIT;
