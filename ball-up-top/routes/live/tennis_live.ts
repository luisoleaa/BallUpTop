// Tennis source for the live-games feed: ESPN's keyless site API covers both
// the ATP and WTA tours through the same endpoint family already used by
// every other sport here (verified against a live fetch — not guessed).
// Like UFC, one ESPN "event" here is a tournament bundling multiple
// "competitions" (individual matches) across one or more "groupings" (men's
// singles, women's singles, doubles, ...) — flatten every singles
// competition into its own liveGame. Doubles groupings are skipped: a
// doubles "competitor" is a pair of athletes, not the single liveTeam shape
// every other provider assumes, and no part of this app renders a
// multi-athlete side today.
//
// Unlike UFC, a single match CAN be looked up directly:
// `scoreboard?event=<competitionId>` resolves the whole tournament event
// that competition belongs to (confirmed live — ESPN accepts a competition
// id here even though it's nominally an "event" query param). By-id lookup
// only needs to know which tour (atp/wta) to query, so the gameId is
// namespaced "<tour>-<competitionId>", the same convention soccer uses for
// its league code.
import { liveMatchId, type liveGame, type liveTeam } from "./live";

const ESPN_TENNIS = "https://site.api.espn.com/apis/site/v2/sports/tennis";

const TOURS = ["atp", "wta"] as const;
export type Tour = (typeof TOURS)[number];
const TOUR_LABEL: Record<Tour, string> = { atp: "ATP", wta: "WTA" };

interface EspnTennisAthlete {
  displayName: string;
  shortName?: string;
}

interface EspnTennisLinescore {
  value: number;
  winner?: boolean;
}

interface EspnTennisCompetitor {
  id: string;
  homeAway: "home" | "away";
  winner?: boolean;
  athlete: EspnTennisAthlete;
  linescores?: EspnTennisLinescore[];
}

export interface EspnTennisCompetition {
  id: string;
  date: string;
  status: { type: { state: "pre" | "in" | "post"; shortDetail: string } };
  round?: { displayName: string };
  competitors: EspnTennisCompetitor[];
}

interface EspnTennisGrouping {
  grouping: { slug: string };
  competitions: EspnTennisCompetition[];
}

export interface EspnTennisEvent {
  id: string;
  name: string;
  groupings: EspnTennisGrouping[];
}

export interface EspnTennisScoreboard {
  events: EspnTennisEvent[];
}

const STATE: Record<EspnTennisCompetition["status"]["type"]["state"], string> =
  {
    pre: "Preview",
    in: "Live",
    post: "Final",
  };

function toPlayer(c: EspnTennisCompetitor, started: boolean): liveTeam {
  const name = c.athlete.shortName ?? c.athlete.displayName;
  // Trimmed and split on a run of whitespace (not a single space) so a
  // stray leading/trailing/doubled space in ESPN's displayName can't make
  // .pop() return "" and silently empty the abbreviation.
  const abbr = c.athlete.displayName
    .trim()
    .split(/\s+/)
    .pop()!
    .slice(0, 3)
    .toUpperCase();
  // No running "score" field on a tennis competitor the way other sports
  // have — each completed set is its own linescore entry, so sets won is
  // this sport's equivalent of a running score, available while live (an
  // in-progress set has no `winner` yet) and final alike.
  const setsWon = c.linescores?.filter((l) => l.winner).length ?? 0;
  return {
    id: Number(c.id),
    name,
    abbr,
    score: started ? setsWon : null,
  };
}

// Returns null for a malformed competition missing an away/home side (e.g.
// a bye/TBD slot), so one bad match can't throw and blank the whole
// tournament for the poll cycle.
export function mapCompetition(
  tour: Tour,
  eventName: string,
  competition: EspnTennisCompetition,
): liveGame | null {
  const state = STATE[competition.status.type.state] ?? "Preview";
  const started = state !== "Preview";
  const away = competition.competitors.find((c) => c.homeAway === "away");
  const home = competition.competitors.find((c) => c.homeAway === "home");
  if (!away || !home) return null;
  const gameId = `${tour}-${competition.id}`;
  const round = competition.round?.displayName;

  return {
    id: liveMatchId("tennis", gameId),
    sport: "tennis",
    state,
    startTime: competition.date,
    gameId,
    clock: state === "Live" ? competition.status.type.shortDetail : null,
    league: round
      ? `${TOUR_LABEL[tour]} · ${eventName} · ${round}`
      : `${TOUR_LABEL[tour]} · ${eventName}`,
    away: toPlayer(away, started),
    home: toPlayer(home, started),
  };
}

// Singles only (see file header) — "mens-singles"/"womens-singles" is the
// slug shape confirmed live; matched by suffix rather than an exact set so
// a tour-specific variant (if one exists) isn't silently dropped.
function isSinglesGrouping(g: EspnTennisGrouping): boolean {
  return g.grouping.slug.endsWith("-singles");
}

export function flattenScoreboard(
  tour: Tour,
  data: EspnTennisScoreboard,
): liveGame[] {
  return (data.events ?? []).flatMap((e) =>
    e.groupings
      .filter(isSinglesGrouping)
      .flatMap((g) => g.competitions)
      .map((c) => mapCompetition(tour, e.name, c))
      .filter((g) => g != null),
  );
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`ESPN tennis request failed: ${res.status}`);
  return res.json();
}

// One fetch per tour, merged here — all_live.ts sees this as a single
// provider, same as soccer's multi-league fan-out.
export async function getLiveTennisGames(): Promise<liveGame[]> {
  const results = await Promise.allSettled(
    TOURS.map(async (tour) => {
      const data = await fetchJson<EspnTennisScoreboard>(
        `${ESPN_TENNIS}/${tour}/scoreboard`,
      );
      return flattenScoreboard(tour, data);
    }),
  );
  results.forEach((r, i) => {
    if (r.status === "rejected")
      console.error(`live-feed provider failed (tennis:${TOURS[i]})`, r.reason);
  });
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}

// Splits a composite "<tour>-<competitionId>" gameId back apart. Tours never
// contain "-", so splitting on the first one is unambiguous.
export function splitTennisGameId(compositeId: string): {
  tour: Tour;
  competitionId: string;
} {
  const sep = compositeId.indexOf("-");
  return {
    tour: compositeId.slice(0, sep) as Tour,
    competitionId: compositeId.slice(sep + 1),
  };
}

// ids arrive as the gameId half of the match id, e.g. "atp-187758"
// (parseLiveMatchId already stripped the "tennis-" prefix). ESPN resolves
// the whole tournament event from just the competition id, so each lookup
// still needs to find the matching competition inside it.
export async function getTennisGamesById(ids: string[]): Promise<liveGame[]> {
  const results = await Promise.allSettled(
    ids.map(async (compositeId) => {
      const { tour, competitionId } = splitTennisGameId(compositeId);
      const data = await fetchJson<EspnTennisScoreboard>(
        `${ESPN_TENNIS}/${tour}/scoreboard?event=${competitionId}`,
      );
      const games = flattenScoreboard(tour, data);
      return games.find((g) => g.gameId === `${tour}-${competitionId}`) ?? null;
    }),
  );
  results.forEach((r, i) => {
    if (r.status === "rejected")
      console.error(
        `live-feed by-id lookup failed (tennis:${ids[i]})`,
        r.reason,
      );
  });
  return results.flatMap((r) =>
    r.status === "fulfilled" && r.value ? [r.value] : [],
  );
}
