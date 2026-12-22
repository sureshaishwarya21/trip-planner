import { z } from "zod";
import { containsIdNumber } from "@/lib/profile/fields";

/**
 * Trip questions: the second layer of setup, 4 to 8 per trip, chosen from
 * templates by the trip's shape, tailored by the model, and approved by an
 * organizer before anyone sees them. Answers are checkbox choices, so the
 * dashboard can count them. The core profile (airports, dietary, pace, who
 * you pay for) is asked once per person and isn't repeated here.
 */

export interface TripShape {
  hasLodging: boolean;
  needsFlights: boolean;
  international: boolean;
}

export const QUESTION_KEY = /^[a-z][a-z0-9_]{0,39}$/;
export const MIN_QUESTIONS = 4;
export const MAX_QUESTIONS = 8;

const option = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .refine((t) => !containsIdNumber(t), "No ID numbers.");

/** multi: pick any; single: pick one; text: a short answer in their own words, no options (like must-dos). */
export const QuestionSchema = z
  .object({
    key: z.string().regex(QUESTION_KEY),
    prompt: z.string().trim().min(1).max(200),
    kind: z.enum(["multi", "single", "text"]),
    options: z
      .array(option)
      .max(12)
      .transform((list) => [...new Set(list)]),
    allow_other: z.boolean().default(true),
  })
  .refine((q) => (q.kind === "text" ? q.options.length === 0 : q.options.length >= 2), {
    message: "Give at least two different options, or make it a free-text question.",
    path: ["options"],
  })
  .transform((q) => (q.kind === "text" ? { ...q, allow_other: true } : q));
export type TripQuestion = z.infer<typeof QuestionSchema>;
export type TripQuestionInput = z.input<typeof QuestionSchema>;

export const QuestionSetSchema = z
  .array(QuestionSchema)
  .min(MIN_QUESTIONS, `Keep at least ${MIN_QUESTIONS} questions.`)
  .max(MAX_QUESTIONS, `Up to ${MAX_QUESTIONS} questions.`)
  .refine((qs) => new Set(qs.map((q) => q.key)).size === qs.length, "Each question needs its own key.");

/** Templates by key. Keys are stable so the dashboard can label and count them. */
export const TEMPLATES: Record<string, TripQuestion> = {
  rooming: {
    key: "rooming",
    prompt: "How do you want to sleep?",
    kind: "single",
    options: ["Happy to share a room", "Own room if possible", "Room with my partner", "Couch or bunk is fine"],
    allow_other: true,
  },
  driving: {
    key: "driving",
    prompt: "How are you getting there?",
    kind: "single",
    options: ["Driving, have room for others", "Driving, car is full", "Need a ride", "Getting there on my own"],
    allow_other: true,
  },
  activities: {
    key: "activities",
    prompt: "What do you want to do there?",
    kind: "multi",
    options: ["Hiking", "Skiing or snowboarding", "Hot tub and chill", "Board games", "Cooking together", "Going out", "Exploring town"],
    allow_other: true,
  },
  gear: {
    key: "gear",
    prompt: "Bringing anything?",
    kind: "multi",
    options: ["Speaker", "Board games", "Cooking gear", "Extra bedding", "Sports gear", "Nothing this time"],
    allow_other: true,
  },
  arriving: {
    key: "arriving",
    prompt: "When do you think you'll get there?",
    kind: "single",
    options: ["Day one, afternoon", "Day one, evening", "Day two, morning", "Not sure yet"],
    allow_other: true,
  },
  must_dos: {
    key: "must_dos",
    prompt: "Any must-dos or dealbreakers?",
    kind: "text",
    options: [],
    allow_other: true,
  },
  arrival_flex: {
    key: "arrival_flex",
    prompt: "How flexible is your arrival?",
    kind: "single",
    options: ["Any time on day one", "Evening only", "Can come a day early", "Arriving a day late"],
    allow_other: true,
  },
  departure_flex: {
    key: "departure_flex",
    prompt: "How flexible is your departure?",
    kind: "single",
    options: ["Any time on the last day", "Need to leave early", "Can stay a day longer"],
    allow_other: true,
  },
  nonstop: {
    key: "nonstop",
    prompt: "What kind of flights work for you?",
    kind: "single",
    options: ["Nonstop only", "One stop is fine", "Whatever's cheapest"],
    allow_other: false,
  },
  passport: {
    key: "passport",
    prompt: "Is your passport good for this trip?",
    kind: "single",
    options: ["Valid 6+ months after the trip", "Expires sooner than that", "Need to get or renew one", "Not sure"],
    allow_other: false,
  },
};

