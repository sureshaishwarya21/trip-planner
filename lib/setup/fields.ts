import { z } from "zod";
import { FIELD_SCHEMAS, containsIdNumber } from "@/lib/profile/fields";
import { AnswersSchema, type TripQuestion } from "@/lib/trip/questions";

/**
 * What the chat may collect for a person's setup: the core profile (asked
 * once, reused on every trip) and the trip's approved questions. Budget
 * comfort, the visa note, citizenship, and accessibility needs are
 * deliberately absent: they're asked only on the web confirm page, never in
 * a text thread (PM, 2026-12-21).
 */
export const CHAT_SETUP_FIELDS = [
  "display_name",
  "home_airports",
  "dietary",
  "dietary_note",
  "pace",
  "activities",
  "ski",
  "rooming",
  "paying_for",
  "paying_for_names",
  "covered_by",
  "trip_answers",
] as const;
export type ChatSetupField = (typeof CHAT_SETUP_FIELDS)[number];

const name = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine((t) => !containsIdNumber(t), "Just names, please.");

export const payingForSchema = z.enum(["self", "self_plus", "covered"]);

/** One field each, all optional: the draft fills in over several messages. */
export const SetupDraftSchema = z
  .object({
    display_name: FIELD_SCHEMAS.display_name,
    home_airports: FIELD_SCHEMAS.home_airports,
    dietary: FIELD_SCHEMAS.dietary,
    dietary_note: FIELD_SCHEMAS.dietary_note,
    activities: FIELD_SCHEMAS.activities,
    ski: FIELD_SCHEMAS.ski,
    pace: FIELD_SCHEMAS.pace,
    rooming: FIELD_SCHEMAS.rooming,
    paying_for: payingForSchema,
    paying_for_names: z.array(name).max(10),
    covered_by: name.nullable(),
    trip_answers: AnswersSchema,
  })
  .partial()
  .strict();
export type SetupDraft = z.infer<typeof SetupDraftSchema>;

/**
 * Everything the confirm page submits. Profile fields reuse the profile
 * rules. Citizenship is required only for an international trip (D3).
 */
export function confirmSetupSchema(o: { international: boolean } = { international: false }) {
  return z
    .object({
      display_name: FIELD_SCHEMAS.display_name,
      home_airports: FIELD_SCHEMAS.home_airports.refine((a) => a.length > 0, "Add at least one home airport."),
      dietary: FIELD_SCHEMAS.dietary,
      dietary_note: FIELD_SCHEMAS.dietary_note,
      activities: FIELD_SCHEMAS.activities,
      ski: FIELD_SCHEMAS.ski,
      pace: FIELD_SCHEMAS.pace.optional(),
      citizenship_country: o.international
        ? FIELD_SCHEMAS.citizenship_country.refine((c) => c !== null, "Pick your citizenship.")
        : FIELD_SCHEMAS.citizenship_country,
      visa_note: FIELD_SCHEMAS.visa_note,
      budget_comfort: FIELD_SCHEMAS.budget_comfort,
      accessibility_note: FIELD_SCHEMAS.accessibility_note.optional(),
      paying_for: payingForSchema,
      paying_for_names: z.array(name).max(10),
      covered_by: name.nullable(),
      trip_answers: AnswersSchema.default({}),
    })
    .strict()
    .refine((f) => f.paying_for !== "self_plus" || f.paying_for_names.length > 0, {
      message: "Add who else you're paying for.",
      path: ["paying_for_names"],
    })
    .transform((f) => ({
      ...f,
      paying_for_names: f.paying_for === "self_plus" ? f.paying_for_names : [],
      covered_by: f.paying_for === "covered" ? f.covered_by : null,
    }));
}
export const ConfirmSetupSchema = confirmSetupSchema();
export type ConfirmSetupInput = z.input<ReturnType<typeof confirmSetupSchema>>;

export type MissingField = Exclude<ChatSetupField, "trip_answers"> | `trip:${string}`;

/**
 * What's still missing from a draft, in the order the agent should ask: the
 * core profile first (skipping what the saved profile already has), then the
 * trip's approved questions, by key.
 */
export function missingSetupFields(
  d: SetupDraft,
  o: { questions?: Pick<TripQuestion, "key">[]; saved?: { homeAirports?: string[]; pace?: string | null; hasDietary?: boolean }; hasTrip?: boolean } = {},
): MissingField[] {
  const saved = o.saved ?? {};
  const missing: MissingField[] = [];
  if (!d.display_name) missing.push("display_name");
  if (!d.home_airports?.length && !saved.homeAirports?.length) missing.push("home_airports");
  if (d.dietary === undefined && !saved.hasDietary) missing.push("dietary");
  if (d.pace === undefined && !saved.pace) missing.push("pace");
  // Who they're paying for lives on the trip, so it's asked only once there is one.
  if (o.hasTrip === false) {
    // nothing to ask
  } else if (!d.paying_for) missing.push("paying_for");
  else if (d.paying_for === "self_plus" && !d.paying_for_names?.length) missing.push("paying_for_names");
  for (const q of o.questions ?? []) if (!d.trip_answers?.[q.key]) missing.push(`trip:${q.key}`);
  return missing;
}
