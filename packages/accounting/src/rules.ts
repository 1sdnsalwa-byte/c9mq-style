import {
  AccountingError,
  type Fils,
  addFils,
  aedToFils,
  assertFils,
  ceilDivFils,
  mulFilsByCount,
  subFils,
  sumFils,
} from './money.ts';

export type DayType = 'workday' | 'leave' | 'sick_leave' | 'public_holiday' | 'no_assignment';
export type CommissionMode = 'per_delivered' | 'fixed_daily' | 'tiered' | 'imported' | 'manual';
export type RentMode = 'working_days' | 'all_calendar_days' | 'custom_schedule';
export type CancelCashPolicy = 'track_separately' | 'offset_cod_due';
export type OrderReconcileMode = 'strict' | 'warn_only';
export type MonthlyGrade = 'excellent' | 'strong' | 'stable' | 'risk' | 'critical';

export interface CommissionTier {
  minDelivered: number;
  maxDelivered: number | null;
  ratePerOrderFils: Fils;
  flatBonusFils: Fils;
}

export interface GradeRules {
  excellent: { minRatePct: number; minMarginPct: number };
  strong: { minRatePct: number; minMarginPct: number };
  stable: { minRatePct: number; minNetFils: Fils };
}

export interface FinancialRule {
  id: string;
  companyId: string;
  clientId: string | null;
  version: number;
  ruleName: string;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo: string | null; // YYYY-MM-DD
  currency: 'AED';
  commissionMode: CommissionMode;
  perDeliveredFils: Fils;
  fixedDailyFils: Fils;
  tiers: readonly CommissionTier[];
  fuelPerWorkdayFils: Fils;
  rentMode: RentMode;
  rentPerDayFils: Fils;
  rentCustomDates: readonly string[];
  cancelCashPolicy: CancelCashPolicy;
  orderReconcileMode: OrderReconcileMode;
  targets: {
    deliveryRatePct: number;
    returnRatePct: number;
    dailyDelivered: number;
    dailyNetFils: Fils;
    profitMarginPct: number;
  };
  gradeRules: GradeRules;
  changeReason: string;
}

export const DEFAULT_GRADE_RULES: GradeRules = {
  excellent: { minRatePct: 85, minMarginPct: 45 },
  strong: { minRatePct: 75, minMarginPct: 35 },
  stable: { minRatePct: 65, minNetFils: 0 },
};

export const OCTOBER_2026_HISTORICAL_RULE: FinancialRule = {
  id: '00000000-0000-4000-8000-000000000101',
  companyId: '00000000-0000-4000-8000-000000000001',
  clientId: null,
  version: 1,
  ruleName: 'October 2026 Historical Report Rule',
  effectiveFrom: '2026-10-01',
  effectiveTo: '2026-10-31',
  currency: 'AED',
  commissionMode: 'per_delivered',
  perDeliveredFils: 1000, // AED 10.00
  fixedDailyFils: 0,
  tiers: [],
  fuelPerWorkdayFils: 10000, // AED 100.00
  rentMode: 'all_calendar_days',
  rentPerDayFils: 4000, // AED 40.00 across all 31 calendar days
  rentCustomDates: [],
  cancelCashPolicy: 'track_separately',
  orderReconcileMode: 'strict',
  targets: {
    deliveryRatePct: 80,
    returnRatePct: 20,
    dailyDelivered: 25,
    dailyNetFils: 11000, // AED 110.00
    profitMarginPct: 40,
  },
  gradeRules: DEFAULT_GRADE_RULES,
  changeReason: 'Historical baseline matching October 2026 PDF report: AED 40/day rent across all 31 calendar days.',
};

export const NOVEMBER_2026_DEFAULT_RULE: FinancialRule = {
  id: '00000000-0000-4000-8000-000000000102',
  companyId: '00000000-0000-4000-8000-000000000001',
  clientId: null,
  version: 2,
  ruleName: 'Enterprise Standard Rule (Working-Day Rental Default)',
  effectiveFrom: '2026-11-01',
  effectiveTo: null,
  currency: 'AED',
  commissionMode: 'per_delivered',
  perDeliveredFils: 1000,
  fixedDailyFils: 0,
  tiers: [],
  fuelPerWorkdayFils: 10000,
  rentMode: 'working_days',
  rentPerDayFils: 4000, // AED 40.00 on working days only; AED 0 on leave
  rentCustomDates: [],
  cancelCashPolicy: 'track_separately',
  orderReconcileMode: 'strict',
  targets: {
    deliveryRatePct: 80,
    returnRatePct: 20,
    dailyDelivered: 25,
    dailyNetFils: 11000,
    profitMarginPct: 40,
  },
  gradeRules: DEFAULT_GRADE_RULES,
  changeReason: 'Enterprise default effective 2026-11-01: leave days carry AED 0 automatic fuel and AED 0 vehicle rent.',
};

