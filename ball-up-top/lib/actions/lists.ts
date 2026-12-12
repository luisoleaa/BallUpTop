"use server";

import type { User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";

type ActionResult = { error: string } | { ok: true };
type CreateResult = { error: string } | { id: string };

// Postgres's unique_violation code -- raised when a concurrent request
// (double-click, two tabs) races this one to create the same row. In that
// case the row exists either way, so it's treated as success rather than
// surfacing the raw constraint-violation text.
const UNIQUE_VIOLATION_ERRCODE = "23505";

type RequireUserResult =
  | { error: string }
  | { supabase: Awaited<ReturnType<typeof createClient>>; user: User };

async function requireUser(matchId?: string): Promise<RequireUserResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    const from = matchId ? `/matches/${matchId}` : "/lists";
    redirect(`/login?reason=lists&from=${encodeURIComponent(from)}`);
  }

  const { success } = await checkRateLimit("action", user.id);
  if (!success) {
    return { error: "Too many requests. Try again in a minute." };
  }

  return { supabase, user };
}

type OwnedListResult =
  { error: string } | { list: { id: string; is_watchlist: boolean } };

// Shared ownership probe for lists.user_id, used before any list/list_items
// mutation below (RLS enforces the same check atomically at the DB layer --
// this is defense-in-depth, not the only thing stopping a non-owner). Surfaces
// a real query error distinctly from "no matching row" instead of collapsing
// both into the same generic message.
async function getOwnedList(
  supabase: Awaited<ReturnType<typeof createClient>>,
  listId: string,
  userId: string,
): Promise<OwnedListResult> {
  const { data: list, error } = await supabase
    .from("lists")
    .select("id, is_watchlist")
    .eq("id", listId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return { error: error.message };
  if (!list) return { error: "List not found." };
  return { list };
}

export async function createListAction(
  title: string,
  description: string,
): Promise<CreateResult> {
  const result = await requireUser();
  if ("error" in result) return result;
  const { supabase, user } = result;
  const trimmed = title.trim();
  if (!trimmed) return { error: "Give your list a title." };

  const { data, error } = await supabase
    .from("lists")
    .insert({
      user_id: user.id,
      title: trimmed,
      description: description.trim() || null,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  revalidatePath("/lists");
  return { id: data.id as string };
}

export async function updateListAction(
  listId: string,
  title: string,
  description: string,
): Promise<ActionResult> {
  const result = await requireUser();
  if ("error" in result) return result;
  const { supabase, user } = result;
  const trimmed = title.trim();
  if (!trimmed) return { error: "Give your list a title." };

  const owned = await getOwnedList(supabase, listId, user.id);
  if ("error" in owned) return owned;

  const { error } = await supabase
    .from("lists")
    .update({
      title: trimmed,
      description: description.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", listId)
    .eq("user_id", user.id);
  if (error) return { error: error.message };

  revalidatePath(`/lists/${listId}`);
  revalidatePath("/lists");
  return { ok: true };
}

export async function deleteListAction(listId: string): Promise<ActionResult> {
  const result = await requireUser();
  if ("error" in result) return result;
  const { supabase, user } = result;

  const owned = await getOwnedList(supabase, listId, user.id);
  if ("error" in owned) return owned;
  if (owned.list.is_watchlist)
    return { error: "Your watchlist can't be deleted." };

  const { error } = await supabase
    .from("lists")
    .delete()
    .eq("id", listId)
    .eq("user_id", user.id);
  if (error) return { error: error.message };

  revalidatePath("/lists");
  return { ok: true };
}

export async function addToListAction(
  listId: string,
  matchId: string,
): Promise<ActionResult> {
  const result = await requireUser(matchId);
  if ("error" in result) return result;
  const { supabase, user } = result;

  const owned = await getOwnedList(supabase, listId, user.id);
  if ("error" in owned) return owned;

  const { error } = await supabase
    .from("list_items")
    .insert({ list_id: listId, match_id: matchId });
  // A unique-violation here just means it's already on this list (e.g. a
  // stale "Add" click after another tab already added it).
  if (error && error.code !== UNIQUE_VIOLATION_ERRCODE) {
    return { error: error.message };
  }

  revalidatePath(`/lists/${listId}`);
  revalidatePath(`/matches/${matchId}`);
  revalidatePath("/lists");
  return { ok: true };
}

export async function removeFromListAction(
  listId: string,
  matchId: string,
): Promise<ActionResult> {
  const result = await requireUser(matchId);
  if ("error" in result) return result;
  const { supabase, user } = result;

  const owned = await getOwnedList(supabase, listId, user.id);
  if ("error" in owned) return owned;

  const { error } = await supabase
    .from("list_items")
    .delete()
    .eq("list_id", listId)
    .eq("match_id", matchId);
  if (error) return { error: error.message };

  revalidatePath(`/lists/${listId}`);
  revalidatePath(`/matches/${matchId}`);
  revalidatePath("/lists");
  return { ok: true };
}

// Adds a match to the caller's Watchlist, creating it on first use. This is
// what the "Set a reminder" CTA on upcoming matches now calls.
export async function addToWatchlistAction(
  matchId: string,
): Promise<ActionResult> {
  const result = await requireUser(matchId);
  if ("error" in result) return result;
  const { supabase, user } = result;

  let { data: watchlist } = await supabase
    .from("lists")
    .select("id")
    .eq("user_id", user.id)
    .eq("is_watchlist", true)
    .maybeSingle();

  if (!watchlist) {
    const { data: created, error: createError } = await supabase
      .from("lists")
      .insert({ user_id: user.id, title: "Watchlist", is_watchlist: true })
      .select("id")
      .single();
    if (createError) {
      // A concurrent request can also be racing to create the watchlist --
      // this one lost the race, not failed, so re-fetch the row that won.
      if (createError.code !== UNIQUE_VIOLATION_ERRCODE) {
        return { error: createError.message };
      }
      const { data: existing } = await supabase
        .from("lists")
        .select("id")
        .eq("user_id", user.id)
        .eq("is_watchlist", true)
        .maybeSingle();
      if (!existing) return { error: createError.message };
      watchlist = existing;
    } else {
      watchlist = created;
    }
  }

  const { error } = await supabase
    .from("list_items")
    .insert({ list_id: watchlist.id as string, match_id: matchId });
  // A unique-violation here just means the match is already on the
  // watchlist (e.g. a double-click on the watchlist CTA).
  if (error && error.code !== UNIQUE_VIOLATION_ERRCODE) {
    return { error: error.message };
  }

  revalidatePath(`/matches/${matchId}`);
  revalidatePath("/lists");
  return { ok: true };
}
