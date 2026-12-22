import type { Actor } from "@/lib/core/actor";
import { CoreError, fromDbError } from "@/lib/core/actor";
import { getRole } from "@/lib/core/groups";
import { describeMine, getMoneyView } from "@/lib/core/money";
import { getActiveTrip } from "@/lib/core/trips";
import { DEADLINE_KINDS, type DeadlineKind, dueSoon, type DueItem } from "@/lib/reminders/plan";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export async function listDeadlines(actor: Actor, tripId: string): Promise<{ kind: DeadlineKind; dueDate: string }[]> {
  const { data, error } = await actor.db.from("trip_deadlines").select("kind, due_date").eq("trip_id", tripId).order("due_date");
  if (error) throw fromDbError(error);
  return data.map((d) => ({ kind: d.kind as DeadlineKind, dueDate: d.due_date }));
}

/** Organizers set or clear a deadline. Passport deadlines only for international trips. */
export async function setDeadline(actor: Actor, groupId: string, kind: DeadlineKind, dueDate: string | null): Promise<void> {
  if (!DEADLINE_KINDS.includes(kind)) throw new CoreError("invalid", "Unknown deadline.");
  if ((await getRole(actor, groupId)) !== "organizer") throw new CoreError("forbidden", "Only organizers set deadlines.");
  const trip = await getActiveTrip(actor, groupId);
  if (!trip) throw new CoreError("not_found", "Start a trip first.");
  if (dueDate === null) {
    const { error } = await actor.db.from("trip_deadlines").delete().eq("trip_id", trip.id).eq("kind", kind);
    if (error) throw fromDbError(error);
    return;
  }
  if (!isoDate.test(dueDate) || Number.isNaN(Date.parse(dueDate))) throw new CoreError("invalid", "Use a full date.");
  if (kind === "passport" && !trip.international) throw new CoreError("invalid", "Passport reminders are for international trips.");
  const { error } = await actor.db.from("trip_deadlines").upsert({ trip_id: trip.id, kind, due_date: dueDate }, { onConflict: "trip_id,kind" });
  if (error) throw fromDbError(error);
}

/** The actor says they've booked (or not) their own flight. */
export async function setFlightBooked(actor: Actor, tripId: string, booked: boolean): Promise<void> {
  const { error } = await actor.db
    .from("trip_members")
    .upsert({ trip_id: tripId, user_id: actor.userId, flight_booked_at: booked ? new Date().toISOString() : null }, { onConflict: "trip_id,user_id" });
  if (error) throw fromDbError(error);
}

/** What's coming up for the actor on the group's trip. */
export async function myDueSoon(actor: Actor, groupId: string, today = new Date().toISOString().slice(0, 10)): Promise<{ items: DueItem[]; flightBooked: boolean; deadlines: { kind: DeadlineKind; dueDate: string }[] } | null> {
  const trip = await getActiveTrip(actor, groupId);
  if (!trip) return null;
  const [deadlines, me, money] = await Promise.all([
    listDeadlines(actor, trip.id),
    actor.db.from("trip_members").select("rsvp, availability_set_at, flight_booked_at").eq("trip_id", trip.id).eq("user_id", actor.userId).maybeSingle(),
    getMoneyView(actor, groupId).catch(() => null),
  ]);
  if (me.error) throw fromDbError(me.error);
  const person = {
    rsvp: me.data?.rsvp ?? null,
    datesGiven: !!me.data?.availability_set_at,
    flightBooked: !!me.data?.flight_booked_at,
    owes: money ? describeMine(money, actor.userId).owe : [],
  };
  const tripState = { name: trip.name, datesLocked: trip.status !== "draft", international: !!trip.international, endDate: trip.end_date };
  return { items: dueSoon(today, deadlines, person, tripState), flightBooked: person.flightBooked, deadlines };
}
