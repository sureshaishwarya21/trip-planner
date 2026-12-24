import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import { getMyFlight } from "@/lib/core/flights";
import { getTrip } from "@/lib/core/trips";
import { type Advice, flightAdvice, type Holdings, hotelAdvice } from "@/lib/points/coach";
import { parseRoughBalance } from "@/lib/points/balance";
import { CARDS, LOYALTY_PROGRAMS } from "@/lib/profile/options";

/**
 * My cards and programs, and the points coach for one person (PR E). Each
 * read is the person's own rows (RLS), and nothing here returns anyone
 * else's holdings. Cards and programs are set on the web profile only.
 */

export async function myHoldings(actor: Actor): Promise<Holdings> {
  const [loyalty, cards] = await Promise.all([
    actor.db.from("loyalty_accounts").select("program, balance").eq("user_id", actor.userId),
    actor.db.from("cards_held").select("product").eq("user_id", actor.userId),
  ]);
  if (loyalty.error) throw fromDbError(loyalty.error);
  if (cards.error) throw fromDbError(cards.error);
  return { programs: loyalty.data.map((l) => ({ program: l.program, balance: l.balance })), cards: cards.data.map((c) => c.product) };
}

export function isCuratedProgram(p: string): boolean {
  return (LOYALTY_PROGRAMS as readonly string[]).includes(p);
}
export function isCuratedCard(c: string): boolean {
  return (CARDS as readonly string[]).includes(c);
}

/** A rough balance as typed ("about 80,000"), checked before saving. */
export function roughBalance(text: string | number): number {
  const n = typeof text === "number" ? text : parseRoughBalance(text);
  if (n === null || !Number.isInteger(n) || n < 0) throw new CoreError("invalid", 'Enter a rough balance, like "about 80,000".');
  return n;
}

/** Changes the rough balance on one of your programs. */
export async function updateLoyaltyBalance(actor: Actor, id: string, balance: string | number): Promise<void> {
  const { data, error } = await actor.db
    .from("loyalty_accounts")
    .update({ balance: roughBalance(balance), as_of: new Date().toISOString().slice(0, 10) })
    .eq("id", id)
    .eq("user_id", actor.userId)
    .select("id");
  if (error) throw fromDbError(error);
  if (!data.length) throw new CoreError("not_found", "That program isn't on your profile.");
}

/** Points or cash for your flight on this trip, from your own cards and programs. */
export async function myFlightPoints(actor: Actor, tripId: string): Promise<Advice | null> {
  const trip = await getTrip(actor, tripId);
  if (!trip.destination_airport || trip.flight_currency !== "USD") return null;
  const [holdings, flight, profile] = await Promise.all([
    myHoldings(actor),
    getMyFlight(actor, tripId),
    actor.db.from("profiles").select("home_airports").eq("user_id", actor.userId).single(),
  ]);
  const option = flight.pick ?? flight.options[0] ?? null;
  const from = option?.origin ?? profile.data?.home_airports?.[0];
  if (!from) return null;
  return flightAdvice(holdings, { from, to: trip.destination_airport, cashMinor: option?.priceMinor ?? null });
}

/** Points or cash for a flight or hotel the person asks about in chat. */
export async function pointsAdviceFor(actor: Actor, q: { kind: "flight"; from: string; to: string; cashMinor?: number | null } | { kind: "hotel"; chain: string; nights: number; cashPerNightMinor?: number | null }): Promise<Advice> {
  const holdings = await myHoldings(actor);
  return q.kind === "flight" ? flightAdvice(holdings, q) : hotelAdvice(holdings, q);
}
