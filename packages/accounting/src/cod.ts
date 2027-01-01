import { AccountingError, type Fils, addFils, assertFils, subFils } from './money.ts';
import { type CancelCashPolicy } from './rules.ts';

export interface CodTransactionInput {
  id?: string;
  txDate: string;
  codExpectedFils: Fils;
  codCollectedFils: Fils;
  codDepositedFils: Fils;
  cancelCashFils: Fils;
  codAdjustmentFils: Fils;
  isSummaryBaseline?: boolean;
  reversesTxId?: string | null;
}

export interface CodReconciliationResult {
  valid: boolean;
  varianceFils: Fils; // collected + adjustment - deposited
  netCompanyDueFils: Fils; // respects cancelCashPolicy
  status: 'matched' | 'shortage' | 'surplus' | 'adjusted';
  errors: string[];
  warnings: string[];
}

export function reconcileCodTransaction(
  tx: CodTransactionInput,
  cancelCashPolicy: CancelCashPolicy = 'track_separately',
): CodReconciliationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  assertFils(tx.codExpectedFils, 'codExpectedFils');
  assertFils(tx.codCollectedFils, 'codCollectedFils');
  assertFils(tx.codDepositedFils, 'codDepositedFils');
  assertFils(tx.cancelCashFils, 'cancelCashFils');
  assertFils(tx.codAdjustmentFils, 'codAdjustmentFils');

  const isReversal = Boolean(tx.reversesTxId);

  if (!isReversal) {
    if (tx.codExpectedFils < 0 || tx.codCollectedFils < 0 || tx.codDepositedFils < 0 || tx.cancelCashFils < 0) {
      errors.push('COD expected, collected, deposited, and cancel cash cannot be negative');
    }
    if (tx.codDepositedFils > addFils(tx.codCollectedFils, tx.codAdjustmentFils)) {
      errors.push('COD deposited cannot exceed COD collected + COD adjustment without an explicit adjustment');
    }
  }

  const varianceFils = subFils(addFils(tx.codCollectedFils, tx.codAdjustmentFils), tx.codDepositedFils);
  const netCompanyDueFils =
    cancelCashPolicy === 'offset_cod_due' ? subFils(varianceFils, tx.cancelCashFils) : varianceFils;

  if (tx.isSummaryBaseline) {
    warnings.push('Summary-level imported baseline: daily COD deposit breakdown was not provided in source HTML');
  }
  if (varianceFils > 0) {
    warnings.push(`COD shortage pending deposit: ${varianceFils} fils`);
  } else if (varianceFils < 0) {
    warnings.push(`COD surplus deposited: ${Math.abs(varianceFils)} fils`);
  }

  const status: CodReconciliationResult['status'] =
    varianceFils === 0
      ? tx.codAdjustmentFils !== 0
        ? 'adjusted'
        : 'matched'
      : varianceFils > 0
        ? 'shortage'
        : 'surplus';

  return {
    valid: errors.length === 0,
    varianceFils,
    netCompanyDueFils,
    status,
    errors,
    warnings,
  };
}

/**
 * Guardrail ensuring COD / Cancel Cash never leaks into personal income aggregation.
 */
export function assertCodExcludedFromPersonalIncome(incomeCategories: readonly string[]): void {
  const forbidden = incomeCategories.filter((c) => c === 'cod' || c === 'cancel_cash' || c === 'cod_collected');
  if (forbidden.length > 0) {
    throw new AccountingError(
      'COD_INCOME_CONTAMINATION',
      `Company COD funds (${forbidden.join(', ')}) cannot be classified as personal driver income`,
    );
  }
}