/** The template set for a trip's shape, in the order they're asked. */
export function templateKeys(shape: TripShape): string[] {
  const keys: string[] = [];
  if (shape.hasLodging) keys.push("rooming");
  if (!shape.needsFlights) keys.push("driving");
  if (shape.needsFlights) keys.push("arrival_flex", "departure_flex", "nonstop");
  keys.push("activities");
  if (!shape.needsFlights) keys.push("arriving");
  if (shape.hasLodging) keys.push("gear");
  if (shape.international) keys.push("passport");
  keys.push("must_dos");
  // Always at least the minimum: fill with the general ones.
  for (const k of ["activities", "gear", "driving", "rooming"]) if (keys.length < MIN_QUESTIONS && !keys.includes(k)) keys.push(k);
  return keys.slice(0, MAX_QUESTIONS);
}

export function draftFromTemplates(shape: TripShape): TripQuestion[] {
  return templateKeys(shape).map((k) => structuredClone(TEMPLATES[k]));
}

/**
 * Keeps a tailored set honest: the template keys stay, extra questions are
 * allowed up to the max, and anything malformed falls back to the template.
 */
export function mergeTailored(base: TripQuestion[], tailored: unknown): TripQuestion[] {
  const parsed = z.array(z.unknown()).max(MAX_QUESTIONS * 2).safeParse(tailored);
  if (!parsed.success) return base;
  const byKey = new Map<string, TripQuestion>();
  for (const raw of parsed.data) {
    const q = QuestionSchema.safeParse(raw);
    if (q.success && !byKey.has(q.data.key)) byKey.set(q.data.key, q.data);
  }
  const out = base.map((b) => {
    const t = byKey.get(b.key);
    // A tailored template keeps its kind, so aggregation stays meaningful.
    return t ? { ...t, kind: b.kind } : b;
  });
  for (const [key, q] of byKey) if (!out.some((o) => o.key === key) && out.length < MAX_QUESTIONS) out.push(q);
  return out;
}

/** One person's answers: question key to chosen options, plus an optional "other" note per question. */
export const AnswersSchema = z.record(
  z.string().regex(QUESTION_KEY),
  z.object({
    choices: z.array(option).max(12),
    other: z
      .string()
      .trim()
      .max(300)
      .refine((t) => !containsIdNumber(t), "No ID numbers.")
      .optional(),
  }),
);
export type TripAnswers = z.infer<typeof AnswersSchema>;

/**
 * Checks answers against the trip's questions. Choices are matched to the
 * options case-insensitively and stored in the option's own spelling, so
 * "hiking" from a chat ticks the "Hiking" box on the confirm page (QA
 * finding 8). Unknown keys and choices are dropped; a single-choice question
 * keeps the first.
 */
export function normalizeAnswers(questions: TripQuestion[], answers: TripAnswers): TripAnswers {
  const out: TripAnswers = {};
  for (const q of questions) {
    const a = answers[q.key];
    if (!a) continue;
    const choices = q.kind === "text" ? [] : matchOptions(q.options, a.choices);
    const other = q.allow_other ? a.other?.trim() || undefined : undefined;
    if (!choices.length && !other) continue;
    out[q.key] = { choices: q.kind === "single" ? choices.slice(0, 1) : choices, ...(other ? { other } : {}) };
  }
  return out;
}

/** The canonical spelling of each choice that matches an option, ignoring case and punctuation. */
export function matchOptions(options: readonly string[], choices: readonly string[]): string[] {
  const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const byKey = new Map(options.map((o) => [key(o), o]));
  const out: string[] = [];
  for (const c of choices) {
    const hit = byKey.get(key(c));
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return out;
}

export interface QuestionTally {
  key: string;
  prompt: string;
  answered: number;
  counts: { option: string; count: number }[];
  others: number;
}

/** Counts per option across everyone's answers, for the dashboard. No names. */
export function tallyAnswers(questions: TripQuestion[], all: TripAnswers[]): QuestionTally[] {
  return questions.map((q) => {
    const counts = new Map(q.options.map((o) => [o, 0]));
    let answered = 0;
    let others = 0;
    for (const a of all) {
      const mine = a[q.key];
      if (!mine) continue;
      answered++;
      if (mine.other) others++;
      for (const c of mine.choices) if (counts.has(c)) counts.set(c, counts.get(c)! + 1);
    }
    return { key: q.key, prompt: q.prompt, answered, counts: [...counts].map(([option, count]) => ({ option, count })), others };
  });
}
