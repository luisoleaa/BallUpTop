"use server";

import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";

// Postgres unique-violation code, raised by the reports_reporter_id_rating_id_key
// constraint (supabase/migrations/20261213000001_unique_reporter_rating_on_reports.sql)
// when the same user reports the same review twice.
const UNIQUE_VIOLATION_ERRCODE = "23505";

export async function reportReviewAction(
  ratingId: string,
): Promise<{ ok: true } | { error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Sign in to report a review." };

  const { success } = await checkRateLimit("action", user.id);
  if (!success) return { error: "Too many requests. Try again in a minute." };

  const { error } = await supabase
    .from("reports")
    .insert({ reporter_id: user.id, rating_id: ratingId });
  if (error) {
    if (error.code === UNIQUE_VIOLATION_ERRCODE) {
      return { error: "You've already reported this review." };
    }
    return { error: error.message };
  }
  return { ok: true };
}
