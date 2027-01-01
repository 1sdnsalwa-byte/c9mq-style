import crypto from 'node:crypto';
import { pool } from './index.ts';

export interface RateLimitResult {
  allowed: boolean;
  hitCount: number;
  retryAfterSeconds: number;
}

export function hashRateLimitSubject(raw: string): string {
  return crypto.createHash('sha256').update(raw.trim().toLowerCase()).digest('hex').slice(0, 24);
}

/**
 * Atomic, restart-safe, multi-server PostgreSQL fixed-window rate limiter.
 * Reuses the existing `auth_lockouts` table (migration 0004) with an isolated `rl:` key
 * prefix so no runtime DDL is needed and least-privilege DB roles work out of the box.
 */
export async function consumeRateLimit(params: {
  scope: string;
  key: string;
  windowSeconds: number;
  maxRequests: number;
}): Promise<RateLimitResult> {
  const bucketKey = `rl:${params.scope}:${params.key}`.slice(0, 240);
  const windowSecs = Math.max(1, Math.floor(params.windowSeconds));
  const maxReq = Math.max(1, Math.floor(params.maxRequests));

  const res = await pool.query<{
    failed_count: number;
    retry_after_secs: number;
  }>(
    `INSERT INTO auth_lockouts (key, failed_count, window_started_at, locked_until, updated_at)
     VALUES ($1, 1, now(), now() + ($2 * interval '1 second'), now())
     ON CONFLICT (key) DO UPDATE SET
       failed_count = CASE
         WHEN COALESCE(auth_lockouts.locked_until, auth_lockouts.window_started_at + ($2 * interval '1 second')) <= now() THEN 1
         ELSE LEAST(auth_lockouts.failed_count + 1, $3 + 1)
       END,
       window_started_at = CASE
         WHEN COALESCE(auth_lockouts.locked_until, auth_lockouts.window_started_at + ($2 * interval '1 second')) <= now() THEN now()
         ELSE auth_lockouts.window_started_at
       END,
       locked_until = CASE
         WHEN COALESCE(auth_lockouts.locked_until, auth_lockouts.window_started_at + ($2 * interval '1 second')) <= now() THEN now() + ($2 * interval '1 second')
         ELSE COALESCE(auth_lockouts.locked_until, auth_lockouts.window_started_at + ($2 * interval '1 second'))
       END,
       updated_at = now()
     RETURNING
       failed_count,
       GREATEST(1, CEIL(EXTRACT(EPOCH FROM (locked_until - now()))))::int AS retry_after_secs`,
    [bucketKey, windowSecs, maxReq],
  );

  // Opportunistic expired-row pruning restricted to `rl:` rate-limit entries only
  if (Math.random() < 0.02) {
    void pool.query(`DELETE FROM auth_lockouts WHERE key LIKE 'rl:%' AND locked_until <= now()`).catch(() => {});
  }

  const row = res.rows[0];
  if (!row) {
    return { allowed: false, hitCount: maxReq + 1, retryAfterSeconds: windowSecs };
  }
  const hitCount = Number(row.failed_count);
  return {
    allowed: hitCount <= maxReq,
    hitCount,
    retryAfterSeconds: Number(row.retry_after_secs),
  };
}
