import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

export type Db = SupabaseClient<Database>;

/**
 * Who is performing a core action. `db` must be a Supabase client signed in
 * as `userId`, so row-level security applies to everything the action does.
 * Web screens pass the cookie-session client; the agent passes a client
 * opened for the message sender.
 */
export interface Actor {
  userId: string;
  db: Db;
}

export type CoreErrorCode = "not_found" | "forbidden" | "invalid" | "conflict" | "failed";

/** A failure the caller can show to a person (web or chat). */
export class CoreError extends Error {
  constructor(
    public readonly code: CoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CoreError";
  }
}

/** Maps a Postgres/PostgREST error to a CoreError. */
export function fromDbError(error: { code?: string; message: string }): CoreError {
  switch (error.code) {
    case "42501":
    case "28000":
      return new CoreError("forbidden", error.message);
    case "P0002":
    case "PGRST116":
      return new CoreError("not_found", error.message);
    case "23505":
      return new CoreError("conflict", error.message);
    case "23514":
    case "22P02":
      return new CoreError("invalid", error.message);
    default:
      return new CoreError("failed", error.message);
  }
}
