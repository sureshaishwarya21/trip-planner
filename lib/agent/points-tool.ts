import { z } from "zod";
import { APP_NAME } from "@/lib/config";
import { type Advice, flightAdvice, hotelAdvice, type Holdings } from "@/lib/points/coach";
import { awardLinks } from "@/lib/links/awards";
import { formatMinor } from "@/lib/money";
import { adviceLines } from "@/lib/points/coach";
import { CARDS } from "@/lib/profile/options";
import { POINTS, type PointsData } from "@/lib/points/data";
import type { Attachment } from "@/lib/agent/tools";

/**
 * The points coach in chat (PR E). Shared by the signed-in agent and the
 * guest planner. Results carry no balances, only "enough points for this".
 * Chat never asks for cards, balances or account numbers: those are set on
 * the web profile only.
 */

/** The only points line allowed in a group chat (PM, Dec 24). */
export const GROUP_POINTS_LINE = "Some of you could use points. Text me 1:1 and I'll tell you privately.";

const airport = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "A 3-letter airport code");
const usd = z.number().nonnegative().max(100_000).optional();

export const pointsSchema = z.object({
  kind: z.enum(["flight", "hotel"]),
  from: airport.optional().describe("Flights: departure airport code"),
  to: airport.optional().describe("Flights: arrival airport code"),
  cash_usd: usd.describe("Flights: the cash fare in US dollars, if known"),
  chain: z.string().trim().min(2).max(80).optional().describe("Hotels: hotel or chain name, like Grand Hyatt Kauai"),
  nights: z.number().int().min(1).max(30).optional().describe("Hotels: number of nights"),
  cash_per_night_usd: usd.describe("Hotels: cash price a night in US dollars, if known"),
}).refine((i) => (i.kind === "flight" ? !!i.from && !!i.to : !!i.chain && !!i.nights), { message: "Flights need from and to; hotels need chain and nights." });
export type PointsInput = z.infer<typeof pointsSchema>;

export const POINTS_DESCRIPTION =
  "When flights or a hotel come up and points, miles or credit cards would help: says whether to use points or cash, which program or transfer partner, the usual sweet spots, and links to award search. Every price and value it returns is an estimate; say so. Never ask anyone for cards, balances, account numbers or logins in chat.";

export function pointsAdvice(h: Holdings, i: PointsInput): Advice {
  return i.kind === "flight"
    ? flightAdvice(h, { from: i.from!, to: i.to!, cashMinor: i.cash_usd === undefined ? null : Math.round(i.cash_usd * 100) })
    : hotelAdvice(h, { chain: i.chain!, nights: i.nights!, cashPerNightMinor: i.cash_per_night_usd === undefined ? null : Math.round(i.cash_per_night_usd * 100) });
}

/** What the model sees. Nothing here is a balance. */
export function pointsResult(a: Advice, attach: (x: Attachment) => void, o: { hasProfilePoints: boolean; profileHref: string | null }) {
  const programs = a.best ? [a.best.program] : a.sweetSpots.map((s) => s.program);
  for (const l of awardLinks(programs)) attach({ kind: "link", label: l.label, href: l.url });
  if (!o.hasProfilePoints && o.profileHref) attach({ kind: "link", label: "Add your cards and programs (only you see them)", href: o.profileHref });
  return {
    advice: adviceLines(a, { money: (m) => formatMinor(m, "USD") }),
    other_options: a.options.slice(1, 3).map((x) => `${x.via ? `${x.via.currency} to ` : ""}${x.program}: about ${x.estimate.toLocaleString("en-US")} points (estimate)`),
    sweet_spots: a.sweetSpots.map((s) => (s.estimate ? `${s.text}: ${s.estimate}` : s.text)),
    notes: a.notes,
    rules: [
      "Label every points price, value and saving as an estimate.",
      "Never say anyone's balance. 'You have enough points for this' is the most to say.",
      "Never ask for cards, balances or account numbers in chat." + (o.hasProfilePoints ? "" : ` If they want a personal answer, they add cards and programs on their ${APP_NAME} profile; the link is below your reply.`),
      "Award search links are attached below your reply; don't type URLs.",
    ],
  };
}

/** For guests: only the programs or cards they name in this chat, with no balances and nothing kept. */
export const guestPointsSchema = z.object({
  ...pointsSchema.shape,
  programs: z.array(z.string().max(80)).max(10).optional().describe("Card or program names the guest mentioned, like Chase Sapphire Preferred. Never balances."),
}).refine((i) => (i.kind === "flight" ? !!i.from && !!i.to : !!i.chain && !!i.nights), { message: "Flights need from and to; hotels need chain and nights." });

/** Names a guest mentioned, as holdings with no balances: what they could use, never whether it's enough. */
export function guestHoldings(names: string[] | undefined, data: PointsData = POINTS): Holdings {
  const cards = new Set<string>();
  for (const n of names ?? []) {
    if ((CARDS as readonly string[]).includes(n)) cards.add(n);
    const currency = data.currencies.find((c) => c.name === n);
    if (currency) cards.add(currency.transfer_cards[0]);
    const cobrand = data.cobrand_cards.find((c) => c.program === n);
    if (cobrand) cards.add(cobrand.card);
  }
  return { programs: [], cards: [...cards] };
}
