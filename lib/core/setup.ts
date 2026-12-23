import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import { getRole } from "@/lib/core/groups";
import { saveProfileField } from "@/lib/core/profiles";
import { getActiveTrip } from "@/lib/core/trips";
import { notePreferencesTold, roomingFromAnswer } from "@/lib/core/preferences";
import type { Remembered } from "@/lib/profile/preferences";
import { roomingLabel } from "@/lib/profile/options";
import { getApprovedQuestions } from "@/lib/core/questions";
import { ACTIVITIES, DIETARY } from "@/lib/profile/options";
import { type ConfirmSetupInput, type MissingField, type SetupDraft, SetupDraftSchema, confirmSetupSchema, missingSetupFields } from "@/lib/setup/fields";
import { AnswersSchema, matchOptions, normalizeAnswers } from "@/lib/trip/questions";

/** Known dietary needs in their list spelling, so "vegetarian" from a chat ticks the "Vegetarian" box. Others stay as typed. */
function canonical(options: readonly string[], list: string[]): string[] {
  return [...new Set(list.map((d) => matchOptions(options, [d])[0] ?? d.trim()))].filter(Boolean);
}

async function requireMember(actor: Actor, groupId: string) {
  const role = await getRole(actor, groupId);
  if (!role) throw new CoreError("forbidden", "You're not in this group.");
  return role;
}

/**
 * What the person has already told us for this group's setup, read from
 * where it's saved: the profile, their trip membership, and their trip
 * answers. Unanswered fields are left out, so missingSetupFields can tell
 * what to ask next. (Text-first setup, PM design boards, Dec 22.)
 */
export async function getSetupState(actor: Actor, groupId: string): Promise<SetupDraft> {
  await requireMember(actor, groupId);
  const [{ data: p, error }, trip] = await Promise.all([
    actor.db
      .from("profiles")
      .select("display_name, home_airports, dietary, dietary_note, dietary_set, pace, activities, ski, rooming")
      .eq("user_id", actor.userId)
      .single(),
    getActiveTrip(actor, groupId),
  ]);
  if (error) throw fromDbError(error);
  const state: SetupDraft = {};
  if (p.display_name.trim()) state.display_name = p.display_name;
  if (p.home_airports.length) state.home_airports = p.home_airports;
  if (p.dietary_set) state.dietary = p.dietary;
  if (p.dietary_note) state.dietary_note = p.dietary_note;
  if (p.pace) state.pace = p.pace;
  if (p.activities.length) state.activities = p.activities;
  if (p.ski) state.ski = p.ski;
  if (p.rooming) state.rooming = p.rooming as SetupDraft["rooming"];
  if (trip) {
    const m = await myTripRow(actor, trip.id);
    if (m?.paying_for) {
      state.paying_for = m.paying_for;
      state.paying_for_names = m.paying_for_names;
      state.covered_by = m.covered_by;
    }
    const a = await actor.db.from("trip_answers").select("answers").eq("trip_id", trip.id).eq("user_id", actor.userId).maybeSingle();
    if (a.error) throw fromDbError(a.error);
    const parsed = AnswersSchema.safeParse(a.data?.answers ?? {});
    if (parsed.success && Object.keys(parsed.data).length) state.trip_answers = parsed.data;
  }
  return state;
}

async function myTripRow(actor: Actor, tripId: string) {
  const { data, error } = await actor.db
    .from("trip_members")
    .select("paying_for, paying_for_names, covered_by, setup_done_at")
    .eq("trip_id", tripId)
    .eq("user_id", actor.userId)
    .maybeSingle();
  if (error) throw fromDbError(error);
  return data;
}

export interface SaveResult {
  state: SetupDraft;
  missing: MissingField[];
  /** True only on the save that finished their setup for this trip. */
  justFinished: boolean;
  displayName: string;
}

/**
 * Saves answers from the chat as they're given. Only chat-safe fields are
 * accepted; anything else (budget, visa, citizenship, accessibility) is
 * refused, so the model can't route those into a text thread's storage.
 */
