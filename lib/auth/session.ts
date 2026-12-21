import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import type { Actor } from "@/lib/core/actor";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Db } from "@/lib/core/actor";

/**
 * Signs `client` in as `userId` without sending anything: the admin API
 * mints a one-time sign-in and the client completes it at once. Used for
 * link tokens and Telegram users. The person's email is never shown or
 * mailed here.
 */
export async function startSessionFor(userId: string, client: Db): Promise<void> {
  const admin = createAdminClient();
  const { data: found, error } = await admin.auth.admin.getUserById(userId);
  if (error || !found.user?.email) throw new Error("Account not found");
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email: found.user.email });
  if (link.error) throw new Error(link.error.message);
  const verified = await client.auth.verifyOtp({
    type: "magiclink",
    token_hash: link.data.properties.hashed_token,
  });
  if (verified.error) throw new Error(verified.error.message);
}

/** The signed-in person for this request, or null. Checks the token's signature. */
export const getActor = cache(async (): Promise<Actor | null> => {
  // Session checks read the clock (token expiry); mark this render as per-request first.
  await connection();
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  return userId ? { userId, db } : null;
});
