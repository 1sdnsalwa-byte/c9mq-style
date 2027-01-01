import { describe, expect, it } from 'vitest';
import {
  NOVEMBER_2026_DEFAULT_RULE,
  OCTOBER_2026_HISTORICAL_RULE,
  OCTOBER_2026_PDF_HEADLINE,
  OCTOBER_2026_RAW_ROWS,
  addFils,
  aedToFils,
  assertCodExcludedFromPersonalIncome,
  assertPeriodOpen,
  buildAuditEntry,
  buildClosingSnapshot,
  checkClosingReadiness,
  computeDailyAccounting,
  computeDebtBalance,
  filsToAedString,
  reconcileCodTransaction,
  reconcileOrders,
  reopenPeriod,
  resolveEffectiveRule,
  sanitizeSpreadsheetCell,
  summarizePeriod,
  toOctoberLedgerInputs,
  toSafeCsv,
  validateNewDebtTransaction,
  verifyOctober2026,
  type FinancialRule,
  type PeriodClosureRecord,
} from '../packages/accounting/src/index';

describe('Integer-fils monetary engine & formula-injection sanitization', () => {
  it('parses decimal strings into exact integer fils without IEEE-754 drift', () => {
    expect(aedToFils('103539.39')).toBe(10353939);
    expect(aedToFils('5335.00')).toBe(533500);
    expect(aedToFils('-40.00')).toBe(-4000);
    expect(addFils(aedToFils('0.10'), aedToFils('0.20'))).toBe(30);
    expect(filsToAedString(30)).toBe('0.30');
    expect(filsToAedString(-4000)).toBe('-40.00');
  });

  it('neutralizes CSV/Excel formula injection payloads while keeping plain numbers numeric', () => {
    expect(sanitizeSpreadsheetCell('=HYPERLINK("http://evil.example","Click")')).toBe(
      '\'=HYPERLINK("http://evil.example","Click")',
    );
    expect(sanitizeSpreadsheetCell('+cmd|"/C calc"!A0')).toBe('\'+cmd|"/C calc"!A0');
    expect(sanitizeSpreadsheetCell('-2+3+cmd|calc')).toBe('\'-2+3+cmd|calc');
    expect(sanitizeSpreadsheetCell('@SUM(1+1)')).toBe('\'@SUM(1+1)');
    expect(sanitizeSpreadsheetCell('\t=1+1')).toBe('\'\t=1+1');
    expect(sanitizeSpreadsheetCell(-40)).toBe('-40');
    expect(sanitizeSpreadsheetCell('-40.00')).toBe('-40.00');

    const csv = toSafeCsv(['Date', 'Notes', 'Net'], [['2026-10-04', '=1+1', -40]]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=1+1");
  });
});

describe('October 2026 27-invariant reconciliation & rule versioning', () => {
  it('recomputes all 27 October 2026 headline figures and all 31 daily rows with zero discrepancy', () => {
    const result = verifyOctober2026(OCTOBER_2026_HISTORICAL_RULE);
    expect(result.checks).toHaveLength(27);
    expect(result.allPassed).toBe(true);
    expect(result.summary.totalRentFils).toBe(124000); // AED 1,240.00
    expect(result.summary.totalFuelFils).toBe(250000); // AED 2,500.00
    expect(result.summary.totalExpensesFils).toBe(374000); // AED 3,740.00
    expect(result.summary.netProfitFils).toBe(189000); // AED 1,890.00
    expect(result.summary.dailyOperatingBreakEvenShipments).toBe(14);
    expect(result.summary.periodBreakEvenShipments).toBe(15);
  });

  it('resolves Rule v1 for October 2026 and Rule v2 (working_days rent) for November 2026+', () => {
    const rules: FinancialRule[] = [OCTOBER_2026_HISTORICAL_RULE, NOVEMBER_2026_DEFAULT_RULE];
    const octRule = resolveEffectiveRule(rules, '2026-10-04');
    const novRule = resolveEffectiveRule(rules, '2026-11-04');

    expect(octRule.version).toBe(1);
    expect(octRule.rentMode).toBe('all_calendar_days');
    expect(novRule.version).toBe(2);
    expect(novRule.rentMode).toBe('working_days');

    // Leave day under Rule v1 charges AED 40 rent; under Rule v2 charges AED 0
    const leaveOct = computeDailyAccounting(
      { workDate: '2026-10-04', dayType: 'leave', ordersReceived: 0, ordersDelivered: 0, ordersReturned: 0 },
      octRule,
    );
    const leaveNov = computeDailyAccounting(
      { workDate: '2026-11-04', dayType: 'leave', ordersReceived: 0, ordersDelivered: 0, ordersReturned: 0 },
      novRule,
    );
    expect(leaveOct.netResultFils).toBe(-4000);
    expect(leaveNov.netResultFils).toBe(0);

    // Same October dataset evaluated under Rule v2 yields AED 2,130.00 (AED 240.00 higher across 6 leave days)
    const underV2 = summarizePeriod(toOctoberLedgerInputs(OCTOBER_2026_RAW_ROWS), NOVEMBER_2026_DEFAULT_RULE);
    expect(underV2.summary.totalRentFils).toBe(100000);
    expect(underV2.summary.netProfitFils).toBe(213000);
  });

  it('supports tiered and fixed_daily commission modes deterministically', () => {
    const tieredRule: FinancialRule = {
      ...NOVEMBER_2026_DEFAULT_RULE,
      commissionMode: 'tiered',
      tiers: [
        { minDelivered: 0, maxDelivered: 20, ratePerOrderFils: 900, flatBonusFils: 0 },
        { minDelivered: 21, maxDelivered: null, ratePerOrderFils: 1000, flatBonusFils: 2500 },
      ],
    };
    const res = computeDailyAccounting(
      { workDate: '2026-11-02', dayType: 'workday', ordersReceived: 25, ordersDelivered: 25, ordersReturned: 0 },
      tieredRule,
    );
    expect(res.expectedCommissionFils).toBe(27500); // 25 * 10 + 25 bonus
    expect(res.netResultFils).toBe(13500); // 275 - 140
  });
});

describe('Order & COD reconciliation invariants', () => {
  it('enforces strict vs warn_only order reconciliation', () => {
    const balanced = reconcileOrders({
      ordersReceived: 30,
      ordersDelivered: 22,
      ordersReturned: 5,
      ordersCancelled: 1,
      ordersRescheduled: 1,
      ordersPending: 1,
    });
    expect(balanced.valid).toBe(true);
    expect(balanced.discrepancy).toBe(0);

    const strictFail = reconcileOrders({ ordersReceived: 30, ordersDelivered: 20, ordersReturned: 5 }, 'strict');
    expect(strictFail.valid).toBe(false);
    expect(strictFail.discrepancy).toBe(5);

    const warnPass = reconcileOrders({ ordersReceived: 30, ordersDelivered: 20, ordersReturned: 5 }, 'warn_only');
    expect(warnPass.valid).toBe(true);
    expect(warnPass.warnings).toHaveLength(1);
  });

  it('isolates COD & Cancel Cash from personal revenue and computes exact variance', () => {
    expect(() => assertCodExcludedFromPersonalIncome(['commission_confirmed', 'cod'])).toThrow(
      /cannot be classified as personal driver income/,
    );

    const cod = reconcileCodTransaction(
      {
        txDate: '2026-10-31',
        codExpectedFils: OCTOBER_2026_PDF_HEADLINE.codCollectedFils,
        codCollectedFils: OCTOBER_2026_PDF_HEADLINE.codCollectedFils,
        codDepositedFils: 10300000,
        cancelCashFils: OCTOBER_2026_PDF_HEADLINE.cancelCashFils,
        codAdjustmentFils: 0,
      },
      'track_separately',
    );
    expect(cod.valid).toBe(true);
    expect(cod.varianceFils).toBe(53939); // AED 539.39 shortage
    expect(cod.status).toBe('shortage');

    const overDeposited = reconcileCodTransaction({
      txDate: '2026-11-05',
      codExpectedFils: 10000,
      codCollectedFils: 10000,
      codDepositedFils: 12000,
      cancelCashFils: 0,
      codAdjustmentFils: 0,
    });
    expect(overDeposited.valid).toBe(false);
  });
});

describe('Debt transaction engine, period closing & audit trail', () => {
  const debt = { id: 'debt-1', originalAmountFils: 100000 }; // AED 1,000.00

  it('derives balance strictly from movements and prevents double reversal or overpayment', () => {
    const txs = [
      { id: 'tx-1', debtId: 'debt-1', kind: 'repayment' as const, amountFils: 40000, txDate: '2026-11-01' },
      { id: 'tx-2', debtId: 'debt-1', kind: 'adjustment_increase' as const, amountFils: 10000, txDate: '2026-11-02' },
    ];
    const b1 = computeDebtBalance(debt, txs);
    expect(b1.outstandingBalanceFils).toBe(70000);
    expect(b1.status).toBe('partial');

    // Reverse tx-1 once
    const rev1 = {
      id: 'tx-3',
      debtId: 'debt-1',
      kind: 'reversal' as const,
      amountFils: 40000,
      txDate: '2026-11-03',
      reversesTxId: 'tx-1',
    };
    const b2 = validateNewDebtTransaction(debt, txs, rev1);
    expect(b2.outstandingBalanceFils).toBe(110000);

    // Attempting second reversal of tx-1 must fail
    expect(() =>
      validateNewDebtTransaction(debt, [...txs, rev1], { ...rev1, id: 'tx-4' }),
    ).toThrow(/cannot be reversed twice/);

    // Attempting overpayment beyond outstanding must fail
    expect(() =>
      validateNewDebtTransaction(debt, txs, {
        id: 'tx-over',
        debtId: 'debt-1',
        kind: 'repayment',
        amountFils: 80000,
        txDate: '2026-11-04',
      }),
    ).toThrow(/below zero/);
  });

  it('enforces closing readiness, deterministic SHA-256 snapshot, closed-period lock, and authorized reopen', async () => {
    const readinessBad = checkClosingReadiness({
      dailyRecords: [{ workDate: '2026-10-01', status: 'draft' }],
      strictOrderErrors: 0,
      unreconciledCodShortages: 0,
      openVarianceCount: 0,
    });
    expect(readinessBad.ready).toBe(false);

    const { summary } = verifyOctober2026(OCTOBER_2026_HISTORICAL_RULE);
    const snapA = await buildClosingSnapshot({
      companyId: 'comp-1',
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
      ruleId: OCTOBER_2026_HISTORICAL_RULE.id,
      ruleVersion: 1,
      summary,
      codBaseline: { collectedFils: 10353939, cancelCashFils: 533500 },
    });
    const snapB = await buildClosingSnapshot({
      companyId: 'comp-1',
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
      ruleId: OCTOBER_2026_HISTORICAL_RULE.id,
      ruleVersion: 1,
      summary,
      codBaseline: { collectedFils: 10353939, cancelCashFils: 533500 },
    });
    expect(snapA.sha256).toBe(snapB.sha256);

    const closure: PeriodClosureRecord = {
      id: 'close-1',
      companyId: 'comp-1',
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
      status: 'closed',
      closedBy: 'user-acc',
      closedAt: '2026-11-01T10:00:00Z',
      snapshotSha256: snapA.sha256,
      reopenedBy: null,
      reopenedAt: null,
      reopenReason: null,
    };

    expect(() => assertPeriodOpen('2026-10-15', 'comp-1', [closure])).toThrow(/CLOSED/);
    expect(() => reopenPeriod(closure, 'user-drv', 'driver', 'Need edit')).toThrow(/not authorized/);
    expect(() => reopenPeriod(closure, 'user-own', 'owner', 'bad')).toThrow(/at least 8 characters/);

    const reopened = reopenPeriod(closure, 'user-own', 'owner', 'Add late Salik toll invoice #881');
    expect(reopened.status).toBe('reopened');
    expect(() => assertPeriodOpen('2026-10-15', 'comp-1', [reopened])).not.toThrow();

    const audit = buildAuditEntry({
      companyId: 'comp-1',
      actorId: 'user-own',
      actorRole: 'owner',
      action: 'period.reopened',
      entityType: 'period_closures',
      entityId: closure.id,
      beforeState: { status: 'closed' },
      afterState: { status: 'reopened', reopenReason: reopened.reopenReason },
      reason: reopened.reopenReason,
    });
    expect(audit.changedFields).toEqual(['reopenReason', 'status']);
  });
});
