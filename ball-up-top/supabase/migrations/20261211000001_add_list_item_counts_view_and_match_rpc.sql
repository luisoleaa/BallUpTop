-- Closes #31: lib/queries/lists.ts's withItemCounts() and
-- getListIdsContainingMatch() each fetched full list_items row sets (or ran
-- two sequential queries) just to produce a count or a membership check.
-- This adds the aggregate-in-the-database alternatives the issue asked for.

-- Per-list item counts, computed in Postgres instead of fetched row-by-row
-- and counted in JS. Views don't inherit base-table grants (see
-- 20260823035539's note on game_search) -- must grant select explicitly or
-- PostgREST 401s.
create or replace view public.list_item_counts
  with (security_invoker = true) as
  select list_id, count(*)::bigint as item_count
  from public.list_items
  group by list_id;

grant select on public.list_item_counts to anon, authenticated;

-- Which of a user's lists already contain a given match, in one query
-- instead of "fetch all of the user's list ids" + "fetch matching
-- list_items" round trips.
create or replace function public.get_list_ids_containing_match(
  p_user_id uuid,
  p_match_id text
)
returns setof uuid
language sql
stable
security invoker
set search_path = public
as $$
  select li.list_id
  from public.list_items li
  join public.lists l on l.id = li.list_id
  where l.user_id = p_user_id and li.match_id = p_match_id;
$$;

grant execute on function public.get_list_ids_containing_match(uuid, text) to anon, authenticated;
