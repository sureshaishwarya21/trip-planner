import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const secretKey = process.env.SUPABASE_SECRET_KEY!;

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

/** Service-role client: bypasses RLS. Test setup only. */
export const admin: Client = createClient<Database>(url, secretKey, noSession);

/** Client with no session (the anon role). */
export function anonClient(): Client {
  return createClient<Database>(url, publishableKey, noSession);
}

export interface TestUser {
  id: string;
  email: string;
  client: Client;
}

/**
 * Creates a user with a placeholder address and returns a client signed in
 * as them, the same way iMessage users get sessions (no email is sent).
 */
export async function createUser(label: string): Promise<TestUser> {
  const email = `test-${label}-${randomUUID()}@users.invalid`;
  const created = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (created.error) throw created.error;

  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error) throw link.error;

  const client = createClient<Database>(url, publishableKey, noSession);
  const verified = await client.auth.verifyOtp({
    type: "magiclink",
    token_hash: link.data.properties.hashed_token,
  });
  if (verified.error) throw verified.error;

  return { id: created.data.user.id, email, client };
}

/** Throws with the Supabase error message when a call failed or returned nothing. */
export function ok<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null || result.data === undefined) throw new Error("No data returned");
  return result.data;
}

/** Throws with the Supabase error message when a write failed. */
export function done(result: { error: { message: string } | null }): void {
  if (result.error) throw new Error(result.error.message);
}

/** The web link only requests; this approves it as the server would for an organizer (PM decision D2). */
export async function approveJoin(groupId: string, userId: string): Promise<void> {
  done(await admin.from("group_join_requests").delete().eq("group_id", groupId).eq("user_id", userId));
  done(await admin.from("group_members").upsert({ group_id: groupId, user_id: userId, role: "member" }, { onConflict: "group_id,user_id", ignoreDuplicates: true }));
}
