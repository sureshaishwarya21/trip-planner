import { Card } from "@/components/ui";
import { OutingsPicker } from "@/components/outings-picker";
import type { Actor } from "@/lib/core/actor";
import { getTrip, rsvpSummary } from "@/lib/core/trips";
import { getTripArea } from "@/lib/maps/trip-area";

/** Days from start to end, inclusive (YYYY-MM-DD). */
function days(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = new Date(`${start}T00:00:00Z`); d <= new Date(`${end}T00:00:00Z`) && out.length < 31; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

/** Rides to the stay and restaurant searches for the trip's days and the people who are in. */
export async function OutingsCard({ actor, tripId }: { actor: Actor; tripId: string }) {
  const trip = await getTrip(actor, tripId).catch(() => null);
  if (!trip?.start_date || !trip.end_date) return null;
  const [area, rsvp] = await Promise.all([getTripArea(actor, tripId).catch(() => null), rsvpSummary(actor, tripId)]);
  const near = area?.stay?.address ?? area?.where?.label ?? trip.destination ?? null;
  if (!near) return null;
  const partySize = rsvp.in.length || rsvp.in.length + rsvp.maybe.length + rsvp.noAnswer.length || 1;
  return (
    <Card label="Out and about" className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Out and about</h2>
      <OutingsPicker days={days(trip.start_date, trip.end_date)} near={near} stay={area?.stay ?? null} partySize={partySize} partyIsIn={rsvp.in.length > 0} />
    </Card>
  );
}
