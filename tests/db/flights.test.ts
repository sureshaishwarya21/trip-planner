import { beforeAll, describe, expect, it } from "vitest";
import { admin, approveJoin, createUser, ok, type TestUser } from "./helpers";
import type { Actor } from "@/lib/core/actor";
import { joinGroup } from "@/lib/core/groups";
import { startTrip } from "@/lib/core/trips";
import { addFlightOption, getFlightsView, getMyFlight, removeFlightOption, setFlightSettings, shareFlightPicks } from "@/lib/core/flights";
import { searchFlightsForTrip } from "@/lib/flights/search";
import { PRESETS } from "@/lib/flights/objective";

let org: TestUser;
let ana: TestUser;
let ben: TestUser;
let outsider: TestUser;
let groupId: string;
let tripId: string;
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });
const flight = (price: number, arrive: string, origin = "SFO") => ({
  airline: "Alaska",
  flightNumbers: "AS 1",
  origin,
  destination: "RNO",
  departLocal: "2027-01-29T08:00",
  arriveLocal: `2027-01-29T${arrive}`,
  stops: 0,
  priceMinor: price * 100,
});

beforeAll(async () => {
  [org, ana, ben, outsider] = await Promise.all(["forg", "fana", "fben", "fout"].map(createUser));
  ({ groupId, tripId } = await startTrip(actor(org), { name: "Flight weekend", startDate: "2027-01-29", endDate: "2027-01-31", needsFlights: true }));
  const token = ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
  for (const u of [ana, ben]) await approveJoin((await joinGroup(actor(u), token)).groupId, u.id);
  for (const [u, name, airports] of [[org, "Org", ["SFO"]], [ana, "Ana", ["LAX"]], [ben, "Ben", ["SEA"]]] as const)
    await admin.from("profiles").update({ display_name: name, home_airports: [...airports] }).eq("user_id", u.id);
});

describe("flight options", () => {
  it("people add their own; organizers add for anyone in the group; nobody else", async () => {
    await addFlightOption(actor(ana), tripId, flight(200, "23:30", "LAX"));
    await addFlightOption(actor(ana), tripId, flight(650, "12:15", "LAX"));
    await addFlightOption(actor(org), tripId, flight(250, "12:00", "SEA"), ben.id);
    await addFlightOption(actor(org), tripId, flight(300, "12:30"));
    await expect(addFlightOption(actor(ana), tripId, flight(100, "10:00"), ben.id)).rejects.toMatchObject({ code: "forbidden" });
    await expect(addFlightOption(actor(outsider), tripId, flight(100, "10:00"))).rejects.toBeTruthy();
    await expect(addFlightOption(actor(org), tripId, flight(100, "10:00"), outsider.id)).rejects.toBeTruthy();
    await expect(addFlightOption(actor(ana), tripId, { ...flight(100, "10:00"), bookingUrl: "javascript:alert(1)" })).rejects.toMatchObject({ code: "invalid" });
  });

  it("each person sees only their own; organizers see all; outsiders see none", async () => {
    expect(ok(await ana.client.from("flight_options").select("user_id")).every((r) => r.user_id === ana.id)).toBe(true);
    expect(ok(await ben.client.from("flight_options").select("user_id"))).toHaveLength(1);
    expect(ok(await org.client.from("flight_options").select("id").eq("trip_id", tripId))).toHaveLength(4);
    expect(ok(await outsider.client.from("flight_options").select("id").eq("trip_id", tripId))).toEqual([]);
    // Clients can't write search results or claim someone else added a flight.
    const bad = await ana.client.from("flight_options").insert({ trip_id: tripId, user_id: ana.id, source: "search", airline: "X", origin: "LAX", destination: "RNO", depart_local: "2027-01-29T08:00", arrive_local: "2027-01-29T10:00", price_minor: 1, currency: "USD" });
    expect(bad.error).not.toBeNull();
    // A member can't delete someone else's option.
    const bens = ok(await org.client.from("flight_options").select("id").eq("user_id", ben.id).single());
    await expect(removeFlightOption(actor(ana), bens.id)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("recommendation and shared picks", () => {
  it("organizers tune the sliders, see the set, and share it; each person sees only their pick", async () => {
    await expect(getFlightsView(actor(ana), groupId)).rejects.toMatchObject({ code: "forbidden" });
    await setFlightSettings(actor(org), groupId, { destinationAirport: "rno", weights: PRESETS.cheapest });
    const cheap = await getFlightsView(actor(org), groupId);
    const anaRow = cheap.travelers.find((t) => t.name === "Ana")!;
    expect(cheap.recommendation!.picks[ana.id]).toBe(anaRow.options.find((o) => o.priceMinor === 20_000)!.id);

    await setFlightSettings(actor(org), groupId, { weights: PRESETS.together });
    const together = await getFlightsView(actor(org), groupId);
    expect(together.recommendation!.picks[ana.id]).toBe(anaRow.options.find((o) => o.priceMinor === 65_000)!.id);

    await expect(shareFlightPicks(actor(ana), groupId)).rejects.toMatchObject({ code: "forbidden" });
    expect(await shareFlightPicks(actor(org), groupId)).toEqual({ shared: 3 });
    const mine = await getMyFlight(actor(ana), tripId);
    expect(mine.pick?.priceMinor).toBe(65_000);
    expect(mine.pick?.bookingUrl).toMatch(/^https:\/\/www\.google\.com\/travel\/flights\?q=/);
    // Ana can't read anyone else's pick.
    expect(ok(await ana.client.from("flight_picks").select("user_id")).map((p) => p.user_id)).toEqual([ana.id]);
    // Changing the sliders marks the shared picks as out of date.
    expect((await getFlightsView(actor(org), groupId, PRESETS.cheapest)).picksStale).toBe(true);
    // Organizers can't share a pick that points at someone else's option.
    const orgOpt = ok(await org.client.from("flight_options").select("id").eq("user_id", org.id).single());
    expect((await org.client.from("flight_picks").upsert({ trip_id: tripId, user_id: ana.id, option_id: orgOpt.id })).error).not.toBeNull();
  });
});

describe("flight search (fake)", () => {
  it("searches each home airport once and keeps the top offers per person; hand-entered flights stay", async () => {
    process.env.FLIGHTS_FAKE = "1";
    const r = await searchFlightsForTrip(actor(org), groupId);
    expect(r).toMatchObject({ people: 3, skipped: [] });
    expect(r.offers).toBe(18);
    const view = await getFlightsView(actor(org), groupId);
    expect(view.travelers.find((t) => t.name === "Ana")!.options.filter((o) => o.source === "manual")).toHaveLength(2);
    await expect(searchFlightsForTrip(actor(ana), groupId)).rejects.toMatchObject({ code: "forbidden" });
    delete process.env.FLIGHTS_FAKE;
    await expect(searchFlightsForTrip(actor(org), groupId)).rejects.toMatchObject({ code: "invalid" });
  });

  it("the Duffel stub never searches", async () => {
    process.env.FLIGHTS_PROVIDER = "duffel";
    process.env.DUFFEL_ACCESS_TOKEN = "duffel_test_not_real";
    await expect(searchFlightsForTrip(actor(org), groupId)).rejects.toThrow(/isn't approved yet/);
    delete process.env.FLIGHTS_PROVIDER;
    delete process.env.DUFFEL_ACCESS_TOKEN;
  });
});
