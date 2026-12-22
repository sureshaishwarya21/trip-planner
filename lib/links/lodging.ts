/**
 * Places to stay: prefilled public search links, and pasted listing links
 * reduced to their site and id. Nothing here calls out: no scraping, no
 * unofficial APIs, no prices or availability. The one file for these formats.
 */

export type ListingSite = "airbnb" | "vrbo" | "booking";

export const SITE_NAMES: Record<ListingSite, string> = { airbnb: "Airbnb", vrbo: "Vrbo", booking: "Booking.com" };

/** Most rentals list 16 guests as their top choice; bigger groups search for two places. */
export const SEARCH_GUEST_MAX = 16;

export interface StaySearch {
  place: string;
  checkIn?: string;
  checkOut?: string;
  guests?: number;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function clean(s: StaySearch) {
  const place = s.place.trim().slice(0, 100);
  const dated = !!s.checkIn && !!s.checkOut && DAY.test(s.checkIn) && DAY.test(s.checkOut) && s.checkOut > s.checkIn;
  const guests = s.guests && Number.isInteger(s.guests) && s.guests > 0 ? Math.min(s.guests, SEARCH_GUEST_MAX) : undefined;
  return { place, checkIn: dated ? s.checkIn : undefined, checkOut: dated ? s.checkOut : undefined, guests };
}

export function airbnbSearchUrl(s: StaySearch): string | null {
  const c = clean(s);
  if (!c.place) return null;
  const q = new URLSearchParams();
  if (c.checkIn && c.checkOut) {
    q.set("checkin", c.checkIn);
    q.set("checkout", c.checkOut);
  }
  if (c.guests) q.set("adults", String(c.guests));
  const qs = q.toString();
  return `https://www.airbnb.com/s/${encodeURIComponent(c.place)}/homes${qs ? `?${qs}` : ""}`;
}

export function vrboSearchUrl(s: StaySearch): string | null {
  const c = clean(s);
  if (!c.place) return null;
  const q = new URLSearchParams({ destination: c.place });
  if (c.checkIn && c.checkOut) {
    q.set("startDate", c.checkIn);
    q.set("endDate", c.checkOut);
  }
  if (c.guests) q.set("adults", String(c.guests));
  return `https://www.vrbo.com/search?${q.toString()}`;
}

/** Labels note when a big group's search is capped, so nobody expects one place for 24. */
export function staySearchLinks(s: StaySearch): { label: string; href: string }[] {
  const c = clean(s);
  const big = s.guests && s.guests > SEARCH_GUEST_MAX ? ` (for ${SEARCH_GUEST_MAX}; search twice for ${s.guests})` : "";
  const out: { label: string; href: string }[] = [];
  const a = airbnbSearchUrl(s);
  const v = vrboSearchUrl(s);
  if (a) out.push({ label: `Airbnb search: ${c.place}${big}`, href: a });
  if (v) out.push({ label: `Vrbo search: ${c.place}${big}`, href: v });
  return out;
}

export interface Listing {
  site: ListingSite;
  ref: string;
}

/**
 * Reads a pasted listing link. Keeps only the site and the listing's id, so
 * tracking and search parameters are dropped. Returns null for anything else.
 */
export function parseListingUrl(raw: string): Listing | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
  const path = u.pathname;
  if (/^airbnb\.[a-z.]{2,8}$/.test(host)) {
    const m = path.match(/^\/rooms\/(?:plus\/)?(\d{1,24})\/?$/);
    return m ? { site: "airbnb", ref: m[1] } : null;
  }
  if (/^vrbo\.com$/.test(host)) {
    const m = path.match(/^\/(?:[a-z]{2}-[a-z]{2}\/)?(\d{1,15}(?:ha)?)\/?$/i);
    return m ? { site: "vrbo", ref: m[1].toLowerCase() } : null;
  }
  if (/^booking\.com$/.test(host)) {
    const m = path.match(/^\/hotel\/([a-z]{2})\/([a-z0-9-]{1,90})(?:\.[a-z-]{2,8})?\.html$/i);
    return m ? { site: "booking", ref: `${m[1].toLowerCase()}/${m[2].toLowerCase()}` } : null;
  }
  return null;
}

/** The link for a stored listing, rebuilt from its site and id. */
export function listingUrl(l: Listing): string {
  if (l.site === "airbnb") return `https://www.airbnb.com/rooms/${l.ref}`;
  if (l.site === "vrbo") return `https://www.vrbo.com/${l.ref}`;
  return `https://www.booking.com/hotel/${l.ref}.html`;
}

/** "Option A", "Option B", ... in the order they were added. */
export function optionLetter(i: number): string {
  return `Option ${String.fromCharCode(65 + (i % 26))}`;
}

export const LISTINGS_PER_TRIP_MAX = 12;