export function isWorkingDay(dayType: DayType): boolean {
  return dayType === 'workday';
}

export function resolveEffectiveRule(
  rules: readonly FinancialRule[],
  workDate: string,
  clientId: string | null = null,
): FinancialRule {
  const active = rules.filter(
    (r) =>
      r.effectiveFrom <= workDate &&
      (r.effectiveTo === null || r.effectiveTo >= workDate) &&
      (r.clientId === clientId || r.clientId === null),
  );

  if (active.length === 0) {
    throw new AccountingError('RULE_NOT_FOUND', `No effective financial rule found for ${workDate}`);
  }

  // Prefer client-specific rule over company default, then highest version
  active.sort((a, b) => {
    const clientRankA = a.clientId !== null && a.clientId === clientId ? 1 : 0;
    const clientRankB = b.clientId !== null && b.clientId === clientId ? 1 : 0;
    if (clientRankA !== clientRankB) return clientRankB - clientRankA;
    return b.version - a.version;
  });

  return active[0];
}

export function computeExpectedCommissionFils(
  dayType: DayType,
  ordersDelivered: number,
  rule: FinancialRule,
  overrideFils?: Fils,
): Fils {
  if (!isWorkingDay(dayType)) return 0;
  if (!Number.isSafeInteger(ordersDelivered) || ordersDelivered < 0) {
    throw new AccountingError('INVALID_ORDERS', `ordersDelivered must be non-negative integer: ${ordersDelivered}`);
  }

  switch (rule.commissionMode) {
    case 'per_delivered':
      return mulFilsByCount(rule.perDeliveredFils, ordersDelivered);
    case 'fixed_daily':
      return assertFils(rule.fixedDailyFils);
    case 'tiered': {
      const tier = rule.tiers.find(
        (t) => ordersDelivered >= t.minDelivered && (t.maxDelivered === null || ordersDelivered <= t.maxDelivered),
      );
      if (!tier) return 0;
      return addFils(mulFilsByCount(tier.ratePerOrderFils, ordersDelivered), tier.flatBonusFils);
    }
    case 'imported':
    case 'manual':
      return assertFils(overrideFils ?? 0, 'overrideFils');
  }
}

export function computeAutomaticRentFils(dayType: DayType, workDate: string, rule: FinancialRule): Fils {
  switch (rule.rentMode) {
    case 'all_calendar_days':
      return assertFils(rule.rentPerDayFils);
    case 'working_days':
      return isWorkingDay(dayType) ? assertFils(rule.rentPerDayFils) : 0;
    case 'custom_schedule':
      return rule.rentCustomDates.includes(workDate) ? assertFils(rule.rentPerDayFils) : 0;
  }
}

export function computeAutomaticFuelFils(dayType: DayType, rule: FinancialRule): Fils {
  return isWorkingDay(dayType) ? assertFils(rule.fuelPerWorkdayFils) : 0;
}

export interface DailyLedgerInputs {
  workDate: string;
  dayType: DayType;
  ordersReceived: number;
  ordersDelivered: number;
  ordersReturned: number;
  commissionConfirmedFils?: Fils | null;
  bonusFils?: Fils;
  otherIncomeFils?: Fils;
  reimbursementsFils?: Fils;
  fuelFils?: Fils;
  rentFils?: Fils;
  otherOperatingFils?: Fils;
  deductionsFils?: Fils;
  debtPaymentsFils?: Fils;
  finesFils?: Fils;
  adjustmentsFils?: Fils;
}

export interface ComputedDailyResult {
  workDate: string;
  dayType: DayType;
  isWorkday: boolean;
  deliveryRatePct: number | null;
  returnRatePct: number | null;
  expectedCommissionFils: Fils;
  confirmedCommissionFils: Fils | null;
  commissionVarianceFils: Fils;
  totalIncomeFils: Fils;
  fuelFils: Fils;
  rentFils: Fils;
  totalExpensesFils: Fils;
  netResultFils: Fils;
  kind: 'profit' | 'loss' | 'even' | 'leave';
}

