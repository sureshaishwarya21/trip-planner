import { describe, expect, it } from "vitest";
import { busyDaysFromIntervals, daysBetween, heatGrid, scoreWindows, topWindows, type NamedPerson } from "@/lib/availability/solver";

const ana: NamedPerson = { id: "a", name: "Ana", days: { "2027-01-29": "busy" } };
const ben: NamedPerson = { id: "b", name: "Ben", days: { "2027-02-06": "soft" } };
const cy: NamedPerson = { id: "c", name: "Cy", days: {} };

describe("availability solver", () => {
  const base = { windowStart: "2027-01-29", windowEnd: "2027-02-08", nights: 2, people: [ana, ben, cy] };

  it("scores every window of the trip length inside the range (nights + 1 days)", () => {
    const all = scoreWindows(base);
    expect(all[0]).toMatchObject({ start: "2027-01-29", end: "2027-01-31" });
    expect(all.at(-1)).toMatchObject({ start: "2027-02-06", end: "2027-02-08" });
    expect(all).toHaveLength(9);
  });

  it("separates hard and soft conflicts and says who's out", () => {
    const first = scoreWindows(base)[0];
    expect(first).toMatchObject({ free: 2, soft: 0, canMake: 2, total: 3 });
    expect(first.out).toEqual([{ id: "a", name: "Ana", days: ["2027-01-29"] }]);
    const soft = scoreWindows(base).find((w) => w.start === "2027-02-05")!;
    expect(soft).toMatchObject({ free: 2, soft: 1, canMake: 3 });
    expect(soft.maybe[0]).toMatchObject({ name: "Ben", days: ["2027-02-06"] });
  });

  it("ranks by who can make it, then fewest soft conflicts, then earliest, without overlaps", () => {
    const top = topWindows(base);
    expect(top.map((w) => w.start)).toEqual(["2027-01-30", "2027-02-02", "2027-02-05"]);
    for (let i = 1; i < top.length; i++) expect(top[i].start > top[i - 1].end).toBe(true);
  });

  it("drops windows below the minimum number of people", () => {
    const strict = topWindows({ ...base, people: [ana, ben, cy, { id: "d", name: "Dee", days: { "2027-01-30": "busy", "2027-02-02": "busy", "2027-02-05": "busy" } }], minPeople: 4 });
    expect(strict.every((w) => w.canMake >= 4)).toBe(true);
  });

  it("counts anonymous people only from their totals", () => {
    const w = scoreWindows({ ...base, anonymousWindows: { "2027-01-29": { free: 1, soft: 1, busy: 2 } } })[0];
    expect(w).toMatchObject({ free: 3, soft: 1, canMake: 4, total: 7, anonymous: { free: 1, soft: 1, busy: 2 } });
    expect(w.out.map((o) => o.name)).toEqual(["Ana"]);
  });

  it("builds a heat grid with names for named people only", () => {
    const grid = heatGrid({ ...base, anonymousDays: { "2027-01-29": { free: 0, soft: 0, busy: 1 } } });
    expect(grid[0]).toMatchObject({ day: "2027-01-29", busy: 2, free: 2, total: 4, busyNames: ["Ana"] });
    expect(grid).toHaveLength(daysBetween("2027-01-29", "2027-02-08").length);
  });

  it("returns nothing for an empty or backwards range", () => {
    expect(scoreWindows({ ...base, windowEnd: "2027-01-30" })).toEqual([]);
    expect(scoreWindows({ ...base, nights: 0 })).toEqual([]);
  });
});

describe("busy time to busy days", () => {
  const range = { start: "2027-01-29", end: "2027-01-31" };

  it("a workday blocks the day; a one-hour meeting doesn't", () => {
    const days = busyDaysFromIntervals(
      [
        { start: "2027-01-29T09:00:00Z", end: "2027-01-29T17:00:00Z" },
        { start: "2027-01-30T10:00:00Z", end: "2027-01-30T11:00:00Z" },
      ],
      range,
    );
    expect([...days]).toEqual(["2027-01-29"]);
  });

  it("merges overlapping meetings before counting", () => {
    const days = busyDaysFromIntervals(
      [
        { start: "2027-01-30T09:00:00Z", end: "2027-01-30T11:00:00Z" },
        { start: "2027-01-30T10:00:00Z", end: "2027-01-30T12:00:00Z" },
        { start: "2027-01-30T11:30:00Z", end: "2027-01-30T13:30:00Z" },
      ],
      range,
    );
    expect(days.has("2027-01-30")).toBe(true);
  });

  it("all-day events cover their dates, end date exclusive", () => {
    const days = busyDaysFromIntervals([{ start: "2027-01-30", end: "2027-02-01", allDay: true }], range);
    expect([...days].sort()).toEqual(["2027-01-30", "2027-01-31"]);
  });

  it("uses the person's time zone for waking hours", () => {
    // 6pm to midnight in New York (UTC-5) is 23:00 to 05:00 UTC the next day.
    const days = busyDaysFromIntervals([{ start: "2027-01-29T23:00:00Z", end: "2027-01-30T05:00:00Z" }], range, { utcOffsetMinutes: -300 });
    expect([...days]).toEqual(["2027-01-29"]);
  });
});
