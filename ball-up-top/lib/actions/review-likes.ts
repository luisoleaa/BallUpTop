"use server";

import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { UNIQUE_VIOLATION_ERRCODE } from "@/lib/supabase/errors";

export async function toggleReviewLikeAction(
  ratingId: string,
): Promise<{ liked: boolean } | { error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Sign in to like a review." };

  const { success } = await checkRateLimit("action", user.id);
  if (!success) return { error: "Too many requests. Try again in a minute." };

  const { data: existing, error: lookupError } = await supabase
    .from("review_likes")
    .select("user_id")
    .eq("user_id", user.id)
    .eq("rating_id", ratingId)
    .maybeSingle();
  if (lookupError) return { error: lookupError.message };

  if (existing) {
    const { error } = await supabase
      .from("review_likes")
      .delete()
      .eq("user_id", user.id)
      .eq("rating_id", ratingId);
    if (error) return { error: error.message };
    return { liked: false };
  }

  const { error } = await supabase
    .from("review_likes")
    .insert({ user_id: user.id, rating_id: ratingId });
  if (error) {
    // A double-tap can race two calls past the "existing" check above --
    // the composite PK (user_id, rating_id) rejects the second insert with
    // a unique violation. Treat that as "already liked" (idempotent)
    // instead of surfacing the raw constraint error as a confusing toast.
    if (error.code === UNIQUE_VIOLATION_ERRCODE) return { liked: true };
    return { error: error.message };
  }
  return { liked: true };
}
