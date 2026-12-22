import { googleFlightsLink } from "@/lib/flights/links";
import type { FlightOffer, FlightQuery, FlightSearch } from "@/lib/providers/flights/types";

/**
 * A deterministic fake for previews and tests (FLIGHTS_FAKE=1): six offers per
 * origin with prices and arrival times derived from the airport codes, so the
 * same search always gives the same answer.
 */
export const fakeSearches: FlightQuery[] = [];

export function fakeFlights(): FlightSearch {
  return {
    name: "fake",
    async search(q, limit) {
      fakeSearches.push(q);
      const seed = [...`${q.origin}${q.destination}`].reduce((t, ch) => t * 31 + ch.charCodeAt(0), 7);
      const airlines = ["Alaska", "United", "Delta", "Southwest", "JetBlue", "American"];
      const offers: FlightOffer[] = Array.from({ length: 6 }, (_, i) => {
        const r = (seed * (i + 3)) % 997;
        const arriveHour = 7 + ((r + i * 5) % 16);
        const duration = 2 + (r % 5);
        const stops = i % 3 === 2 ? 1 : 0;
        const departHour = Math.max(0, arriveHour - duration - stops * 2);
        const pad = (n: number) => String(n).padStart(2, "0");
        return {
          airline: airlines[(r + i) % airlines.length],
          flightNumbers: `${airlines[(r + i) % airlines.length].slice(0, 2).toUpperCase()} ${100 + (r % 900)}`,
          origin: q.origin,
          destination: q.destination,
          departLocal: `${q.departDate}T${pad(departHour)}:${pad((r * 7) % 60)}`,
          arriveLocal: `${q.departDate}T${pad(arriveHour)}:${pad((r * 13) % 60)}`,
          stops,
          priceMinor: (180 + (r % 260) - stops * 40) * 100,
          currency: q.currency,
          bookingUrl: googleFlightsLink(q.origin, q.destination, q.departDate, q.returnDate),
        };
      });
      return offers.sort((a, b) => a.priceMinor - b.priceMinor).slice(0, limit);
    },
  };
}
