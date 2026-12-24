import { describe, expect, it } from "vitest";
import { type FunnelRow, autoInternalReason, computeMetrics, isInternal, lastStep } from "@/lib/admin/metrics";
import { learningNote } from "@/lib/admin/learning-note";
import { fakeDoor } from "@/lib/config";
import { lodgingTypeOf, regionsOf } from "@/lib/learning/regions";
import { signalText } from "@/lib/learning/signals";
import { patternsLine, seasonFromText, seasonOf } from "@/lib/learning/patterns";
import { wentAgainText } from "@/lib/reminders/plan";

const NOW = new Date("2027-02-15T12:00:00Z");
const PM = "00000000-0000-0000-0000-00000000000a";
let n = 0;
function trip(o: Partial<FunnelRow> = {}): FunnelRow {
  n++;
  return {
    tripId: `t${n}`, tripName: `Trip ${n}`, organizerId: `org${n}`, organizerOptedOut: false, internalFlag: null,
    createdAt: "2027-02-01T00:00:00Z", people: 8, invited: 7, setUp: 0, fifthSetUpAt: null, guestClaimedAt: null,
    datesLockedAt: null, firstBookingAt: null, endDate: null, status: "draft", lastActivityAt: "2027-02-14T00:00:00Z", costMicroUsd: 10_000,
    ...o,
  };
}

describe("which trips count (PM, Dec 23)", () => {
  it("counts trips by default, including the PM's own real trips", () => {
    const cabin = trip({ tripName: "Cabin trip", organizerId: PM, people: 24, createdAt: "2026-12-01T00:00:00Z" });
    expect(autoInternalReason(cabin, [PM], NOW)).toBeNull();
    expect(isInternal(cabin, [PM], NOW)).toBe(false);
  });

  it('marks internal a name with the word "test", or the PM alone after 7 days; a switch wins either way', () => {
    expect(autoInternalReason(trip({ tripName: "Calendar test" }), [PM], NOW)).toBe('Name has "test"');
    expect(autoInternalReason(trip({ tripName: "Contest weekend" }), [PM], NOW)).toBeNull();
    expect(autoInternalReason(trip({ people: 1, organizerId: PM, createdAt: "2027-02-01T00:00:00Z" }), [PM], NOW)).toBe("Only you, after 7 days");
    expect(autoInternalReason(trip({ people: 1, organizerId: PM, createdAt: "2027-02-12T00:00:00Z" }), [PM], NOW)).toBeNull();
    // Someone else alone on their trip is a real (stalled) trip.
    expect(autoInternalReason(trip({ people: 1, organizerId: "other", createdAt: "2027-01-01T00:00:00Z" }), [PM], NOW)).toBeNull();
    expect(isInternal(trip({ tripName: "Paris January", internalFlag: true }), [PM], NOW)).toBe(true);
    expect(isInternal(trip({ tripName: "Ski test", internalFlag: false }), [PM], NOW)).toBe(false);
  });
});

describe("product metrics", () => {
  const rows = [
    trip({ organizerId: "a", setUp: 6, fifthSetUpAt: "2027-02-03T00:00:00Z", datesLockedAt: "2027-02-05T00:00:00Z", firstBookingAt: "2027-02-06T00:00:00Z", guestClaimedAt: "2027-02-01T00:10:00Z", costMicroUsd: 60_000 }),
    trip({ organizerId: "a", createdAt: "2027-02-11T00:00:00Z", setUp: 2, costMicroUsd: 20_000 }),
    trip({ organizerId: "b", invited: 0, people: 1, lastActivityAt: "2027-01-20T00:00:00Z", costMicroUsd: 0 }),
    trip({ organizerId: "c", organizerOptedOut: true, setUp: 4, costMicroUsd: 40_000 }),
    trip({ tripName: "Flights test", setUp: 9, costMicroUsd: 999_000 }),
    trip({ organizerId: "d", people: 20, status: "done", endDate: "2027-02-10", datesLockedAt: "2027-02-02T00:00:00Z", setUp: 10, costMicroUsd: 100_000 }),
  ];
  const m = computeMetrics(rows, { adminIds: [PM], now: NOW });

  it("leaves out internal trips everywhere and opted-out trips everywhere but cost totals", () => {
    expect(m.included).toBe(4);
    expect(m.excludedInternal).toBe(1);
    expect(m.excludedOptedOut).toBe(1);
    expect(m.cost.totalMicroUsd).toBe(220_000); // includes the opted-out trip, not the test trip
    expect(m.cost.perFriendSetUpMicroUsd).toBe(180_000 / 18);
  });

  it("counts each funnel step, activation, friends per trip, second trips and time to value", () => {
    expect(m.funnel.map((f) => [f.key, f.trips])).toEqual([["started", 4], ["guest", 1], ["invited", 3], ["set_up", 3], ["dates", 2], ["booked", 1], ["done", 1]]);
    expect(m.activationRate).toBe(0.5);
    expect(m.medianFriendsSetUp).toBe(4);
    expect(m.secondTrip).toEqual({ organizers: 3, withSecond: 1, rate: 1 / 3, medianDaysToSecond: 10 });
    expect(m.medianHoursToFiveSetUp).toBe(48);
    expect(m.medianHoursToDatesLocked).toBe((96 + 24) / 2);
    expect(m.stalled.find((s) => s.key === "started")?.trips).toBe(1);
    expect(lastStep(rows[0], "2027-02-15")).toBe("booked");
  });

  it("builds the monthly view with cost per trip by group size", () => {
    const feb = m.months.at(-1)!;
    expect(feb).toMatchObject({ month: "2027-02", tripsStarted: 4, activationRate: 0.5, secondTripRate: 1 / 3 });
    expect(feb.costPerTripByBand).toEqual({ "under 6": 0, "6 to 15": (60_000 + 20_000 + 40_000) / 3, "16+": 100_000 });
    expect(m.months).toHaveLength(6);
  });
});

