// Every Supabase client construction path (client.ts, server.ts,
// middleware.ts, service.ts) used to read its env vars with a bare `!`
// non-null assertion. On a fresh checkout without .env.local filled in, that
// fails deep inside @supabase/ssr/@supabase/supabase-js with a generic
// "supabaseUrl is required" style error instead of naming the missing var.
//
// Takes the already-read value rather than doing `process.env[name]` itself
// -- client.ts runs in the browser, and Next only inlines a NEXT_PUBLIC_*
// var when `process.env.THE_LITERAL_NAME` appears directly at the call
// site; a dynamic lookup through a shared helper would never get inlined
// and would be undefined at runtime in the browser bundle.
export function requireEnv(value: string | undefined, name: string): string {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}
