import "server-only";
import { HttpError } from "@/lib/auth";

/**
 * Best-effort in-memory rate limiter (per server instance). Good enough to
 * blunt abuse of public endpoints; use Vercel WAF / Upstash for hard limits.
 */
const buckets = new Map<string, { count: number; reset: number }>();

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

export function rateLimit(req: Request, key: string, limit: number, windowMs: number) {
  const id = `${key}:${clientIp(req)}`;
  const now = Date.now();
  const b = buckets.get(id);
  if (!b || b.reset < now) {
    buckets.set(id, { count: 1, reset: now + windowMs });
    if (buckets.size > 10_000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
    return;
  }
  b.count++;
  if (b.count > limit) throw new HttpError(429, "Slow down. Seriously.");
}
