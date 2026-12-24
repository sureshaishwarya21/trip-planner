import { beforeAll, describe, expect, it } from "vitest";
import { admin, approveJoin, createUser, ok, type TestUser } from "./helpers";
import type { Actor } from "@/lib/core/actor";
import { joinGroup } from "@/lib/core/groups";
import { startTrip } from "@/lib/core/trips";
import { addFlightOption } from "@/lib/core/flights";
import { addLoyalty, getMyProfile, setCard } from "@/lib/core/profiles";
import { myFlightPoints, pointsAdviceFor, updateLoyaltyBalance } from "@/lib/core/points";
import { groupPoints } from "@/lib/points/group";

let org: TestUser;
let ana: TestUser;
let ben: TestUser;
let outsider: TestUser;
let groupId: string;
let tripId: string;
const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });
const flight = (price: number, origin: string) => ({
  airline: "United", flightNumbers: "UA 1", origin, destination: "LIH",
  departLocal: "2027-03-10T08:00", arriveLocal: "2027-03-10T12:00", stops: 0, priceMinor: price * 100,
});

beforeAll(async () => {
  [org, ana, ben, outsider] = await Promise.all(["porg", "pana", "pben", "pout"].map(createUser));
  ({ groupId, tripId } = await startTrip(actor(org), { name: "Kauai points", startDate: "2027-03-10", endDate: "2027-03-15", needsFlights: true }));
  ok(await admin.from("trips").update({ destination_airport: "LIH", flight_currency: "USD" }).eq("id", tripId).select("id"));
  const token = ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
  for (const u of [ana, ben]) await approveJoin((await joinGroup(actor(u), token)).groupId, u.id);
  for (const [u, name, airports] of [[org, "Org", ["SFO"]], [ana, "Ana", ["SFO"]], [ben, "Ben", ["SEA"]]] as const)
    await admin.from("profiles").update({ display_name: name, home_airports: [...airports] }).eq("user_id", u.id);
  await addFlightOption(actor(ana), tripId, flight(450, "SFO"));
  await addFlightOption(actor(ben), tripId, flight(500, "SEA"));
  await addLoyalty(actor(ana), "Chase Ultimate Rewards", "about 83,000");
  await setCard(actor(ana), "Chase Sapphire Preferred", true);
  await addLoyalty(actor(ben), "United MileagePlus", "2k");
});

describe("my cards and programs", () => {
  it("takes programs and cards only from the curated lists, with rough balances", async () => {
    await expect(addLoyalty(actor(ben), "My secret airline", 100)).rejects.toThrow("Pick a program from the list.");
    await expect(addLoyalty(actor(ben), "Delta SkyMiles", "lots")).rejects.toThrow("rough balance");
    await expect(setCard(actor(ben), "Some other card", true)).rejects.toThrow("Pick a card from the list.");
    const p = await getMyProfile(actor(ana));
    expect(p.loyalty.map((l) => [l.program, l.balance])).toEqual([["Chase Ultimate Rewards", 83000]]);
  });

  it("still lets people delete a card saved before the curated list", async () => {
    ok(await admin.from("cards_held").insert({ user_id: ben.id, product: "Old store card" }).select("id"));
    await setCard(actor(ben), "Old store card", false);
    expect((await getMyProfile(actor(ben))).cards).toEqual([]);
  });

  it("lets only the owner edit a balance", async () => {
    const id = (await getMyProfile(actor(ben))).loyalty[0].id;
    await updateLoyaltyBalance(actor(ben), id, "about 9,000");
    expect((await getMyProfile(actor(ben))).loyalty[0].balance).toBe(9000);
    await expect(updateLoyaltyBalance(actor(org), id, "1m")).rejects.toThrow("isn't on your profile");
    expect((await getMyProfile(actor(ben))).loyalty[0].balance).toBe(9000);
    ok(await org.client.from("loyalty_accounts").update({ balance: 1 }).eq("id", id).select("id"));
    expect((await getMyProfile(actor(ben))).loyalty[0].balance).toBe(9000);
  });
});

describe("points advice", () => {
  it("gives each person advice from their own programs only", async () => {
    const mine = await myFlightPoints(actor(ana), tripId);
    expect(mine?.choice).toBe("points");
    expect(JSON.stringify(mine)).not.toContain("83000");
    const bens = await myFlightPoints(actor(ben), tripId);
    expect(bens?.choice).toBe("cash");
    expect((await pointsAdviceFor(actor(outsider), { kind: "flight", from: "SFO", to: "LIH", cashMinor: 45000 })).choice).toBe("none");
  });

  it("shows the organizer who has enough points and an estimated saving, never a balance", async () => {
    const g = await groupPoints(actor(org), groupId);
    expect(g).not.toBeNull();
    expect(g!.count).toBe(1);
    expect(g!.byPerson[ana.id].canUsePoints).toBe(true);
    expect(g!.byPerson[ana.id].savingsMinor).toBeGreaterThan(40000);
    expect(g!.byPerson[ana.id].savingsMinor).toBeLessThan(45000);
    expect(Object.keys(g!.byPerson[ana.id]).sort()).toEqual(["canUsePoints", "savingsMinor"]);
    expect(g!.byPerson[ben.id].canUsePoints).toBe(false);
    const json = JSON.stringify(g);
    expect(json).not.toMatch(/83000|9000\b|balance|program/i);
  });

  it("refuses the group view to members who aren't organizers, and to outsiders", async () => {
    await expect(groupPoints(actor(ana), groupId)).rejects.toThrow();
    await expect(groupPoints(actor(outsider), groupId)).rejects.toThrow();
  });
});
