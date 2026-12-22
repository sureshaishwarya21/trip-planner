import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import { getActiveTrip, getTrip, type Trip } from "@/lib/core/trips";
import { googleFlightsLink } from "@/lib/flights/links";
import { PRESETS, recommendFlights, type Recommendation, type Weights } from "@/lib/flights/objective";
import { minorDigits } from "@/lib/money";

/**
 * Wave 3 flights: per-person options, the group objective, and shared picks.
 * Organizers see everyone's options; each person sees only their own and the
 * pick shared with them. Nobody books inside the app.
 */

export type FlightOption = {
  id: string;
  userId: string;
  source: "manual" | "search";
  airline: string;
  flightNumbers: string | null;
  origin: string;
  destination: string;
  departLocal: string;
  arriveLocal: string;
  stops: number;
  priceMinor: number;
  currency: string;
  bookingUrl: string;
};

export type NewFlightOption = {
  airline: string;
  flightNumbers?: string | null;
  origin: string;
  destination: string;
  departLocal: string;
  arriveLocal: string;
  stops: number;
  priceMinor: number;
  bookingUrl?: string | null;
};

const IATA = /^[A-Z]{3}$/;
const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

type Row = {
  id: string;
  user_id: string;
  source: string;
  airline: string;
  flight_numbers: string | null;
  origin: string;
  destination: string;
  depart_local: string;
  arrive_local: string;
  stops: number;
  price_minor: number;
  currency: string;
  booking_url: string | null;
};

function toOption(r: Row, trip: Pick<Trip, "start_date" | "end_date">): FlightOption {
  const departDate = r.depart_local.slice(0, 10);
  return {
    id: r.id,
    userId: r.user_id,
    source: r.source as FlightOption["source"],
    airline: r.airline,
    flightNumbers: r.flight_numbers,
    origin: r.origin,
    destination: r.destination,
    departLocal: r.depart_local.slice(0, 16),
    arriveLocal: r.arrive_local.slice(0, 16),
    stops: r.stops,
    priceMinor: r.price_minor,
    currency: r.currency,
    // Without a link of its own, a Google Flights search for the same route and day.
    bookingUrl: r.booking_url ?? googleFlightsLink(r.origin, r.destination, departDate, trip.end_date && trip.end_date > departDate ? trip.end_date : null),
  };
}

export function weightsOf(trip: Trip): Weights {
  return { cost: trip.flight_weight_cost, together: trip.flight_weight_together, fair: trip.flight_weight_fair };
}

async function requireOrganizer(actor: Actor, groupId: string) {
  const { data, error } = await actor.db.rpc("is_group_organizer", { p_group_id: groupId });
  if (error) throw fromDbError(error);
  if (!data) throw new CoreError("forbidden", "Only organizers can do that.");
}

async function activeTrip(actor: Actor, groupId: string): Promise<Trip> {
  const trip = await getActiveTrip(actor, groupId);
  if (!trip) throw new CoreError("not_found", "This group has no active trip.");
  return trip;
}

export type FlightSettings = { destinationAirport?: string | null; weights?: Weights; currency?: string };

export async function setFlightSettings(actor: Actor, groupId: string, s: FlightSettings): Promise<Trip> {
  await requireOrganizer(actor, groupId);
  const trip = await activeTrip(actor, groupId);
  const patch: Record<string, unknown> = {};
  if (s.destinationAirport !== undefined) {
    const code = s.destinationAirport?.trim().toUpperCase() || null;
    if (code && !IATA.test(code)) throw new CoreError("invalid", "Use the airport's three-letter code, like RNO.");
    patch.destination_airport = code;
  }
  if (s.weights) {
    for (const v of Object.values(s.weights)) if (!Number.isInteger(v) || v < 0 || v > 100) throw new CoreError("invalid", "Each slider goes from 0 to 100.");
    patch.flight_weight_cost = s.weights.cost;
    patch.flight_weight_together = s.weights.together;
    patch.flight_weight_fair = s.weights.fair;
  }
  if (s.currency !== undefined) {
    if (!IATA.test(s.currency)) throw new CoreError("invalid", "Use a currency code like USD.");
    patch.flight_currency = s.currency;
  }
  const { data, error } = await actor.db.from("trips").update(patch as never).eq("id", trip.id).select("*").single();
  if (error) throw fromDbError(error);
  return data;
}

function checkOption(o: NewFlightOption) {
  if (!o.airline?.trim() || o.airline.trim().length > 60) throw new CoreError("invalid", "Add the airline.");
  if (o.flightNumbers && o.flightNumbers.length > 60) throw new CoreError("invalid", "Keep flight numbers short, like UA 123.");
  if (!IATA.test(o.origin) || !IATA.test(o.destination)) throw new CoreError("invalid", "Use three-letter airport codes, like SFO.");
  if (!LOCAL.test(o.departLocal) || !LOCAL.test(o.arriveLocal)) throw new CoreError("invalid", "Add the departure and arrival times.");
  if (!Number.isInteger(o.stops) || o.stops < 0 || o.stops > 4) throw new CoreError("invalid", "Stops go from 0 to 4.");
  if (!Number.isInteger(o.priceMinor) || o.priceMinor < 0 || o.priceMinor > 100_000_000) throw new CoreError("invalid", "Add the price.");
  if (o.bookingUrl) {
    let u: URL;
    try {
      u = new URL(o.bookingUrl);
    } catch {
      throw new CoreError("invalid", "The booking link should start with https://");
    }
    if (u.protocol !== "https:" || o.bookingUrl.length > 2000) throw new CoreError("invalid", "The booking link should start with https://");
  }
}

