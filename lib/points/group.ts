import "server-only";
import type { Actor } from "@/lib/core/actor";
import { getFlightsView } from "@/lib/core/flights";
import { type Advice, flightAdvice, groupSummary } from "@/lib/points/coach";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Points on the organizer's Flights page (PR E). getFlightsView checks the
 * caller is the trip's organizer first. Balances are read here with the
 * secret key, because no one may read another person's balances, and they
 * never leave this function: it returns only whether each person could book
 * with points, and an estimated saving.
 */
export interface GroupPoints {
  byPerson: Record<string, { canUsePoints: boolean; savingsMinor: number | null }>;
  count: number;
  savingsMinor: number;
}

export async function groupPoints(actor: Actor, groupId: string): Promise<GroupPoints | null> {
  const view = await getFlightsView(actor, groupId);
  const to = view.trip.destination_airport;
  if (!to || view.trip.flight_currency !== "USD" || !view.travelers.length) return null;
  const ids = view.travelers.map((t) => t.userId);
  const admin = createAdminClient();
  const [loyalty, cards] = await Promise.all([
    admin.from("loyalty_accounts").select("user_id, program, balance").in("user_id", ids),
    admin.from("cards_held").select("user_id, product").in("user_id", ids),
  ]);
  if (loyalty.error || cards.error) return null;
  const people: { userId: string; advice: Advice }[] = view.travelers.map((t) => {
    const pickId = view.recommendation?.picks[t.userId];
    const option = t.options.find((o) => o.id === pickId) ?? t.options[0];
    const from = option?.origin ?? t.homeAirports[0];
    const holdings = {
      programs: loyalty.data.filter((l) => l.user_id === t.userId).map((l) => ({ program: l.program, balance: l.balance })),
      cards: cards.data.filter((c) => c.user_id === t.userId).map((c) => c.product),
    };
    return { userId: t.userId, advice: from ? flightAdvice(holdings, { from, to, cashMinor: option?.priceMinor ?? null }) : flightAdvice({ programs: [], cards: [] }, { from: to, to }) };
  });
  const byPerson = Object.fromEntries(people.map((p) => [p.userId, { canUsePoints: p.advice.choice === "points", savingsMinor: p.advice.savingsMinor }]));
  return { byPerson, ...groupSummary(people) };
}
