import type { Actor } from "@/lib/core/actor";
import { lodgingTypeOf, regionsOf } from "@/lib/learning/regions";
import { parsePlan } from "@/lib/trips/plan";

/**
 * Anonymous learning (docs/specs/guest-planner.md, section 4) and funnel
 * moments (section 8). Each call runs as the person through a narrow
 * database function that checks membership and the opt-out. None of these
 * may break what the person was doing, so failures are logged and dropped.
 */

async function quietly(what: string, run: () => PromiseLike<{ error: { message: string } | null }>) {
  try {
    const { error } = await run();
    if (error) console.warn(`learning: ${what} skipped: ${error.message}`);
  } catch (e) {
    console.warn(`learning: ${what} skipped: ${(e as Error).message}`);
  }
}

export type Milestone = "guest_claimed" | "dates_locked";

export function recordMilestone(actor: Actor, tripId: string, step: Milestone) {
  return quietly(`milestone ${step}`, () => actor.db.rpc("record_milestone", { p_trip_id: tripId, p_step: step }));
}

/** A signal's text: lowercase words only, so it can never carry anything typed by a person. */
export function signalText(kind: string, ...parts: string[]): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9 _.,'&-]/g, "").trim().slice(0, 80);
  return [kind, ...parts.map(clean).filter(Boolean)].join(":");
}

export function bumpSignal(actor: Actor, tripId: string, signal: string) {
  return quietly(`signal ${signal.split(":")[0]}`, () => actor.db.rpc("bump_learning_signal", { p_trip_id: tripId, p_signal: signal }));
}

/** Records the trip's anonymous outcome once its destination and dates are locked. */
export async function recordOutcome(actor: Actor, trip: { id: string; group_id: string; plan: unknown }) {
  await quietly("outcome", async () => {
    const members = await actor.db.from("group_members").select("user_id").eq("group_id", trip.group_id);
    const ids = (members.data ?? []).map((m) => m.user_id);
    const profiles = ids.length ? await actor.db.from("profiles").select("home_airports").in("user_id", ids) : { data: [] };
    const airports = (profiles.data ?? []).flatMap((p) => p.home_airports ?? []);
    const lodging = lodgingTypeOf(parsePlan(trip.plan).lodging);
    return actor.db.rpc("record_trip_outcome", { p_trip_id: trip.id, p_origin_regions: regionsOf(airports), p_lodging_type: lodging ?? "" });
  });
}
