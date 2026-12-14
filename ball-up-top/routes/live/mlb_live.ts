// MLB source for the live-games feed: the keyless MLB Stats API.
import {
  liveMatchId,
  etHour,
  YESTERDAY_RISK_WINDOW_END_HOUR_ET,
  type liveGame,
} from "./live";

interface MlbTeamSide {
  team: { id: number; name: string; abbreviation: string };
  score?: number;
}

export interface MlbGame {
  gameGuid: string;
  gamePk: number;
  gameDate: string;
  gameNumber: number;
  seriesDescription?: string;
  status: { abstractGameState: string; detailedState: string };
  teams: { away: MlbTeamSide; home: MlbTeamSide };
  linescore?: {
    currentInningOrdinal?: string;
    inningState?: string;
    outs?: number;
    offense?: unknown;
  };
}

export interface MlbScheduleResponse {
  dates: { games: MlbGame[] }[];
}

const SCHEDULE_URL =
  "https://statsapi.mlb.com/api/v1/schedule?sportId=1&hydrate=linescore,team";

async function fetchSchedule(url: string): Promise<MlbScheduleResponse> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`MLB schedule request failed: ${res.status}`);
  return res.json();
}

export function mapMlbGame(raw: MlbGame): liveGame {
  const state = raw.status.abstractGameState;
  const started = state !== "Preview";
  const inningState = raw.linescore?.inningState;
  const currentInning = raw.linescore?.currentInningOrdinal;
  const clock =
    state === "Live" && inningState && currentInning
      ? `${inningState} ${currentInning}`
      : null;
  const gameId = String(raw.gamePk);

  return {
    id: liveMatchId("mlb", gameId),
    sport: "mlb",
    state,
    startTime: raw.gameDate,
    gameId,
    clock,
    league: raw.seriesDescription ? `MLB · ${raw.seriesDescription}` : "MLB",
    away: {
      id: raw.teams.away.team.id,
      name: raw.teams.away.team.name,
      abbr: raw.teams.away.team.abbreviation,
      score:
        started && raw.teams.away.score != null ? raw.teams.away.score : null,
    },
    home: {
      id: raw.teams.home.team.id,
      name: raw.teams.home.team.name,
      abbr: raw.teams.home.team.abbreviation,
      score:
        started && raw.teams.home.score != null ? raw.teams.home.score : null,
    },
  };
}

// ET date (YYYY-MM-DD, the format the schedule endpoint's date= param wants).
function etDateIso(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

// Yesterday + today (ET), same reasoning as fetchEtDateRangeEvents in
// live.ts (shared by the ESPN-backed providers): a late West Coast start can
// still be live past midnight ET, and belongs to "yesterday"'s schedule.
// Passing date= explicitly also avoids depending on whatever timezone the
// MLB Stats API's own undocumented today-default uses.
export async function getLiveMlbGames(
  now: Date = new Date(),
): Promise<liveGame[]> {
  const todayKey = etDateIso(now);
  const dateKeys =
    etHour(now) < YESTERDAY_RISK_WINDOW_END_HOUR_ET
      ? [
          ...new Set([
            etDateIso(new Date(now.getTime() - 24 * 60 * 60 * 1000)),
            todayKey,
          ]),
        ]
      : [todayKey];

  const results = await Promise.allSettled(
    dateKeys.map((date) => fetchSchedule(`${SCHEDULE_URL}&date=${date}`)),
  );

  const seen = new Set<number>();
  const games = results.flatMap((r) => {
    if (r.status === "rejected") {
      console.error("getLiveMlbGames: schedule request failed", r.reason);
      return [];
    }
    return (r.value.dates ?? []).flatMap((d) => d.games);
  });

  return games
    .filter((g) => (seen.has(g.gamePk) ? false : (seen.add(g.gamePk), true)))
    .map((g) => mapMlbGame(g));
}

// Look up specific games (any date) by gamePk, e.g. for a detail page or the diary.
export async function getMlbGamesByPk(gamePks: string[]): Promise<liveGame[]> {
  if (gamePks.length === 0) return [];
  const data = await fetchSchedule(
    `${SCHEDULE_URL}&gamePks=${gamePks.join(",")}`,
  );
  return (data.dates ?? []).flatMap((d) => d.games).map((g) => mapMlbGame(g));
}
