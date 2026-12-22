import "server-only";
import { type FlightOffer, type FlightQuery, type FlightSearch, FlightSearchUnavailable } from "@/lib/providers/flights/types";

/**
 * Duffel adapter: a stub until the PM approves Duffel (paid per order; the
 * test mode is free but needs an account). It never makes a network call.
 * When approved, this is where the offer request goes: POST
 * https://api.duffel.com/air/offer_requests with one slice per direction and
 * one adult, then map the cheapest offers to FlightOffer. Booking stays
 * outside the app either way.
 */
// The token is accepted now so the switch and settings are ready; nothing reads it until approval.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function duffelFlights(token: string): FlightSearch {
  return {
    name: "duffel",
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    async search(q: FlightQuery, limit: number): Promise<FlightOffer[]> {
      throw new FlightSearchUnavailable("Flight search through Duffel isn't approved yet. Add flights by hand for now.");
    },
  };
}
