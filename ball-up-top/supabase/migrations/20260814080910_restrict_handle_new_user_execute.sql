-- Already live (tracked as this exact version); never committed until now.
-- REVOKE is naturally idempotent -- no guard needed.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
