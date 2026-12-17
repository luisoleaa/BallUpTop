# Supabase migrations

Historically this project had **no** `supabase/migrations/` folder — the live
Postgres schema (RLS policies, the `game_search` view, `handle_new_user` /
`increment_game_search_count` functions, etc.) existed only inside the Supabase
project, applied by hand in the SQL editor. `docs/context/architecture.md` notes
this caused confusion more than once.

**Update (2026-12-07, closing out #38):** this folder used to say it only
tracked schema changes from 2026-09-06 onward, with everything before that
"not reproduced here." That turned out to be only half true. The live
project's own `supabase_migrations.schema_migrations` table — introspected
via the Supabase MCP tools, read-only — actually has tracked entries going
back to **2026-08-14**, six migrations earlier than anything that had been
committed to this folder. Their exact original SQL (not a guess — the literal
`statements` Supabase itself stored) is now captured as:

- `20260814080852_add_profiles_and_ratings.sql`
- `20260814080910_restrict_handle_new_user_execute.sql`
- `20260823032503_public_read_nfl_mlb_games_and_teams.sql`
- `20260823032547_revoke_public_execute_on_rls_auto_enable.sql`
- `20260823035539_add_game_search_titles_and_popularity.sql`

Each was adapted with `if not exists` / `drop ... if exists` guards (the
originals didn't need them — they ran once each via tracked tooling) to match
this folder's own convention of being a safe no-op if ever re-run against the
already-live project. One of them needed a real fix to stay that convention:
`add_game_search_titles_and_popularity.sql`'s original `game_search` view
creation is now guarded by existence rather than `create or replace`, because
the already-committed `20260906000001` migration later widens the view from
8 to 11 columns, and `CREATE OR REPLACE VIEW` can't drop columns — replaying
the original 8-column `create or replace` against the live project (already
at 11 columns) would error. Verified by running each new file's exact SQL
against the live project inside `begin; ... rollback;` — confirms it replays
cleanly with zero lasting effect, short of actually provisioning a database
to replay the full chain into (see below).

Even 2026-08-14 wasn't the true beginning, though: `20260823032503`'s own
comment notes nba_games/nba_teams already had their public-read policy "at
the time," and the revoke in `20260823032547` presupposes `rls_auto_enable()`
already existed. Those predate the tracking table itself, with no tracked
record at all — they're reconstructed (not guessed; introspected directly
from the live project's columns/types via `list_tables`, `pg_policies`, and
`pg_get_functiondef`) in one new baseline file:

- `20260813000000_baseline_pre_tracking_schema.sql` — the `nba_games` /
  `nfl_games` / `mlb_games` / `nba_teams` / `nfl_teams` / `mlb_teams` tables
  in their pre-tracking column shape (later columns like `title`,
  `search_count`, `postseason`, and nfl/mlb's `home_team_id`/`visitor_team_id`
  are deliberately left out — those are added by the already-tracked
  migrations above, each already guarded with its own `add column if not
  exists`), `nba_games`/`nba_teams`'s original public-read policy, and the
  `rls_auto_enable()` function + `ensure_rls` event trigger that auto-enables
  RLS on every new `public` table.

**Update (2026-12-09, #38 closed):** the full chain *has* now been replayed
end-to-end into a genuinely fresh database — not a Supabase cloud branch
(hourly compute cost), but a local Docker-based Supabase stack
(`npx supabase start` + `db reset`, config in `supabase/config.jsonc`). Every
migration file, baseline through the newest, applied with zero errors; spot-
checked that `game_search`, `handle_new_user()`, `increment_game_search_count()`,
`rls_auto_enable()`'s `ensure_rls` trigger, `profiles`/`ratings`/`lists`, and
`get_fresh_match_status()` all exist afterward. See "Local verification" below
for how to re-run this yourself.

## Applied 2026-09-06 (the migration that had been "pending" since 08/31)

Run in order. All were applied to the live project the same day via the Supabase
management API, so re-running against that project is a no-op (every statement is
guarded with `if not exists` / `or replace` / `drop ... if exists`).

| File | What it does |
|------|--------------|
| `20260906000001_add_postseason_and_rewrite_game_search.sql` | Adds a nullable `postseason boolean` to the three games tables; rewrites `game_search` to also expose `postseason`, `home_team_abbr`, `visitor_team_abbr` (the columns `lib/queries/games.ts` probes for). Sets `security_invoker = on` on the view. |
| `20260906000002_create_review_likes.sql` | `review_likes` join table (`user_id`, `rating_id`) + RLS — powers real likes on real fan reviews (`lib/actions/review-likes.ts`, `getMatchReviews`). |
| `20260906000003_create_reports.sql` | `reports` table + RLS — lets a signed-in user report a review (`lib/actions/reports.ts`). Not publicly readable. |
| `20260906000004_create_delete_own_account_rpc.sql` | `delete_own_account()` `security definer` RPC — `/settings`'s delete-account button calls it (`lib/actions/profile.ts`). |
| `20260906000005_add_profiles_insert_policy.sql` | Own-row `INSERT` policy on `profiles`, so `updateDisplayNameAction`'s `upsert` works for a user with no `profiles` row. |

After `20260906000001`, run `npx tsx scripts/backfill-postseason.ts` once to
populate the new `postseason` flags (regular-season rows stay `NULL`, which
search treats as not-postseason). This was done on 2026-09-06 — NBA 4,551 /
NFL 276 / MLB 896 playoff games flagged. The script does an `UPDATE ... in (ids)`
(it originally used `upsert`, which inserted 68 bare id-only rows into
`nba_games` that then had to be deleted).

## Applied 2026-10-06

| File | What it does |
|------|--------------|
| `20261006000001_create_live_chat_messages.sql` | `live_chat_messages` table + RLS — public read, own-row insert, no update/delete — powers live chat on `/matches/[id]` (`lib/queries/live-activity.ts`, `lib/actions/live-activity.ts`). |
| `20261006000002_create_live_rating_pulses.sql` | `live_rating_pulses` table + RLS — same shape as above — repeated 1-10 rating pulses powering the live/permanent rating-over-time chart. |

## Local verification

`supabase/config.jsonc` configures a local Docker-based Supabase stack
(ports shifted to 55321-55329 -- Windows reserves 54224-54323 by default,
which collides with the CLI's own defaults). To replay every migration
from scratch against a throwaway local database:

```
npx supabase start   # first run pulls several GB of images
npx supabase db reset
npx supabase stop
```

`db reset` re-applies every file in this folder, in filename order, against
an empty database -- the same check used to close #38.

## Applied 2026-10-07

| File | What it does |
|------|--------------|
| `20261007000001_create_match_status_cache.sql` | `match_status_cache` table (`match_id`, `status`, `updated_at`) + public-read RLS — the single cached "is this match live" source of truth both the app (`lib/match-status-cache.ts`) and the RLS policies below check, so neither re-hits the external provider on every live-activity read/write. |
| `20261007000002_require_live_status_for_inserts.sql` | Tightens the `live_chat_messages`/`live_rating_pulses` insert policies from 2026-10-06 — ownership (`auth.uid() = user_id`) alone let a direct PostgREST/client call bypass the Server Action's own live-status check. Now RLS also requires a fresh (`<= 15s` old) `'live'` row in `match_status_cache`. |
| `20261007000003_add_pulse_cooldown_trigger.sql` | `enforce_live_rating_pulse_cooldown()` trigger — enforces the 1-pulse-per-2s-per-user cooldown atomically via a transaction-scoped advisory lock on `(match_id, user_id)`, closing the race in the app-layer read-then-insert pre-check in `submitRatingPulseAction`. |
| `20261007000004_add_live_rating_pulses_user_index.sql` | Adds a `(match_id, user_id, created_at)` index on `live_rating_pulses` to support the cooldown trigger's/pre-check's own-last-pulse lookup, which the existing `(match_id, created_at)` index doesn't cover. |
| `20261007000005_revoke_pulse_cooldown_trigger_rpc_access.sql` | Revokes `EXECUTE` on `enforce_live_rating_pulse_cooldown()` from `public`/`anon`/`authenticated` — being `SECURITY DEFINER` made the trigger function independently callable via PostgREST's `/rpc/` endpoint by default (flagged by the security advisor); it's only ever meant to fire as a trigger. |
| `20261007000006_add_chat_cooldown_trigger.sql` | Mirrors `20261007000003`-`20261007000005` for `live_chat_messages`: a `(match_id, user_id, created_at)` index, an `enforce_live_chat_message_cooldown()` advisory-lock trigger enforcing a 1-message-per-4s-per-user cooldown, and the same RPC-access revoke. Chat previously had no rate limiting at any layer. |

## Staging & rollback

Closing out #40 (no backup/rollback story, no staging environment):

**Staging / dry run.** The local Docker stack above (`npx supabase start` +
`db reset`) *is* this project's staging environment -- it's a full, disposable
replay of every migration in this folder against an empty Postgres. Run it
before applying any new migration to the live project by hand. As of the CI
workflow added for #37 (`../../.github/workflows/ci.yml`'s `migrations` job --
it lives at the repo root, one level above this `ball-up-top/` app, since
that's where GitHub Actions actually looks for `.github/workflows/`), this
replay also runs automatically on every push/PR, so a migration that doesn't
replay cleanly from zero gets caught before it's ever applied live, not after.

**Backup.** The Supabase org this project lives in is on the free tier, which
has **no** point-in-time recovery or automatic backups (confirmed directly
via the Supabase management API, not assumed). So before applying a migration
to the live project, take a manual snapshot (from `ball-up-top/`, same as
every other command on this page):

```
npx supabase link --project-ref <your-project-ref>   # once per machine, see Project Settings -> General
npx supabase db dump --remote -f supabase/backups/pre-<migration-name>.sql
```

(`--remote` with no value targets whichever project `link` pointed it at.)
Use the `supabase/backups/` path exactly as shown -- `supabase/.gitignore`
only ignores `backups` relative to itself, not a `backups/` dropped at the
app root. These dumps can contain real user data (ratings, reviews, profile
rows) and must never be committed.

**Rollback.** Supabase has no automatic `down`-migration runner, and every
migration shipped so far is additive/guarded (`if not exists`, `or replace`,
`drop ... if exists`), so nothing existing needs a rollback script. Going
forward, though: any *new* migration that drops a column/table or otherwise
destroys data must include a comment block at the top of the file with the
exact SQL to undo it by hand -- given how small this project's migrations
are, a dedicated `_rollback.sql` file per migration would be more ceremony
than it's worth, but leaving the next person (or future you) to reverse-
engineer a destructive change from memory is worse.
