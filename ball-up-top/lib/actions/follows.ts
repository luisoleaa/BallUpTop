"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { UNIQUE_VIOLATION_ERRCODE } from "@/lib/supabase/errors";

export async function followAction(
  targetId: string,
): Promise<{ error: string } | { ok: true }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    redirect(
      `/login?reason=follow&from=${encodeURIComponent(`/users/${targetId}`)}`,
    );

  const { success } = await checkRateLimit("action", user.id);
  if (!success) return { error: "Too many requests. Try again in a minute." };

  if (user.id === targetId) return { error: "You can't follow yourself." };

  const { error } = await supabase
    .from("follows")
    .insert({ follower_id: user.id, followee_id: targetId });
  if (error) {
    // A double-tap (or a dropped-then-retried request) can race two calls
    // past the UI's own disable -- the composite PK (follower_id,
    // followee_id) rejects the second insert with a unique violation.
    // Treat that as success (idempotent), same pattern as
    // toggleReviewLikeAction in lib/actions/review-likes.ts.
    if (error.code !== UNIQUE_VIOLATION_ERRCODE) {
      return { error: "Couldn't follow this user." };
    }
  }

  revalidatePath(`/users/${targetId}`);
  revalidatePath(`/users/${user.id}`);
  return { ok: true };
}

export async function unfollowAction(
  targetId: string,
): Promise<{ error: string } | { ok: true }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    redirect(
      `/login?reason=follow&from=${encodeURIComponent(`/users/${targetId}`)}`,
    );

  const { success } = await checkRateLimit("action", user.id);
  if (!success) return { error: "Too many requests. Try again in a minute." };

  const { error } = await supabase
    .from("follows")
    .delete()
    .eq("follower_id", user.id)
    .eq("followee_id", targetId);
  if (error) return { error: "Couldn't unfollow this user." };

  revalidatePath(`/users/${targetId}`);
  revalidatePath(`/users/${user.id}`);
  return { ok: true };
}
