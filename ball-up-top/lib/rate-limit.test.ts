import { describe, expect, it, vi, beforeEach } from "vitest";

const headerStore = new Map<string, string>();

vi.mock("next/headers", () => ({
  headers: async () => ({
    get: (key: string) => headerStore.get(key.toLowerCase()) ?? null,
  }),
}));

// Importing lib/rate-limit.ts transitively imports lib/redis.ts, which calls
// Redis.fromEnv() -- harmless in a test environment with no Upstash env vars
// set, since that only console.warns rather than throwing.
import { getClientIp } from "./rate-limit";

beforeEach(() => {
  headerStore.clear();
  // Proxy headers are only trusted on Vercel (process.env.VERCEL === "1") --
  // stub it here so the header-parsing tests below exercise that logic;
  // the "untrusted host" describe block below unstubs it per test instead.
  vi.stubEnv("VERCEL", "1");
});

describe("getClientIp", () => {
  it("takes the first entry of a comma-separated x-forwarded-for chain", async () => {
    headerStore.set("x-forwarded-for", "1.2.3.4, 10.0.0.1, 10.0.0.2");
    expect(await getClientIp()).toBe("1.2.3.4");
  });

  it("trims whitespace around the first entry", async () => {
    headerStore.set("x-forwarded-for", "  1.2.3.4  , 10.0.0.1");
    expect(await getClientIp()).toBe("1.2.3.4");
  });

  it("accepts an IPv6 address", async () => {
    headerStore.set("x-forwarded-for", "::1");
    expect(await getClientIp()).toBe("::1");
  });

  it("falls back to x-real-ip when x-forwarded-for is absent", async () => {
    headerStore.set("x-real-ip", "9.9.9.9");
    expect(await getClientIp()).toBe("9.9.9.9");
  });

  it("falls back to x-real-ip when x-forwarded-for is not IP-shaped", async () => {
    // A spoofed/garbage value must not mint a fresh rate-limit identity --
    // it should be rejected rather than passed through as the identifier.
    headerStore.set("x-forwarded-for", "not-an-ip; DROP TABLE users");
    headerStore.set("x-real-ip", "9.9.9.9");
    expect(await getClientIp()).toBe("9.9.9.9");
  });

  it('returns "unknown" when neither header is present', async () => {
    expect(await getClientIp()).toBe("unknown");
  });

  it('returns "unknown" when both headers are not IP-shaped', async () => {
    headerStore.set("x-forwarded-for", "evil.com");
    headerStore.set("x-real-ip", "also-not-an-ip");
    expect(await getClientIp()).toBe("unknown");
  });

  it("ignores an empty x-forwarded-for and falls back to x-real-ip", async () => {
    headerStore.set("x-forwarded-for", "");
    headerStore.set("x-real-ip", "9.9.9.9");
    expect(await getClientIp()).toBe("9.9.9.9");
  });
});

describe("getClientIp on an untrusted host (#35)", () => {
  it('returns "unknown" and ignores proxy headers when VERCEL is not "1"', async () => {
    vi.stubEnv("VERCEL", "");
    headerStore.set("x-forwarded-for", "1.2.3.4");
    expect(await getClientIp()).toBe("unknown");
  });

  it('returns "unknown" even for an otherwise-valid x-real-ip when VERCEL is unset', async () => {
    vi.unstubAllEnvs();
    headerStore.set("x-real-ip", "9.9.9.9");
    expect(await getClientIp()).toBe("unknown");
  });
});
