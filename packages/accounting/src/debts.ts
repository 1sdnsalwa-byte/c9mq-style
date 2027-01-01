import { AccountingError, type Fils, addFils, assertFils, subFils } from './money.ts';

export type DebtTxKind = 'repayment' | 'adjustment_increase' | 'adjustment_decrease' | 'write_off' | 'reversal';

export interface DebtRecord {
  id: string;
  originalAmountFils: Fils;
}

export interface DebtLedgerTx {
  id: string;
  debtId: string;
  kind: DebtTxKind;
  amountFils: Fils;
  txDate: string;
  reversesTxId?: string | null;
}

export interface DebtBalanceSummary {
  debtId: string;
  originalAmountFils: Fils;
  totalCreditedFils: Fils;
  outstandingBalanceFils: Fils;
  status: 'open' | 'partial' | 'settled' | 'overpaid_error';
}

function signedDelta(kind: Exclude<DebtTxKind, 'reversal'>, amountFils: Fils): Fils {
  switch (kind) {
    case 'adjustment_increase':
      return assertFils(amountFils);
    case 'repayment':
    case 'adjustment_decrease':
    case 'write_off':
      return assertFils(-amountFils);
  }
}

export function computeDebtBalance(debt: DebtRecord, transactions: readonly DebtLedgerTx[]): DebtBalanceSummary {
  assertFils(debt.originalAmountFils, 'originalAmountFils');
  if (debt.originalAmountFils <= 0) {
    throw new AccountingError('INVALID_DEBT_PRINCIPAL', 'Debt original amount must be positive');
  }

  const byId = new Map<string, DebtLedgerTx>();
  const reversedIds = new Set<string>();

  for (const tx of transactions) {
    if (tx.debtId !== debt.id) {
      throw new AccountingError('DEBT_MISMATCH', `Transaction ${tx.id} belongs to debt ${tx.debtId}, expected ${debt.id}`);
    }
    if (tx.amountFils <= 0) {
      throw new AccountingError('INVALID_DEBT_TX_AMOUNT', `Transaction ${tx.id} amount must be > 0`);
    }
    byId.set(tx.id, tx);
  }

  let netDeltaFils = 0;
  let totalCreditedFils = 0;

  for (const tx of transactions) {
    if (tx.kind === 'reversal') {
      if (!tx.reversesTxId) {
        throw new AccountingError('MISSING_REVERSAL_TARGET', `Reversal ${tx.id} must specify reversesTxId`);
      }
      if (reversedIds.has(tx.reversesTxId)) {
        throw new AccountingError('DUPLICATE_REVERSAL', `Transaction ${tx.reversesTxId} cannot be reversed twice`);
      }
      const target = byId.get(tx.reversesTxId);
      if (!target) {
        throw new AccountingError('ORPHAN_REVERSAL', `Reversal target ${tx.reversesTxId} not found on debt ${debt.id}`);
      }
      if (target.kind === 'reversal') {
        throw new AccountingError('REVERSAL_OF_REVERSAL', `Cannot reverse a reversal transaction (${target.id})`);
      }
      if (tx.amountFils !== target.amountFils) {
        throw new AccountingError('REVERSAL_AMOUNT_MISMATCH', `Reversal ${tx.id} amount must equal target ${target.amountFils}`);
      }
      reversedIds.add(tx.reversesTxId);
      const targetDelta = signedDelta(target.kind, target.amountFils);
      netDeltaFils = subFils(netDeltaFils, targetDelta);
      if (target.kind !== 'adjustment_increase') {
        totalCreditedFils = subFils(totalCreditedFils, target.amountFils);
      }
    } else {
      const delta = signedDelta(tx.kind, tx.amountFils);
      netDeltaFils = addFils(netDeltaFils, delta);
      if (tx.kind !== 'adjustment_increase') {
        totalCreditedFils = addFils(totalCreditedFils, tx.amountFils);
      }
    }
  }

  const outstandingBalanceFils = addFils(debt.originalAmountFils, netDeltaFils);
  const status: DebtBalanceSummary['status'] =
    outstandingBalanceFils < 0
      ? 'overpaid_error'
      : outstandingBalanceFils === 0
        ? 'settled'
        : totalCreditedFils > 0
          ? 'partial'
          : 'open';

  return {
    debtId: debt.id,
    originalAmountFils: debt.originalAmountFils,
    totalCreditedFils,
    outstandingBalanceFils,
    status,
  };
}

export function validateNewDebtTransaction(
  debt: DebtRecord,
  existingTransactions: readonly DebtLedgerTx[],
  candidate: DebtLedgerTx,
): DebtBalanceSummary {
  const next = computeDebtBalance(debt, [...existingTransactions, candidate]);
  if (next.outstandingBalanceFils < 0) {
    throw new AccountingError(
      'DEBT_OVERPAYMENT',
      `Transaction ${candidate.id} would reduce outstanding balance below zero (${next.outstandingBalanceFils} fils)`,
    );
  }
  return next;
}
