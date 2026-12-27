import type { NextFunction, Request, Response } from 'express';

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  maxBuckets?: number;
  nowFn?: () => number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export interface RateLimiter {
  check(key: string): RateLimitResult;
  size(): number;
}

/**
 * Bounded in-memory sliding-window rate limiter with stale-bucket pruning
 * and a hard maximum bucket cap to prevent unbounded memory growth.
 */
export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const windowMs = Math.max(1000, options.windowMs);
  const maxRequests = Math.max(1, options.maxRequests);
  const maxBuckets = Math.max(50, options.maxBuckets ?? 2000);
  const nowFn = options.nowFn ?? Date.now;

  const buckets = new Map<string, number[]>();

  function prune(now: number): void {
    for (const [k, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) {
        buckets.delete(k);
      } else {
        buckets.set(k, fresh);
      }
    }
    if (buckets.size > maxBuckets) {
      const overflow = buckets.size - maxBuckets;
      let removed = 0;
      for (const oldestKey of buckets.keys()) {
        buckets.delete(oldestKey);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  }

  function check(rawKey: string): RateLimitResult {
    const now = nowFn();
    const key = String(rawKey || 'anon').slice(0, 160);

    if (buckets.size > maxBuckets / 2) {
      prune(now);
    }

    const recent = (buckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      buckets.set(key, recent);
      return { allowed: false, remaining: 0, retryAfterSec };
    }

    recent.push(now);
    // Refresh insertion order for rough LRU eviction
    buckets.delete(key);
    buckets.set(key, recent);

    if (buckets.size > maxBuckets) {
      prune(now);
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - recent.length),
      retryAfterSec: 0,
    };
  }

  return {
    check,
    size: () => buckets.size,
  };
}

export function createRateLimitMiddleware(
  limiter: RateLimiter,
  keyFn: (req: Request) => string,
  message = 'Too many requests. Please wait a moment and try again.',
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = limiter.check(keyFn(req));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        error: message,
        code: 'rate_limited',
        retryAfterSec: result.retryAfterSec,
      });
      return;
    }
    next();
  };
}

/**
 * Sanitizes untrusted text before embedding it inside an LLM prompt as inert data.
 * Removes control characters, angle brackets (tag breakouts), and role-prefix spoofing.
 */
export function sanitizePromptText(raw: string, maxLen = 120): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\b(system|assistant|developer|model|mobii)\s*:/gi, '$1 -')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}
