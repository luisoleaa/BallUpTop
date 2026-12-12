# Roadmap / known next steps

Nothing here is urgent or blocking — these are the known open threads to pick up
when asked to extend the app, not a to-do list to work through unprompted.

## Done (this file used to list these as open — they're not anymore)

- Real Supabase Auth (was mock/local).
- Real ratings/reviews backend (`public.ratings`, was `localStorage`).
- Real fan reviews merged into match detail pages, alongside the mock seed reviews.
- A real NBA/NFL/MLB historical game archive + search (`/search`), separate from the
  mock `Match`/`Event` system that still powers browse/home/matches/events.
- Spoiler-free mode ("hide scores"), fully wired.
- OKLCH rating-color gradient, fully wired.
- PWA activated (service worker registered, maskable icon), social preview image,
  baseline security headers.
- A settings page (display name, spoiler toggle, sign out, account deletion).
- The "pending SQL migration" — applied to the live project 2026-09-06 and
  committed as `supabase/migrations/2026090600000{1..5}`: `postseason` column +
  `game_search` view rewrite, `review_likes` + `reports` tables,
  `delete_own_account()` RPC, `profiles` own-row `INSERT` policy.
  (`handle_new_user()` + trigger and `increment_game_search_count()` were already
  live from earlier.) So review likes, review reporting, account deletion, and
  postseason phrase search / real search logos are all wired end-to-end now.
- `postseason` flags backfilled 2026-09-06 via `scripts/backfill-postseason.ts`
  (NBA 4,551 / NFL 276 / MLB 896 playoff games; regular-season rows stay `NULL`).
- NBA added to "Live now" (10/01/2026) via ESPN's keyless scoreboard/summary API,
  same clickable/rateable flow as MLB (`/matches/nba-<espnEventId>`).
- Home page "Live now" section wired to real MLB Stats API: client-side polling every
  30s, shows in-progress games with pulsing `LIVE <inning>` pill, fills empty slots
  with upcoming games (soonest first), final games excluded, respects spoiler-free
  mode. Cards link to `/matches/mlb-<gamePk>`, where real games can be rated and
  reviewed; they show up in the diary too.
- NFL, soccer (top 5 European leagues + Champions League), and UFC added to "Live
  now" (10/05/2026), all via ESPN's keyless site API — `routes/live/all_live.ts`
  now runs a 5-provider registry (`mlb`/`nba`/`nfl`/`soccer`/`ufc`) instead of a
  hardcoded MLB+NBA pair, and `selectLiveNow` round-robins live games across sports
  so one sport's simultaneous games can't crowd out the others. `tennis`/`f1`/
  `cricket` remain the only sports still mock-only.
- Live chat + a real rating-pulse chart on `/matches/[id]` (10/06/2026) — any
  match with `status === "live"` (mock or real) gets a chat feed and a fast
  1-10 tap row for repeated in-the-moment rating "pulses," client-polled every
  5s; a chart built from everyone's pulses (`components/match/LiveRatingChart.tsx`)
  shows how the crowd's rating moved over the match, and stays visible
  read-only once the match is final — a real, permanent record alongside the
  existing synthetic "Community rating" histogram. `public.live_chat_messages`/
  `public.live_rating_pulses`, see architecture.md.
- NHL added to "Live now" (10/13/2026) via the same ESPN keyless site API family
  as NFL/soccer/UFC — `routes/live/nhl_live.ts`, one more entry in
  `all_live.ts`'s provider registry. `tennis`/`f1`/`cricket` remain
  the only sports still mock-only.
- NHL given the same ESPN-CDN logo tier as NBA/NFL/MLB (11/08/2026) —
  `LOGO_SPORTS`/`Side.logoSport` in `routes/live/live.ts` now include `"nhl"`,
  and `components/search/TeamLogo.tsx`'s `sport` prop widened to a local
  `LogoSport` (`GameSport | "nhl"`) rather than widening `GameSport` itself,
  since NHL has no historical-archive table backing that type. Previously NHL
  crests fell back to the colored-monogram tier.
- **Found and fixed while building NHL (10/13/2026)**: ESPN's `dates=<start>-<end>`
  range-query syntax — the "yesterday+today" pattern NBA/NFL established to catch a
  late game still live past midnight ET — started 400ing on that whole endpoint
  family (verified live against NBA/NFL/NHL directly; their sibling `/mma/ufc`
  endpoint still accepts it, and soccer never used range queries at all). This had
  been silently degrading the already-shipped NBA and NFL "Live now" feeds for an
  unknown period — `allSettled` in `all_live.ts` masks a provider failure as "no
  live games" rather than an error. Fixed in `nba_live.ts`/`nfl_live.ts`/`nhl_live.ts`
  by replacing the single range request with two single-date requests
  (yesterday, today), merged and deduped by event id — same coverage, no
  reliance on the now-broken range syntax.
