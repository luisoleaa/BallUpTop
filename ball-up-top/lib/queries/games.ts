// Server-side reads for the real historical game tables (nba_games/nfl_games/
// mlb_games, unified via the game_search view).
import { createClient } from "@/lib/supabase/server";
import { etDateKey } from "@/routes/live/live";
import { UNDEFINED_COLUMN_ERRCODE } from "@/lib/supabase/errors";

export type GameSport = "nba" | "nfl" | "mlb";

export interface GameSearchResult {
  sport: GameSport;
  id: number;
  title: string;
  date: string;
  status: string;
  home_team_score: number | null;
  visitor_team_score: number | null;
  search_count: number;
  postseason: boolean | null;
  home_team_abbr: string;
  visitor_team_abbr: string;
}

// Escapes ILIKE metacharacters so a search like "a_b" isn't read as a wildcard.
export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

const GAME_TEAMS_TABLES: Record<GameSport, string> = {
  nba: "nba_teams",
  nfl: "nfl_teams",
  mlb: "mlb_teams",
};

// No round names available (just a flat postseason flag), so these are all
// treated as synonyms for "any postseason game".
const PLAYOFF_WORDS = new Set([
  "finals",
  "final",
  "semifinals",
  "semifinal",
  "playoffs",
  "playoff",
  "postseason",
]);
const SPORT_WORDS: Record<string, GameSport> = {
  nba: "nba",
  nfl: "nfl",
  mlb: "mlb",
};

export function parsePlayoffPhrase(term: string): {
  isPlayoffPhrase: boolean;
  sport?: GameSport;
} {
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.some((w) => PLAYOFF_WORDS.has(w)))
    return { isPlayoffPhrase: false };
  const sportWord = words.find((w) => w in SPORT_WORDS);
  return {
    isPlayoffPhrase: true,
    sport: sportWord ? SPORT_WORDS[sportWord] : undefined,
  };
}

// Resolves a team abbreviation ("BOS") to its full name(s) so it can be
// matched against title, which never contains the abbreviation itself.
async function resolveTeamNameMatches(
  term: string,
  sport: GameSport | "all",
): Promise<string[]> {
  const supabase = await createClient();
  const tables =
    sport === "all"
      ? Object.values(GAME_TEAMS_TABLES)
      : [GAME_TEAMS_TABLES[sport]];

  const results = await Promise.all(
    tables.map((table) =>
      supabase
        .from(table)
        .select("full_name")
        .ilike("abbreviation", `%${escapeLike(term)}%`),
    ),
  );

  const names: string[] = [];
  for (const { data, error } of results) {
    if (error) throw new Error(error.message);
    for (const row of (data as { full_name: string }[]) ?? [])
      names.push(row.full_name);
  }
  return names;
}

// Whether game_search has the postseason/team-abbr columns from the pending
// SQL migration -- checked once per server instance and cached, since the
// migration may not have been applied yet and this can't 500 the whole
// search page in the meantime.
let extendedColumnsAvailable: boolean | null = null;

