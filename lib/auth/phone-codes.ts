import "server-only";
import { randomInt } from "node:crypto";
import { hashLinkToken } from "@/lib/auth/tokens";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * "Continue on your phone": a single-use code the web page puts in a
 * prefilled text, so the phone conversation starts signed in to the same
 * account. Approved safeguard (PM, Dec 22): 10 minutes, works once, and it
 * links only a phone with no account or the phone already on that account;
 * any other phone is told the code belongs to someone else.
 */
export const PHONE_CODE_TTL_MINUTES = 10;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const PHONE_CODE = /\bPH-([A-HJ-KM-NP-Z2-9]{8})\b/i;

export function newPhoneCode(): string {
  let s = "";
  for (let i = 0; i < 8; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `PH-${s}`;
}

export function findPhoneCode(text: string): string | null {
  const m = text.match(PHONE_CODE);
  return m ? `PH-${m[1].toUpperCase()}` : null;
}

export async function issuePhoneCode(userId: string, groupId: string | null): Promise<string> {
  const code = newPhoneCode();
  const { error } = await createAdminClient()
    .from("phone_link_codes")
    .insert({ code_hash: hashLinkToken(code), user_id: userId, group_id: groupId, expires_at: new Date(Date.now() + PHONE_CODE_TTL_MINUTES * 60_000).toISOString() });
  if (error) throw new Error(error.message);
  return code;
}

export type RedeemResult =
  | { status: "linked" | "already"; userId: string; groupId: string | null }
  | { status: "someone_else" | "other_phone" | "invalid" };

/** Links the texting phone to the code's account, under the rules above. A refused code stays unused. */
export async function redeemPhoneCode(code: string, phone: string): Promise<RedeemResult> {
  const admin = createAdminClient();
  const { data: row } = await admin
    .from("phone_link_codes")
    .select("code_hash, user_id, group_id")
    .eq("code_hash", hashLinkToken(code))
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (!row) return { status: "invalid" };

  const { data: byPhone } = await admin.from("channel_identities").select("user_id").eq("channel", "imessage").eq("external_id", phone).maybeSingle();
  if (byPhone && byPhone.user_id !== row.user_id) return { status: "someone_else" };
  if (!byPhone) {
    const { data: byUser } = await admin.from("channel_identities").select("external_id").eq("channel", "imessage").eq("user_id", row.user_id).maybeSingle();
    if (byUser) return { status: "other_phone" };
  }

  // Use it up first, so two texts racing with the same code can't both link.
  const { data: used } = await admin
    .from("phone_link_codes")
    .update({ used_at: new Date().toISOString() })
    .eq("code_hash", row.code_hash)
    .is("used_at", null)
    .select("code_hash");
  if (!used?.length) return { status: "invalid" };
  if (byPhone) return { status: "already", userId: row.user_id, groupId: row.group_id };

  const { error } = await admin.from("channel_identities").insert({ channel: "imessage", external_id: phone, user_id: row.user_id });
  if (error) return { status: "someone_else" };
  return { status: "linked", userId: row.user_id, groupId: row.group_id };
}
