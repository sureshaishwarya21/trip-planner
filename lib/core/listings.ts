import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import { type Listing, LISTINGS_PER_TRIP_MAX, listingUrl, optionLetter, parseListingUrl, SITE_NAMES, type ListingSite } from "@/lib/links/lodging";

/**
 * Places to stay the group pastes in to compare and pick from (PM, Dec 22).
 * Only the site and listing id are stored; nothing is fetched from the sites.
 */

export interface TripListing {
  id: string;
  site: ListingSite;
  siteName: string;
  ref: string;
  href: string;
  label: string;
  votes: number;
  mine: boolean;
}

export async function listListings(actor: Actor, tripId: string): Promise<TripListing[]> {
  const [rows, totals, mine] = await Promise.all([
    actor.db.from("trip_listings").select("id, site, listing_ref").eq("trip_id", tripId).order("created_at").limit(LISTINGS_PER_TRIP_MAX),
    actor.db.rpc("listing_vote_totals", { p_trip_id: tripId }),
    actor.db.from("trip_listing_votes").select("listing_id").eq("trip_id", tripId).eq("user_id", actor.userId).maybeSingle(),
  ]);
  if (rows.error) throw fromDbError(rows.error);
  if (totals.error) throw fromDbError(totals.error);
  if (mine.error) throw fromDbError(mine.error);
  const count = new Map((totals.data ?? []).map((t) => [t.listing_id, t.votes]));
  return rows.data.map((r, i) => {
    const l = { site: r.site as ListingSite, ref: r.listing_ref };
    return { id: r.id, site: l.site, siteName: SITE_NAMES[l.site], ref: l.ref, href: listingUrl(l), label: optionLetter(i), votes: count.get(r.id) ?? 0, mine: mine.data?.listing_id === r.id };
  });
}

/** Reads pasted links into listings; returns the ones it could read and how many it couldn't. */
export function readListingLinks(urls: string[]): { listings: Listing[]; unreadable: number } {
  const seen = new Set<string>();
  const listings: Listing[] = [];
  let unreadable = 0;
  for (const u of urls.slice(0, 20)) {
    const l = parseListingUrl(u);
    if (!l) {
      unreadable++;
      continue;
    }
    const key = `${l.site}:${l.ref}`;
    if (!seen.has(key)) {
      seen.add(key);
      listings.push(l);
    }
  }
  return { listings, unreadable };
}

/** Adds pasted listings to a trip (any member). Duplicates are skipped. */
export async function addListings(actor: Actor, tripId: string, listings: Listing[]): Promise<TripListing[]> {
  const existing = await actor.db.from("trip_listings").select("site, listing_ref").eq("trip_id", tripId);
  if (existing.error) throw fromDbError(existing.error);
  const have = new Set(existing.data.map((r) => `${r.site}:${r.listing_ref}`));
  const fresh = listings.filter((l) => !have.has(`${l.site}:${l.ref}`));
  if (existing.data.length + fresh.length > LISTINGS_PER_TRIP_MAX) throw new CoreError("invalid", `A trip can compare up to ${LISTINGS_PER_TRIP_MAX} places.`);
  if (fresh.length) {
    const { error } = await actor.db.from("trip_listings").insert(fresh.map((l) => ({ trip_id: tripId, site: l.site, listing_ref: l.ref, added_by: actor.userId })));
    if (error) throw fromDbError(error);
  }
  return listListings(actor, tripId);
}

/** Picks one listing for this person (moving any earlier pick), or clears it with null. */
export async function pickListing(actor: Actor, tripId: string, listingId: string | null): Promise<void> {
  if (listingId === null) {
    const { error } = await actor.db.from("trip_listing_votes").delete().eq("trip_id", tripId).eq("user_id", actor.userId);
    if (error) throw fromDbError(error);
    return;
  }
  const { error } = await actor.db.from("trip_listing_votes").upsert({ trip_id: tripId, user_id: actor.userId, listing_id: listingId }, { onConflict: "trip_id,user_id" });
  if (error) throw error.code === "42501" ? new CoreError("forbidden", "That place isn't on this trip.") : fromDbError(error);
}
