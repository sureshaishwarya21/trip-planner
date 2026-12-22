import { z } from "zod";

/**
 * A guest's trip draft: what they've told the planner so far, as structured
 * fields. It never holds a phone number or email; people are names only, with
 * a flag for whether the guest gave a number (kept in their own browser).
 */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const shortText = (max: number) => z.string().trim().min(1).max(max);

export const GuestPersonSchema = z.object({
  name: shortText(80),
  has_number: z.boolean(),
});

export const GuestDraftSchema = z.object({
  name: shortText(120).optional(),
  destination: shortText(200).optional(),
  destination_airport: z.string().regex(/^[A-Z]{3}$/).optional(),
  candidates: z.array(shortText(80)).max(6).optional(),
  start_date: day.optional(),
  end_date: day.optional(),
  season: shortText(60).optional(),
  dates_fixed: z.boolean().optional(),
  group_size: z.number().int().min(1).max(200).optional(),
  origins: z.array(shortText(80)).max(12).optional(),
  budget_per_person: z.number().nonnegative().max(1_000_000).optional(),
  vibe: shortText(200).optional(),
  must_dos: z.array(shortText(120)).max(12).optional(),
  lodging: shortText(200).optional(),
  has_lodging: z.boolean().optional(),
  needs_flights: z.boolean().optional(),
  international: z.boolean().optional(),
  people: z.array(GuestPersonSchema).max(40).optional(),
  /** Pasted places to stay: only the site and listing id (lib/links/lodging.ts). */
  listings: z
    .array(z.object({ site: z.enum(["airbnb", "vrbo", "booking"]), ref: z.string().regex(/^[A-Za-z0-9/_.-]{1,120}$/) }))
    .max(12)
    .optional(),
});
export type GuestDraft = z.infer<typeof GuestDraftSchema>;
export type GuestPerson = z.infer<typeof GuestPersonSchema>;

/** The fields the model may set with update_draft (people go through add_people). */
export const DraftUpdateSchema = GuestDraftSchema.omit({ people: true, listings: true });
export type DraftUpdate = z.infer<typeof DraftUpdateSchema>;

/** Reads a stored draft, dropping anything that doesn't fit (never throws). */
export function parseDraft(raw: unknown): GuestDraft {
  const r = GuestDraftSchema.safeParse(raw ?? {});
  return r.success ? r.data : {};
}

/** Phone numbers and emails never go in the draft, even inside a free-text field. */
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
export function looksLikeContact(text: string): boolean {
  if (EMAIL.test(text)) return true;
  // A run of digits and phone punctuation holding 10 or more digits (dates hold 8).
  return (text.match(/[\d\s().+-]{10,}/g) ?? []).some((run) => (run.match(/\d/g)?.length ?? 0) >= 10);
}
/** True when any free-text field of an update holds a number or email. */
export function hasContactDetails(update: DraftUpdate): boolean {
  const texts: string[] = [];
  for (const [k, v] of Object.entries(update)) {
    if (k === "start_date" || k === "end_date") continue;
    if (typeof v === "string") texts.push(v);
    if (Array.isArray(v)) texts.push(...v.filter((x): x is string => typeof x === "string"));
  }
  return texts.some(looksLikeContact);
}

/** Merges an update into the draft. Keys set to undefined are left as they were. */
export function mergeDraft(draft: GuestDraft, update: DraftUpdate): GuestDraft {
  const next: GuestDraft = { ...draft };
  for (const [k, v] of Object.entries(update)) if (v !== undefined) (next as Record<string, unknown>)[k] = v;
  if (next.start_date && next.end_date && next.end_date < next.start_date) {
    [next.start_date, next.end_date] = [next.end_date, next.start_date];
  }
  return GuestDraftSchema.parse(next);
}

/** Adds people by name, updating the number flag for a name already there. */
export function addPeople(draft: GuestDraft, people: GuestPerson[]): GuestDraft {
  const list = [...(draft.people ?? [])];
  for (const p of people) {
    const i = list.findIndex((x) => x.name.toLowerCase() === p.name.trim().toLowerCase());
    if (i >= 0) list[i] = { name: list[i].name, has_number: list[i].has_number || p.has_number };
    else list.push({ name: p.name.trim(), has_number: p.has_number });
  }
  return GuestDraftSchema.parse({ ...draft, people: list });
}

export function removePerson(draft: GuestDraft, name: string): { draft: GuestDraft; removed: boolean } {
  const list = draft.people ?? [];
  const kept = list.filter((p) => p.name.toLowerCase() !== name.trim().toLowerCase());
  return { draft: { ...draft, people: kept }, removed: kept.length !== list.length };
}

/** A name for the trip when the guest never gave one. */
export function draftTripName(d: GuestDraft): string {
  if (d.name) return d.name;
  if (d.destination) return `${d.destination} trip`.slice(0, 120);
  return "New trip";
}

/** True once the draft says anything worth saving. */
export function draftHasContent(d: GuestDraft): boolean {
  return Object.keys(d).some((k) => k !== "people") || (d.people?.length ?? 0) > 0;
}

/** The draft as lines for the model's context block. */
export function describeDraft(d: GuestDraft): string[] {
  const lines: string[] = [];
  const list = (xs?: string[]) => (xs?.length ? xs.join(", ") : null);
  const add = (label: string, v: string | number | boolean | null | undefined) => {
    if (v !== undefined && v !== null && v !== "") lines.push(`${label}: ${v}`);
  };
  add("trip name", d.name);
  add("destination", d.destination);
  add("deciding between", list(d.candidates));
  if (d.start_date || d.end_date) add("dates", `${d.start_date ?? "?"} to ${d.end_date ?? "?"}${d.dates_fixed === false ? " (flexible)" : d.dates_fixed ? " (fixed)" : ""}`);
  add("season", d.season);
  add("group size", d.group_size);
  add("flying or driving from", list(d.origins));
  add("budget per person", d.budget_per_person);
  add("vibe", d.vibe);
  add("must-dos", list(d.must_dos));
  add("lodging", d.lodging);
  add("shared lodging", d.has_lodging);
  add("most people fly", d.needs_flights);
  add("international", d.international);
  if (d.people?.length) add("people", d.people.map((p) => `${p.name}${p.has_number ? " (number noted)" : ""}`).join(", "));
  return lines;
}
