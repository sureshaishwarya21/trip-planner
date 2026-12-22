import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import type { Database } from "@/lib/supabase/database.types";
import { mergePlan, parsePlan, planHasContact, type TripPlan, TripPlanSchema } from "@/lib/trips/plan";

export type Rsvp = Database["public"]["Enums"]["rsvp_status"];
export type Trip = Database["public"]["Tables"]["trips"]["Row"];

/**
 * The group's active trip: the POC allows one per group, so this is the most
 * recent trip that isn't done.
 */
export async function getActiveTrip(actor: Actor, groupId: string): Promise<Trip | null> {
  const { data, error } = await actor.db
    .from("trips")
    .select("*")
    .eq("group_id", groupId)
    .neq("status", "done")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw fromDbError(error);
  return data;
}

export async function getTrip(actor: Actor, tripId: string): Promise<Trip> {
  const { data, error } = await actor.db.from("trips").select("*").eq("id", tripId).maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw new CoreError("not_found", "Trip not found.");
  return data;
}

export interface RsvpPerson {
  userId: string;
  displayName: string;
}

export interface RsvpSummary {
  in: RsvpPerson[];
  out: RsvpPerson[];
  maybe: RsvpPerson[];
  noAnswer: RsvpPerson[];
}

/** Who's in, out, maybe, and hasn't answered, by display name. */
export async function rsvpSummary(actor: Actor, tripId: string): Promise<RsvpSummary> {
  const trip = await getTrip(actor, tripId);

  const [members, rsvps] = await Promise.all([
    actor.db.from("group_members").select("user_id").eq("group_id", trip.group_id),
    actor.db.from("trip_members").select("user_id, rsvp").eq("trip_id", tripId),
  ]);
  if (members.error) throw fromDbError(members.error);
  if (rsvps.error) throw fromDbError(rsvps.error);

  const userIds = members.data.map((m) => m.user_id);
  const profiles = await actor.db.from("profiles").select("user_id, display_name").in("user_id", userIds);
  if (profiles.error) throw fromDbError(profiles.error);
  const names = new Map(profiles.data.map((p) => [p.user_id, p.display_name.trim() || "No name yet"]));

  const byUser = new Map(rsvps.data.map((r) => [r.user_id, r.rsvp]));
  const summary: RsvpSummary = { in: [], out: [], maybe: [], noAnswer: [] };
  for (const userId of userIds) {
    const person = { userId, displayName: names.get(userId) ?? "No name yet" };
    const rsvp = byUser.get(userId);
    if (rsvp === "in") summary.in.push(person);
    else if (rsvp === "out") summary.out.push(person);
    else if (rsvp === "maybe") summary.maybe.push(person);
    else summary.noAnswer.push(person);
  }
  for (const list of Object.values(summary)) {
    list.sort((a: RsvpPerson, b: RsvpPerson) => a.displayName.localeCompare(b.displayName));
  }
  return summary;
}

/** Sets the actor's own RSVP for a trip. */
export async function setRsvp(actor: Actor, tripId: string, rsvp: Rsvp): Promise<void> {
  const { error } = await actor.db
    .from("trip_members")
    .upsert({ trip_id: tripId, user_id: actor.userId, rsvp }, { onConflict: "trip_id,user_id" });
  if (error) throw fromDbError(error);
}

export interface TripBasics {
  name?: string;
  startDate?: string | null;
  endDate?: string | null;
  /** Rough budget per person in minor units, with its currency. */
  budgetPerPersonMinor?: number | null;
  budgetCurrency?: string | null;
  destination?: string | null;
  /** The trip's shape picks its setup questions; international also asks citizenship (D3). */
  hasLodging?: boolean;
  needsFlights?: boolean;
  international?: boolean;
  /** Planning details (candidates, season, group size, origins, vibe, must-dos, lodging), merged into what's there. */
  plan?: TripPlan;
}

