import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import { getRole } from "@/lib/core/groups";
import { saveProfileField } from "@/lib/core/profiles";
import { getActiveTrip } from "@/lib/core/trips";
import { type ConfirmSetupInput, ConfirmSetupSchema, type SetupDraft, SetupDraftSchema } from "@/lib/setup/fields";

async function requireMember(actor: Actor, groupId: string) {
  const role = await getRole(actor, groupId);
  if (!role) throw new CoreError("forbidden", "You're not in this group.");
  return role;
}

/** The actor's own setup draft for a group, or an empty one. */
export async function getSetupDraft(actor: Actor, groupId: string): Promise<SetupDraft> {
  await requireMember(actor, groupId);
  const { data, error } = await actor.db
    .from("profile_drafts")
    .select("fields, expires_at")
    .eq("user_id", actor.userId)
    .eq("group_id", groupId)
    .maybeSingle();
  if (error) throw fromDbError(error);
  if (!data || new Date(data.expires_at) < new Date()) return {};
  const parsed = SetupDraftSchema.safeParse(data.fields);
  return parsed.success ? parsed.data : {};
}

/**
 * Merges answers from the chat into the draft. Only chat-safe fields are
 * accepted; anything else (budget, visa, citizenship) is refused, so the
 * model can't route those into a text thread's storage.
 */
export async function saveSetupAnswers(actor: Actor, groupId: string, answers: unknown): Promise<SetupDraft> {
  const parsed = SetupDraftSchema.safeParse(answers);
  if (!parsed.success) throw new CoreError("invalid", parsed.error.issues[0]?.message ?? "Check that answer.");
  const current = await getSetupDraft(actor, groupId);
  const merged: SetupDraft = { ...current, ...parsed.data };
  const { error } = await actor.db.from("profile_drafts").upsert(
    {
      user_id: actor.userId,
      group_id: groupId,
      fields: merged,
      expires_at: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
    },
    { onConflict: "user_id,group_id" },
  );
  if (error) throw fromDbError(error);
  return merged;
}

/**
 * The confirm page's submit: writes the profile and the person's trip
 * membership, then deletes the draft. Nothing reaches the profile before this.
 */
export async function confirmSetup(
  actor: Actor,
  groupId: string,
  input: ConfirmSetupInput,
): Promise<{ displayName: string; savedPayingFor: boolean }> {
  await requireMember(actor, groupId);
  const parsed = ConfirmSetupSchema.safeParse(input);
  if (!parsed.success) throw new CoreError("invalid", parsed.error.issues[0]?.message ?? "Check the form.");
  const f = parsed.data;

  for (const field of [
    "display_name",
    "home_airports",
    "dietary",
    "dietary_note",
    "activities",
    "ski",
    "citizenship_country",
    "visa_note",
    "budget_comfort",
  ] as const) {
    // saveProfileField validates again, so it gets the raw value, not the cleaned one.
    await saveProfileField(actor, field, input[field]);
  }

  // Confirming here is what lets this group's organizers see the private fields (QA finding C1).
  const share = await actor.db
    .from("private_shares")
    .upsert({ user_id: actor.userId, group_id: groupId }, { onConflict: "user_id,group_id", ignoreDuplicates: true });
  if (share.error) throw fromDbError(share.error);

  const trip = await getActiveTrip(actor, groupId);
  if (trip) {
    const { error } = await actor.db.from("trip_members").upsert(
      {
        trip_id: trip.id,
        user_id: actor.userId,
        paying_for: f.paying_for,
        paying_for_names: f.paying_for_names,
        covered_by: f.covered_by,
      },
      { onConflict: "trip_id,user_id" },
    );
    if (error) throw fromDbError(error);
  }

  const { error } = await actor.db.from("profile_drafts").delete().eq("user_id", actor.userId).eq("group_id", groupId);
  if (error) throw fromDbError(error);
  return { displayName: f.display_name, savedPayingFor: !!trip };
}
