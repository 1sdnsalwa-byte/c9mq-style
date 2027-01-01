export interface AuditLogInput {
  companyId: string | null;
  actorId: string | null;
  actorRole: string | null;
  ipAddress?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  reason?: string | null;
  requestId?: string | null;
}

export interface AuditLogEntry extends AuditLogInput {
  occurredAt: string;
  changedFields: string[];
}

export function computeChangedFields(
  beforeState: Record<string, unknown> | null,
  afterState: Record<string, unknown> | null,
): string[] {
  const keys = new Set<string>([
    ...Object.keys(beforeState ?? {}),
    ...Object.keys(afterState ?? {}),
  ]);
  const changed: string[] = [];
  for (const k of Array.from(keys).sort()) {
    const a = beforeState ? beforeState[k] : undefined;
    const b = afterState ? afterState[k] : undefined;
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      changed.push(k);
    }
  }
  return changed;
}

export function buildAuditEntry(input: AuditLogInput, occurredAt = new Date().toISOString()): AuditLogEntry {
  return {
    ...input,
    occurredAt,
    changedFields: computeChangedFields(input.beforeState, input.afterState),
  };
}
