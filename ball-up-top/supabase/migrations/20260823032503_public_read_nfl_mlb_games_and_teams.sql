-- Already live (tracked as this exact version); never committed until now.
-- nfl_games, mlb_games, nfl_teams, mlb_teams have RLS enabled but zero policies
-- (verified via pg_policies), meaning anon/authenticated currently get zero rows on
-- any command, unlike nba_games/nba_teams which already have this exact policy
-- (see 20260813000000_baseline_pre_tracking_schema.sql).
-- No INSERT/UPDATE/DELETE policy is added on purpose - writes are service-role-only
-- (scripts/scripts-supabase-client.ts), which bypasses RLS regardless.

drop policy if exists "Enable read access for all users" on public.nfl_games;
create policy "Enable read access for all users"
on public.nfl_games
for select
to public
using (true);

drop policy if exists "Enable read access for all users" on public.mlb_games;
create policy "Enable read access for all users"
on public.mlb_games
for select
to public
using (true);

drop policy if exists "Enable read access for all users" on public.nfl_teams;
create policy "Enable read access for all users"
on public.nfl_teams
for select
to public
using (true);

drop policy if exists "Enable read access for all users" on public.mlb_teams;
create policy "Enable read access for all users"
on public.mlb_teams
for select
to public
using (true);