function checkBasics(b: TripBasics) {
  if (b.name !== undefined && (b.name.trim().length < 1 || b.name.trim().length > 120)) {
    throw new CoreError("invalid", "Trip name must be 1 to 120 characters.");
  }
  for (const d of [b.startDate, b.endDate]) {
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new CoreError("invalid", "Dates look like 2027-01-29.");
  }
  if (b.startDate && b.endDate && b.endDate < b.startDate) throw new CoreError("invalid", "The trip ends before it starts.");
  if (b.destination != null && b.destination.trim().length > 300) throw new CoreError("invalid", "Keep the destination under 300 characters.");
  if (b.plan !== undefined) {
    if (!TripPlanSchema.safeParse(b.plan).success) throw new CoreError("invalid", "Some trip details don't fit.");
    if (planHasContact(b.plan)) throw new CoreError("invalid", "Trip details can't hold phone numbers or emails.");
  }
  if (b.budgetPerPersonMinor != null) {
    if (!Number.isInteger(b.budgetPerPersonMinor) || b.budgetPerPersonMinor < 0) throw new CoreError("invalid", "Budget must be a positive amount.");
    if (!b.budgetCurrency || !/^[A-Z]{3}$/.test(b.budgetCurrency)) throw new CoreError("invalid", "Budget needs a currency like USD.");
  }
}

/**
 * Starts a new trip: in the given group (organizers only), or in a new group
 * named after the trip with the actor as organizer. One active trip per group.
 */
export async function startTrip(actor: Actor, basics: TripBasics & { name: string }, groupId?: string): Promise<{ groupId: string; tripId: string }> {
  checkBasics(basics);
  let gid = groupId;
  if (!gid) {
    const { data, error } = await actor.db.rpc("create_group", { p_name: basics.name.trim().slice(0, 80) });
    if (error) throw fromDbError(error);
    gid = data;
  } else if (await getActiveTrip(actor, gid)) {
    throw new CoreError("conflict", "This group already has an active trip.");
  }
  const datesSet = !!(basics.startDate && basics.endDate);
  const { data, error } = await actor.db
    .from("trips")
    .insert({
      group_id: gid,
      name: basics.name.trim(),
      entry_mode: "new",
      status: datesSet ? "dates_locked" : "draft",
      start_date: basics.startDate ?? null,
      end_date: basics.endDate ?? null,
      budget_per_person_minor: basics.budgetPerPersonMinor ?? null,
      budget_currency: basics.budgetPerPersonMinor != null ? basics.budgetCurrency : null,
      destination: basics.destination?.trim() || null,
      has_lodging: basics.hasLodging ?? true,
      needs_flights: basics.needsFlights ?? false,
      international: basics.international ?? false,
      plan: basics.plan ?? {},
      created_by: actor.userId,
    })
    .select("id")
    .single();
  if (error) throw fromDbError(error);
  return { groupId: gid, tripId: data.id };
}

/** Organizers only: fills in or changes a trip's name, dates, or rough budget. */
export async function updateTrip(actor: Actor, tripId: string, basics: TripBasics): Promise<Trip> {
  checkBasics(basics);
  const trip = await getTrip(actor, tripId);
  const start = basics.startDate !== undefined ? basics.startDate : trip.start_date;
  const end = basics.endDate !== undefined ? basics.endDate : trip.end_date;
  if (start && end && end < start) throw new CoreError("invalid", "The trip ends before it starts.");
  const patch: Record<string, unknown> = {};
  if (basics.name !== undefined) patch.name = basics.name.trim();
  if (basics.startDate !== undefined) patch.start_date = basics.startDate;
  if (basics.endDate !== undefined) patch.end_date = basics.endDate;
  if (basics.budgetPerPersonMinor !== undefined) {
    patch.budget_per_person_minor = basics.budgetPerPersonMinor;
    patch.budget_currency = basics.budgetPerPersonMinor === null ? null : basics.budgetCurrency;
  }
  if (basics.destination !== undefined) patch.destination = basics.destination?.trim() || null;
  for (const [k, col] of [["hasLodging", "has_lodging"], ["needsFlights", "needs_flights"], ["international", "international"]] as const) {
    if (basics[k] !== undefined) patch[col] = basics[k];
  }
  if (basics.plan !== undefined) patch.plan = mergePlan(parsePlan(trip.plan), basics.plan);
  if (trip.status === "draft" && start && end) patch.status = "dates_locked";
  if (trip.status === "dates_locked" && (!start || !end)) patch.status = "draft";
  const { data, error } = await actor.db.from("trips").update(patch as never).eq("id", tripId).select("*").maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw new CoreError("forbidden", "Only organizers can change the trip.");
  return data;
}
