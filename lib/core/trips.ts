import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import type { Database } from "@/lib/supabase/database.types";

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
  const names = new Map(profiles.data.map((p) => [p.user_id, p.display_name.trim() || "Someone"]));

  const byUser = new Map(rsvps.data.map((r) => [r.user_id, r.rsvp]));
  const summary: RsvpSummary = { in: [], out: [], maybe: [], noAnswer: [] };
  for (const userId of userIds) {
    const person = { userId, displayName: names.get(userId) ?? "Someone" };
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
