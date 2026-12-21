import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  LINK_TOKEN_TTL_MINUTES,
  hashLinkToken,
  isValidDestination,
  isWellFormedLinkToken,
  newLinkToken,
} from "@/lib/auth/tokens";

/** Creates a single-use sign-in link token for a person. Returns the raw token, which is never stored. */
export async function issueLinkToken(userId: string, destination: string): Promise<string> {
  if (!isValidDestination(destination)) throw new Error("Invalid link destination");
  const raw = newLinkToken();
  const expiresAt = new Date(Date.now() + LINK_TOKEN_TTL_MINUTES * 60_000).toISOString();
  const { error } = await createAdminClient()
    .from("link_tokens")
    .insert({ token_hash: hashLinkToken(raw), user_id: userId, destination, expires_at: expiresAt });
  if (error) throw new Error(error.message);
  return raw;
}

/** For the "Continue as" page: the first name behind a live token, without using it up. */
export async function peekLinkToken(raw: string): Promise<{ displayName: string } | null> {
  if (!isWellFormedLinkToken(raw)) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("link_tokens")
    .select("user_id")
    .eq("token_hash", hashLinkToken(raw))
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (!data) return null;
  const { data: profile } = await admin
    .from("profiles")
    .select("display_name")
    .eq("user_id", data.user_id)
    .maybeSingle();
  // Never fall back to the account email: iMessage users have placeholder addresses.
  return { displayName: profile?.display_name.trim().split(/\s+/)[0] || "you" };
}

/**
 * Uses up a token. The update only matches an unused, unexpired row, so two
 * taps at once can't both succeed.
 */
export async function consumeLinkToken(raw: string): Promise<{ userId: string; destination: string } | null> {
  if (!isWellFormedLinkToken(raw)) return null;
  const now = new Date().toISOString();
  const { data } = await createAdminClient()
    .from("link_tokens")
    .update({ used_at: now })
    .eq("token_hash", hashLinkToken(raw))
    .is("used_at", null)
    .gt("expires_at", now)
    .select("user_id, destination")
    .maybeSingle();
  return data ? { userId: data.user_id, destination: data.destination } : null;
}
