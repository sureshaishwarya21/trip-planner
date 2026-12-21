import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import { type Booking, listBookings } from "@/lib/core/bookings";
import { getGroup, profileCompletion } from "@/lib/core/groups";
import { type Rsvp, type Trip, getActiveTrip } from "@/lib/core/trips";
import type { PayingForAnswer } from "@/lib/trip/paying-for";

export interface DashboardPerson extends PayingForAnswer {
  userId: string;
  displayName: string;
  role: "organizer" | "member";
  profileComplete: boolean;
  rsvp: Rsvp | null;
}

export interface Dashboard {
  group: { id: string; name: string };
  trip: Trip | null;
  people: DashboardPerson[];
  bookings: Booking[];
  counts: { in: number; maybe: number; out: number; noAnswer: number; profileComplete: number; total: number };
}

/** Organizers only: everything the read-only dashboard shows for a group's active trip. */
export async function getDashboard(actor: Actor, groupId: string): Promise<Dashboard> {
  const group = await getGroup(actor, groupId);
  if (!group) throw new CoreError("not_found", "Group not found.");
  if (group.role !== "organizer") throw new CoreError("forbidden", "Only organizers can see the dashboard.");

  const [trip, completion] = await Promise.all([getActiveTrip(actor, groupId), profileCompletion(actor, groupId)]);

  let members: { user_id: string; rsvp: Rsvp | null; paying_for: PayingForAnswer["payingFor"]; paying_for_names: string[]; covered_by: string | null }[] = [];
  let bookings: Booking[] = [];
  if (trip) {
    const [rows, list] = await Promise.all([
      actor.db.from("trip_members").select("user_id, rsvp, paying_for, paying_for_names, covered_by").eq("trip_id", trip.id),
      listBookings(actor, trip.id),
    ]);
    if (rows.error) throw fromDbError(rows.error);
    members = rows.data;
    bookings = list;
  }
  const byUser = new Map(members.map((m) => [m.user_id, m]));

  const people: DashboardPerson[] = completion
    .map((c) => {
      const m = byUser.get(c.userId);
      return {
        userId: c.userId,
        displayName: c.displayName.trim() || "Someone",
        role: c.role,
        profileComplete: c.isComplete,
        rsvp: m?.rsvp ?? null,
        payingFor: m?.paying_for ?? null,
        payingForNames: m?.paying_for_names ?? [],
        coveredBy: m?.covered_by ?? null,
      };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName));

  const count = (r: Rsvp | null) => people.filter((p) => p.rsvp === r).length;
  return {
    group: { id: group.id, name: group.name },
    trip,
    people,
    bookings,
    counts: {
      in: count("in"),
      maybe: count("maybe"),
      out: count("out"),
      noAnswer: count(null),
      profileComplete: people.filter((p) => p.profileComplete).length,
      total: people.length,
    },
  };
}
