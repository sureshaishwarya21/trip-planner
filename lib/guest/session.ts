import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { type GuestContacts, openContacts, sealContacts } from "@/lib/guest/contacts";
import { type GuestDraft, parseDraft } from "@/lib/guest/draft";
import { createAdminClient } from "@/lib/supabase/admin";

export const SESSION_COOKIE = "qg_session";
export const CONTACTS_COOKIE = "qg_contacts";
const DAY_SECONDS = 24 * 3600;

export type GuestSession = { id: string; draft: GuestDraft; lastAgentMessage: string | null; replies: number };

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** The secret behind the IP hash and the contacts cookie. Missing outside production means tests and local runs. */
export function guestSecret(): string {
  const s = process.env.WAITLIST_HASH_SALT;
  if (s && s.length >= 32) return s;
  if (process.env.VERCEL_ENV === "production") throw new Error("WAITLIST_HASH_SALT missing");
  return "local-development-guest-secret-not-for-production";
}

const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: DAY_SECONDS,
});

/** The guest session this browser holds, or null. */
export async function currentGuestSession(): Promise<GuestSession | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const { data } = await createAdminClient().from("guest_sessions").select("id, draft, last_agent_message, replies").eq("token_hash", hash(token)).maybeSingle();
  if (!data) return null;
  return { id: data.id, draft: parseDraft(data.draft), lastAgentMessage: data.last_agent_message, replies: data.replies };
}

/** Starts a session for this browser, unless the IP already started its share today. */
export async function startGuestSession(ipHash: string, maxPerIp: number): Promise<GuestSession | null> {
  const token = randomBytes(32).toString("base64url");
  const { data, error } = await createAdminClient().rpc("guest_start", { p_token_hash: hash(token), p_ip_hash: ipHash, p_max: maxPerIp });
  if (error) throw error;
  if (!data) return null;
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions());
  return { id: data, draft: {}, lastAgentMessage: null, replies: 0 };
}

/** Counts a reply against the session limit; false once it's used up. */
export async function takeGuestReply(sessionId: string, max: number): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("guest_take_reply", { p_id: sessionId, p_max: max });
  if (error) throw error;
  return !!data;
}

export async function saveGuestSession(sessionId: string, draft: GuestDraft, lastAgentMessage: string): Promise<void> {
  const { error } = await createAdminClient()
    .from("guest_sessions")
    .update({ draft, last_agent_message: lastAgentMessage.slice(0, 2000), updated_at: new Date().toISOString() })
    .eq("id", sessionId);
  if (error) throw error;
}

export async function readGuestContacts(sessionId: string): Promise<GuestContacts> {
  return openContacts((await cookies()).get(CONTACTS_COOKIE)?.value, guestSecret(), sessionId) ?? { session: sessionId, people: [] };
}

export async function writeGuestContacts(c: GuestContacts): Promise<void> {
  const jar = await cookies();
  if (c.people.length === 0) jar.delete(CONTACTS_COOKIE);
  else jar.set(CONTACTS_COOKIE, sealContacts(c, guestSecret()), cookieOptions());
}

/** Ends the guest session after sign-in: deletes the row and both cookies. */
export async function endGuestSession(sessionId: string): Promise<void> {
  await createAdminClient().from("guest_sessions").delete().eq("id", sessionId);
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(CONTACTS_COOKIE);
}
