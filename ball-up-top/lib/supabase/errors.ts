// Postgres error codes surfaced through supabase-js's `error.code`, shared
// across Server Actions that need to treat a race-induced constraint
// violation as a success rather than a user-facing error.
export const UNIQUE_VIOLATION_ERRCODE = "23505";

// Raised when a query selects a column that doesn't exist yet -- used by
// lib/queries/games.ts's hasExtendedColumns to detect a not-yet-applied
// migration without poisoning the cache on an unrelated transient error.
export const UNDEFINED_COLUMN_ERRCODE = "42703";
