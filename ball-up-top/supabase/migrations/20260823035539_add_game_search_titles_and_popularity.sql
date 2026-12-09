-- Already live (tracked as this exact version); never committed until now.
-- Reproduced verbatim from the live project's tracked migration statements --
-- it was already written with if-not-exists/or-replace guards throughout.

-- Extension for fast partial-match search on team-name titles
create extension if not exists pg_trgm;

-- New columns: title + popularity counter on all 3 games tables, plus team-id
-- columns on nfl_games/mlb_games (nba_games already has these).
alter table public.nba_games
  add column if not exists title text,
  add column if not exists search_count integer not null default 0;

alter table public.nfl_games
  add column if not exists home_team_id integer,
  add column if not exists visitor_team_id integer,
  add column if not exists title text,
  add column if not exists search_count integer not null default 0;

alter table public.mlb_games
  add column if not exists home_team_id integer,
  add column if not exists visitor_team_id integer,
  add column if not exists title text,
  add column if not exists search_count integer not null default 0;

-- Trigram index for ILIKE '%term%' partial-match search on short team-name titles
create index if not exists nba_games_title_trgm_idx on public.nba_games using gin (title gin_trgm_ops);
create index if not exists nfl_games_title_trgm_idx on public.nfl_games using gin (title gin_trgm_ops);
create index if not exists mlb_games_title_trgm_idx on public.mlb_games using gin (title gin_trgm_ops);

-- Sort indexes for the two supported orderings
create index if not exists nba_games_date_idx on public.nba_games (date);
create index if not exists nfl_games_date_idx on public.nfl_games (date);
create index if not exists mlb_games_date_idx on public.mlb_games (date);

create index if not exists nba_games_search_count_idx on public.nba_games (search_count desc);
create index if not exists nfl_games_search_count_idx on public.nfl_games (search_count desc);
create index if not exists mlb_games_search_count_idx on public.mlb_games (search_count desc);

-- NBA already has home_team_id/visitor_team_id - backfill title with zero API calls.
update public.nba_games g
set title = ht.full_name || ' vs ' || vt.full_name
from public.nba_teams ht, public.nba_teams vt
where g.home_team_id = ht.id
  and g.visitor_team_id = vt.id
  and g.title is null;

-- Unified cross-sport search surface (original 8-column shape). security_invoker
-- so it respects the querying role's RLS (public SELECT on all 3 base tables)
-- rather than the view creator's. Guarded by existence rather than
-- "create or replace": the already-committed 20260906000001 migration later
-- widens this to 11 columns, and CREATE OR REPLACE VIEW can't drop columns --
-- so on the already-live project (already at 11 columns) this must skip
-- rather than try to recreate the narrower original. A fresh/empty database
-- replaying migrations in order still gets the original 8-column view here,
-- then the 11-column widening from 20260906000001.
do $$
begin
  if not exists (
    select 1 from pg_views where schemaname = 'public' and viewname = 'game_search'
  ) then
    execute $view$
      create view public.game_search
        with (security_invoker = true) as
      select 'nba'::text as sport, id, title, date, status, home_team_score, visitor_team_score, search_count from public.nba_games
      union all
      select 'nfl'::text as sport, id, title, date, status, home_team_score, visitor_team_score, search_count from public.nfl_games
      union all
      select 'mlb'::text as sport, id, title, date, status, home_team_score, visitor_team_score, search_count from public.mlb_games
    $view$;
  end if;
end;
$$;

-- Views don't inherit base-table grants - must grant explicitly or PostgREST 401s.
grant select on public.game_search to anon, authenticated;

-- Narrow, atomic popularity-increment RPC. Deliberately NOT a public UPDATE policy,
-- which would let anyone rewrite any column on any row via a crafted PATCH - this
-- does exactly one thing: bump search_count by 1 for one row of an allow-listed table.
create or replace function public.increment_game_search_count(p_sport text, p_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_sport = 'nba' then
    update public.nba_games set search_count = search_count + 1 where id = p_id;
  elsif p_sport = 'nfl' then
    update public.nfl_games set search_count = search_count + 1 where id = p_id;
  elsif p_sport = 'mlb' then
    update public.mlb_games set search_count = search_count + 1 where id = p_id;
  else
    raise exception 'invalid sport: %', p_sport;
  end if;
end;
$$;

grant execute on function public.increment_game_search_count(text, bigint) to anon, authenticated;
