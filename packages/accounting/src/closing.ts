import { AccountingError } from './money.ts';
import { type PeriodSummary } from './rules.ts';

export type DailyRecordStatus = 'draft' | 'submitted' | 'approved' | 'locked' | 'archived';

export interface PeriodClosureRecord {
  id: string;
  companyId: string;
  periodStart: string;
  periodEnd: string;
  status: 'closed' | 'reopened';
  closedBy: string;
  closedAt: string;
  snapshotSha256: string;
  reopenedBy: string | null;
  reopenedAt: string | null;
  reopenReason: string | null;
}

export interface ClosingReadinessInput {
  dailyRecords: ReadonlyArray<{ workDate: string; status: DailyRecordStatus }>;
  strictOrderErrors: number;
  unreconciledCodShortages: number;
  openVarianceCount: number;
}

export interface ClosingReadinessReport {
  ready: boolean;
  blockers: string[];
  warnings: string[];
}

export function checkClosingReadiness(input: ClosingReadinessInput): ClosingReadinessReport {
  const blockers: string[] = [];
  const warnings: string[] = [];

  const unlocked = input.dailyRecords.filter((r) => r.status === 'draft' || r.status === 'submitted');
  if (unlocked.length > 0) {
    blockers.push(`${unlocked.length} daily record(s) are still in draft or submitted state and must be approved/locked`);
  }

  if (input.strictOrderErrors > 0) {
    blockers.push(`${input.strictOrderErrors} daily record(s) have unresolved strict order reconciliation discrepancies`);
  }

  if (input.unreconciledCodShortages > 0) {
    blockers.push(`${input.unreconciledCodShortages} COD transaction(s) have unacknowledged shortages`);
  }

  if (input.openVarianceCount > 0) {
    warnings.push(`${input.openVarianceCount} reconciliation variance item(s) remain flagged for review`);
  }

  return {
    ready: blockers.length === 0,
    blockers,
    warnings,
  };
}

export function assertPeriodOpen(workDate: string, companyId: string, closures: readonly PeriodClosureRecord[]): void {
  const hit = closures.find(
    (c) => c.companyId === companyId && c.status === 'closed' && workDate >= c.periodStart && workDate <= c.periodEnd,
  );
  if (hit) {
    throw new AccountingError(
      'PERIOD_CLOSED',
      `Accounting period (${hit.periodStart} to ${hit.periodEnd}) is CLOSED; reopen with authorization and reason before editing ${workDate}.`,
    );
  }
}

export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalizeJson).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`).join(',')}}`;
}

export async function sha256Hex(payload: string): Promise<string> {
  const data = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function buildClosingSnapshot(params: {
  companyId: string;
  periodStart: string;
  periodEnd: string;
  ruleId: string;
  ruleVersion: number;
  summary: PeriodSummary;
  codBaseline: { collectedFils: number; cancelCashFils: number };
}): Promise<{ canonicalJson: string; sha256: string }> {
  const canonicalJson = canonicalizeJson(params);
  const sha256 = await sha256Hex(canonicalJson);
  return { canonicalJson, sha256 };
}

const REOPEN_AUTHORIZED_ROLES = new Set(['owner', 'accountant']);

export function reopenPeriod(
  closure: PeriodClosureRecord,
  actorId: string,
  actorRole: string,
  reason: string,
  reopenedAt = new Date().toISOString(),
): PeriodClosureRecord {
  if (closure.status !== 'closed') {
    throw new AccountingError('PERIOD_NOT_CLOSED', `Closure ${closure.id} is already reopened`);
  }
  if (!REOPEN_AUTHORIZED_ROLES.has(actorRole)) {
    throw new AccountingError('FORBIDDEN_REOPEN', `Role "${actorRole}" is not authorized to reopen closed periods`);
  }
  const cleanReason = reason.trim();
  if (cleanReason.length < 8) {
    throw new AccountingError('REOPEN_REASON_REQUIRED', 'Reopening a closed period requires a clear reason (at least 8 characters)');
  }

  return {
    ...closure,
    status: 'reopened',
    reopenedBy: actorId,
    reopenedAt,
    reopenReason: cleanReason,
  };
}
