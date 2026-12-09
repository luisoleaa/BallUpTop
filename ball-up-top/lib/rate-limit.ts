import { Ratelimit } from "@upstash/ratelimit";
import { headers } from "next/headers";
import { getRedis } from "@/lib/redis";

// Server-only. Throttles auth attempts, mutating Server Actions, and the
// live-data API routes -- never import this where a client-supplied value
// could pick the bucket or identifier, only where the caller already knows
// which bucket applies (e.g. a server-resolved user id).

const LIMITS = {
  // Sign-in/sign-up, keyed by IP -- no user id exists yet.
  auth: { requests: 5, window: "60 s" as const },
  // Mutating Server Actions once a user is known (ratings, follows, lists).
  action: { requests: 20, window: "60 s" as const },
  // Live-data API routes, keyed by IP -- legitimate polling is 1 req/30s.
  "live-api": { requests: 30, window: "60 s" as const },
};

type Bucket = keyof typeof LIMITS;

const limiters = new Map<Bucket, Ratelimit>();

// Returns null when Redis itself is unavailable (missing/invalid Upstash
// env vars) -- see getRedis()'s own comment. Built lazily, same reason: a
// Ratelimit constructed eagerly at module load against a throwing
// Redis.fromEnv() would reintroduce the exact hard-crash this guards
// against, just one layer up.
function getLimiter(bucket: Bucket): Ratelimit | null {
  let limiter = limiters.get(bucket);
  if (!limiter) {
    const redis = getRedis();
    if (!redis) return null;
    const { requests, window } = LIMITS[bucket];
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(requests, window),
      prefix: `ratelimit:${bucket}`,
    });
    limiters.set(bucket, limiter);
  }
  return limiter;
}

// Fails open (allows the request) when Redis is unavailable, rather than
// crashing every caller -- auth and every mutating Server Action import
// this transitively, so a misconfigured/rotated Upstash credential must
// degrade to "unthrottled" instead of "down". getRedis() already logs the
// missing/invalid-env-var case once; the try/catch here is a second layer
// for failures getRedis() can't see upfront -- e.g. a URL that's present
// and non-empty but still malformed only surfaces when a request is
// actually attempted, not when the client is constructed.
export async function checkRateLimit(
  bucket: Bucket,
  identifier: string,
): Promise<{ success: boolean }> {
  const limiter = getLimiter(bucket);
  if (!limiter) return { success: true };
  try {
    const { success } = await limiter.limit(identifier);
    return { success };
  } catch (err) {
    console.error(
      `rate limiter request failed (bucket=${bucket}) -- failing open`,
      err,
    );
    return { success: true };
  }
}

// Loose IPv4/IPv6 shape check -- not a strict validator, just enough to
// reject garbage so a spoofed x-forwarded-for value can't mint a fresh
// rate-limit identity on every request (see getClientIp).
const IP_LIKE = /^[0-9a-fA-F.:]+$/;

// x-forwarded-for can carry a comma-separated proxy chain -- the first
// entry is the original client, added by the host's edge (Vercel, etc).
// Trusting it at all assumes the deployment's edge strips/overwrites any
// client-supplied x-forwarded-for before it reaches this app -- true on
// Vercel, not guaranteed on an arbitrary host. VERCEL is set to "1" by
// Vercel's own build/runtime on every deploy (https://vercel.com/docs/
// environment-variables/system-environment-variables), so gating on it
// means a deploy to a different/misconfigured host fails safe to "unknown"
// (one shared bucket, losing per-IP granularity) instead of silently
// trusting a header a client could set to anything, defeating the
// IP-keyed `auth`/`live-api` limits below.
export async function getClientIp(): Promise<string> {
  // Checked per call, not cached at module load -- keeps this testable
  // without a module reset, and costs nothing (a single property read).
  if (process.env.VERCEL !== "1") return "unknown";

  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  const candidate = forwarded?.split(",")[0].trim();
  if (candidate && IP_LIKE.test(candidate)) return candidate;

  const real = h.get("x-real-ip");
  if (real && IP_LIKE.test(real)) return real;

  return "unknown";
}
