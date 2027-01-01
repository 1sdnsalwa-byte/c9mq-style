import { useState } from 'react';
import {
  aedToFils,
  buildClosingSnapshot,
  computeDebtBalance,
  filsToAedString,
  formatAed,
  OCTOBER_2026_HISTORICAL_RULE,
  reconcileCodTransaction,
  reconcileOrders,
  reopenPeriod,
  sanitizeSpreadsheetCell,
  validateNewDebtTransaction,
  verifyOctober2026,
  type DebtLedgerTx,
  type PeriodClosureRecord,
} from '../../packages/accounting/src/index';
import { COPY, type Lang } from '../i18n';

interface InvariantsLabTabProps {
  lang: Lang;
}

export function InvariantsLabTab({ lang }: InvariantsLabTabProps) {
  const t = COPY[lang];

  // 1. Order reconciliation state
  const [ordRecv, setOrdRecv] = useState(30);
  const [ordDeliv, setOrdDeliv] = useState(21);
  const [ordRet, setOrdRet] = useState(6);
  const [ordPend, setOrdPend] = useState(2);
  const [ordCancel, setOrdCancel] = useState(1);
  const [ordMode, setOrdMode] = useState<'strict' | 'warn_only'>('strict');

  const ordRes = reconcileOrders(
    {
      ordersReceived: ordRecv,
      ordersDelivered: ordDeliv,
      ordersReturned: ordRet,
      ordersPending: ordPend,
      ordersCancelled: ordCancel,
    },
    ordMode,
  );

  // 2. COD reconciliation state
  const [codCollected, setCodCollected] = useState('4250.50');
  const [codDeposited, setCodDeposited] = useState('4000.00');
  const [cancelCash, setCancelCash] = useState('150.00');
  const [cancelPolicy, setCancelPolicy] = useState<'track_separately' | 'offset_cod_due'>('track_separately');

  let codEvaluation: { ok: boolean; error?: string; varianceFils?: number; netDueFils?: number; status?: string };
  try {
    const res = reconcileCodTransaction(
      {
        txDate: '2026-11-05',
        codExpectedFils: aedToFils(codCollected),
        codCollectedFils: aedToFils(codCollected),
        codDepositedFils: aedToFils(codDeposited),
        cancelCashFils: aedToFils(cancelCash),
        codAdjustmentFils: 0,
      },
      cancelPolicy,
    );
    codEvaluation = {
      ok: res.valid,
      error: res.errors[0],
      varianceFils: res.varianceFils,
      netDueFils: res.netCompanyDueFils,
      status: res.status,
    };
  } catch (e) {
    codEvaluation = { ok: false, error: e instanceof Error ? e.message : 'Invalid amount' };
  }

  // 3. Debt transaction ledger state
  const debtRecord = { id: 'debt-demo-01', originalAmountFils: 100000 }; // AED 1,000.00
  const [debtTxs, setDebtTxs] = useState<DebtLedgerTx[]>([
    { id: 'tx-1', debtId: 'debt-demo-01', kind: 'repayment', amountFils: 35000, txDate: '2026-11-01' },
    { id: 'tx-2', debtId: 'debt-demo-01', kind: 'adjustment_increase', amountFils: 10000, txDate: '2026-11-03' },
  ]);
  const [debtError, setDebtError] = useState<string | null>(null);
  const debtSummary = computeDebtBalance(debtRecord, debtTxs);

  function addRepayment(amountAed: number) {
    setDebtError(null);
    try {
      const next: DebtLedgerTx = {
        id: `tx-${debtTxs.length + 1}`,
        debtId: debtRecord.id,
        kind: 'repayment',
        amountFils: aedToFils(amountAed),
        txDate: '2026-11-10',
      };
      validateNewDebtTransaction(debtRecord, debtTxs, next);
      setDebtTxs([...debtTxs, next]);
    } catch (err) {
      setDebtError(err instanceof Error ? err.message : 'Blocked');
    }
  }

  function reverseTx(target: DebtLedgerTx) {
    setDebtError(null);
    try {
      const rev: DebtLedgerTx = {
        id: `tx-${debtTxs.length + 1}`,
        debtId: debtRecord.id,
        kind: 'reversal',
        amountFils: target.amountFils,
        txDate: '2026-11-12',
        reversesTxId: target.id,
      };
      validateNewDebtTransaction(debtRecord, debtTxs, rev);
      setDebtTxs([...debtTxs, rev]);
    } catch (err) {
      setDebtError(err instanceof Error ? err.message : 'Blocked');
    }
  }

  // 4. Period closing & reopen guard
  const [snapshotHash, setSnapshotHash] = useState<string>('');
  const [reopenRole, setReopenRole] = useState<'owner' | 'driver'>('driver');
  const [reopenReason, setReopenReason] = useState('Late toll invoice #881');
  const [reopenResult, setReopenResult] = useState<string>('');

  async function runClosingDemo() {
    const { summary } = verifyOctober2026(OCTOBER_2026_HISTORICAL_RULE);
    const snap = await buildClosingSnapshot({
      companyId: '00000000-0000-4000-8000-000000000001',
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
      ruleId: OCTOBER_2026_HISTORICAL_RULE.id,
      ruleVersion: 1,
      summary,
      codBaseline: { collectedFils: 10353939, cancelCashFils: 533500 },
    });
    setSnapshotHash(snap.sha256);
    const closure: PeriodClosureRecord = {
      id: 'close-oct-2026',
      companyId: '00000000-0000-4000-8000-000000000001',
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
      status: 'closed',
      closedBy: 'accountant-1',
      closedAt: '2026-11-01T08:00:00Z',
      snapshotSha256: snap.sha256,
      reopenedBy: null,
      reopenedAt: null,
      reopenReason: null,
    };
    try {
      const updated = reopenPeriod(closure, 'user-1', reopenRole, reopenReason);
      setReopenResult(`ALLOWED (${updated.status}): ${updated.reopenReason}`);
    } catch (err) {
      setReopenResult(`BLOCKED: ${err instanceof Error ? err.message : 'Rejected'}`);
    }
  }

  // 5. CSV Injection sanitizer
  const [rawCell, setRawCell] = useState('=HYPERLINK("http://evil.example","Pay")');
  const sanitizedCell = sanitizeSpreadsheetCell(rawCell);

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold text-[#101828] dark:text-[#F3EBDD]">{t.invariantsTitle}</h2>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 1. Order Reconciliation */}
        <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E]">
          <h3 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">{t.ordReconTitle}</h3>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              ['Received', ordRecv, setOrdRecv],
              ['Delivered', ordDeliv, setOrdDeliv],
              ['Returned', ordRet, setOrdRet],
              ['Pending', ordPend, setOrdPend],
              ['Cancelled', ordCancel, setOrdCancel],
            ].map(([label, val, setter]) => (
              <label key={label as string} className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                <span>{label as string}</span>
                <input
                  type="number"
                  min={0}
                  value={val as number}
                  onChange={(e) => (setter as (n: number) => void)(Number(e.target.value) || 0)}
                  className="font-num mt-1 w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                />
              </label>
            ))}
            <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
              <span>Mode</span>
              <select
                value={ordMode}
                onChange={(e) => setOrdMode(e.target.value as 'strict' | 'warn_only')}
                className="mt-1 w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
              >
                <option value="strict">strict</option>
                <option value="warn_only">warn_only</option>
              </select>
            </label>
          </div>
          <div className="mt-4 rounded-lg border border-[#E6EAF0] bg-[#F5F7FA] p-3 text-sm dark:border-[#1C3149] dark:bg-[#13263C]">
            <div className="font-num">
              Accounted: <strong>{ordRes.accountedTotal}</strong> · Discrepancy: <strong>{ordRes.discrepancy}</strong> ·{' '}
              <span
                className={
                  ordRes.valid ? 'font-semibold text-[#16855B] dark:text-[#3BCB92]' : 'font-semibold text-[#D34242] dark:text-[#FF6B6B]'
                }
              >
                {ordRes.valid ? 'VALID' : 'BLOCKED'}
              </span>
            </div>
            {(ordRes.errors[0] || ordRes.warnings[0]) && (
              <p className="mt-1 text-xs text-[#475467] dark:text-[#9BA9BA]">{ordRes.errors[0] ?? ordRes.warnings[0]}</p>
            )}
          </div>
        </section>

        {/* 2. COD Variance */}
        <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E]">
          <h3 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">{t.codEngineTitle}</h3>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
              <span>COD Collected (AED)</span>
              <input
                type="text"
                value={codCollected}
                onChange={(e) => setCodCollected(e.target.value)}
                className="font-num mt-1 w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
              />
            </label>
            <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
              <span>COD Deposited (AED)</span>
              <input
                type="text"
                value={codDeposited}
                onChange={(e) => setCodDeposited(e.target.value)}
                className="font-num mt-1 w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
              />
            </label>
            <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
              <span>Cancel Cash (AED)</span>
              <input
                type="text"
                value={cancelCash}
                onChange={(e) => setCancelCash(e.target.value)}
                className="font-num mt-1 w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
              />
            </label>
            <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
              <span>Cancel Cash Policy</span>
              <select
                value={cancelPolicy}
                onChange={(e) => setCancelPolicy(e.target.value as 'track_separately' | 'offset_cod_due')}
                className="mt-1 w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
              >
                <option value="track_separately">track_separately</option>
                <option value="offset_cod_due">offset_cod_due</option>
              </select>
            </label>
          </div>
          <div className="mt-4 rounded-lg border border-[#E6EAF0] bg-[#F5F7FA] p-3 text-sm dark:border-[#1C3149] dark:bg-[#13263C]">
            {codEvaluation.ok ? (
              <div className="font-num">
                Variance: <strong>{formatAed(codEvaluation.varianceFils ?? 0, lang, true)}</strong> · Net Company Due:{' '}
                <strong>{formatAed(codEvaluation.netDueFils ?? 0, lang, true)}</strong> · Status:{' '}
                <strong>{codEvaluation.status}</strong>
              </div>
            ) : (
              <div className="text-xs font-semibold text-[#D34242] dark:text-[#FF6B6B]">{codEvaluation.error}</div>
            )}
          </div>
        </section>

        {/* 3. Debt Engine */}
        <section className="rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E]">
          <h3 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">{t.debtEngineTitle}</h3>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-[#475467] dark:text-[#9BA9BA]">
            <span className="font-num">
              Principal: {formatAed(debtSummary.originalAmountFils, lang, true)} · Outstanding:{' '}
              <strong className="text-[#101828] dark:text-[#F3EBDD]">
                {formatAed(debtSummary.outstandingBalanceFils, lang, true)}
              </strong>{' '}
              · {debtSummary.status}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => addRepayment(200)}
                className="whitespace-nowrap rounded-md border border-[#D0D5DD] bg-[#EEF2F7] px-3 py-1.5 text-xs font-semibold text-[#101828] hover:border-[#A87D28] dark:border-[#29405B] dark:bg-[#13263C] dark:text-[#F3EBDD]"
              >
                + Repay 200 AED
              </button>
              <button
                type="button"
                onClick={() => addRepayment(5000)}
                className="whitespace-nowrap rounded-md border border-[#D0D5DD] bg-[#EEF2F7] px-3 py-1.5 text-xs font-semibold text-[#101828] hover:border-[#D34242] dark:border-[#29405B] dark:bg-[#13263C] dark:text-[#F3EBDD]"
              >
                Test Overpay 5,000 AED
              </button>
            </div>
          </div>

          {debtError && (
            <p className="mt-2 text-xs font-semibold text-[#D34242] dark:text-[#FF6B6B]">{debtError}</p>
          )}

          <div className="mt-3 space-y-1.5">
            {debtTxs.map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between rounded-lg border border-[#E6EAF0] bg-[#F5F7FA] px-3 py-2 text-xs dark:border-[#1C3149] dark:bg-[#13263C]"
              >
                <span className="font-code">
                  {tx.id} · {tx.kind} · {filsToAedString(tx.amountFils)} AED
                  {tx.reversesTxId ? ` (reverses ${tx.reversesTxId})` : ''}
                </span>
                {tx.kind !== 'reversal' && (
                  <button
                    type="button"
                    onClick={() => reverseTx(tx)}
                    className="whitespace-nowrap text-xs font-semibold text-[#A87D28] hover:underline dark:text-[#D6B36A]"
                  >
                    Post Reversal
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* 4 & 5. Period Closing & CSV Sanitizer */}
        <section className="space-y-6 rounded-xl border border-[#D0D5DD] bg-white p-6 dark:border-[#29405B] dark:bg-[#0E1C2E]">
          <div>
            <h3 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">{t.closingEngineTitle}</h3>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                <span>Actor Role</span>
                <select
                  value={reopenRole}
                  onChange={(e) => setReopenRole(e.target.value as 'owner' | 'driver')}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                >
                  <option value="driver">driver (unauthorized)</option>
                  <option value="owner">owner (authorized)</option>
                </select>
              </label>
              <label className="block text-xs text-[#475467] dark:text-[#9BA9BA]">
                <span>Reopen Reason (min 8 chars)</span>
                <input
                  type="text"
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-sm text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={runClosingDemo}
              className="mt-3 whitespace-nowrap rounded-lg bg-[#A87D28] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 dark:bg-[#D6B36A] dark:text-[#07111F]"
            >
              Hash Oct 2026 Snapshot &amp; Test Reopen
            </button>
            {snapshotHash && (
              <div className="mt-2 space-y-1 text-xs">
                <div className="font-code break-all text-[#475467] dark:text-[#9BA9BA]">SHA-256: {snapshotHash}</div>
                <div className="font-semibold text-[#101828] dark:text-[#F3EBDD]">{reopenResult}</div>
              </div>
            )}
          </div>

          <div className="border-t border-[#E6EAF0] pt-4 dark:border-[#1C3149]">
            <h3 className="text-base font-semibold text-[#101828] dark:text-[#F3EBDD]">{t.csvSanitizerTitle}</h3>
            <input
              type="text"
              value={rawCell}
              onChange={(e) => setRawCell(e.target.value)}
              className="font-code mt-2 w-full rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-3 py-2 text-xs text-[#101828] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
            />
            <div className="font-code mt-2 text-xs text-[#16855B] dark:text-[#3BCB92]">
              Output cell: {sanitizedCell}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
