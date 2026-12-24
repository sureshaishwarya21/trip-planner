import { isCuratedCard, isCuratedProgram, roughBalance } from "@/lib/core/points";
import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import {
  FIELD_SCHEMAS,
  FIELD_TABLE,
  cardSchema,
  isProfileComplete,
  isProfileField,
  loyaltySchema,
} from "@/lib/profile/fields";
import { isValidTimeZone } from "@/lib/reminders/time-zone";
import type { Database } from "@/lib/supabase/database.types";

type Tables = Database["public"]["Tables"];

export interface MyProfile {
  displayName: string;
  homeAirports: string[];
  birthMonth: number | null;
  birthDay: number | null;
  birthYear: number | null;
  ski: Tables["profiles"]["Row"]["ski"];
  activities: string[];
  dietary: string[];
  dietaryNote: string | null;
  phone: string | null;
  citizenshipCountry: string | null;
  visaNote: string | null;
  budgetComfort: Tables["profile_details"]["Row"]["budget_comfort"];
  pace: Tables["profiles"]["Row"]["pace"];
  rooming: "share" | "own" | "partner" | "couch" | null;
  learningOptOut: boolean;
  accessibilityNote: string | null;
  loyalty: { id: string; program: string; balance: number }[];
  cards: { id: string; product: string }[];
  complete: boolean;
}

/** The actor's own profile, all tiers. */
export async function getMyProfile(actor: Actor): Promise<MyProfile> {
  const id = actor.userId;
  const [p, d, priv, loyalty, cards] = await Promise.all([
    actor.db.from("profiles").select("*").eq("user_id", id).single(),
    actor.db.from("profile_details").select("*").eq("user_id", id).single(),
    actor.db.from("profile_private").select("*").eq("user_id", id).single(),
    actor.db.from("loyalty_accounts").select("id, program, balance").eq("user_id", id).order("created_at"),
    actor.db.from("cards_held").select("id, product").eq("user_id", id).order("created_at"),
  ]);
  for (const r of [p, d, priv, loyalty, cards]) if (r.error) throw fromDbError(r.error);
  const profile = {
    displayName: p.data!.display_name,
    homeAirports: p.data!.home_airports,
    birthMonth: p.data!.birth_month,
    birthDay: p.data!.birth_day,
    birthYear: priv.data!.birth_year,
    ski: p.data!.ski,
    activities: p.data!.activities,
    dietary: p.data!.dietary,
    dietaryNote: p.data!.dietary_note,
    phone: d.data!.phone,
    citizenshipCountry: d.data!.citizenship_country,
    visaNote: d.data!.visa_note,
    budgetComfort: d.data!.budget_comfort,
    pace: p.data!.pace,
    rooming: (p.data!.rooming as MyProfile["rooming"]) ?? null,
    learningOptOut: p.data!.learning_opt_out,
    accessibilityNote: d.data!.accessibility_note,
    loyalty: loyalty.data!,
    cards: cards.data!,
  };
  return { ...profile, complete: isProfileComplete(profile) };
}

/**
 * Saves one field of the actor's own profile. Validates it, then writes
 * only the table for that field's visibility tier. Returns whether the
 * profile is now complete.
 */
export async function saveProfileField(actor: Actor, field: string, value: unknown): Promise<{ complete: boolean }> {
  if (!isProfileField(field)) throw new CoreError("invalid", "Unknown field.");
  const parsed = FIELD_SCHEMAS[field].safeParse(value);
  if (!parsed.success) throw new CoreError("invalid", parsed.error.issues[0]?.message ?? "Check this field.");

  const v = parsed.data;
  const row: Record<string, unknown> =
    field === "birthday"
      ? { birth_month: (v as { month: number | null }).month, birth_day: (v as { day: number | null }).day }
      : field === "dietary"
        ? { dietary: v, dietary_set: true } // An answer, even "none", so the chat doesn't ask again.
        : { [field]: v };

  // The row shape matches the field's own table; the schema above checked the value.
  const { error } = await actor.db
    .from(FIELD_TABLE[field])
    .update(row as never)
    .eq("user_id", actor.userId);
  if (error) throw fromDbError(error);
  return { complete: await isMyProfileComplete(actor) };
}

export async function addLoyalty(actor: Actor, program: string, balance: number | string): Promise<string> {
  if (!isCuratedProgram(program.trim())) throw new CoreError("invalid", "Pick a program from the list.");
  const parsed = loyaltySchema.safeParse({ program, balance: roughBalance(balance) });
  if (!parsed.success) throw new CoreError("invalid", parsed.error.issues[0]?.message ?? "Check this entry.");
  const { data, error } = await actor.db
    .from("loyalty_accounts")
    .insert({ user_id: actor.userId, ...parsed.data })
    .select("id")
    .single();
  if (error) throw fromDbError(error);
  return data.id;
}

export async function removeLoyalty(actor: Actor, id: string): Promise<void> {
  const { error } = await actor.db.from("loyalty_accounts").delete().eq("id", id).eq("user_id", actor.userId);
  if (error) throw fromDbError(error);
}

export async function setCard(actor: Actor, product: string, held: boolean): Promise<void> {
  const parsed = cardSchema.safeParse(product);
  if (!parsed.success) throw new CoreError("invalid", parsed.error.issues[0]?.message ?? "Check this card.");
  // New cards come from the curated list; one saved before the list can still be removed.
  if (held && !isCuratedCard(parsed.data)) throw new CoreError("invalid", "Pick a card from the list.");
  const { error } = held
    ? await actor.db
        .from("cards_held")
        .upsert({ user_id: actor.userId, product: parsed.data }, { onConflict: "user_id,product", ignoreDuplicates: true })
    : await actor.db.from("cards_held").delete().eq("user_id", actor.userId).eq("product", parsed.data);
  if (error) throw fromDbError(error);
}

/** True while display name, a home airport, and citizenship are all filled. */
export async function isMyProfileComplete(actor: Actor): Promise<boolean> {
  const [p, d] = await Promise.all([
    actor.db.from("profiles").select("display_name, home_airports").eq("user_id", actor.userId).single(),
    actor.db.from("profile_details").select("citizenship_country").eq("user_id", actor.userId).single(),
  ]);
  if (p.error) throw fromDbError(p.error);
  if (d.error) throw fromDbError(d.error);
  return isProfileComplete({
    displayName: p.data.display_name,
    homeAirports: p.data.home_airports,
    citizenshipCountry: d.data.citizenship_country,
  });
}

/** The actor's time zone for text quiet hours; null means "use my area code". */
export async function getMyTimeZone(actor: Actor): Promise<string | null> {
  const { data, error } = await actor.db.from("profiles").select("time_zone").eq("user_id", actor.userId).maybeSingle();
  if (error) throw fromDbError(error);
  return data?.time_zone ?? null;
}

export async function setMyTimeZone(actor: Actor, tz: string | null): Promise<void> {
  if (tz !== null && !isValidTimeZone(tz)) throw new CoreError("invalid", "Pick a time zone from the list.");
  const { error } = await actor.db.from("profiles").update({ time_zone: tz }).eq("user_id", actor.userId);
  if (error) throw fromDbError(error);
}
