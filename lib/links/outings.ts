/**
 * Prefilled ride and restaurant links, all in one file so a format change is
 * one edit. Nothing here calls out: these are links the person taps, which
 * open the app or site with the details filled in.
 *
 * Formats (Uber and Lyft publish their deep-link formats; OpenTable's search
 * URL and Resy's are not documented, so those two are best guesses that land
 * on the site's search page if the parameters are ignored):
 *   Uber:      https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[formatted_address]=...&dropoff[latitude]=..&dropoff[longitude]=..
 *   Lyft:      https://lyft.com/ride?id=lyft&destination[latitude]=..&destination[longitude]=..   (needs coordinates)
 *   OpenTable: https://www.opentable.com/s?dateTime=YYYY-MM-DDTHH:MM&covers=N&term=...
 *   Resy:      https://resy.com/?date=YYYY-MM-DD&seats=N&query=...
 */

export type Place = { address: string; lat?: number | null; lon?: number | null; name?: string | null };

const q = (params: [string, string | number][]) => params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&");
const hasCoords = (p: Place): p is Place & { lat: number; lon: number } => typeof p.lat === "number" && typeof p.lon === "number";

/** Uber from wherever the person is to the place. */
export function uberTo(p: Place): string {
  const params: [string, string | number][] = [
    ["action", "setPickup"],
    ["pickup", "my_location"],
    ["dropoff[formatted_address]", p.address],
  ];
  if (p.name) params.push(["dropoff[nickname]", p.name]);
  if (hasCoords(p)) params.push(["dropoff[latitude]", p.lat], ["dropoff[longitude]", p.lon]);
  return `https://m.uber.com/ul/?${q(params)}`;
}

/** Lyft to the place; null without coordinates, since Lyft's link takes no address. */
export function lyftTo(p: Place): string | null {
  if (!hasCoords(p)) return null;
  return `https://lyft.com/ride?${q([["id", "lyft"], ["destination[latitude]", p.lat], ["destination[longitude]", p.lon]])}`;
}

/** Restaurants near the trip on a day, for a party size, at a time (24-hour HH:MM). */
export function openTableSearch(o: { near: string; date: string; time?: string; partySize: number }): string {
  return `https://www.opentable.com/s?${q([["dateTime", `${o.date}T${o.time ?? "19:00"}`], ["covers", clampParty(o.partySize)], ["term", o.near]])}`;
}

export function resySearch(o: { near: string; date: string; partySize: number }): string {
  return `https://resy.com/?${q([["date", o.date], ["seats", clampParty(o.partySize)], ["query", o.near]])}`;
}

/** Restaurant sites cap online bookings at about 20; bigger groups call ahead. */
export function clampParty(n: number): number {
  return Math.min(20, Math.max(1, Math.round(n)));
}

export function outingLinks(o: { stay: Place | null; near: string; date: string; time?: string; partySize: number }) {
  return {
    uber: o.stay ? uberTo(o.stay) : null,
    lyft: o.stay ? lyftTo(o.stay) : null,
    openTable: openTableSearch(o),
    resy: resySearch(o),
    bigGroup: o.partySize > 20,
  };
}
