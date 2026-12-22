/** One flight offer, as the app stores it. Times are local wall-clock at each airport. */
export type FlightOffer = {
  airline: string;
  flightNumbers: string | null;
  origin: string;
  destination: string;
  departLocal: string;
  arriveLocal: string;
  stops: number;
  priceMinor: number;
  currency: string;
  bookingUrl: string | null;
};

export type FlightQuery = { origin: string; destination: string; departDate: string; returnDate: string | null; currency: string };

export interface FlightSearch {
  readonly name: "duffel" | "fake";
  /** Up to `limit` offers, cheapest first. */
  search(q: FlightQuery, limit: number): Promise<FlightOffer[]>;
}

export class FlightSearchUnavailable extends Error {}
