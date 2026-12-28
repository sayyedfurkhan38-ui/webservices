const buckets = new Map<string, number[]>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
}

export function checkRateLimit(key: string, maxRequests: number, windowMs: number, now = Date.now()): RateLimitResult {
  const cutoff = now - windowMs;
  const existing = (buckets.get(key) || []).filter((timestamp) => timestamp > cutoff);

  if (existing.length >= maxRequests) {
    buckets.set(key, existing);
    const oldest = existing[0] ?? now;
    return {
      allowed: false,
      remaining: 0,
      resetAtMs: oldest + windowMs,
    };
  }

  existing.push(now);
  buckets.set(key, existing);

  if (buckets.size > 5000) {
    for (const [entryKey, timestamps] of Array.from(buckets.entries())) {
      if (!timestamps.some((timestamp) => timestamp > cutoff)) {
        buckets.delete(entryKey);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.length),
    resetAtMs: (existing[0] ?? now) + windowMs,
  };
}

export function clientRateLimitKey(request: Request, scope: string, userId?: string): string {
  if (userId) return `${scope}:user:${userId}`;
  const ip = request.headers.get('x-real-ip')
    || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || 'unknown';
  return `${scope}:ip:${ip}`;
}
