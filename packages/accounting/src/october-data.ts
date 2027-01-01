import { aedToFils, round1, type Fils } from './money.ts';
import {
  OCTOBER_2026_HISTORICAL_RULE,
  summarizePeriod,
  type DailyLedgerInputs,
  type FinancialRule,
} from './rules.ts';
import { reconcileOrders } from './orders.ts';

export interface OctoberSourceRow {
  day: number;
  workDate: string;
  isWorkday: boolean;
  received: number;
  delivered: number;
  returned: number;
  statedRatePct: number | null;
  statedNetFils: Fils;
  sourceRow: number;
}

export const OCTOBER_SOURCE_FILE = 'Itejahat_Delivery_Performance_Intelligence_5a47176f.html';

export const OCTOBER_2026_RAW_ROWS: readonly OctoberSourceRow[] = [
  [1, 1, 27, 21, 6, 77.8, 70],
  [2, 1, 35, 25, 10, 71.4, 110],
  [3, 1, 40, 27, 13, 67.5, 130],
  [4, 0, 0, 0, 0, null, -40],
  [5, 1, 33, 21, 12, 63.6, 70],
  [6, 0, 0, 0, 0, null, -40],
  [7, 0, 0, 0, 0, null, -40],
  [8, 1, 33, 21, 12, 63.6, 70],
  [9, 1, 36, 19, 17, 52.8, 50],
  [10, 1, 27, 17, 10, 63.0, 30],
  [11, 1, 29, 17, 12, 58.6, 30],
  [12, 1, 31, 17, 14, 54.8, 30],
  [13, 1, 33, 29, 4, 87.9, 150],
  [14, 1, 30, 21, 9, 70.0, 70],
  [15, 1, 28, 22, 6, 78.6, 80],
  [16, 1, 31, 13, 18, 41.9, -10],
  [17, 1, 31, 23, 8, 74.2, 90],
  [18, 1, 30, 25, 5, 83.3, 110],
  [19, 0, 0, 0, 0, null, -40],
  [20, 0, 0, 0, 0, null, -40],
  [21, 1, 30, 22, 8, 73.3, 80],
  [22, 1, 33, 16, 17, 48.5, 20],
  [23, 1, 33, 23, 10, 69.7, 90],
  [24, 1, 27, 19, 8, 70.4, 50],
  [25, 1, 28, 24, 4, 85.7, 100],
  [26, 1, 30, 16, 14, 53.3, 20],
  [27, 0, 0, 0, 0, null, -40],
  [28, 1, 30, 23, 7, 76.7, 90],
  [29, 1, 37, 31, 6, 83.8, 170],
  [30, 1, 37, 31, 6, 83.8, 170],
  [31, 1, 44, 40, 4, 90.9, 260],
].map(([day, work, recv, deliv, ret, statedRate, statedNetAed], idx) => ({
  day: day as number,
  workDate: `2026-10-${String(day).padStart(2, '0')}`,
  isWorkday: work === 1,
  received: recv as number,
  delivered: deliv as number,
  returned: ret as number,
  statedRatePct: statedRate as number | null,
  statedNetFils: aedToFils(statedNetAed as number),
  sourceRow: idx + 1,
}));

export const OCTOBER_2026_PDF_HEADLINE = {
  workingDays: 25,
  calendarDays: 31,
  received: 803,
  delivered: 563,
  returned: 240,
  deliveryRatePct: 70.1,
  returnRatePct: 29.9,
  incomeFils: 563000,
  rentFils: 124000,
  fuelFils: 250000,
  expensesFils: 374000,
  netFils: 189000,
  marginPct: 33.6,
  avgReceived: 32.1,
  avgDelivered: 22.5,
  avgNetFils: 7560,
  breakEven: 15,
  profitDays: 24,
  lossDays: 7,
  profitSumFils: 214000,
  lossSumFils: -25000,
  bestDay: 31,
  bestNetFils: 26000,
  worstDay: 4,
  worstNetFils: -4000,
  codCollectedFils: 10353939, // AED 103,539.39 (company funds, summary only)
  cancelCashFils: 533500, // AED 5,335.00 (summary only)
} as const;

