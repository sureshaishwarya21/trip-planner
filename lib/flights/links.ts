/**
 * A Google Flights search for a route and dates: a plain public link the
 * person opens to book themselves. No API, no account.
 */
export function googleFlightsLink(origin: string, destination: string, departDate: string, returnDate: string | null): string {
  const q = `Flights from ${origin} to ${destination} on ${departDate}${returnDate ? ` returning ${returnDate}` : ""}`;
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}`;
}
