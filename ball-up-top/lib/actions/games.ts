"use server";

// Bumps a game's search_count via an RPC (there's no direct UPDATE policy
// on the games tables).
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { GameSport } from "@/lib/queries/games";

const VALID_SPORTS: GameSport[] = ["nba", "nfl", "mlb"];

export async function incrementGameView(sport: GameSport, id: number) {
  if (!VALID_SPORTS.includes(sport)) return;

  const { success } = await checkRateLimit("live-api", await getClientIp());
  if (!success) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc("increment_game_search_count", {
    p_sport: sport,
    p_id: id,
  });
  // A view-count bump failing should never surface to the user (the page
  // already rendered), but swallowing it entirely hides real problems like
  // the RPC being renamed or dropped -- log it so it shows up server-side.
  if (error) {
    console.error("increment_game_search_count failed:", error.message);
  }
}
