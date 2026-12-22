/**
 * Prefilled Google Flights links, one per home airport (docs/specs/guest-planner.md,
 * section 7). Nothing here calls out and nothing is paid: these are links the
 * person taps, which open Google Flights with the route and dates filled in.
 * Live fares through Duffel stay off until the PM approves it.
 *
 * Format: Google Flights reads a plain-language query in `q`:
 *   https://www.google.com/travel/flights?q=Flights%20to%20LIS%20from%20JFK%20on%202027-03-12%20through%202027-03-19
 * If Google ignores part of it, the page still opens on a search for the route.
 */

const IATA = /^[A-Z]{3}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface FlightSearch {
  from: string;
  to: string;
  depart?: string | null;
  /** Leave out for one way. */
  ret?: string | null;
}

export function isAirportCode(code: string): boolean {
  return IATA.test(code);
}

export function googleFlightsUrl(s: FlightSearch): string {
  const from = s.from.trim().toUpperCase();
  const to = s.to.trim().toUpperCase();
  if (!IATA.test(from) || !IATA.test(to)) throw new Error("Airports are 3-letter codes, like JFK.");
  if (from === to) throw new Error("The flight starts and ends at the same airport.");
  let q = `Flights to ${to} from ${from}`;
  if (s.depart && DAY.test(s.depart)) {
    q += ` on ${s.depart}`;
    if (s.ret && DAY.test(s.ret) && s.ret >= s.depart) q += ` through ${s.ret}`;
    else if (!s.ret) q += " one way";
  }
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}&hl=en`;
}

/** One link per distinct home airport, skipping any that is the destination. */
export function flightLinks(origins: string[], to: string, depart?: string | null, ret?: string | null): { from: string; to: string; href: string }[] {
  const dest = to.trim().toUpperCase();
  const seen = new Set<string>();
  const out: { from: string; to: string; href: string }[] = [];
  for (const o of origins) {
    const from = o.trim().toUpperCase();
    if (!IATA.test(from) || from === dest || seen.has(from)) continue;
    seen.add(from);
    out.push({ from, to: dest, href: googleFlightsUrl({ from, to: dest, depart, ret }) });
  }
  return out;
}
