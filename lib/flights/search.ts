import "server-only";
import type { Actor } from "@/lib/core/actor";
import { CoreError } from "@/lib/core/actor";
import { getFlightsView } from "@/lib/core/flights";
import { flightSearch } from "@/lib/providers/flights";
import { FlightSearchUnavailable, type FlightOffer } from "@/lib/providers/flights/types";
import { createAdminClient } from "@/lib/supabase/admin";

const PER_PERSON = 10;

/**
 * Organizers: search flights from each person's home airport to the trip's
 * airport for the locked dates. Each origin is searched once; each person
 * keeps the top 10 offers from their airports. Replaces earlier search
 * results; hand-entered flights stay. Search rows can only be written with
 * the server key, after the organizer check runs as the organizer.
 */
export async function searchFlightsForTrip(actor: Actor, groupId: string): Promise<{ people: number; offers: number; skipped: string[] }> {
  const view = await getFlightsView(actor, groupId);
  const { trip } = view;
  const search = flightSearch();
  if (!search) throw new CoreError("invalid", "Flight search isn't turned on yet. Add flights by hand.");
  if (!trip.start_date || !trip.end_date) throw new CoreError("invalid", "Lock the trip's dates first.");
  if (!trip.destination_airport) throw new CoreError("invalid", "Set the trip's airport first.");

  const byOrigin = new Map<string, FlightOffer[]>();
  const skipped: string[] = [];
  const rows: Record<string, unknown>[] = [];
  for (const t of view.travelers) {
    const origins = t.homeAirports.filter((a) => a !== trip.destination_airport).slice(0, 3);
    if (!origins.length) {
      skipped.push(t.name);
      continue;
    }
    const offers: FlightOffer[] = [];
    for (const origin of origins) {
      if (!byOrigin.has(origin)) {
        try {
          byOrigin.set(origin, await search.search({ origin, destination: trip.destination_airport, departDate: trip.start_date, returnDate: trip.end_date, currency: trip.flight_currency }, PER_PERSON));
        } catch (e) {
          if (e instanceof FlightSearchUnavailable) throw new CoreError("invalid", e.message);
          byOrigin.set(origin, []);
        }
      }
      offers.push(...byOrigin.get(origin)!);
    }
    for (const o of offers.filter((x) => x.currency === trip.flight_currency).sort((a, b) => a.priceMinor - b.priceMinor).slice(0, PER_PERSON)) {
      rows.push({
        trip_id: trip.id,
        user_id: t.userId,
        source: "search",
        airline: o.airline.slice(0, 60),
        flight_numbers: o.flightNumbers?.slice(0, 60) ?? null,
        origin: o.origin,
        destination: o.destination,
        depart_local: o.departLocal,
        arrive_local: o.arriveLocal,
        stops: Math.min(4, o.stops),
        price_minor: o.priceMinor,
        currency: o.currency,
        booking_url: o.bookingUrl?.startsWith("https://") ? o.bookingUrl.slice(0, 2000) : null,
        added_by: actor.userId,
      });
    }
  }
  const admin = createAdminClient();
  const del = await admin.from("flight_options").delete().eq("trip_id", trip.id).eq("source", "search");
  if (del.error) throw new Error(del.error.message);
  if (rows.length) {
    const ins = await admin.from("flight_options").insert(rows as never);
    if (ins.error) throw new Error(ins.error.message);
  }
  return { people: view.travelers.length - skipped.length, offers: rows.length, skipped };
}
