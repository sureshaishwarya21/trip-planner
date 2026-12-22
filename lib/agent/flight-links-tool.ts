import { z } from "zod";
import type { Attachment } from "@/lib/agent/tools";
import { flightLinks } from "@/lib/links/flights";

/** Shared by the guest and signed-in planners: prefilled Google Flights links, no paid fare search. */
export const FLIGHT_LINKS_DESCRIPTION =
  "Prefilled Google Flights links, one per home airport, for the route and dates. Use for any flight question once you know the destination airport and at least one home airport (3-letter codes; pick the main airport for a city, like JFK for New York or LIS for Lisbon). The links are attached below your reply, so don't paste URLs. This shows no live prices: give typical fares and booking timing yourself, labeled as estimates.";

const code = z.string().trim().regex(/^[A-Za-z]{3}$/, "a 3-letter airport code");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD");
export const flightLinksSchema = z.object({
  to: code.describe("Destination airport code"),
  from: z.array(code).min(1).max(12).describe("Each home airport, one per person or city"),
  depart: day.optional(),
  return: day.optional(),
});

export function attachFlightLinks(attach: (a: Attachment) => void, i: z.infer<typeof flightLinksSchema>) {
  const links = flightLinks(i.from, i.to, i.depart, i.return);
  for (const l of links) attach({ kind: "link", label: `${l.from} to ${l.to} flights`, href: l.href });
  return {
    links: links.map((l) => `${l.from} to ${l.to}`),
    attached: links.length ? "below your reply" : "none (check the airport codes)",
    note: "Google Flights shows live prices when they open the link. Any fare you mention is an estimate; say so.",
  };
}