- Live-updating scoreboard shipped (10/13/2026) — `/matches/[id]` now polls
  `/api/matches/[id]/live` every 30s for real (non-mock) matches whose status is
  "live", same pattern as the home page's `liveGamesClient.tsx` poll (visibility-
  aware, keeps stale data on a failed fetch). Mock matches never poll. Separate
  from — and additive to — `LiveActivityPanel`'s own 5s chat/pulse poll.
- Home "Popular reviews" now ranks real reviews (by `review_likes` count) first,
  with mock `SeedReview` content filling in after, same real-first/mock-filler
  pattern match detail pages already use (10/13/2026). New
  `getTopRealReviews()` in `lib/queries/ratings.ts`; `PopularReviews.tsx` is now
  purely presentational, given an already-resolved display list built in
  `app/page.tsx`.
- Contact email placeholders in `/privacy` and `/terms` filled in (10/13/2026).
- **Social layer added (10/18/2026)**: public profile pages (`/users/[id]`),
  a follow system + `/activity` feed, user-created match lists (`/lists`,
  `/lists/[id]`) including a system-managed per-user Watchlist, rating
  deletion, diary sort/filter + per-sport breakdown, and `/browse` expanded
  to include real/live matches with status/sort/tag filters. See
  `docs/context/architecture.md`'s "Real backend, by piece" section and
  the Obsidian context doc's 10/18/2026 entry for full detail. The three
  migrations (`supabase/migrations/202610180000{01,02,03}`) were applied to
  the live project 11/05/2026 — `/users/[id]`, follows, and lists are fully
  functional. This replaces the previously-fake "Set a reminder" button on
  upcoming matches, which now really adds the match to the signed-in user's
  watchlist.
- **Tennis (ATP + WTA) added to "Live now" (12/12/2026)**: ESPN's keyless
  site API, the same family already covering MLB/NBA/NFL/soccer/UFC/NHL,
  also serves tennis (`sports/tennis/atp` and `sports/tennis/wta`) and F1
  (`sports/racing/f1`) — this contradicted the previous note below that no
  free source was known for tennis/F1/cricket. `routes/live/tennis_live.ts`
  flattens each tournament's singles matches into a `liveGame`, same
  event-bundling pattern UFC uses. F1 was investigated and NOT wired in: an
  ESPN F1 "competition" (practice/qualifying/race session) has up to ~20
  ranked driver-competitors, fundamentally incompatible with the two-sided
  `Match`/`Side` model every other sport (including the F1 mock data) relies
  on — wiring it in would mean either a real model change or forcing a
  multi-driver race into a fake two-sided shape, neither attempted here.
  Cricket's bare `sports/cricket/scoreboard` 404s; a working endpoint likely
  needs per-series league codes or the personalized-header indirection
  mentioned in community write-ups, not yet confirmed against a live
  response.

## Open: unify the mock and real game systems

The home "Live now" section is now wired to seven real sports (MLB, NBA,
NFL, soccer, UFC, NHL, tennis), and `/matches/<sport>-*`'s scoreboard now
polls too (see "Done" above, 10/13/2026). Next steps:
- **F1 and cricket remain mock-only** — see the 12/12/2026 "Done" entry
  above for what was actually found (a real F1 source exists but doesn't
  fit the two-sided match model; cricket's endpoint shape is still
  unconfirmed). Picking either back up means either a `Match`/`Side` model
  change (F1) or further endpoint discovery (cricket), not just wiring in a
  provider the way tennis was.
- **Unify the detail page systems**: `/browse`/`/matches/[id]`/`/events/[id]` still
  use mock data only. Decide whether to keep the parallel mock system indefinitely or
  migrate home/browse to real games (tradeoff: real data vs. curated mock experience).
- **Real UFC event pages**: individual fights resolve on `/matches/ufc-*` (same
  pattern as every other sport), but there's no real `/events/[id]` page bundling a
  fight card's real fights together the way the mock `Event` model does for UFC —
  out of scope for the initial live-feed work, not yet decided whether it's worth
  building.

## Open: mobile app stores

See the mobile-deploy roadmap in the Obsidian project-context doc (linked from
`CLAUDE.md`) — chosen path is Android first via PWA + Trusted Web Activity, iOS later
via a React Native/Expo rewrite. Not started; needs real hosting + developer
accounts.

## Open: other ideas worth considering

- A `ratingMode` stars-vs-numeric toggle (see design-system.md) — never adopted.
- A full CSP — skipped for now, see architecture.md's PWA/hardening section.
- Real test coverage beyond the current unit tests on pure helpers — no
  component/integration tests yet (no testing-library installed).
