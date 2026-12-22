import { describe, expect, it } from "vitest";
import { rowsFromBusy, rowsFromClassified } from "@/lib/calendar/days";

const range = { start: "2027-01-25", end: "2027-02-05" };

describe("calendar to day rows", () => {
  it("free/busy gives busy days with no reason", () => {
    expect(rowsFromBusy([{ start: "2027-01-29T09:00:00Z", end: "2027-01-29T17:00:00Z" }], range)).toEqual([{ day: "2027-01-29", status: "busy", label: null }]);
  });

  it("the smarter read keeps only the effect and a fixed label, never the title", () => {
    const events = [
      { title: "Work trip to Denver", start: "2027-01-26", end: "2027-01-28", allDay: true },
      { title: "Dinner with Sam", start: "2027-01-30T19:00:00Z", end: "2027-01-30T21:00:00Z" },
      { title: "Product launch", start: "2027-02-04", end: "2027-02-05", allDay: true },
      { title: "WFH", start: "2027-01-31", end: "2027-02-01", allDay: true },
    ];
    const rows = rowsFromClassified(
      events,
      [
        { effect: "hard", label: "travel", soft_days_before: 0 },
        { effect: "soft", label: "event", soft_days_before: 0 },
        { effect: "soft", label: "work", soft_days_before: 3 },
        { effect: "ignore", label: "other", soft_days_before: 0 },
      ],
      range,
    );
    expect(rows).toEqual([
      { day: "2027-01-26", status: "busy", label: "travel" },
      { day: "2027-01-27", status: "busy", label: "travel" },
      { day: "2027-01-30", status: "soft", label: "event" },
      { day: "2027-02-01", status: "soft", label: "work" },
      { day: "2027-02-02", status: "soft", label: "work" },
      { day: "2027-02-03", status: "soft", label: "work" },
      { day: "2027-02-04", status: "soft", label: "work" },
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/Denver|Sam|launch|WFH/);
  });

  it("a short hard event only softens the day; a long one blocks it", () => {
    const rows = rowsFromClassified(
      [
        { title: "x", start: "2027-01-29T10:00:00Z", end: "2027-01-29T11:00:00Z" },
        { title: "y", start: "2027-02-01T09:00:00Z", end: "2027-02-01T17:00:00Z" },
      ],
      [
        { effect: "hard", label: "work", soft_days_before: 0 },
        { effect: "hard", label: "work", soft_days_before: 0 },
      ],
      range,
    );
    expect(rows.map((r) => `${r.day}:${r.status}`)).toEqual(["2027-01-29:soft", "2027-02-01:busy"]);
  });
});
