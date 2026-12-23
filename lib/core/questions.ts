import { bumpSignal, signalText } from "@/lib/learning/signals";
import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import { getRole } from "@/lib/core/groups";
import { getTrip, type Trip } from "@/lib/core/trips";
import { formatDateRange } from "@/lib/dates";
import {
  AnswersSchema,
  QuestionSetSchema,
  type TripAnswers,
  type TripQuestion,
  type TripQuestionInput,
  draftFromTemplates,
  mergeTailored,
  normalizeAnswers,
  TEMPLATES,
} from "@/lib/trip/questions";

/** Tailors templates with the model; returns null to keep the templates. Injected so tests never call a vendor. */
export type Tailor = (trip: Trip, base: TripQuestion[]) => Promise<unknown[] | null>;

export type QuestionsStatus = "none" | "draft" | "approved";

export const shapeOf = (t: Trip) => ({ hasLodging: t.has_lodging, needsFlights: t.needs_flights, international: t.international });

async function requireOrganizer(actor: Actor, trip: Trip) {
  if ((await getRole(actor, trip.group_id)) !== "organizer") throw new CoreError("forbidden", "Only the trip's organizers can change its questions.");
}

/** The trip's questions in order. Members see them only once approved (RLS). */
export async function getTripQuestions(actor: Actor, tripId: string): Promise<TripQuestion[]> {
  const { data, error } = await actor.db.from("trip_questions").select("key, prompt, kind, options, allow_other").eq("trip_id", tripId).order("position");
  if (error) throw fromDbError(error);
  return data.map((q) => ({ key: q.key, prompt: q.prompt, kind: q.kind as TripQuestion["kind"], options: q.options, allow_other: q.allow_other }));
}

/** Only approved questions, for asking people. Organizers see drafts too, but nobody is asked a draft. */
export async function getApprovedQuestions(actor: Actor, trip: Trip): Promise<TripQuestion[]> {
  return trip.questions_status === "approved" ? getTripQuestions(actor, trip.id) : [];
}

async function writeSet(actor: Actor, tripId: string, set: TripQuestion[]) {
  const del = await actor.db.from("trip_questions").delete().eq("trip_id", tripId);
  if (del.error) throw fromDbError(del.error);
  const { error } = await actor.db.from("trip_questions").insert(set.map((q, position) => ({ trip_id: tripId, position, ...q })));
  if (error) throw fromDbError(error);
}

async function setStatus(actor: Actor, tripId: string, status: QuestionsStatus) {
  const { error } = await actor.db.from("trips").update({ questions_status: status }).eq("id", tripId);
  if (error) throw fromDbError(error);
}

/**
 * Organizers: drafts 4 to 8 questions from the templates for the trip's
 * shape, tailored by the model when it's available. The draft is hidden from
 * members until an organizer approves it.
 */
export async function draftTripQuestions(actor: Actor, tripId: string, tailor?: Tailor): Promise<TripQuestion[]> {
  const trip = await getTrip(actor, tripId);
  await requireOrganizer(actor, trip);
  const base = draftFromTemplates(shapeOf(trip));
  const tailored = tailor ? await tailor(trip, base).catch(() => null) : null;
  const set = QuestionSetSchema.parse(tailored ? mergeTailored(base, tailored) : base);
  await writeSet(actor, tripId, set);
  await setStatus(actor, tripId, "draft");
  return set;
}

/** Organizers: replaces the set with an edited one. Editing an approved set keeps it approved. */
export async function saveTripQuestions(actor: Actor, tripId: string, questions: TripQuestionInput[]): Promise<TripQuestion[]> {
  const trip = await getTrip(actor, tripId);
  await requireOrganizer(actor, trip);
  const parsed = QuestionSetSchema.safeParse(questions);
  if (!parsed.success) throw new CoreError("invalid", parsed.error.issues[0]?.message ?? "Check the questions.");
  const before = await getTripQuestions(actor, tripId);
  await writeSet(actor, tripId, parsed.data);
  if (trip.questions_status === "none") await setStatus(actor, tripId, "draft");
  // Learning: which drafted template questions organizers take out (keys only).
  const kept = new Set(parsed.data.map((q) => q.key));
  for (const q of before) if (!kept.has(q.key) && q.key in TEMPLATES) await bumpSignal(actor, tripId, signalText("question_removed", q.key));
  return parsed.data;
}

/** Organizers: approves the set; from now on friends are asked these. */
export async function approveTripQuestions(actor: Actor, tripId: string): Promise<void> {
  const trip = await getTrip(actor, tripId);
  await requireOrganizer(actor, trip);
  const set = await getTripQuestions(actor, tripId);
  if (!QuestionSetSchema.safeParse(set).success) throw new CoreError("invalid", "Draft the questions first.");
  await setStatus(actor, tripId, "approved");
}

/** The actor's own answers for a trip. */
export async function getMyTripAnswers(actor: Actor, tripId: string): Promise<TripAnswers> {
  const { data, error } = await actor.db.from("trip_answers").select("answers").eq("trip_id", tripId).eq("user_id", actor.userId).maybeSingle();
  if (error) throw fromDbError(error);
  const parsed = AnswersSchema.safeParse(data?.answers ?? {});
  return parsed.success ? parsed.data : {};
}

/** Saves the actor's own answers, checked against the approved questions. */
export async function saveMyTripAnswers(actor: Actor, trip: Trip, answers: unknown): Promise<TripAnswers> {
  const parsed = AnswersSchema.safeParse(answers);
  if (!parsed.success) throw new CoreError("invalid", parsed.error.issues[0]?.message ?? "Check those answers.");
  const clean = normalizeAnswers(await getApprovedQuestions(actor, trip), parsed.data);
  const { error } = await actor.db.from("trip_answers").upsert({ trip_id: trip.id, user_id: actor.userId, answers: clean }, { onConflict: "trip_id,user_id" });
  if (error) throw fromDbError(error);
  return clean;
}

/** For the tailoring prompt: the trip as the model sees it. No people, no money. */
export function tripForTailoring(t: Trip) {
  return {
    name: t.name,
    destination: t.destination,
    dates: t.start_date && t.end_date ? formatDateRange(t.start_date, t.end_date) : null,
    shape: shapeOf(t),
  };
}