/** Add a flight option by hand: for yourself, or for anyone in the group if you organize it. */
export async function addFlightOption(actor: Actor, tripId: string, o: NewFlightOption, forUserId?: string): Promise<FlightOption> {
  checkOption(o);
  const trip = await getTrip(actor, tripId);
  const userId = forUserId ?? actor.userId;
  if (userId !== actor.userId) await requireOrganizer(actor, trip.group_id);
  const { data, error } = await actor.db
    .from("flight_options")
    .insert({
      trip_id: tripId,
      user_id: userId,
      source: "manual",
      airline: o.airline.trim(),
      flight_numbers: o.flightNumbers?.trim() || null,
      origin: o.origin,
      destination: o.destination,
      depart_local: o.departLocal,
      arrive_local: o.arriveLocal,
      stops: o.stops,
      price_minor: o.priceMinor,
      currency: trip.flight_currency,
      booking_url: o.bookingUrl?.trim() || null,
      added_by: actor.userId,
    })
    .select("*")
    .single();
  if (error) throw fromDbError(error);
  return toOption(data, trip);
}

export async function removeFlightOption(actor: Actor, optionId: string): Promise<void> {
  const { data, error } = await actor.db.from("flight_options").delete().eq("id", optionId).select("id");
  if (error) throw fromDbError(error);
  if (!data.length) throw new CoreError("not_found", "That flight isn't there anymore.");
}

export type Traveler = { userId: string; name: string; homeAirports: string[]; options: FlightOption[]; pickId: string | null };

export type FlightsView = {
  trip: Trip;
  weights: Weights;
  travelers: Traveler[];
  recommendation: Recommendation | null;
  /** True when the shared picks differ from what the current sliders recommend. */
  picksStale: boolean;
  minorPerMajor: number;
};

export async function getFlightsView(actor: Actor, groupId: string, override?: Weights): Promise<FlightsView> {
  await requireOrganizer(actor, groupId);
  const trip = await activeTrip(actor, groupId);
  const [members, tripMembers, options, picks] = await Promise.all([
    actor.db.from("group_members").select("user_id").eq("group_id", groupId),
    actor.db.from("trip_members").select("user_id, rsvp").eq("trip_id", trip.id),
    actor.db.from("flight_options").select("*").eq("trip_id", trip.id).order("price_minor"),
    actor.db.from("flight_picks").select("user_id, option_id").eq("trip_id", trip.id),
  ]);
  for (const r of [members, tripMembers, options, picks]) if (r.error) throw fromDbError(r.error);
  const out = new Set(tripMembers.data!.filter((m) => m.rsvp === "out").map((m) => m.user_id));
  const ids = members.data!.map((m) => m.user_id).filter((id) => !out.has(id));
  const { data: profiles, error } = await actor.db.from("profiles").select("user_id, display_name, home_airports").in("user_id", ids);
  if (error) throw fromDbError(error);
  const pickBy = new Map(picks.data!.map((p) => [p.user_id, p.option_id]));
  const travelers: Traveler[] = ids
    .map((id) => {
      const p = profiles.find((x) => x.user_id === id);
      return {
        userId: id,
        name: p?.display_name?.trim() || "No name yet",
        homeAirports: p?.home_airports ?? [],
        options: options.data!.filter((o) => o.user_id === id && o.currency === trip.flight_currency).map((o) => toOption(o, trip)),
        pickId: pickBy.get(id) ?? null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const weights = override ?? weightsOf(trip);
  const minorPerMajor = 10 ** minorDigits(trip.flight_currency);
  const recommendation = recommendFlights(
    travelers.map((t) => ({ id: t.userId, options: t.options.map((o) => ({ id: o.id, priceMinor: o.priceMinor, arriveLocal: o.arriveLocal, stops: o.stops })) })),
    weights,
    minorPerMajor,
  );
  const shared = travelers.filter((t) => t.pickId);
  const picksStale = !!shared.length && !!recommendation && travelers.some((t) => (recommendation.picks[t.userId] ?? null) !== t.pickId);
  return { trip, weights, travelers, recommendation, picksStale, minorPerMajor };
}

/** Organizers: share the current recommendation, so each person sees their own pick. Replaces earlier picks. */
export async function shareFlightPicks(actor: Actor, groupId: string): Promise<{ shared: number }> {
  const view = await getFlightsView(actor, groupId);
  if (!view.recommendation) throw new CoreError("invalid", "Add some flights first.");
  const del = await actor.db.from("flight_picks").delete().eq("trip_id", view.trip.id);
  if (del.error) throw fromDbError(del.error);
  const rows = Object.entries(view.recommendation.picks).map(([user_id, option_id]) => ({ trip_id: view.trip.id, user_id, option_id }));
  const ins = await actor.db.from("flight_picks").insert(rows);
  if (ins.error) throw fromDbError(ins.error);
  const upd = await actor.db.from("trips").update({ flight_picks_shared_at: new Date().toISOString() }).eq("id", view.trip.id);
  if (upd.error) throw fromDbError(upd.error);
  return { shared: rows.length };
}

export type MyFlight = { options: FlightOption[]; pick: FlightOption | null; currency: string };

export async function getMyFlight(actor: Actor, tripId: string): Promise<MyFlight> {
  const trip = await getTrip(actor, tripId);
  const [opts, pick] = await Promise.all([
    actor.db.from("flight_options").select("*").eq("trip_id", tripId).eq("user_id", actor.userId).order("price_minor"),
    actor.db.from("flight_picks").select("option_id").eq("trip_id", tripId).eq("user_id", actor.userId).maybeSingle(),
  ]);
  if (opts.error) throw fromDbError(opts.error);
  if (pick.error) throw fromDbError(pick.error);
  const options = opts.data.map((o) => toOption(o, trip));
  return { options, pick: options.find((o) => o.id === pick.data?.option_id) ?? null, currency: trip.flight_currency };
}

export { PRESETS };