export function computeDailyAccounting(input: DailyLedgerInputs, rule: FinancialRule): ComputedDailyResult {
  const work = isWorkingDay(input.dayType);
  const expectedCommissionFils = computeExpectedCommissionFils(input.dayType, input.ordersDelivered, rule);
  const confirmedCommissionFils =
    input.commissionConfirmedFils !== undefined && input.commissionConfirmedFils !== null
      ? assertFils(input.commissionConfirmedFils)
      : null;

  const activeCommissionFils = confirmedCommissionFils ?? expectedCommissionFils;
  const commissionVarianceFils =
    confirmedCommissionFils !== null ? subFils(confirmedCommissionFils, expectedCommissionFils) : 0;

  const totalIncomeFils = sumFils([
    activeCommissionFils,
    input.bonusFils ?? 0,
    input.otherIncomeFils ?? 0,
    input.reimbursementsFils ?? 0,
  ]);

  const fuelFils = input.fuelFils !== undefined ? assertFils(input.fuelFils) : computeAutomaticFuelFils(input.dayType, rule);
  const rentFils =
    input.rentFils !== undefined ? assertFils(input.rentFils) : computeAutomaticRentFils(input.dayType, input.workDate, rule);

  const totalExpensesFils = sumFils([
    fuelFils,
    rentFils,
    input.otherOperatingFils ?? 0,
    input.deductionsFils ?? 0,
    input.debtPaymentsFils ?? 0,
    input.finesFils ?? 0,
  ]);

  const netResultFils = addFils(subFils(totalIncomeFils, totalExpensesFils), input.adjustmentsFils ?? 0);

  const deliveryRatePct = work && input.ordersReceived > 0 ? (input.ordersDelivered / input.ordersReceived) * 100 : null;
  const returnRatePct = work && input.ordersReceived > 0 ? (input.ordersReturned / input.ordersReceived) * 100 : null;

  const kind: ComputedDailyResult['kind'] = !work
    ? 'leave'
    : netResultFils > 0
      ? 'profit'
      : netResultFils < 0
        ? 'loss'
        : 'even';

  return {
    workDate: input.workDate,
    dayType: input.dayType,
    isWorkday: work,
    deliveryRatePct,
    returnRatePct,
    expectedCommissionFils,
    confirmedCommissionFils,
    commissionVarianceFils,
    totalIncomeFils,
    fuelFils,
    rentFils,
    totalExpensesFils,
    netResultFils,
    kind,
  };
}

export interface PeriodSummary {
  calendarDays: number;
  workingDays: number;
  leaveDays: number;
  ordersReceived: number;
  ordersDelivered: number;
  ordersReturned: number;
  deliveryRatePct: number | null;
  returnRatePct: number | null;
  totalIncomeFils: Fils;
  totalRentFils: Fils;
  totalFuelFils: Fils;
  totalExpensesFils: Fils;
  netProfitFils: Fils;
  profitMarginPct: number | null;
  avgReceivedPerWorkday: number | null;
  avgDeliveredPerWorkday: number | null;
  avgNetPerWorkdayFils: number | null;
  dailyOperatingBreakEvenShipments: number | null;
  periodBreakEvenShipments: number | null;
  profitDays: number;
  lossDays: number;
  profitSumFils: Fils;
  lossSumFils: Fils;
  bestDay: { workDate: string; netResultFils: Fils } | null;
  worstDay: { workDate: string; netResultFils: Fils } | null;
  grade: MonthlyGrade;
}

export function classifyPeriodGrade(
  netProfitFils: Fils,
  deliveryRatePct: number | null,
  profitMarginPct: number | null,
  gradeRules: GradeRules = DEFAULT_GRADE_RULES,
): MonthlyGrade {
  if (netProfitFils < 0) return 'critical';
  const rate = deliveryRatePct ?? 0;
  const margin = profitMarginPct ?? 0;
  if (rate >= gradeRules.excellent.minRatePct && margin >= gradeRules.excellent.minMarginPct) return 'excellent';
  if (rate >= gradeRules.strong.minRatePct && margin >= gradeRules.strong.minMarginPct) return 'strong';
  if (rate < gradeRules.stable.minRatePct || margin < 15) return 'risk';
  if (rate >= gradeRules.stable.minRatePct && netProfitFils > gradeRules.stable.minNetFils) return 'stable';
  return 'risk';
}

