interface RateBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateBucket>();

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): { allowed: boolean; retryAfterSeconds: number } {
  const current = buckets.get(key);
  const bucket = !current || current.resetAt <= now ? { count: 0, resetAt: now + windowMs } : current;
  bucket.count += 1;
  buckets.set(key, bucket);

  if (buckets.size > 2000) {
    for (const [candidate, value] of buckets) {
      if (value.resetAt <= now) buckets.delete(candidate);
    }
  }

  return {
    allowed: bucket.count <= limit,
    retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
}

export async function checkRateLimitDurable(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  return checkRateLimit(key, limit, windowMs, now);
}

export async function deleteRateLimitKey(key: string): Promise<void> {
  buckets.delete(key);
}

export function requestClientKey(req: Request): string {
  const vercelIp = req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
  if (vercelIp) return vercelIp.slice(0, 64);

  const trustProxy = process.env.TRUST_PROXY === '1' || process.env.VERCEL === '1';
  if (trustProxy) {
    const cfIp = req.headers.get('cf-connecting-ip')?.trim();
    if (cfIp) return cfIp.slice(0, 64);
    const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    if (forwarded) return forwarded.slice(0, 64);
    const realIp = req.headers.get('x-real-ip')?.trim();
    if (realIp) return realIp.slice(0, 64);
  }

  const directRealIp = req.headers.get('x-real-ip')?.trim();
  return (directRealIp || 'local').slice(0, 64);
}

export function resetRateLimits(): void {
  buckets.clear();
}
