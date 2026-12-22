import "server-only";
import { createHmac } from "node:crypto";
import { CONSENT_TEXT, CONSENT_VERSION } from "@/lib/waitlist/consent";
import { usMobileE164 } from "@/lib/waitlist/phone";
import { createAdminClient } from "@/lib/supabase/admin";

/** What the signup form gets back. Never says whether a number was already saved. */
export type SignupResult = { ok: true } | { ok: false; error: "invalid_phone" | "consent" | "rate_limited" | "server" };

/** A person can't reach the signup in under this, so anything faster is a script. */
export const MIN_ELAPSED_MS = 3000;
export const MAX_ATTEMPTS_PER_HOUR = 5;

type Admin = ReturnType<typeof createAdminClient>;

export function hashIp(ip: string, salt: string): string {
  return createHmac("sha256", salt).update(ip).digest("hex");
}

/** The caller's IP as Vercel reports it: the first x-forwarded-for entry. */
export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || "unknown";
}

/**
 * One signup attempt. Bots (the hidden field filled, or sent too soon after
 * the thread opened) get a normal success and nothing is stored. The number
 * is never logged.
 */
export async function signUp(
  input: { phone: unknown; consent: unknown; website: unknown; elapsedMs: unknown; ip: string },
  env: { salt: string | undefined },
  db: Admin = createAdminClient(),
): Promise<SignupResult> {
  if (typeof input.website === "string" && input.website.trim() !== "") return { ok: true };
  if (typeof input.elapsedMs !== "number" || !Number.isFinite(input.elapsedMs) || input.elapsedMs < MIN_ELAPSED_MS) return { ok: true };
  if (!env.salt) return { ok: false, error: "server" };

  const rate = await db.rpc("waitlist_check_rate", { p_ip_hash: hashIp(input.ip, env.salt), p_max: MAX_ATTEMPTS_PER_HOUR });
  if (rate.error) return { ok: false, error: "server" };
  if (rate.data !== true) return { ok: false, error: "rate_limited" };

  if (input.consent !== true) return { ok: false, error: "consent" };
  const phone = usMobileE164(typeof input.phone === "string" ? input.phone : "");
  if (!phone) return { ok: false, error: "invalid_phone" };

  const { error } = await db.rpc("waitlist_add", { p_phone: phone, p_consent_text: CONSENT_TEXT, p_consent_version: CONSENT_VERSION });
  return error ? { ok: false, error: "server" } : { ok: true };
}