describe("learning helpers", () => {
  it("keeps signals to plain lowercase words and origins to broad regions", () => {
    expect(signalText("suggestion_dismissed", "destination", "Tulum, Mexico <b>!")).toBe("suggestion_dismissed:destination:tulum, mexico b");
    expect(regionsOf(["SFO", "oak", "JFK", "XYZ"])).toEqual(["Elsewhere", "US Northeast", "US West"]);
    expect(lodgingTypeOf("Big cabin near the lake")).toBe("cabin");
    expect(lodgingTypeOf("Maya's parents' place")).toBe("other");
    expect(lodgingTypeOf("")).toBeNull();
  });

  it("reads seasons and words the patterns line only when there are patterns", () => {
    expect(seasonOf("2027-03-14")).toBe("spring");
    expect(seasonOf("2027-12-30")).toBe("winter");
    expect(seasonFromText("spring break")).toBe("spring");
    expect(seasonFromText("ski trip")).toBe("winter");
    expect(patternsLine([], "6 to 15", "spring")).toBeNull();
    expect(patternsLine([{ destination: "Tulum", trips: 4, yes: 3, no: 1 }], "6 to 15", "spring")).toContain("Tulum (4 trips, 3 of 4 would go again)");
  });

  it("has the fake door off by default, with no price until one is set", () => {
    expect(fakeDoor({})).toEqual({ on: false, price: null });
    expect(fakeDoor({ FAKE_DOOR: "on" })).toEqual({ on: true, price: null });
    expect(fakeDoor({ FAKE_DOOR: "on", FAKE_DOOR_PRICE: "19" })).toEqual({ on: true, price: "$19" });
    expect(fakeDoor({ FAKE_DOOR: "yes", FAKE_DOOR_PRICE: "$19!" })).toEqual({ on: false, price: null });
  });

  it("writes the monthly note from totals only", () => {
    const note = learningNote({
      month: "2027-02",
      signals: [
        { tripType: "6 to 15, domestic", signal: "suggestion_dismissed:destination:tulum", count: 3 },
        { tripType: "16+, domestic", signal: "suggestion_dismissed:destination:tulum", count: 1 },
        { tripType: "6 to 15, domestic", signal: "question_removed:gear", count: 2 },
        { tripType: "6 to 15, domestic", signal: "dates_locked", count: 5 },
      ],
      abandonedGuestChats: 7, outcomes: 2, wentAgain: { yes: 3, no: 1 }, fakeDoorClicks: 0,
    });
    expect(note).toContain("- destination: tulum: 4");
    expect(note).toContain("- gear: 2");
    expect(note).toContain("- 6 to 15, domestic: 5");
    expect(note).toContain("Abandoned guest chats: 7");
    expect(note).toContain("None ships before the PM approves it.");
  });

  it("asks would-you-go-again in one text", () => {
    expect(wentAgainText("Quorum", "Tahoe")).toBe("Quorum: hope Tahoe was great. Would you go again? Reply YES or NO. It's anonymous; only the total is kept.");
  });
});

describe("points data in the monthly note", () => {
  it("lists entries to check with their sources", async () => {
    const { learningNote } = await import("@/lib/admin/learning-note");
    const note = learningNote({ month: "2027-01", signals: [], abandonedGuestChats: 0, outcomes: 0, wentAgain: { yes: 0, no: 0 }, fakeDoorClicks: 0, staleData: [{ what: "Chase Ultimate Rewards: transfer partners and ratios", source: "https://example.test/chase", lastChecked: null }] });
    expect(note).toContain("## Points data to check");
    expect(note).toContain("- Chase Ultimate Rewards: transfer partners and ratios (never checked): https://example.test/chase");
    expect(learningNote({ month: "2027-01", signals: [], abandonedGuestChats: 0, outcomes: 0, wentAgain: { yes: 0, no: 0 }, fakeDoorClicks: 0, staleData: [] })).toContain("Every entry was checked in the last 90 days.");
  });
});