async function hasExtendedColumns(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<boolean> {
  if (extendedColumnsAvailable != null) return extendedColumnsAvailable;
  const { error } = await supabase
    .from("game_search")
    .select("postseason")
    .limit(1);
  // Only a "column does not exist" error means the migration truly hasn't
  // been applied yet -- that's worth caching. Any other error (a network
  // blip, a timeout) is transient and must not permanently poison the cache
  // as "unsupported" for the rest of this instance's lifetime; leaving it
  // null lets the next call retry.
  if (!error) {
    extendedColumnsAvailable = true;
  } else if (error.code === UNDEFINED_COLUMN_ERRCODE) {
    extendedColumnsAvailable = false;
  }
  return extendedColumnsAvailable ?? false;
}

const BASE_COLUMNS =
  "sport,id,title,date,status,home_team_score,visitor_team_score,search_count";
const EXTENDED_COLUMNS = `${BASE_COLUMNS},postseason,home_team_abbr,visitor_team_abbr`;

export async function searchGames({
  q,
  sport = "all",
  sort = "recent",
  page = 1,
  pageSize = 24,
}: {
  q: string;
  sport?: GameSport | "all";
  sort?: "recent" | "popular";
  page?: number;
  pageSize?: number;
}): Promise<{ games: GameSearchResult[]; total: number }> {
  const supabase = await createClient();
  const extended = await hasExtendedColumns(supabase);

  const columns: string = extended ? EXTENDED_COLUMNS : BASE_COLUMNS;
  let query = supabase.from("game_search").select(columns, { count: "exact" });

  if (sport !== "all") query = query.eq("sport", sport);

  const term = q.trim();
  if (term) {
    const { isPlayoffPhrase, sport: phraseSport } = extended
      ? parsePlayoffPhrase(term)
      : { isPlayoffPhrase: false, sport: undefined };
    if (isPlayoffPhrase) {
      query = query.eq("postseason", true);
      if (phraseSport) query = query.eq("sport", phraseSport);
    } else {
      const teamNames = await resolveTeamNameMatches(term, sport);
      const orClauses = [term, ...teamNames].map(
        (t) => `title.ilike.%${escapeLike(t)}%`,
      );
      query = query.or(orClauses.join(","));
    }
  }

  const from = (page - 1) * pageSize;
  const { data, error, count } = await query
    .order(sort === "popular" ? "search_count" : "date", { ascending: false })
    .range(from, from + pageSize - 1);

  if (error) throw new Error(error.message);

  // Fill in safe defaults for the extended columns when they're not
  // available yet, so callers can rely on the full GameSearchResult shape.
  const games = ((data as unknown as Record<string, unknown>[]) ?? []).map(
    (g) => ({
      postseason: null,
      home_team_abbr: "",
      visitor_team_abbr: "",
      ...g,
    }),
  ) as GameSearchResult[];

  return { games, total: count ?? 0 };
}

// Exported for testing: Date.UTC(year, 1, 29) on a non-leap year normalizes
// forward to March 1, which would otherwise make every non-leap past year's
// "on this day" window land on March 1-2 instead of correctly having no
// Feb 29 games at all.
export const isLeapYear = (y: number): boolean =>
  (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

// Real completed games from today's calendar date across past years -- "On
// this day in sports history" on the home page. game_search has no
// day-of-year index to filter on directly, so this checks a handful of
// individual years in parallel (one narrow indexed range query each) rather
// than scanning the full ~80-year archive in one query.
export async function getOnThisDay(limit = 6): Promise<GameSearchResult[]> {
  const supabase = await createClient();
  const extended = await hasExtendedColumns(supabase);
  const columns = extended ? EXTENDED_COLUMNS : BASE_COLUMNS;

  // "Today" here means ET, not UTC -- US evenings already roll over to
  // tomorrow's UTC date, which would otherwise flip this section to the next
  // calendar day's games hours before local midnight for an Eastern viewer.
  // Same reasoning as routes/live/live.ts's etDateKey, reused here.
  const todayKey = etDateKey(new Date());
  const currentYear = Number(todayKey.slice(0, 4));
  const month = Number(todayKey.slice(4, 6)) - 1;
  const day = Number(todayKey.slice(6, 8));
  const YEARS_TO_CHECK = 12;

  const perYear = await Promise.all(
    Array.from({ length: YEARS_TO_CHECK }, (_, i) => currentYear - 1 - i).map(
      async (year) => {
        if (month === 1 && day === 29 && !isLeapYear(year)) return null;
        const from = new Date(Date.UTC(year, month, day));
        const to = new Date(Date.UTC(year, month, day + 1));
        // "finished" is sport-agnostic via score presence -- the status string
        // itself varies by sport ("Final" for NBA/NFL, "STATUS_FINAL" for MLB).
        const { data } = await supabase
          .from("game_search")
          .select(columns)
          .not("home_team_score", "is", null)
          .gte("date", from.toISOString())
          .lt("date", to.toISOString())
          .order("search_count", { ascending: false })
          .limit(1);
        return (
          (data as unknown as Record<string, unknown>[] | null)?.[0] ?? null
        );
      },
    ),
  );

  const rows = perYear
    .filter((r): r is Record<string, unknown> => r != null)
    .slice(0, limit);
  return rows.map((g) => ({
    postseason: null,
    home_team_abbr: "",
    visitor_team_abbr: "",
    ...g,
  })) as GameSearchResult[];
}

// Plain, deterministic one-liner for a finished game -- no AI/search call,
// just the data already on hand. Home-page "On this day" cards only; /search
// results (which reuse GameResultCard) never pass this in.
export function getOnThisDayBlurb(game: GameSearchResult): string {
  const [home, visitor] = game.title.split(" vs ");
  const { home_team_score: h, visitor_team_score: v } = game;
  if (h == null || v == null || !home || !visitor) return "";

  const suffix = game.postseason ? " in the playoffs" : "";
  if (h === v) return `${home} and ${visitor} tied ${h}${suffix}`;

  const [winner, winnerScore, loser, loserScore] =
    h > v ? [home, h, visitor, v] : [visitor, v, home, h];
  return `${winner} beat ${loser} ${winnerScore}–${loserScore}${suffix}`;
}

const GAME_TABLES: Record<GameSport, string> = {
  nba: "nba_games",
  nfl: "nfl_games",
  mlb: "mlb_games",
};

export async function getGame(sport: GameSport, id: number) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from(GAME_TABLES[sport])
    .select(
      "id,title,date,status,home_team_score,visitor_team_score,search_count",
    )
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data as GameSearchResult | null;
}