export function summarizePeriod(
  dailyInputs: readonly DailyLedgerInputs[],
  rule: FinancialRule,
): { days: ComputedDailyResult[]; summary: PeriodSummary } {
  const days = dailyInputs.map((d) => computeDailyAccounting(d, rule));

  let workingDays = 0;
  let ordersReceived = 0;
  let ordersDelivered = 0;
  let ordersReturned = 0;
  let totalIncomeFils = 0;
  let totalRentFils = 0;
  let totalFuelFils = 0;
  let totalExpensesFils = 0;
  let netProfitFils = 0;
  let profitDays = 0;
  let lossDays = 0;
  let profitSumFils = 0;
  let lossSumFils = 0;
  let bestDay: { workDate: string; netResultFils: Fils } | null = null;
  let worstDay: { workDate: string; netResultFils: Fils } | null = null;

  for (let i = 0; i < days.length; i++) {
    const res = days[i];
    const inp = dailyInputs[i];
    if (res.isWorkday) workingDays += 1;
    ordersReceived += inp.ordersReceived;
    ordersDelivered += inp.ordersDelivered;
    ordersReturned += inp.ordersReturned;
    totalIncomeFils = addFils(totalIncomeFils, res.totalIncomeFils);
    totalRentFils = addFils(totalRentFils, res.rentFils);
    totalFuelFils = addFils(totalFuelFils, res.fuelFils);
    totalExpensesFils = addFils(totalExpensesFils, res.totalExpensesFils);
    netProfitFils = addFils(netProfitFils, res.netResultFils);

    if (res.netResultFils > 0) {
      profitDays += 1;
      profitSumFils = addFils(profitSumFils, res.netResultFils);
    } else if (res.netResultFils < 0) {
      lossDays += 1;
      lossSumFils = addFils(lossSumFils, res.netResultFils);
    }

    if (!bestDay || res.netResultFils > bestDay.netResultFils) {
      bestDay = { workDate: res.workDate, netResultFils: res.netResultFils };
    }
    if (!worstDay || res.netResultFils < worstDay.netResultFils) {
      worstDay = { workDate: res.workDate, netResultFils: res.netResultFils };
    }
  }

  const deliveryRatePct = ordersReceived > 0 ? (ordersDelivered / ordersReceived) * 100 : null;
  const returnRatePct = ordersReceived > 0 ? (ordersReturned / ordersReceived) * 100 : null;
  const profitMarginPct = totalIncomeFils > 0 ? (netProfitFils / totalIncomeFils) * 100 : null;

  const rateFils = rule.perDeliveredFils > 0 ? rule.perDeliveredFils : aedToFils(10);
  const dailyOperatingCostFils = addFils(rule.fuelPerWorkdayFils, rule.rentPerDayFils);

  const dailyOperatingBreakEvenShipments =
    workingDays > 0 ? ceilDivFils(dailyOperatingCostFils, rateFils) : null;
  const periodBreakEvenShipments =
    workingDays > 0 ? ceilDivFils(totalExpensesFils, mulFilsByCount(rateFils, workingDays)) : null;

  return {
    days,
    summary: {
      calendarDays: days.length,
      workingDays,
      leaveDays: days.length - workingDays,
      ordersReceived,
      ordersDelivered,
      ordersReturned,
      deliveryRatePct,
      returnRatePct,
      totalIncomeFils,
      totalRentFils,
      totalFuelFils,
      totalExpensesFils,
      netProfitFils,
      profitMarginPct,
      avgReceivedPerWorkday: workingDays > 0 ? ordersReceived / workingDays : null,
      avgDeliveredPerWorkday: workingDays > 0 ? ordersDelivered / workingDays : null,
      avgNetPerWorkdayFils: workingDays > 0 ? netProfitFils / workingDays : null,
      dailyOperatingBreakEvenShipments,
      periodBreakEvenShipments,
      profitDays,
      lossDays,
      profitSumFils,
      lossSumFils,
      bestDay,
      worstDay,
      grade: classifyPeriodGrade(netProfitFils, deliveryRatePct, profitMarginPct, rule.gradeRules),
    },
  };
}
