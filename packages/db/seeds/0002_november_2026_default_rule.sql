-- ============================================================================
-- Seed 0002: New-Period Default Rule Verification (2026-11-01 onward)
-- Confirms Rule v2 uses working_days rent (AED 0 automatic rent/fuel on leave)
-- without altering historical Rule v1 (2026-10-01..2026-10-31).
-- ============================================================================

-- Verify Rule v1 (October 2026) and Rule v2 (November 2026+) coexist cleanly
SELECT
  version,
  rule_name,
  effective_from,
  effective_to,
  rent_mode,
  rent_per_day,
  fuel_per_workday,
  commission_mode,
  per_delivered_amount
FROM effective_dated_financial_rules
WHERE company_id = '00000000-0000-4000-8000-000000000001'
ORDER BY version ASC;

-- Verify October 2026 seeded totals reconcile to AED 1,890.00 net
SELECT
  COUNT(*) AS calendar_days,
  COUNT(*) FILTER (WHERE day_type = 'workday') AS working_days,
  COALESCE(SUM(dm.orders_received), 0) AS received,
  COALESCE(SUM(dm.orders_delivered), 0) AS delivered,
  COALESCE(SUM(dm.orders_returned), 0) AS returned,
  (SELECT COALESCE(SUM(amount), 0) FROM income_entries WHERE company_id = '00000000-0000-4000-8000-000000000001' AND entry_date BETWEEN '2026-10-01' AND '2026-10-31') AS total_income,
  (SELECT COALESCE(SUM(amount), 0) FROM expense_entries WHERE company_id = '00000000-0000-4000-8000-000000000001' AND entry_date BETWEEN '2026-10-01' AND '2026-10-31') AS total_expenses
FROM daily_work_records dwr
JOIN delivery_metrics dm ON dm.daily_work_record_id = dwr.id
WHERE dwr.company_id = '00000000-0000-4000-8000-000000000001'
  AND dwr.work_date BETWEEN '2026-10-01' AND '2026-10-31';