export function toOctoberLedgerInputs(rows: readonly OctoberSourceRow[] = OCTOBER_2026_RAW_ROWS): DailyLedgerInputs[] {
  return rows.map((r) => ({
    workDate: r.workDate,
    dayType: r.isWorkday ? 'workday' : 'leave',
    ordersReceived: r.received,
    ordersDelivered: r.delivered,
    ordersReturned: r.returned,
  }));
}

export interface VerificationCheck {
  id: string;
  expected: number;
  actual: number;
  ok: boolean;
}

export function verifyOctober2026(rule: FinancialRule = OCTOBER_2026_HISTORICAL_RULE): {
  checks: VerificationCheck[];
  allPassed: boolean;
  summary: ReturnType<typeof summarizePeriod>['summary'];
  days: ReturnType<typeof summarizePeriod>['days'];
} {
  const inputs = toOctoberLedgerInputs();
  const { days, summary } = summarizePeriod(inputs, rule);
  const P = OCTOBER_2026_PDF_HEADLINE;
  const checks: VerificationCheck[] = [];

  function add(id: string, expected: number, actual: number, tol = 0) {
    checks.push({ id, expected, actual, ok: Math.abs(expected - actual) <= tol });
  }

  add('work', P.workingDays, summary.workingDays);
  add('cal', P.calendarDays, summary.calendarDays);
  add('recv', P.received, summary.ordersReceived);
  add('deliv', P.delivered, summary.ordersDelivered);
  add('ret', P.returned, summary.ordersReturned);
  add('split', summary.ordersReceived, summary.ordersDelivered + summary.ordersReturned);
  add('rate', P.deliveryRatePct, round1(summary.deliveryRatePct ?? 0), 0.001);
  add('retRate', P.returnRatePct, round1(summary.returnRatePct ?? 0), 0.001);
  add('income', P.incomeFils, summary.totalIncomeFils);
  add('rent', P.rentFils, summary.totalRentFils);
  add('fuel', P.fuelFils, summary.totalFuelFils);
  add('exp', P.expensesFils, summary.totalExpensesFils);
  add('net', P.netFils, summary.netProfitFils);
  add('margin', P.marginPct, round1(summary.profitMarginPct ?? 0), 0.001);
  add('avgRecv', P.avgReceived, round1(summary.avgReceivedPerWorkday ?? 0), 0.001);
  add('avgDeliv', P.avgDelivered, round1(summary.avgDeliveredPerWorkday ?? 0), 0.001);
  add('avgNet', P.avgNetFils, Math.round(summary.avgNetPerWorkdayFils ?? 0));
  add('be', P.breakEven, summary.periodBreakEvenShipments ?? 0);
  add('profitDays', P.profitDays, summary.profitDays);
  add('lossDays', P.lossDays, summary.lossDays);
  add('profitSum', P.profitSumFils, summary.profitSumFils);
  add('lossSum', P.lossSumFils, summary.lossSumFils);
  add('bestDay', P.bestDay, Number(summary.bestDay?.workDate.slice(-2) ?? 0));
  add('bestNet', P.bestNetFils, summary.bestDay?.netResultFils ?? 0);
  add('worstDay', P.worstDay, Number(summary.worstDay?.workDate.slice(-2) ?? 0));
  add('worstNet', P.worstNetFils, summary.worstDay?.netResultFils ?? 0);

  let rowMismatches = 0;
  for (let i = 0; i < OCTOBER_2026_RAW_ROWS.length; i++) {
    const raw = OCTOBER_2026_RAW_ROWS[i];
    const computed = days[i];
    const orderCheck = reconcileOrders(
      {
        ordersReceived: raw.received,
        ordersDelivered: raw.delivered,
        ordersReturned: raw.returned,
      },
      'strict',
    );
    if (!orderCheck.valid) rowMismatches += 1;
    if (computed.netResultFils !== raw.statedNetFils) rowMismatches += 1;
    if (raw.isWorkday && round1(computed.deliveryRatePct ?? 0) !== raw.statedRatePct) rowMismatches += 1;
  }
  add('rows', 0, rowMismatches);

  return {
    checks,
    allPassed: checks.every((c) => c.ok),
    summary,
    days,
  };
}
