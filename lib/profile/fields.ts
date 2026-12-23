import { z } from "zod";
import { CARDS, COUNTRY_CODES, LOYALTY_PROGRAMS } from "@/lib/profile/options";

/**
 * Free text must not carry ID, passport, loyalty account, or card numbers
 * (rule 1). Long digit runs and passport-style codes are refused.
 */
export function containsIdNumber(text: string): boolean {
  const compact = text.replace(/[\s-]/g, "");
  return /\d{8,}/.test(compact) || /\b[A-Za-z]{1,2}\d{6,9}\b/.test(text);
}

const ID_MESSAGE = "Leave out passport, ID, card, and account numbers.";
const freeText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters.`)
    .refine((t) => !containsIdNumber(t), ID_MESSAGE)
    .transform((t) => (t.length ? t : null));

const tags = (allowed?: readonly string[]) =>
  z
    .array(z.string().trim().min(1).max(40))
    .max(30)
    .transform((list) => [...new Set(list)])
    .refine((list) => !allowed || list.every((t) => allowed.includes(t)), "Pick from the list.");

/** One schema per editable field, keyed by the name the form sends. */
export const FIELD_SCHEMAS = {
  display_name: z.string().trim().min(1, "Add your name.").max(80, "Keep it under 80 characters."),
  home_airports: z
    .array(z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Airport codes are 3 letters, like SFO."))
    .max(10, "Up to 10 airports.")
    .transform((list) => [...new Set(list)]),
  birthday: z
    .object({
      month: z.number().int().min(1).max(12).nullable(),
      day: z.number().int().min(1).max(31).nullable(),
    })
    .refine((b) => (b.month === null) === (b.day === null), "Pick both a month and a day.")
    .refine((b) => b.month === null || b.day! <= daysInMonth(b.month), "That day isn't in that month."),
  // Checked against today's year when a value is saved, not when the module loads.
  birth_year: z
    .number()
    .int()
    .min(1900)
    .max(2100)
    .nullable()
    .refine((y) => y === null || y <= new Date().getFullYear(), "That year hasn't happened yet."),
  ski: z.enum(["none", "ski", "snowboard", "both"]).nullable(),
  activities: tags(),
  dietary: tags(),
  dietary_note: freeText(500),
  phone: z
    .string()
    .trim()
    .max(32)
    .refine((p) => p === "" || /^\+?[0-9 ().-]{7,31}$/.test(p), "Enter a phone number, like +1 415 555 0100.")
    .transform((p) => (p.length ? p : null)),
  citizenship_country: z
    .string()
    .nullable()
    .refine((c) => c === null || COUNTRY_CODES.includes(c), "Pick a country from the list."),
  visa_note: freeText(500),
  budget_comfort: z.enum(["low", "medium", "high"]).nullable(),
  pace: z.enum(["chill", "balanced", "packed"]).nullable(),
  rooming: z.enum(["share", "own", "partner", "couch"]).nullable(),
  learning_opt_out: z.boolean(),
  accessibility_note: freeText(500),
} as const;

export type ProfileField = keyof typeof FIELD_SCHEMAS;

export function isProfileField(name: string): name is ProfileField {
  return Object.hasOwn(FIELD_SCHEMAS, name);
}

/** Which table each field lives in, by visibility tier. */
export const FIELD_TABLE: Record<ProfileField, "profiles" | "profile_details" | "profile_private"> = {
  display_name: "profiles",
  home_airports: "profiles",
  birthday: "profiles",
  ski: "profiles",
  activities: "profiles",
  dietary: "profiles",
  dietary_note: "profiles",
  phone: "profile_details",
  citizenship_country: "profile_details",
  visa_note: "profile_details",
  budget_comfort: "profile_details",
  accessibility_note: "profile_details",
  pace: "profiles",
  rooming: "profiles",
  learning_opt_out: "profiles",
  birth_year: "profile_private",
};

export const loyaltySchema = z.object({
  program: z
    .string()
    .trim()
    .min(1, "Pick a program.")
    .max(80)
    .refine((p) => !containsIdNumber(p), ID_MESSAGE),
  balance: z.number().int("Whole points only.").min(0).max(100_000_000),
});

export const cardSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine((c) => !containsIdNumber(c), "Just the card's name, never its number.");

export const KNOWN_CARDS: readonly string[] = CARDS;
export const KNOWN_PROGRAMS: readonly string[] = LOYALTY_PROGRAMS;

export function daysInMonth(month: number): number {
  return [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

/**
 * Mirrors public.profile_is_complete in the database. Citizenship isn't
 * part of it: it's asked only for international trips (PM decision D3).
 */
export function isProfileComplete(p: { displayName: string; homeAirports: string[]; citizenshipCountry?: string | null }): boolean {
  return p.displayName.trim().length > 0 && p.homeAirports.length > 0;
}
