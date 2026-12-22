import { beforeAll, describe, expect, it } from "vitest";
import { admin, approveJoin, createUser, ok, type TestUser } from "./helpers";
import type { Actor } from "@/lib/core/actor";
import { joinGroup } from "@/lib/core/groups";
import { addItineraryItem, type DraftItem, draftTripItinerary, itineraryInput, listItinerary, removeItineraryItem, setItineraryFinal, voteItineraryItem } from "@/lib/core/itinerary";
import { startTrip } from "@/lib/core/trips";
import { buildIcs, type FeedRow, type ItineraryFeedRow } from "@/lib/calendar/ics-feed";
import { createAnonClient } from "@/lib/supabase/server";

const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });
let org: TestUser, member: TestUser, outsider: TestUser;
let groupId: string, tripId: string;
const draft: DraftItem[] = [
  { day: "2027-01-29", start_time: "16:00", title: "Check in and groceries", details: null, place: "Otter Lodge" },
  { day: "2027-01-30", start_time: "09:30", title: "Snowshoe at Tahoe Meadows", details: "Rentals in town", place: "Tahoe Meadows" },
  { day: "2027-01-30", start_time: "25:00", title: "Hot tub", details: null, place: null },
  { day: "2027-02-05", start_time: null, title: "Outside the trip", details: null, place: null },
];

beforeAll(async () => {
  [org, member, outsider] = await Promise.all([createUser("iorg"), createUser("imem"), createUser("iout")]);
  ({ groupId, tripId } = await startTrip(actor(org), { name: "Tahoe", startDate: "2027-01-29", endDate: "2027-01-31" }));
  const token = ok(await org.client.from("group_invites").select("token").eq("group_id", groupId).single()).token;
  await approveJoin((await joinGroup(actor(member), token)).groupId, member.id);
  await admin.from("trip_bookings").insert({ trip_id: tripId, kind: "lodging", name: "Otter Lodge", start_date: "2027-01-29", end_date: "2027-01-31" });
});

describe("itinerary", () => {
  it("drafts from the trip without codes or prices, keeps only days in the trip, and only organizers draft", async () => {
    const input = await itineraryInput(actor(org), groupId);
    expect(JSON.stringify(input)).not.toMatch(/confirmation|total_cost/);
    let seen: unknown = null;
    await expect(draftTripItinerary(actor(member), groupId, async () => draft)).rejects.toThrow(/organizers/);
    expect(await draftTripItinerary(actor(org), groupId, async (i) => ((seen = i), draft))).toBe(3);
    expect(seen).toMatchObject({ trip: { start: "2027-01-29" }, bookings: [{ kind: "lodging", name: "Otter Lodge" }] });
    const view = await listItinerary(actor(member), groupId);
    expect(view!.items.map((i) => [i.day, i.startTime, i.title])).toEqual([
      ["2027-01-29", "16:00", "Check in and groceries"],
      ["2027-01-30", null, "Hot tub"],
      ["2027-01-30", "09:30", "Snowshoe at Tahoe Meadows"],
    ]);
  });

  it("members suggest and vote; organizers finalize; redrafting keeps final and manual items", async () => {
    await addItineraryItem(actor(member), groupId, { day: "2027-01-31", startTime: "10:00", title: "Brunch at Fire Sign" });
    await expect(addItineraryItem(actor(member), groupId, { day: "2027-03-01", title: "Nope" })).rejects.toThrow(/during the trip/);
    const items = (await listItinerary(actor(member), groupId))!.items;
    const snowshoe = items.find((i) => i.title.startsWith("Snowshoe"))!;
    await voteItineraryItem(actor(member), snowshoe.id, 1);
    await voteItineraryItem(actor(org), snowshoe.id, 1);
    await expect(setItineraryFinal(actor(member), snowshoe.id, true)).rejects.toThrow(/organizers/);
    await setItineraryFinal(actor(org), snowshoe.id, true);
    // A member can't make their own item final by inserting it so.
    const forged = await member.client.from("itinerary_items").insert({ trip_id: tripId, day: "2027-01-30", title: "Forged", source: "manual", status: "final", created_by: member.id });
    expect(forged.error).not.toBeNull();
    await expect(removeItineraryItem(actor(member), snowshoe.id)).rejects.toThrow();

    await draftTripItinerary(actor(org), groupId, async () => [{ day: "2027-01-31", start_time: "11:00", title: "Pack up", details: null, place: null }]);
    const after = (await listItinerary(actor(member), groupId))!.items;
    expect(after.map((i) => i.title).sort()).toEqual(["Brunch at Fire Sign", "Pack up", "Snowshoe at Tahoe Meadows"]);
    expect(after.find((i) => i.title.startsWith("Snowshoe"))).toMatchObject({ status: "final", up: 2, myVote: 1 });
  });

  it("outsiders see nothing; the calendar feed carries only final items", async () => {
    expect(ok(await outsider.client.from("itinerary_items").select("id").eq("trip_id", tripId))).toHaveLength(0);
    expect(ok(await outsider.client.from("itinerary_votes").select("item_id"))).toHaveLength(0);
    expect((await outsider.client.from("itinerary_items").insert({ trip_id: tripId, day: "2027-01-30", title: "x", source: "manual", status: "proposed", created_by: outsider.id })).error).not.toBeNull();
    const token = ok(await admin.from("trips").select("ics_token").eq("id", tripId).single()).ics_token as string;
    const anon = createAnonClient();
    const plan = ok(await anon.rpc("trip_feed_itinerary", { p_token: token }));
    expect(plan.map((p) => p.title)).toEqual(["Snowshoe at Tahoe Meadows"]);
    const rows = ok(await anon.rpc("trip_feed", { p_token: token }));
    const ics = buildIcs(rows as FeedRow[], "Quorum", plan as ItineraryFeedRow[]);
    expect(ics).toContain("DTSTART:20270130T093000");
    expect(ics).toContain("DTEND:20270130T103000");
    expect(ics).toContain("SUMMARY:Snowshoe at Tahoe Meadows");
    expect(ics).not.toContain("Brunch");
    expect(ok(await anon.rpc("trip_feed_itinerary", { p_token: "0".repeat(64) }))).toHaveLength(0);
  });
});
