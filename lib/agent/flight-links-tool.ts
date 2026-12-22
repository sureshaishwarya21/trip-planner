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

const FLIGHT_WORDS = /\b(fly|flying|flies|flew|flight|flights|airfare|fares?)\b/i;
// City codes (NYC, LON...) cover several airports the model already names one by one.
const NOT_AIRPORTS = new Set(["NYC", "LON", "PAR", "CHI", "WAS", "TYO", "MIL", "ROM", "BJS", "SAO", "YTO", "YMQ", "OSA", "SEL", "MOW", "STO", "BUE", "RIO", "JKT", "USA", "USD", "EUR", "GBP", "CAD", "AUD", "MXN", "THE", "AND", "FOR", "LOL", "OMG", "BTW", "FYI", "ASAP", "TBD", "ETA", "PTO", "DIY", "BBQ", "VIP", "AKA", "ANY"]);

/** Home airports written as codes in the sender's message ("from SFO, SEA and JFK"). */
export function airportCodesIn(text: string): string[] {
  return [...new Set((text.match(/\b[A-Z]{3}\b/g) ?? []).filter((c) => !NOT_AIRPORTS.has(c)))];
}

/**
 * The PM's rule (Dec 22): a flight question with several home airports gets one
 * Google Flights link per home airport. Code completes what the model started:
 * missing home airports named in the message get their link, using the
 * destination from the model's own links, or the trip's destination airport.
 */
export function completeFlightLinks(attachments: Attachment[], text: string, trip: { to?: string | null; depart?: string | null; ret?: string | null }): Attachment[] {
  if (!FLIGHT_WORDS.test(text)) return [];
  const existing = attachments.flatMap((a) => {
    if (a.kind !== "link" || !a.href.startsWith("https://www.google.com/travel/flights")) return [];
    const m = (new URL(a.href).searchParams.get("q") ?? "").match(/^Flights to ([A-Z]{3}) from ([A-Z]{3})(?: on (\d{4}-\d{2}-\d{2})(?: through (\d{4}-\d{2}-\d{2}))?)?/);
    return m ? [{ to: m[1], from: m[2], depart: m[3], ret: m[4] }] : [];
  });
  const to = existing[0]?.to ?? trip.to ?? null;
  if (!to || !/^[A-Z]{3}$/.test(to)) return [];
  const depart = existing[0] ? existing[0].depart : (trip.depart ?? undefined);
  const ret = existing[0] ? existing[0].ret : (trip.ret ?? undefined);
  const missing = airportCodesIn(text).filter((c) => c !== to && !existing.some((e) => e.from === c));
  return flightLinks(missing, to, depart ?? undefined, ret ?? undefined).map((l) => ({ kind: "link" as const, label: `${l.from} to ${l.to} flights`, href: l.href }));
}
