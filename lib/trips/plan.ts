import { z } from "zod";
import { describeDraft, GuestDraftSchema, hasContactDetails } from "@/lib/guest/draft";

/**
 * A trip's planning details (trips.plan): the structured fields the planner
 * pulls out of any trip question, for guests and signed-in people alike
 * (docs/specs/guest-planner.md, section 7). Never a phone number or email.
 */
export const TripPlanSchema = GuestDraftSchema.pick({
  candidates: true,
  season: true,
  dates_fixed: true,
  group_size: true,
  origins: true,
  vibe: true,
  must_dos: true,
  lodging: true,
});
export type TripPlan = z.infer<typeof TripPlanSchema>;
export const PLAN_KEYS = Object.keys(TripPlanSchema.shape) as (keyof TripPlan)[];

/** Reads a stored plan, dropping anything that doesn't fit (never throws). */
export function parsePlan(raw: unknown): TripPlan {
  const r = TripPlanSchema.safeParse(raw && typeof raw === "object" ? raw : {});
  return r.success ? r.data : {};
}

/** The plan fields of any object (a guest draft, a tool's input), dropping the rest. */
export function pickPlan(from: Record<string, unknown>): TripPlan {
  const out: Record<string, unknown> = {};
  for (const k of PLAN_KEYS) if (from[k] !== undefined) out[k] = from[k];
  return TripPlanSchema.parse(out);
}

/** Merges an update into a plan; keys left undefined stay as they were. */
export function mergePlan(plan: TripPlan, update: TripPlan): TripPlan {
  return TripPlanSchema.parse({ ...plan, ...Object.fromEntries(Object.entries(update).filter(([, v]) => v !== undefined)) });
}

export function planHasContact(update: TripPlan): boolean {
  return hasContactDetails(update);
}

/** The plan as lines for the model's context block (only what's set). */
export function describePlan(plan: TripPlan): string[] {
  return describeDraft(plan);
}

/** The plan as label/value pairs for the dashboard. */
export function planRows(plan: TripPlan): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  const list = (xs?: string[]) => (xs?.length ? xs.join(", ") : null);
  const add = (label: string, v: string | number | null | undefined) => {
    if (v !== undefined && v !== null && v !== "") rows.push({ label, value: String(v) });
  };
  add("Deciding between", list(plan.candidates));
  add("When", plan.season);
  add("Group size", plan.group_size);
  add("Coming from", list(plan.origins));
  add("Vibe", plan.vibe);
  add("Must-dos", list(plan.must_dos));
  add("Lodging", plan.lodging);
  return rows;
}
