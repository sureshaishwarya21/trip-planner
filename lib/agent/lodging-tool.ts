import { z } from "zod";
import type { Attachment } from "@/lib/agent/tools";
import { type Listing, listingUrl, optionLetter, SITE_NAMES, staySearchLinks } from "@/lib/links/lodging";

/**
 * Shared by the guest and signed-in planners (PM, Dec 22): Quorum can't book.
 * It attaches prefilled Airbnb and Vrbo searches from the trip's details and
 * lays out pasted listings side by side. Nothing is fetched from the sites.
 */

export const STAY_LINKS_DESCRIPTION =
  "Prefilled Airbnb and Vrbo search links for the trip's place, dates and group size. Call it whenever someone asks you to book, find or look for a place to stay. You can't book or reserve anything: say so plainly in your reply, then offer to compare listings they paste in. Leave out any field the trip already has; the trip's own details fill it in. The links are attached below your reply, so don't paste URLs. No prices or availability: those show when they open the links.";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD");
export const stayLinksSchema = z.object({
  place: z.string().trim().min(2).max(100).optional().describe("Town or area, if not the trip's destination"),
  check_in: day.optional(),
  check_out: day.optional(),
  guests: z.number().int().min(1).max(200).optional(),
});

export interface StayDefaults {
  place?: string | null;
  checkIn?: string | null;
  checkOut?: string | null;
  guests?: number | null;
}

export function attachStayLinks(attach: (a: Attachment) => void, i: z.infer<typeof stayLinksSchema>, d: StayDefaults) {
  const search = {
    place: i.place ?? d.place ?? "",
    checkIn: i.check_in ?? d.checkIn ?? undefined,
    checkOut: i.check_out ?? d.checkOut ?? undefined,
    guests: i.guests ?? d.guests ?? undefined,
  };
  if (!search.place.trim()) return { error: "There's no place yet. Ask where they want to stay, then call this again." };
  const links = staySearchLinks(search);
  for (const l of links) attach({ kind: "link", ...l });
  return {
    searched: { place: search.place, check_in: search.checkIn ?? "not set", check_out: search.checkOut ?? "not set", guests: search.guests ?? "not set" },
    attached: "Airbnb and Vrbo search links, below your reply",
    say: "Say plainly that you can't book. Offer to compare listings: they can paste the links of places they like, and the group picks one. Once someone books, they can paste or forward the confirmation to save it.",
  };
}

export const COMPARE_DESCRIPTION =
  "Lays out Airbnb, Vrbo or Booking.com listing links that someone pasted, side by side for the group to pick from. Pass each listing link exactly as pasted. Only the site and listing number are kept; nothing is read from the sites, so never claim prices, photos, ratings or availability for them.";
export const compareSchema = z.object({ urls: z.array(z.string().trim().min(10).max(600)).min(1).max(12).describe("Each pasted listing link, exactly as written") });

export function compareAttachment(listings: Listing[], voteHref?: string): Attachment {
  return {
    kind: "compare",
    title: listings.length === 1 ? "Place to stay" : `${listings.length} places to compare`,
    items: listings.map((l, i) => ({ label: optionLetter(i), site: SITE_NAMES[l.site], href: listingUrl(l) })),
    ...(voteHref ? { voteHref } : {}),
  };
}

export const CANT_BOOK_LINE = "I can't book places myself, but these searches have your trip's details filled in.";
const SAYS_CANT_BOOK = /(can'?t|cannot|can ?not|not able to|unable to|don'?t) (book|reserve|make (a |the )?(booking|reservation))/i;

/** Booking honesty (PM, Dec 22): a reply with stay searches always says Quorum can't book. */
export function withBookingHonesty(reply: string, attachments: Attachment[]): string {
  const searched = attachments.some((a) => a.kind === "link" && /^https:\/\/www\.(airbnb\.com\/s\/|vrbo\.com\/search)/.test(a.href));
  return searched && !SAYS_CANT_BOOK.test(reply) ? `${CANT_BOOK_LINE} ${reply.trim()}`.trim() : reply;
}
