/**
 * Best-effort in-memory rate limiter. NOTE: per server instance, resets on
 * restart, not shared across instances — sufficient as defense-in-depth on
 * top of auth + Supabase's own limits, not a hard global guarantee. For a
 * distributed limit use a shared store (e.g. Upstash/Supabase table).
 */

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  resetAt: number;
}

export function rateLimit(
  key: string,
  max: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  if (buckets.size > 10_000) pruneRateLimits();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: Math.max(0, max - 1), resetAt: now + windowMs };
  }

  existing.count += 1;
  return {
    ok: existing.count <= max,
    remaining: Math.max(0, max - existing.count),
    resetAt: existing.resetAt,
  };
}

/** Periodically drop expired buckets to bound memory. */
export function pruneRateLimits(): void {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}
