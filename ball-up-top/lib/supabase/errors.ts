// Postgres error codes surfaced through supabase-js's `error.code`, shared
// across Server Actions that need to treat a race-induced constraint
// violation as a success rather than a user-facing error.
export const UNIQUE_VIOLATION_ERRCODE = "23505";
