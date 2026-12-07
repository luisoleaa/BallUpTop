-- Already live (tracked as this exact version); never committed until now.
-- rls_auto_enable() is an event-trigger callback (auto-enables RLS on newly
-- created tables) - it's invoked internally by Postgres's event trigger machinery,
-- never meant to be called directly. Being SECURITY DEFINER in the public schema
-- made PostgREST auto-expose it as a public RPC endpoint (flagged by the security
-- advisor). Revoking direct EXECUTE doesn't affect the event trigger itself.
-- REVOKE is naturally idempotent -- no guard needed.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