export async function saveSetupAnswers(actor: Actor, groupId: string, answers: unknown): Promise<SaveResult> {
  const parsed = SetupDraftSchema.safeParse(answers);
  if (!parsed.success) throw new CoreError("invalid", parsed.error.issues[0]?.message ?? "Check that answer.");
  await requireMember(actor, groupId);
  const incoming = { ...parsed.data };
  if (incoming.dietary) incoming.dietary = canonical(DIETARY, incoming.dietary);
  if (incoming.activities) incoming.activities = canonical(ACTIVITIES, incoming.activities);
  // A rooming answer to the trip question is also their usual, so the profile and the trip change together.
  const roomingAnswer = roomingFromAnswer(incoming.trip_answers?.rooming);
  if (incoming.rooming === undefined && roomingAnswer) incoming.rooming = roomingAnswer;

  for (const field of ["display_name", "home_airports", "dietary", "dietary_note", "pace", "activities", "ski", "rooming"] as const) {
    if (incoming[field] !== undefined) await saveProfileField(actor, field, incoming[field]);
  }
  if (incoming.dietary !== undefined) {
    const { error } = await actor.db.from("profiles").update({ dietary_set: true }).eq("user_id", actor.userId);
    if (error) throw fromDbError(error);
  }

  const trip = await getActiveTrip(actor, groupId);
  const questions = trip ? await getApprovedQuestions(actor, trip) : [];
  if (trip) {
    const current = await myTripRow(actor, trip.id);
    if (incoming.paying_for !== undefined || incoming.paying_for_names !== undefined || incoming.covered_by !== undefined) {
      const payingFor = incoming.paying_for ?? current?.paying_for ?? "self";
      const { error } = await actor.db.from("trip_members").upsert(
        {
          trip_id: trip.id,
          user_id: actor.userId,
          paying_for: payingFor,
          paying_for_names: payingFor === "self_plus" ? (incoming.paying_for_names ?? current?.paying_for_names ?? []) : [],
          covered_by: payingFor === "covered" ? (incoming.covered_by ?? current?.covered_by ?? null) : null,
        },
        { onConflict: "trip_id,user_id" },
      );
      if (error) throw fromDbError(error);
    }
    // Their usual rooming, said without the trip question, still answers it when an option matches exactly.
    const roomingQ = questions.find((q) => q.key === "rooming");
    if (incoming.rooming && roomingQ && !incoming.trip_answers?.rooming) {
      const label = roomingLabel(incoming.rooming)!.toLowerCase();
      const match = roomingQ.options.find((o) => o.trim().toLowerCase() === label);
      if (match) incoming.trip_answers = { ...incoming.trip_answers, rooming: { choices: [match] } };
    }
    if (incoming.trip_answers) {
      const a = await actor.db.from("trip_answers").select("answers").eq("trip_id", trip.id).eq("user_id", actor.userId).maybeSingle();
      if (a.error) throw fromDbError(a.error);
      const prior = AnswersSchema.safeParse(a.data?.answers ?? {});
      // Answers merge per question, so a later message adds to the earlier ones.
      const merged = { ...(prior.success ? prior.data : {}), ...normalizeAnswers(questions, incoming.trip_answers) };
      const saved = await actor.db.from("trip_answers").upsert({ trip_id: trip.id, user_id: actor.userId, answers: merged }, { onConflict: "trip_id,user_id" });
      if (saved.error) throw fromDbError(saved.error);
    }
    await notePreferencesTold(actor, trip.id, toldPrefs(incoming));
  }

  const state = await getSetupState(actor, groupId);
  const missing = missingSetupFields(state, { questions, hasTrip: !!trip });
  const justFinished = trip && missing.length === 0 ? await markSetupDone(actor, trip.id) : false;
  return { state, missing, justFinished, displayName: state.display_name ?? "" };
}

function toldPrefs(d: { home_airports?: unknown; dietary?: unknown; activities?: unknown; rooming?: unknown }): Remembered[] {
  return (["home_airports", "dietary", "activities", "rooming"] as const).filter((k) => d[k] !== undefined && d[k] !== null);
}

/** Stamps the trip membership the first time setup is done. True if this call stamped it. */
async function markSetupDone(actor: Actor, tripId: string): Promise<boolean> {
  const { data, error } = await actor.db
    .from("trip_members")
    .update({ setup_done_at: new Date().toISOString() })
    .eq("trip_id", tripId)
    .eq("user_id", actor.userId)
    .is("setup_done_at", null)
    .select("user_id");
  if (error) throw fromDbError(error);
  return data.length > 0;
}

/**
 * The optional web profile's submit: writes the profile, the private
 * details, and the person's trip membership in one go. Answers given by text
 * are already saved; this lets people change them and add private details.
 */
export async function confirmSetup(
  actor: Actor,
  groupId: string,
  input: ConfirmSetupInput,
): Promise<{ displayName: string; savedPayingFor: boolean; justFinished: boolean }> {
  await requireMember(actor, groupId);
  const trip = await getActiveTrip(actor, groupId);
  const parsed = confirmSetupSchema({ international: !!trip?.international }).safeParse(input);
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
    "pace",
    "accessibility_note",
  ] as const) {
    // Fields the form left out keep their saved value.
    if (input[field] === undefined) continue;
    // saveProfileField validates again, so it gets the raw value, not the cleaned one.
    await saveProfileField(actor, field, input[field]);
  }

  const dset = await actor.db.from("profiles").update({ dietary_set: true }).eq("user_id", actor.userId);
  if (dset.error) throw fromDbError(dset.error);

  // Confirming here is what lets this group's organizers see the private fields (QA finding C1).
  const share = await actor.db
    .from("private_shares")
    .upsert({ user_id: actor.userId, group_id: groupId }, { onConflict: "user_id,group_id", ignoreDuplicates: true });
  if (share.error) throw fromDbError(share.error);

  if (trip) {
    const questions = await getApprovedQuestions(actor, trip);
    const answers = normalizeAnswers(questions, f.trip_answers);
    const saved = await actor.db.from("trip_answers").upsert({ trip_id: trip.id, user_id: actor.userId, answers }, { onConflict: "trip_id,user_id" });
    if (saved.error) throw fromDbError(saved.error);
    const rooming = roomingFromAnswer(answers.rooming);
    if (rooming) await saveProfileField(actor, "rooming", rooming);
    await notePreferencesTold(actor, trip.id, toldPrefs({ home_airports: input.home_airports, dietary: input.dietary, activities: input.activities, rooming }));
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
  const justFinished = trip ? await markSetupDone(actor, trip.id) : false;

  // Drafts from before text-first setup.
  const { error } = await actor.db.from("profile_drafts").delete().eq("user_id", actor.userId).eq("group_id", groupId);
  if (error) throw fromDbError(error);
  return { displayName: f.display_name, savedPayingFor: !!trip, justFinished };
}
