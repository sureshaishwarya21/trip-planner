import { describe, expect, it } from "vitest";
import { buildIcs, type FeedRow } from "@/lib/calendar/ics-feed";

const base: FeedRow = {
  trip_id: "t1", name: "Cabin, weekend; fun", destination: "Lake Tahoe", start_date: "2027-01-29", end_date: "2027-01-31", updated_at: "2026-12-22T10:00:00Z",
  booking_id: "b1", booking_kind: "lodging", booking_name: "Otter Lodge", booking_start: "2027-01-29", booking_end: "2027-01-31", booking_address: "1 Pine Rd", check_in_time: "16:00:00", check_out_time: "11:00:00",
};

describe("trip .ics feed", () => {
  it("has the trip as an all-day span (end exclusive) and each booking, escaped and CRLF", () => {
    const ics = buildIcs([base], "Quorum");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("DTSTART;VALUE=DATE:20270129\r\nDTEND;VALUE=DATE:20270201");
    expect(ics).toContain("SUMMARY:Cabin\\, weekend\\; fun");
    expect(ics).toContain("SUMMARY:Stay: Otter Lodge");
    expect(ics).toContain("DESCRIPTION:Check-in 16:00\\, check-out 11:00");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });

  it("skips the trip event without dates and folds long lines", () => {
    const ics = buildIcs([{ ...base, start_date: null, end_date: null, booking_name: "x".repeat(200) }], "Quorum");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  });
});
