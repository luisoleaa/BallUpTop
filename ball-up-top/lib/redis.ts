import { Redis } from "@upstash/redis";

// Shared server-only Upstash Redis (REST) client. Backs lib/rate-limit.ts's
// throttling and the short-TTL cache in front of the live-data provider
// fan-out (routes/live/all_live.ts). Never import this where a
// client-supplied value could reach it unguarded.
//
// Lazily instantiated: lib/actions/auth.ts imports lib/rate-limit.ts, which
// imports this module, so an eager Redis.fromEnv() here used to throw at
// module load whenever UPSTASH_REDIS_REST_URL/_TOKEN were unset or wrong --
// taking down sign-in/sign-up (every "use server" entrypoint that imports
// this module transitively) rather than just rate limiting. getRedis()
// returns null instead, so callers can fail open (see rate-limit.ts).
let redis: Redis | null | undefined;

export function getRedis(): Redis | null {
  if (redis === undefined) {
    // Checked explicitly before calling fromEnv(): an env var set to an
    // empty string (some deploy platforms do this instead of leaving it
    // fully unset) is falsy but doesn't make fromEnv() throw -- it builds a
    // client with an empty base URL that only fails later, the first time a
    // request is actually made (see rate-limit.ts's own try/catch for that
    // failure mode).
    if (
      !process.env.UPSTASH_REDIS_REST_URL ||
      !process.env.UPSTASH_REDIS_REST_TOKEN
    ) {
      console.error(
        "UPSTASH_REDIS_REST_URL/_TOKEN missing or empty; rate limiting is disabled until this is fixed",
      );
      redis = null;
    } else {
      try {
        redis = Redis.fromEnv();
      } catch (err) {
        console.error(
          "Redis.fromEnv() failed -- rate limiting is disabled until this is fixed",
          err,
        );
        redis = null;
      }
    }
  }
  return redis;
}
