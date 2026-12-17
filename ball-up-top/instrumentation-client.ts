import * as Sentry from "@sentry/nextjs";

// NEXT_PUBLIC_SENTRY_DSN unset => Sentry.init() is a no-op (same fail-open
// pattern as lib/redis.ts for Upstash) rather than breaking the page.
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: 0.1,
});
