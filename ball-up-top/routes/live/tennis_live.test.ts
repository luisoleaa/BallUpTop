import { describe, it, expect } from "vitest";
import {
  flattenScoreboard,
  mapCompetition,
  splitTennisGameId,
  type EspnTennisCompetition,
  type EspnTennisScoreboard,
} from "./tennis_live";
import { toMatch } from "./live";

// Test fixtures always include both players, so the mapper never returns
// null here — assert that so call sites don't need `!` everywhere.
function mustMap(
  ...args: Parameters<typeof mapCompetition>
): NonNullable<ReturnType<typeof mapCompetition>> {
  const g = mapCompetition(...args);
  if (!g) throw new Error("mapCompetition unexpectedly returned null");
  return g;
}

// Trimmed ESPN tennis competition, shaped like the real scoreboard payload
// (verified against a live fetch — see tennis_live.ts's header comment).
function match(
  state: "pre" | "in" | "post",
  overrides: Partial<EspnTennisCompetition> = {},
): EspnTennisCompetition {
  return {
    id: "187758",
    date: "2026-12-09T13:10Z",
    status: {
      type: {
        state,
        shortDetail: state === "post" ? "Final" : "Set 2",
      },
    },
    round: { displayName: "Group Stage" },
    competitors: [
      {
        id: "15203",
        homeAway: "away",
        winner: state === "post" ? false : undefined,
        athlete: { displayName: "Pierluigi Basile", shortName: "P. Basile" },
        linescores:
          state === "pre"
            ? undefined
            : [
                { value: 4, winner: true },
                { value: 4, winner: true },
                { value: 1, winner: false },
                { value: 3, winner: false },
                { value: 3, winner: false },
              ],
      },
      {
        id: "15310",
        homeAway: "home",
        winner: state === "post" ? true : undefined,
        athlete: { displayName: "Moise Kouame", shortName: "M. Kouame" },
        linescores:
          state === "pre"
            ? undefined
            : [
                { value: 2, winner: false },
                { value: 2, winner: false },
                { value: 4, winner: true },
                { value: 4, winner: true },
                { value: 4, winner: true },
              ],
      },
    ],
    ...overrides,
  };
}

describe("mapCompetition", () => {
  it("maps a live match: state, clock, sets won so far, round in the league label", () => {
    const g = mustMap("atp", "Next Gen ATP Finals", match("in"));
    expect(g.id).toBe("tennis-atp-187758");
    expect(g.sport).toBe("tennis");
    expect(g.state).toBe("Live");
    expect(g.clock).toBe("Set 2");
    expect(g.away.score).toBe(2); // Basile: 2 sets won so far
    expect(g.home.score).toBe(3); // Kouame: 3 sets won so far
    expect(g.league).toBe("ATP · Next Gen ATP Finals · Group Stage");
  });

  it("has no clock and no score before the match starts", () => {
    const g = mustMap("atp", "Next Gen ATP Finals", match("pre"));
    expect(g.state).toBe("Preview");
    expect(g.clock).toBeNull();
    expect(g.away.score).toBeNull();
    expect(g.home.score).toBeNull();
  });

  it("maps a final match: total sets won by each player", () => {
    const g = mustMap("atp", "Next Gen ATP Finals", match("post"));
    expect(g.state).toBe("Final");
    expect(g.clock).toBeNull();
    expect(g.away.score).toBe(2);
    expect(g.home.score).toBe(3);
  });

  it("derives a 3-letter abbreviation from the player's surname", () => {
    const g = mustMap("atp", "Next Gen ATP Finals", match("pre"));
    expect(g.away.abbr).toBe("BAS");
    expect(g.home.abbr).toBe("KOU");
  });

  it("uses the WTA tour label and namespaces the gameId by tour", () => {
    const g = mustMap("wta", "Open BLS de Limoges", match("pre"));
    expect(g.id).toBe("tennis-wta-187758");
    expect(g.gameId).toBe("wta-187758");
    expect(g.league).toBe("WTA · Open BLS de Limoges · Group Stage");
  });

  it("omits the round from the league label when ESPN doesn't supply one", () => {
    const g = mustMap(
      "atp",
      "Next Gen ATP Finals",
      match("pre", { round: undefined }),
    );
    expect(g.league).toBe("ATP · Next Gen ATP Finals");
  });

  it("returns null when a match is missing one of its two players (e.g. a bye)", () => {
    const malformed = match("pre");
    malformed.competitors = [malformed.competitors[0]];
    expect(mapCompetition("atp", "Next Gen ATP Finals", malformed)).toBeNull();
  });
});

describe("flattenScoreboard", () => {
  function scoreboard(): EspnTennisScoreboard {
    return {
      events: [
        {
          id: "865-2026",
          name: "Next Gen ATP Finals",
          groupings: [
            {
              grouping: { slug: "mens-singles" },
              competitions: [
                match("in", { id: "187758" }),
                match("post", { id: "187759" }),
              ],
            },
            {
              grouping: { slug: "mens-doubles" },
              competitions: [match("in", { id: "187760" })],
            },
          ],
        },
      ],
    };
  }

  it("flattens singles competitions across groupings into liveGames", () => {
    const games = flattenScoreboard("atp", scoreboard());
    expect(games.map((g) => g.gameId)).toEqual(["atp-187758", "atp-187759"]);
  });

  it("skips doubles groupings entirely", () => {
    const games = flattenScoreboard("atp", scoreboard());
    expect(games.some((g) => g.gameId === "atp-187760")).toBe(false);
  });

  it("skips a malformed match without dropping the rest of the tournament", () => {
    const data = scoreboard();
    data.events[0].groupings[0].competitions[1].competitors = [
      data.events[0].groupings[0].competitions[1].competitors[0],
    ];
    const games = flattenScoreboard("atp", data);
    expect(games.map((g) => g.gameId)).toEqual(["atp-187758"]);
  });
});

describe("tennis through the shared helpers", () => {
  it("toMatch has no logoSport/logoUrl for tennis sides, so Crest falls through to the monogram tier", () => {
    const m = toMatch(mustMap("atp", "Next Gen ATP Finals", match("in")));
    expect(m.sport).toBe("tennis");
    expect(m.a.logoSport).toBeUndefined();
    expect(m.a.logoUrl).toBeUndefined();
  });
});

describe("splitTennisGameId", () => {
  it("splits a tour-qualified composite id on the first dash", () => {
    expect(splitTennisGameId("atp-187758")).toEqual({
      tour: "atp",
      competitionId: "187758",
    });
  });
});
