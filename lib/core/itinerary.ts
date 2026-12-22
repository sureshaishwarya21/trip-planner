import type { Actor } from "@/lib/core/actor";
import { CoreError, fromDbError } from "@/lib/core/actor";
import { listBookings } from "@/lib/core/bookings";
import { getRole } from "@/lib/core/groups";
import { suggestionInput } from "@/lib/core/suggestions";
import { getActiveTrip, type Trip } from "@/lib/core/trips";
import { formatMinor } from "@/lib/money";

export type DraftItem = { day: string; start_time: string | null; title: string; details: string | null; place: string | null };
export type Drafter = (input: unknown) => Promise<DraftItem[] | null>;
export type ItineraryItem = {
  id: string;
  day: string;
  startTime: string | null;
  title: string;
  details: string | null;
  place: string | null;
  status: "proposed" | "final";
  source: "ai" | "manual";
  mine: boolean;
  up: number;
  down: number;
  myVote: -1 | 1 | null;
};

const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
const clean = (s: string | null | undefined, n: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n) || null;

async function activeTrip(actor: Actor, groupId: string): Promise<Trip> {
  const trip = await getActiveTrip(actor, groupId);
  if (!trip) throw new CoreError("not_found", "This group has no active trip.");
  if (!trip.start_date || !trip.end_date) throw new CoreError("invalid", "Set the trip's dates first.");
  return trip;
}

export async function listItinerary(actor: Actor, groupId: string): Promise<{ trip: Trip; items: ItineraryItem[] } | null> {
  const trip = await getActiveTrip(actor, groupId);
  if (!trip?.start_date || !trip.end_date) return null;
  const [items, votes] = await Promise.all([
    actor.db.from("itinerary_items").select("*").eq("trip_id", trip.id).order("day").order("start_time", { nullsFirst: true }).order("created_at"),
    actor.db.from("itinerary_votes").select("item_id, user_id, vote, itinerary_items!inner(trip_id)").eq("itinerary_items.trip_id", trip.id),
  ]);
  if (items.error) throw fromDbError(items.error);
  if (votes.error) throw fromDbError(votes.error);
  return {
    trip,
    items: items.data.map((i) => {
      const v = votes.data.filter((x) => x.item_id === i.id);
      return {
        id: i.id,
        day: i.day,
        startTime: i.start_time?.slice(0, 5) ?? null,
        title: i.title,
        details: i.details,
        place: i.place,
        status: i.status as "proposed" | "final",
        source: i.source as "ai" | "manual",
        mine: i.created_by === actor.userId,
        up: v.filter((x) => x.vote === 1).length,
        down: v.filter((x) => x.vote === -1).length,
        myVote: (v.find((x) => x.user_id === actor.userId)?.vote ?? null) as -1 | 1 | null,
      };
    }),
  };
}

/** What the drafter sees: trip, bookings (no codes or prices), and group totals. */
export async function itineraryInput(actor: Actor, groupId: string) {
  const trip = await activeTrip(actor, groupId);
  const [{ input }, bookings] = await Promise.all([suggestionInput(actor, groupId), listBookings(actor, trip.id)]);
  return {
    trip: { ...input.trip, start: trip.start_date, end: trip.end_date, budget_per_person: trip.budget_per_person_minor ? formatMinor(trip.budget_per_person_minor, trip.flight_currency ?? "USD") : null },
    bookings: bookings.map((b) => ({ kind: b.kind, name: b.name, start: b.start_date, end: b.end_date, check_in: b.check_in_time, check_out: b.check_out_time, time: b.start_time ?? null, party_size: b.party_size ?? null })),
    group: input.group,
  };
}

/** Organizers: replace the AI-drafted proposals with a fresh draft. Final items and people's own suggestions stay. */
export async function draftTripItinerary(actor: Actor, groupId: string, draft: Drafter): Promise<number> {
  if ((await getRole(actor, groupId)) !== "organizer") throw new CoreError("forbidden", "Only organizers draft the plan.");
  const trip = await activeTrip(actor, groupId);
  const out = await draft(await itineraryInput(actor, groupId));
  if (!out?.length) throw new CoreError("failed", "Couldn't draft a plan right now. Try again later.");
  const rows = out
    .filter((i) => i.day >= trip.start_date! && i.day <= trip.end_date! && clean(i.title, 120))
    .slice(0, 40)
    .map((i) => ({
      trip_id: trip.id,
      day: i.day,
      start_time: i.start_time && hhmm.test(i.start_time) ? i.start_time : null,
      title: clean(i.title, 120)!,
      details: clean(i.details, 500),
      place: clean(i.place, 200),
      source: "ai",
      status: "proposed",
      created_by: actor.userId,
    }));
  if (!rows.length) throw new CoreError("failed", "Couldn't draft a plan right now. Try again later.");
  const del = await actor.db.from("itinerary_items").delete().eq("trip_id", trip.id).eq("source", "ai").eq("status", "proposed");
  if (del.error) throw fromDbError(del.error);
  const { error } = await actor.db.from("itinerary_items").insert(rows);
  if (error) throw fromDbError(error);
  return rows.length;
}

/** Anyone in the group suggests an item; organizers' items can go straight to final. */
export async function addItineraryItem(actor: Actor, groupId: string, item: { day: string; startTime?: string | null; title: string; place?: string | null; details?: string | null }): Promise<void> {
  const trip = await activeTrip(actor, groupId);
  const title = clean(item.title, 120);
  if (!title) throw new CoreError("invalid", "Give it a name.");
  if (item.day < trip.start_date! || item.day > trip.end_date!) throw new CoreError("invalid", "Pick a day during the trip.");
  if (item.startTime && !hhmm.test(item.startTime)) throw new CoreError("invalid", "Use a time like 09:30.");
  const { error } = await actor.db.from("itinerary_items").insert({
    trip_id: trip.id,
    day: item.day,
    start_time: item.startTime || null,
    title,
    place: clean(item.place, 200),
    details: clean(item.details, 500),
    source: "manual",
    status: "proposed",
    created_by: actor.userId,
  });
  if (error) throw fromDbError(error);
}

export async function voteItineraryItem(actor: Actor, itemId: string, vote: -1 | 1 | null): Promise<void> {
  const q = vote === null
    ? actor.db.from("itinerary_votes").delete().eq("item_id", itemId).eq("user_id", actor.userId)
    : actor.db.from("itinerary_votes").upsert({ item_id: itemId, user_id: actor.userId, vote }, { onConflict: "item_id,user_id" });
  const { error } = await q;
  if (error) throw fromDbError(error);
}

/** Organizers move an item into the final plan, or back to proposed. */
export async function setItineraryFinal(actor: Actor, itemId: string, final: boolean): Promise<void> {
  const { data, error } = await actor.db.from("itinerary_items").update({ status: final ? "final" : "proposed" }).eq("id", itemId).select("id");
  if (error) throw fromDbError(error);
  if (!data.length) throw new CoreError("forbidden", "Only organizers finalize the plan.");
}

export async function removeItineraryItem(actor: Actor, itemId: string): Promise<void> {
  const { data, error } = await actor.db.from("itinerary_items").delete().eq("id", itemId).select("id");
  if (error) throw fromDbError(error);
  if (!data.length) throw new CoreError("forbidden", "You can remove your own suggestions; organizers can remove any item.");
}
