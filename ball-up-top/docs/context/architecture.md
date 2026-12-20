# Architecture

## Stack

Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4 (used minimally —
most styling is inline `style={{}}`, see design-system.md). **Supabase** (Postgres +
Auth, RLS on every table) is the real backend — not mocked. Two data systems coexist
on purpose:

- The original 9-sport `Match`/`Event` mock model (`lib/data.ts`) powers
  `/browse`, `/matches/[id]`, `/events/[id]`, and `Popular this week`/`Upcoming`
  sections on the home feed. Real per-user data layers (auth, ratings, reviews,
  profiles) are wired to these mock matches — see below — only the game/schedule data
  itself is still static.
- The home's "Live now" section is real data across **MLB, NBA, NFL, soccer (top 5
  European leagues + Champions League), UFC, NHL, and tennis (ATP + WTA)** in one
  combined feed, polled
  client-side every 30s from `/api/live`. Code lives in `routes/live/`: `live.ts`
  (shared `liveGame` type, id helpers, `selectLiveNow` — round-robins live games
  across sports so one sport's many simultaneous games can't monopolize the slots,
  `toMatch`, `toSide` — pure, safe for client imports), `mlb_live.ts` (MLB Stats
  API), `nba_live.ts`/`nfl_live.ts`/`nhl_live.ts` (ESPN's keyless site API —
  `cdn.nba.com` 403s server requests but `site.api.espn.com` doesn't; ESPN is
  unofficial like the logo CDN; `nhl_live.ts` shares NBA/NFL/MLB's ESPN-CDN
  logo tier as of 11/08/2026), `soccer_live.ts` (same
  ESPN API, fanned out across 6 league codes internally —
  `eng.1`/`esp.1`/`ger.1`/`ita.1`/`fra.1`/`uefa.champions` — but looks
  like one provider to `all_live.ts`), `ufc_live.ts` (same ESPN API; one ESPN
  "event" is a fight card bundling multiple "competitions" — individual fights —
  so this module flattens each card into one `liveGame` per fight, keyed by
  competition id rather than event id, since neither `summary?event=` nor
  `scoreboard?event=` resolve a single fight/card for MMA — by-id lookup instead
  embeds the fight's UTC date in the id and queries `scoreboard?dates=` narrowly),
  `tennis_live.ts` (same ESPN API, covering both the ATP and WTA tours; like
  UFC, one ESPN "event" here is a tournament bundling multiple "competitions"
  — individual matches — across one or more "groupings," so this module
  flattens every singles-grouping competition into its own `liveGame` and
  skips doubles groupings, whose "competitor" is a pair of athletes rather
  than the single `liveTeam` shape every other provider assumes; unlike UFC,
  `scoreboard?event=<competitionId>` *does* resolve a single match's parent
  tournament, so by-id lookup only needs to know which tour to query —
  gameIds are namespaced `<tour>-<espnCompetitionId>`, same convention
  soccer uses for its league code. A tennis "score" is sets won, since ESPN
  gives each set its own linescore entry rather than a single running score
  field the way other sports do),
  `all_live.ts` (`getAllLiveGames`/`getLiveGamesByIds`, backed by a
  `Record<LiveSport, provider>` registry so a new sport is a one-line addition;
  `allSettled` so one provider failing doesn't blank the others). Real games use
  match ids namespaced `<sport>-<opaque provider id>` (`mlb-<gamePk>`,
  `nba-<espnEventId>`, `soccer-<leagueCode>-<espnEventId>`,
  `ufc-<utcDateKey>-<espnCompetitionId>`, `tennis-<tour>-<espnCompetitionId>`;
  ratings.match_id is plain text, no FK),
  are adapted to `Match` by `toMatch()`, and resolve on `/matches/[id]` via
  `lib/queries/matches.ts`'s `getAnyMatch` (mock first, then provider) — so
  rating, reviews, and the diary reuse the mock-match UI. `Side.logoSport`
  (`"nba"|"nfl"|"mlb"` only) makes `Crest` render the ESPN logo via
  sport+abbreviation; `Side.logoUrl` (soccer, where ESPN hands back the crest URL
  directly) and `Side.flag` (UFC, mapped from ESPN's country code to the handful
  FlagBadge supports) are the other two tiers of the same fallback chain.
  `/matches/[id]` itself also polls for a live real match (every 30s, via
  `/api/matches/[id]/live`, same visibility-aware pattern as the home feed) so
  its scoreboard doesn't go stale — separate from, and additive to,
  `LiveActivityPanel`'s own 5s chat/pulse poll described below. NBA/NFL/NHL's
  `getLive*Games()` query two single ET-date scoreboard requests
  (yesterday + today, merged/deduped by event id) rather than one
  `dates=<start>-<end>` range request — ESPN's range-query syntax started
  400ing on this endpoint family at some point (its `/mma/ufc` sibling still
  accepts it), silently emptying the NBA/NFL feed under `allSettled` until this
  was caught and fixed (10/13/2026).
- A separate, fully real NBA/NFL/MLB historical game archive
  (`nba_games`/`nfl_games`/`mlb_games`, backfilled from balldontlie.io — see
  `scripts/`), searchable at `/search`.

Auth, ratings/reviews, and profiles are real Supabase, not `localStorage` — see
State management below.

## Data model

**Mock system** (`lib/types.ts`, `lib/data.ts`):
- `SportSlug` — union of the 9 supported sports (`soccer, nba, nfl, tennis, mlb, f1,
  ufc, nhl, cricket`).
- `Match` — the atomic unit (one game/fight/race). Fields: `sport`, `league`,
  `status` (`live | final | upcoming`), optional `clock`/`date`/`note`, two `Side`
  objects (`a`, `b`), `avg`/`logs` (still the mock community-rating fields), optional
  `heat`/`event`.
- `Side` — `name`, `abbr`, `color`, optional `flag`, and `score: number | string |
  null` (string scores accommodate F1 positions/UFC results — not a bug to "fix").
- `Event` — a UFC fight card bundling multiple `Match` ids. See vision.md.
- `SeedReview` — seed fan reviews, still used as filler content alongside real
  reviews (see below).
- `User` — now has a real `id` (`auth.users.id`, also `ratings.user_id`), not just a
  display name.
- `Rating` — a real, DB-backed row from `public.ratings` (id, matchId, rating,
  review, tags, watchedLive, createdAt, updatedAt). Replaces the old `UserLog` as the
  saved shape; `UserLog` is still what `RateModal` collects before saving.

**Real games system** (`lib/queries/games.ts`): `GameSport` (`"nba"|"nfl"|"mlb"`,
distinct from `SportSlug`), `GameSearchResult` (sport, id, title, date, status,
scores, search_count, postseason, home/visitor team abbreviations).

## Real backend, by piece

- **Auth**: `lib/supabase/{client,server,middleware}.ts` (browser/server clients +
  session refresh), `proxy.ts` (Next 16's renamed `middleware.ts`, wires
  `updateSession` in on every request), `lib/actions/auth.ts` (sign in/up Server
  Action — signup requires email confirmation, so it returns `checkEmail: true`
  instead of a session).
- **Ratings/reviews**: `public.ratings` table (RLS: public read, own-row write).
  `lib/queries/ratings.ts` — `getUserRatingForMatch`/`getUserRatings` (the current
  user's own), `getMatchReviews` (every user's review for a match, joined against
  `profiles` for display names — real fan reviews, rendered above the mock
  `SeedReview[]` list in `MatchDetailClient.tsx` rather than replacing it, so pages
  stay populated while real content is sparse). `lib/actions/ratings.ts` —
  `saveRatingAction`.
- **Profiles**: `public.profiles` (id, display_name, RLS: public read, own-row
  update **and** own-row insert as of the 2026-09-06 migration), auto-created on
  signup via a `handle_new_user()` trigger on `auth.users` insert (live; see the
  schema note at the bottom of this file). Edited at `/settings`
  (`lib/actions/profile.ts`, which upserts so a pre-trigger user still works).
  A `created_at` column (migration `20261018000001`, backfilled from
  `auth.users.created_at`) backs the public profile page below — applied to
  the live project, see this file's schema note at the bottom.
- **Public profiles**: `app/users/[id]/page.tsx` + `components/profile/ProfileClient.tsx`
  — anyone's display name, member-since date, aggregate stats (logged count, avg
  rating given, favorite sport — computed client-side from `getUserRatings`, no
  dedicated stats query), and their public ratings via the shared
  `components/profile/RatingList.tsx` (also used by `/diary` and `/activity`).
  `components/ui/Avatar.tsx` is the colored-monogram avatar (initials, color
  deterministically hashed from the user id into `lib/data.ts`'s `SPORTS` palette
  — no image upload, by design).
- **Follows + activity feed**: `public.follows` (migration `20261018000002`,
  applied) — composite PK `(follower_id, followee_id)`, RLS public read,
  insert/delete own row only, a check constraint blocking self-follow.
  `lib/queries/follows.ts` / `lib/actions/follows.ts`. `/activity`
  (`app/activity/page.tsx`) shows recent ratings from everyone the signed-in user
  follows, via `getActivityFeed()` (manual `follows` → `ratings` → `profiles`
  merge, same no-FK-embed pattern as `getMatchReviews`).
- **Lists + watchlist**: `public.lists` / `public.list_items` (migration
  `20261018000003`, applied) — RLS public read, own-row write (`list_items`
  ownership enforced via a subquery back to `lists.user_id`, since it has no
  `user_id` column of its own). `match_id` stays plain text, no FK, same
  convention as `ratings.match_id`. The **watchlist is a system-managed list**
  (`is_watchlist` flag, auto-created lazily via `addToWatchlistAction` on first
  use) rather than a separate table — this is what the upcoming-match CTA in
  `MatchDetailClient.tsx` now actually does (previously a "Set a reminder" label
  with no persistence at all, identical handler to "Rate this match").
  `lib/queries/lists.ts` / `lib/actions/lists.ts`,
  `components/lists/{ListsClient,ListDetailClient,AddToListModal,CreateListModal}.tsx`,
  `/lists` + `/lists/[id]`.
- **Account deletion**: `/settings`'s danger zone calls a `delete_own_account()`
  `security definer` RPC (same pattern as `increment_game_search_count` below) —
  no service-role key needed for this feature specifically (see the "Live
  chat + rating pulses" entry below for the app's one actual service-role-key
  use).
- **Live chat + rating pulses**: `public.live_chat_messages` / `public.live_rating_pulses`
  (RLS: public read, own-row insert only, no update/delete — both are immutable,
  append-only history; `match_id` is plain text, no FK, same convention as
  `ratings.match_id`, so mock and real match ids share the tables).
  `lib/queries/live-activity.ts` — `getLiveChatMessages` (profile-merged display
  names, same pattern as `getMatchReviews`), `getLiveRatingPulses`.
  `lib/actions/live-activity.ts` — `postLiveChatMessageAction`/`submitRatingPulseAction`,
  both re-resolving the match's current status via `resolveMatchStatus`'s cache-first
  layer (`lib/match-status-cache.ts`, backed by `public.match_status_cache`, synced with
  the service role, and read back via a `get_fresh_match_status` SQL RPC so freshness is
  checked entirely in Postgres — avoiding any app-clock-vs-DB-clock drift) rather than
  trusting a client-supplied status or re-hitting `getAnyMatch` on every call. Per-user
  cooldowns (chat: 4s, pulses: 2s) are enforced atomically in Postgres by
  `pg_advisory_xact_lock`-guarded `before insert` triggers (`enforce_live_chat_message_cooldown`/
  `enforce_live_rating_pulse_cooldown`, raising Postgres error code `P0001`, translated to a
  friendly message by `cooldownAwareError`) — there is no app-layer pre-check, since one
  comparing `Date.now()` against a DB-set `created_at` would reintroduce the same clock-drift
  class the cache's freshness check was built to avoid. `app/api/matches/[id]/live-activity/route.ts`
  polls this data for
  `components/match/LiveActivityPanel.tsx`, client-polled every 5s (tighter than
  the home page's 30s "Live now" poll — chat feels laggier) while `status ===
  "live"`, stopping permanently once a poll (or the initial SSR fetch) reports
  `status === "final"`. `components/match/LiveRatingChart.tsx` renders a
  hand-rolled inline `<svg>` polyline from `pulseBuckets.ts`'s pure bucketing (24
  fixed buckets across the pulses' *observed* timespan, forward-filled between
  real data points), colored via `ratingColor()` — visually and textually
  distinct from the synthetic "Community rating" histogram on the same page.
- **Real games archive**: `scripts/backfill*.ts` populate `nba_games`/`nfl_games`/
  `mlb_games`/`*_teams` from balldontlie.io. `lib/queries/games.ts`'s `searchGames()`
  queries a `game_search` Postgres view (UNION of the three sports) — team-name and
  abbreviation matching, and a `postseason`-phrase parser ("finals"/"nba finals"/etc,
  all synonyms for "any postseason game" since the provider has no round names).
  `lib/actions/games.ts`'s `incrementGameView` bumps `search_count` via RPC (not a
  direct UPDATE — no UPDATE policy on the games tables on purpose), fired from
  `GameViewTracker`'s client-mount effect, never from the page's own server render
  (Next prefetches viewport-visible `<Link>`s, which would otherwise inflate counts).
- **Rate limiting + caching (Upstash Redis)**: `lib/redis.ts` holds a single
  lazily-built `Redis.fromEnv()` client (`UPSTASH_REDIS_REST_URL`/`_TOKEN` in
  `.env.example`) — built lazily, not at module load, because an eager
  `fromEnv()` used to throw and take down every `"use server"` entrypoint
  that transitively imports it whenever those env vars were unset; missing/
  invalid credentials now just disable rate limiting (`getRedis()` returns
  `null`) and the caching layer below falls through to an uncached fetch,
  rather than crashing. `lib/rate-limit.ts`'s `checkRateLimit(bucket,
  identifier)` wraps `@upstash/ratelimit`'s sliding-window limiter across
  three buckets: `auth` (5/60s, IP-keyed — sign-in/sign-up in
  `lib/actions/auth.ts`, before a user id exists), `action` (20/60s,
  user-id-keyed — every mutating Server Action once signed in: ratings,
  follows, lists, profile edits, reports, review likes, live chat/rating
  pulses), and `live-api` (30/60s, IP-keyed — `/api/live`,
  `/api/games/search`, and the per-match live/live-activity poll routes).
  Fails open on any Redis error (logs, then allows the request) for the
  same reason the client itself is lazy — a rate limiter going down should
  degrade to unthrottled, not take the app down. `getClientIp()` only trusts
  `x-forwarded-for`/`x-real-ip` when `process.env.VERCEL === "1"`, since
  those headers are otherwise client-spoofable (tracked as a portability
  caveat in issue #35 if the hosting target ever changes away from Vercel).
  Separately, `routes/live/all_live.ts` uses the same Redis client as an
  8-second cache-aside in front of the six-provider live-games fan-out (both
  the combined feed and per-id lookups), so many simultaneous viewers
  collapse into one upstream fetch; "upcoming"/"Preview" games are
  deliberately never cached, mirroring `lib/match-status-cache.ts`'s own
  choice not to cache that status, so a match going live is picked up on
  the next poll instead of waiting out a stale cache entry.

**`lib/app-store.tsx`** ties the client side together: signed-in `user` (from a
server-side `getUser()` in `app/layout.tsx`, kept in sync with client auth events),
`ratingsByMatch` (the current user's own ratings, fetched live from Supabase — not
persisted locally), `hideScores` (spoiler-free mode, the one thing that *is*
`localStorage`-persisted, since it's a pure per-device UI preference), and `toast`
state.

## Spoiler-free mode

Fully shipped (previously partial — `design-system.md` used to note this as
unfinished). `hideScores` lives in `lib/app-store.tsx`, toggled from an eye icon in
`Nav.tsx` or from `/settings`. Threaded through every `MatchCard` grid
(`HomeGrid`/`BrowseClient`), and additionally masks the match-detail scoreboard
behind a tap-to-reveal button for `status === "final"` matches — the "who won" hint
from dimming the losing side is suppressed too while masked, since that's itself a
spoiler.

## Server/client split — follow this pattern for new routes

Every route pairs a thin server `page.tsx` (fetches data, calls `notFound()`/
`redirect()` as needed) with a `*Client.tsx` component under `components/<area>/`
that handles interactivity:

- `app/matches/[id]/page.tsx` → `components/match/MatchDetailClient.tsx`
- `app/events/[id]/page.tsx` → renders `HomeGrid` directly, no dedicated client
- `app/browse/page.tsx` → `components/browse/BrowseClient.tsx`
- `app/diary/page.tsx` → `components/diary/DiaryClient.tsx`
- `app/login/page.tsx` → `components/auth/LoginClient.tsx`
- `app/settings/page.tsx` → `components/settings/SettingsClient.tsx`
- `app/search/page.tsx` → `components/search/SearchClient.tsx`

Dynamic route params are typed as `Promise<{ id: string }>` and awaited:
`const { id } = await params;`.

## Component conventions

- `components/` is split into feature subfolders: `ui/` (shared primitives —
  Button, Card, Label, Icon, Crest, EmptyState, etc.), `layout/` (Nav, HomeGrid,
  PopularReviews, RegisterSW), `auth/`, `browse/`, `diary/`, `event/`, `games/`,
  `match/`, `search/`, `settings/`.
- `components/ui/Icon.tsx` — single component with an if/else chain per icon name,
  each branch a full inline `<svg>`. Follow this pattern for new icons rather than a
  `PATHS` lookup object.
- `components/ui/Crest.tsx` — fallback chain for team/competitor art: logo
  (`Logos.tsx`) → flag (`FlagBadge.tsx`) → colored monogram. For real (non-mock)
  teams in search results, `components/search/TeamLogo.tsx` is a separate,
  ESPN-CDN-backed component instead (see the games-search section above) — `Crest`
  expects a mock `Side` object, `TeamLogo` a bare sport + abbreviation.
- Rating-distribution histogram on match detail pages is **not real vote data** —
  still a synthetic decay curve from the mock `avg` value (`RatingValue.tsx`'s
  `ratingColor` for the OKLCH gradient is real and shipped, though — see
  design-system.md).

## PWA / pre-launch hardening

- `app/manifest.ts` + `app/icon.tsx`/`apple-icon.tsx`/`maskable-icon/route.tsx` —
  installable, `display: "standalone"`.
- `public/sw.js` — network-first-with-cache-fallback service worker, registered from
  `components/layout/RegisterSW.tsx` (previously written but never registered).
- `app/opengraph-image.tsx` + `metadata.openGraph`/`twitter` in `app/layout.tsx` —
  real social link previews.
- `next.config.ts`'s `headers()` sets `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`, `Permissions-Policy`. Deliberately no CSP — the app's
  inline-`style` styling approach would need `style-src 'unsafe-inline'` anyway, and
  there's no way to test a stricter one live in this environment without real risk of
  breaking pages.

## Error monitoring (Sentry)

`@sentry/nextjs`, wired via Next 16's stable `instrumentation.ts`
(`register()` initializes the server/edge SDK, `onRequestError` is
`Sentry.captureRequestError` — catches uncaught Server Component/Route
Handler/Server Action errors automatically) and `instrumentation-client.ts`
(browser-side `Sentry.init`). `app/error.tsx` and `app/global-error.tsx` (the
latter newly added — previously only route-level `error.tsx` existed, nothing
caught root-layout crashes) both call `Sentry.captureException(error)`.
`next.config.ts` wraps its export with `withSentryConfig` (imported from the
`@sentry/nextjs/config` subpath — not re-exported from the package root in
this SDK version) for source-map upload. Same fail-open convention as
`lib/redis.ts`: with `NEXT_PUBLIC_SENTRY_DSN` unset, every `Sentry.init` call
is a no-op — the app behaves exactly as before, it just reports nothing, and
the build still succeeds without `SENTRY_AUTH_TOKEN` (source maps just don't
upload). Needs a real Sentry.io project + DSN to actually report anything in
production; see `.env.example`.

## Known gotcha: `next/font/google` blank-page bug

`axes` is only valid alongside `weight: "variable"`. Pairing it with fixed weights
causes a silent failure — the whole app renders blank, no console error. Check
`app/layout.tsx`'s font config first if the app ever goes blank with no visible
error.

## Deleted legacy files — do not resurrect or reference

Removed during the original mock-data rewrite: `lib/mock-games.ts`, `lib/leagues.ts`,
`lib/reviews-store.tsx`, `lib/use-game-reviews.ts`, `components/GameCard.tsx`,
`app/leagues/[slug]/page.tsx`. Note `app/games/[id]/page.tsx` specifically was later
*re-added* for real reasons — `app/games/[sport]/[id]/page.tsx` is the real
historical-game detail page (see the games-search section above), not a resurrection
of deleted mock code; don't confuse the two.

## Schema — partly tracked as of 2026-09-06

`supabase/migrations/` now exists, but it only tracks changes **from 2026-09-06
onward** (see its `README.md`). Everything created before that — the base
`*_games`/`*_teams`/`profiles`/`ratings` tables and their RLS, the original
`game_search` view, `handle_new_user()` + its trigger, `increment_game_search_count()`,
`rls_auto_enable()` — still lives only in the Supabase project and is **not**
reproduced as a baseline migration.

The migration that had been "pending a manual SQL step" since 08/31 was applied to
the live project on 2026-09-06 and committed as `supabase/migrations/2026090600000{1..5}`:
`postseason` column + `game_search` view rewrite (now also `security_invoker = on`),
the `review_likes` and `reports` tables, the `delete_own_account()` RPC, and the
`profiles` own-row `INSERT` policy. So real review likes, review reporting, account
deletion, postseason phrase search, and real team logos are all live — postseason
*data* is filled by running `scripts/backfill-postseason.ts` once (regular-season
rows stay `NULL`).

Future schema changes: add a file to `supabase/migrations/` **and** apply it to the
live project (by hand in the SQL editor, or via tooling).
`../../.github/workflows/ci.yml`'s `migrations` job (the workflow lives at the repo
root, one level above this `ball-up-top/` app — that's where GitHub Actions looks
for `.github/workflows/`) now replays the whole folder against a fresh local Postgres on
every push/PR (the same check that closed #38), but applying a migration to the
*live* project is still a manual step — see `supabase/migrations/README.md`'s
"Staging & rollback" section (closing #40) for the dry-run-then-backup process
that step should follow, since the project's free Supabase tier has no
automatic backups of its own.

**Applied 2026-11-05**: `20261018000001` (`profiles.created_at`),
`20261018000002` (`follows`), and `20261018000003` (`lists`/`list_items`) —
written and committed back on 10/18 but blocked for weeks by a Supabase
management-API connector that failed auth against this project every time it
was tried (`password authentication failed for user "postgres"`, then
`Invalid or expired requestState` on retry) and, later, by the project itself
being paused. Applied directly this session via the Supabase MCP tool, which
authenticated fine. Public profiles, follows, and lists are now fully
functional end-to-end.
