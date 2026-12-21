import "server-only";
import { placeholderEmailFor } from "@/lib/auth/email";
import { startSessionFor } from "@/lib/auth/session";
import type { Actor } from "@/lib/core/actor";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAnonClient } from "@/lib/supabase/server";

/**
 * The account behind an iMessage number, created the first time the number
 * texts. The account gets a placeholder address that is never shown or mailed.
 */
export async function userIdForPhone(phone: string): Promise<{ userId: string; created: boolean }> {
  const admin = createAdminClient();
  const { data: found, error } = await admin
    .from("channel_identities")
    .select("user_id")
    .eq("channel", "imessage")
    .eq("external_id", phone)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (found) return { userId: found.user_id, created: false };

  const email = placeholderEmailFor("im", phone);
  const made = await admin.auth.admin.createUser({ email, email_confirm: true });
  const userId = made.data.user?.id;
  if (!userId) throw new Error(made.error?.message ?? "Couldn't create the account");
  const { error: idError } = await admin.from("channel_identities").insert({ channel: "imessage", external_id: phone, user_id: userId });
  if (idError) {
    // Don't leave an account without its number; the next text tries again cleanly.
    await admin.auth.admin.deleteUser(userId);
    throw new Error(idError.message);
  }
  return { userId, created: true };
}

/** A database client signed in as the person, so row-level security applies to everything the agent does. */
export async function actorFor(userId: string): Promise<Actor> {
  const db = createAnonClient();
  await startSessionFor(userId, db);
  return { userId, db };
}
