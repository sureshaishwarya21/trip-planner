import { z } from "zod";
import { FIELD_SCHEMAS, containsIdNumber } from "@/lib/profile/fields";

/**
 * What the chat may collect for a person's setup. Budget comfort, the visa
 * note, and citizenship are deliberately absent: they're asked only on the
 * web confirm page, never in a text thread (PM, 2026-12-21).
 */
export const CHAT_SETUP_FIELDS = [
  "display_name",
  "home_airports",
  "dietary",
  "dietary_note",
  "activities",
  "ski",
  "paying_for",
  "paying_for_names",
  "covered_by",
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
    paying_for: payingForSchema,
    paying_for_names: z.array(name).max(10),
    covered_by: name.nullable(),
  })
  .partial()
  .strict();
export type SetupDraft = z.infer<typeof SetupDraftSchema>;

/** Everything the confirm page submits. Profile fields reuse the profile rules. */
export const ConfirmSetupSchema = z
  .object({
    display_name: FIELD_SCHEMAS.display_name,
    home_airports: FIELD_SCHEMAS.home_airports.refine((a) => a.length > 0, "Add at least one home airport."),
    dietary: FIELD_SCHEMAS.dietary,
    dietary_note: FIELD_SCHEMAS.dietary_note,
    activities: FIELD_SCHEMAS.activities,
    ski: FIELD_SCHEMAS.ski,
    citizenship_country: FIELD_SCHEMAS.citizenship_country.refine((c) => c !== null, "Pick your citizenship."),
    visa_note: FIELD_SCHEMAS.visa_note,
    budget_comfort: FIELD_SCHEMAS.budget_comfort,
    paying_for: payingForSchema,
    paying_for_names: z.array(name).max(10),
    covered_by: name.nullable(),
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
export type ConfirmSetupInput = z.input<typeof ConfirmSetupSchema>;

/** The chat fields still missing from a draft, in the order the agent should ask. */
export function missingSetupFields(d: SetupDraft): ChatSetupField[] {
  const missing: ChatSetupField[] = [];
  if (!d.display_name) missing.push("display_name");
  if (!d.home_airports?.length) missing.push("home_airports");
  if (d.dietary === undefined) missing.push("dietary");
  if (d.activities === undefined) missing.push("activities");
  if (!d.paying_for) missing.push("paying_for");
  else if (d.paying_for === "self_plus" && !d.paying_for_names?.length) missing.push("paying_for_names");
  return missing;
}
