# Ball Up Top

A Letterboxd-style app for sports: browse live and upcoming games across soccer, NBA,
NFL, tennis, MLB, F1, UFC, NHL, and cricket, then rate and review the ones you've
watched. Built as a Next.js PWA — it's a normal website, but installable to a phone
home screen for an app-like experience on iOS and Android.

## Stack

- Next.js 16 (App Router) + React 19 + TypeScript
- Tailwind CSS v4 (used minimally — most styling is inline `style={{}}`)
- Supabase (Postgres + Auth, RLS-protected) — real backend, not mocked. Two data
  systems currently coexist on purpose:
  - The original 9-sport `Match`/`Event` mock data (`lib/data.ts`) still powers
    `/browse`, `/matches/[id]`, `/events/[id]`, and the home feed's "Popular this
    week"/"Upcoming" sections.
  - The home feed's "Live now" section and `/matches/<sport>-*` are real data across
    **MLB, NBA, NFL, soccer (top 5 European leagues + Champions League), UFC, and
    NHL** (`routes/live/`), polled client-side. Tennis, F1, and cricket have no known
    free/keyless live-data source yet and stay mock-only.
  - A separate, fully real NBA/NFL/MLB historical game archive
    (`nba_games`/`nfl_games`/`mlb_games`, backfilled from balldontlie.io — see
    `scripts/`), searchable at `/search`.
  - Auth, ratings/reviews, profiles, follows, lists/watchlist, and live chat/rating
    pulses are all real (Supabase Auth + RLS-protected tables), not `localStorage` —
    the one exception is `hideScores` (spoiler-free mode), a pure per-device UI
    preference that's genuinely fine to keep local.
- Upstash Redis (`lib/redis.ts`/`lib/rate-limit.ts`) — rate-limits auth and every
  mutating Server Action, and caches the live-games provider fan-out for a few
  seconds. Fails open (never blocks the app) if unconfigured or down.

## Getting started

```bash
cp .env.example .env.local   # fill in your Supabase project's URL/anon key
npm run dev
npm run lint
npm test                     # unit tests (Vitest) for the pure helper functions
```

Open [http://localhost:3000](http://localhost:3000).

Supabase schema changes live in `supabase/migrations/` — see that folder's
`README.md` for how to apply them, and how to replay the full chain locally against
a throwaway Docker-based Postgres (`npx supabase start && npx supabase db reset`).

## Project structure

- `app/page.tsx` — home feed (live now, popular this week, fight cards, upcoming)
- `app/browse/page.tsx` — search + sport-filter match grid, mixing mock and real/live
  matches with status/sort/tag filters
- `app/search/page.tsx` — search over the real NBA/NFL/MLB game archive, backed by
  `app/api/games/search/route.ts` + `lib/queries/games.ts`
- `app/diary/page.tsx` — signed-in user's logged matches, with sort/filter + a
  per-sport breakdown (auth-gated)
- `app/matches/[id]/page.tsx` — match detail: community rating, your rating, fan
  reviews, and (for live matches) a live chat + rating-pulse chart
- `app/events/[id]/page.tsx` — UFC fight-card detail (a card containing several matches)
- `app/users/[id]/page.tsx` — public profile (display name, stats, public ratings),
  plus `/followers`/`/following` sub-pages
- `app/activity/page.tsx` — recent ratings from everyone the signed-in user follows
- `app/lists/page.tsx`, `app/lists/[id]/page.tsx` — user-created match lists,
  including a system-managed per-user Watchlist
- `app/login/page.tsx` — real Supabase Auth email/password sign-in
- `app/settings/page.tsx` — display name, spoiler-mode toggle, sign out, delete account
- `app/api/live/route.ts`, `app/api/matches/[id]/live/route.ts`,
  `app/api/matches/[id]/live-activity/route.ts` — polled by the client for live
  scores, live chat, and rating pulses
- `lib/data.ts` — mock sports/matches/events/seed reviews for the 9-sport
  `Match`/`Event` system (browse/matches/events/home)
- `routes/live/` — real live-game providers (MLB Stats API; ESPN's keyless site API
  for NBA/NFL/NHL/soccer/UFC), fanned into one feed by `all_live.ts`
- `lib/queries/` — server-side reads against the real Supabase tables (games, teams,
  ratings/reviews, profiles, follows, lists, live chat/rating pulses)
- `lib/actions/` — Server Actions (auth, ratings, follows, lists, live chat/rating
  pulses, review likes, reports, profile, game-view tracking)
- `lib/rate-limit.ts`, `lib/redis.ts` — Upstash-backed rate limiting + caching (see
  `docs/context/architecture.md`)
- `lib/supabase/` — browser/server Supabase clients + auth session-refresh (see
  `proxy.ts` at the project root, Next 16's renamed `middleware.ts`)
- `scripts/` — one-off backfill scripts that populate `nba_games`/`nfl_games`/
  `mlb_games`/`*_teams`/postseason flags from the balldontlie.io API
- `lib/types.ts` — `Match`, `Event`, `Side`, `Rating` data model (the mock
  `Match`/`Event` system plus the real `Rating` shape)
- `lib/app-store.tsx` — real auth/ratings state (from Supabase), `hideScores`
  (localStorage), toast state
- `app/manifest.ts`, `app/icon.tsx`, `public/sw.js` — PWA install + offline shell
  (service worker registered from `components/layout/RegisterSW.tsx`)
- `app/robots.ts`, `app/sitemap.ts`, `app/opengraph-image.tsx` — SEO/social basics
- `*.test.ts` files alongside their source (e.g. `lib/queries/games.test.ts`) — Vitest
  unit tests for pure logic; run with `npm test`

For the app's vision, naming decisions, design system, and deeper architecture notes,
see [`docs/context/`](docs/context/) — `vision.md`, `design-system.md`,
`architecture.md`, `roadmap.md` — and [`docs/file-reference.md`](docs/file-reference.md)
for a file-by-file map. These are auto-loaded by Claude Code via `CLAUDE.md`.

## Known next steps

See `docs/context/roadmap.md` for the current list. Broadly: unifying the mock and
real game systems (or deciding to keep them permanently parallel), finding a real
live-data source for tennis/F1/cricket, and the mobile App Store / Play Store rollout
(Android first via PWA + Trusted Web Activity, iOS later via a React Native/Expo
rewrite — see the project context doc linked from `CLAUDE.md` for the full plan).
